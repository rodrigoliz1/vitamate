import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { cameraOutline, closeOutline, ellipseOutline, heartOutline, imagesOutline, pencilOutline, squareOutline, starOutline, textOutline } from 'ionicons/icons';
import { clampView, START, zoomAt, type View } from '../media/geometry';
import { useGesture } from '../media/gesture';
import { pickMedia, readPhoto } from '../media/pick';
import type { NativePhotoSource } from '../services/nativeCamera';
import { workoutHaptics } from '../services/workoutActivity';
import { asPng, cutFree, cutShape, drawSticker, shapePath, SIDE, TEXT_COLORS, tracePath, type Point, type Shape } from './cut';
import { keepSticker, type OwnSticker } from './library';

const SHAPES: Array<{ id: Shape; name: string; icon: string }> = [{ id: 'free', name: 'A mano', icon: pencilOutline }, { id: 'circle', name: 'Círculo', icon: ellipseOutline }, { id: 'square', name: 'Cuadro', icon: squareOutline }, { id: 'heart', name: 'Corazón', icon: heartOutline }, { id: 'star', name: 'Estrella', icon: starOutline }];

/** Foto o texto → recorte → borde y letras → listo para mandar. */
export function StickerCreator({ owner, onClose, onReady }: { owner: string; onClose(): void; onReady(sticker: OwnSticker): void }) {
  const [step, setStep] = useState<'start' | 'cut' | 'finish'>('start');
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [cut, setCut] = useState<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [color, setColor] = useState(TEXT_COLORS[0]);
  const [border, setBorder] = useState(true);
  const [at, setAt] = useState(.84);
  const preview = useRef<HTMLCanvasElement>(null);
  const choose = async (source: NativePhotoSource) => {
    setError('');
    try { const [picked] = await pickMedia({ source }); if (!picked) return; setBusy(true); setPhoto(await readPhoto(picked.url, 1_400)); if (picked.file) URL.revokeObjectURL(picked.url); setStep('cut'); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  };
  useLayoutEffect(() => { if (step === 'finish' && preview.current) drawSticker(preview.current, cut, { border, text, color, at }); }, [step, cut, border, text, color, at]);
  const place = (event: ReactPointerEvent<HTMLCanvasElement>) => { if (!cut || !text.trim() || (event.type === 'pointermove' && !event.buttons)) return; if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId); const box = event.currentTarget.getBoundingClientRect(); setAt(Math.max(.08, Math.min(.92, (event.clientY - box.top) / box.height))); };
  const save = async () => {
    if (!preview.current || busy) return;
    setBusy(true); setError('');
    try { const made = await keepSticker(owner, await asPng(preview.current)); workoutHaptics.done(); onReady(made); } catch (reason) { setError((reason as Error).message); setBusy(false); }
  };
  return <div className="sticker-maker"><header><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button><h2>{step === 'cut' ? 'Recorta tu sticker' : step === 'finish' ? 'Dale el toque final' : 'Crear sticker'}</h2><span /></header>
    {step === 'start' && <div className="sticker-start"><button type="button" disabled={busy} onClick={() => void choose('photos')}><IonIcon icon={imagesOutline} /><strong>Elegir foto</strong><small>Recorta lo que quieras de tu galería</small></button><button type="button" disabled={busy} onClick={() => void choose('camera')}><IonIcon icon={cameraOutline} /><strong>Tomar foto</strong><small>Hazlo en el momento</small></button><button type="button" disabled={busy} onClick={() => { setCut(null); setStep('finish'); }}><IonIcon icon={textOutline} /><strong>Sólo texto</strong><small>Tu frase en grande</small></button>{busy && <IonSpinner />}<p>Se crea en tu dispositivo. Nadie más ve la foto original.</p></div>}
    {step === 'cut' && photo && <Cutter photo={photo} onBack={() => setStep('start')} onCut={(done) => { setCut(done); setStep('finish'); }} />}
    {step === 'finish' && <><div className="sticker-stage is-checker"><canvas ref={preview} aria-label="Vista del sticker" onPointerDown={place} onPointerMove={place} /></div>
      <div className="sticker-options"><input value={text} maxLength={40} placeholder={cut ? 'Agregar texto' : 'Escribe tu frase'} aria-label="Texto del sticker" autoFocus={!cut} onChange={(event) => setText(event.target.value)} />
        <div className="sticker-colors" role="group" aria-label="Color del texto">{TEXT_COLORS.map((item, index) => <button type="button" key={item} aria-label={`Color ${index + 1}`} aria-pressed={item === color} style={{ background: item }} onClick={() => setColor(item)} />)}</div>
        {cut && <label className="sticker-border"><span>Borde blanco</span><input type="checkbox" role="switch" checked={border} onChange={(event) => setBorder(event.target.checked)} /></label>}
        {cut && text.trim() && <p>Arrastra sobre el sticker para subir o bajar el texto.</p>}</div>
      <footer><button type="button" className="pill-button" onClick={() => setStep(cut ? 'cut' : 'start')}>Atrás</button><button type="button" className="pill-button is-primary" disabled={busy || (!cut && !text.trim())} onClick={() => void save()}>{busy ? <IonSpinner /> : 'Guardar'}</button></footer></>}
    {error && <p className="form-error" role="alert">{error}</p>}</div>;
}

function Cutter({ photo, onBack, onCut }: { photo: HTMLCanvasElement; onBack(): void; onCut(cut: HTMLCanvasElement): void }) {
  const [shape, setShape] = useState<Shape>('free');
  const [points, setPoints] = useState<Point[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [view, setView] = useState<View>(START);
  const [hint, setHint] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const line = useRef<Point[]>([]);
  const [side, setSide] = useState(320);
  useEffect(() => { const element = stage.current; if (!element) return undefined; const watch = new ResizeObserver(() => setSide(element.clientWidth)); watch.observe(element); return () => watch.disconnect(); }, []);
  const fit = Math.min(side / photo.width, side / photo.height);
  const origin = { x: (side - photo.width * fit) / 2, y: (side - photo.height * fit) / 2 };
  useLayoutEffect(() => {
    const target = canvas.current; const context = target?.getContext('2d');
    if (!target || !context) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    target.width = side * dpr; target.height = side * dpr; context.scale(dpr, dpr);
    context.imageSmoothingQuality = 'high';
    const free = shape === 'free';
    const paint = () => { if (free) context.drawImage(photo, origin.x, origin.y, photo.width * fit, photo.height * fit); else { const scale = side / Math.min(photo.width, photo.height) * view.zoom; context.drawImage(photo, side / 2 + view.x * side - photo.width * scale / 2, side / 2 + view.y * side - photo.height * scale / 2, photo.width * scale, photo.height * scale); } };
    paint();
    const path = free ? tracePath(points) : shapePath(shape, side);
    if (free && points.length < 3) return;
    if (!free || !drawing) { context.fillStyle = 'rgba(0, 0, 0, .62)'; context.fillRect(0, 0, side, side); context.save(); context.clip(path); context.clearRect(0, 0, side, side); paint(); context.restore(); }
    context.lineWidth = 3; context.strokeStyle = '#fff'; context.lineJoin = 'round'; context.setLineDash(free && drawing ? [] : [9, 7]);
    if (free && drawing) { context.beginPath(); points.forEach(({ x, y }, index) => context[index ? 'lineTo' : 'moveTo'](x, y)); context.shadowColor = 'rgba(0, 0, 0, .6)'; context.shadowBlur = 4; context.stroke(); } else context.stroke(path);
  }, [photo, side, shape, points, drawing, view, fit, origin.x, origin.y]);
  const square = { width: SIDE, height: SIDE };
  const settle = (next: View) => clampView(next, photo, square, 0);
  useGesture(stage, {
    onMove: ({ dx, dy, scale, x, y }) => setView((now) => { const box = stage.current!.getBoundingClientRect(); return settle(zoomAt({ ...now, x: now.x + dx / side, y: now.y + dy / side }, scale, { x: x - box.left - side / 2, y: y - box.top - side / 2 }, side)); }),
    onWheel: (factor, x, y) => setView((now) => { const box = stage.current!.getBoundingClientRect(); return settle(zoomAt(now, factor, { x: x - box.left - side / 2, y: y - box.top - side / 2 }, side)); }),
  }, shape !== 'free');
  const spot = (event: ReactPointerEvent) => { const box = stage.current!.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  const down = (event: ReactPointerEvent) => { if (shape !== 'free' || !event.isPrimary) return; event.currentTarget.setPointerCapture(event.pointerId); line.current = [spot(event)]; setPoints(line.current); setDrawing(true); setHint(''); };
  const move = (event: ReactPointerEvent) => { if (!drawing || !event.isPrimary) return; const next = spot(event); const last = line.current[line.current.length - 1]; if (Math.hypot(next.x - last.x, next.y - last.y) < 4) return; line.current = [...line.current, next]; setPoints(line.current); };
  const inPhoto = () => line.current.map(({ x, y }) => ({ x: Math.max(0, Math.min(photo.width, (x - origin.x) / fit)), y: Math.max(0, Math.min(photo.height, (y - origin.y) / fit)) }));
  const up = () => { if (!drawing) return; setDrawing(false); if (!cutFree(photo, inPhoto())) { line.current = []; setPoints([]); setHint('Rodea con el dedo lo que quieres recortar.'); } else workoutHaptics.tap(); };
  const next = () => { const cut = shape === 'free' ? cutFree(photo, inPhoto()) : cutShape(photo, shape, view); if (cut) onCut(cut); };
  return <><p className="sticker-hint">{hint || (shape === 'free' ? points.length && !drawing ? 'Así queda. Dibuja otra vez si quieres cambiarlo.' : 'Rodea con el dedo lo que quieres recortar.' : 'Mueve y acerca la foto dentro de la figura.')}</p>
    <div ref={stage} className="sticker-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><canvas ref={canvas} aria-label="Foto para recortar" /></div>
    <div className="sticker-shapes" role="group" aria-label="Forma del recorte">{SHAPES.map(({ id, name, icon }) => <button type="button" key={id} aria-pressed={shape === id} onClick={() => { setShape(id); setHint(''); }}><IonIcon icon={icon} /><small>{name}</small></button>)}</div>
    <footer><button type="button" className="pill-button" onClick={onBack}>Otra foto</button><button type="button" className="pill-button is-primary" disabled={shape === 'free' && (points.length < 8 || drawing)} onClick={next}>Seguir</button></footer></>;
}
