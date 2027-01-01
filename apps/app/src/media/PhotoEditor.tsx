import { errorText } from '../services/errorText';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { closeOutline, colorFilterOutline, contrastOutline, copyOutline, cropOutline, ellipseOutline, flashOutline, invertModeOutline, moonOutline, optionsOutline, partlySunnyOutline, refreshOutline, returnUpBackOutline, sunnyOutline, swapHorizontalOutline, thermometerOutline, triangleOutline } from 'ionicons/icons';
import { t } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { setNativeTheme } from '../services/nativePlatform';
import { clampView, coverScale, fitFrame, START, zoomAt, type Size, type View } from './geometry';
import { useGesture } from './gesture';
import { FILTERS, isPlain, paintLook, paintVignette, PLAIN, vignetteStops, type Adjustment, type Look } from './look';
import { readPhoto, shrink } from './pick';

export type EditorMode = 'post' | 'avatar' | 'free';
export interface Shot { key: number; full: HTMLCanvasElement; small: HTMLCanvasElement; view: View; quarter: number; angle: number; flip: boolean; look: Look }
export interface Edited { photos: string[]; ratio: number; shots: Shot[] }
/** Fotos por abrir y, si se retoma una edición, cómo iba. */
export interface EditorStart { sources: string[]; shots?: Shot[]; ratio?: number; index?: number }

const RATIOS: Array<{ label: string; value: number }> = [{ label: '4:5', value: .8 }, { label: '1:1', value: 1 }, { label: '1.91:1', value: 1.91 }];
const ADJUSTMENTS: Array<{ id: Adjustment; name: string; icon: string; from: number }> = [
  { id: 'brightness', name: 'Brillo', icon: sunnyOutline, from: -1 }, { id: 'contrast', name: 'Contraste', icon: contrastOutline, from: -1 }, { id: 'saturation', name: 'Saturación', icon: colorFilterOutline, from: -1 },
  { id: 'warmth', name: 'Calidez', icon: thermometerOutline, from: -1 }, { id: 'highlights', name: 'Luces', icon: flashOutline, from: -1 }, { id: 'shadows', name: 'Sombras', icon: moonOutline, from: -1 },
  { id: 'fade', name: 'Desvanecer', icon: partlySunnyOutline, from: 0 }, { id: 'sharpness', name: 'Nitidez', icon: triangleOutline, from: 0 }, { id: 'vignette', name: 'Viñeta', icon: ellipseOutline, from: 0 },
];
export const PREVIEW = 900;
const degrees = (shot: Shot) => shot.quarter * 90 + shot.angle;
const sizeOf = ({ width, height }: Size): Size => ({ width, height });
/** Proporción propia de la foto, dentro de lo que se puede publicar. */
const naturalRatio = (shot: Shot, mode: EditorMode) => { const { width, height } = shot.full; const ratio = shot.quarter % 2 ? height / width : width / height; return mode === 'post' ? Math.min(1.91, Math.max(.8, ratio)) : Math.min(2, Math.max(.5, ratio)); };

export function render(shot: Shot, ratio: number, mode: EditorMode): string {
  const width = mode === 'avatar' ? 640 : ratio >= 1 ? 1_350 : Math.round(1_350 * Math.max(.8, ratio));
  const frame = { width, height: Math.round(width / ratio) };
  const canvas = document.createElement('canvas');
  canvas.width = frame.width;
  canvas.height = frame.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Este dispositivo no pudo procesar la fotografía.');
  const view = clampView(shot.view, sizeOf(shot.full), frame, degrees(shot));
  const scale = coverScale(sizeOf(shot.full), frame, degrees(shot)) * view.zoom;
  context.imageSmoothingQuality = 'high';
  context.fillRect(0, 0, frame.width, frame.height);
  context.translate(frame.width / 2 + view.x * frame.width, frame.height / 2 + view.y * frame.width);
  context.rotate(degrees(shot) * Math.PI / 180);
  context.scale(shot.flip ? -scale : scale, scale);
  context.drawImage(shot.full, -shot.full.width / 2, -shot.full.height / 2);
  context.setTransform(1, 0, 0, 1, 0, 0);
  paintLook(context, shot.look);
  paintVignette(context, shot.look.adjust.vignette);
  return canvas.toDataURL('image/jpeg', .86);
}

/** Foto con su color aplicado, colocada dentro del marco. */
function Framed({ shot, frame, plain, settling }: { shot: Shot; frame: Size; plain: boolean; settling: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { small, look } = shot;
  useLayoutEffect(() => {
    const target = canvas.current;
    const context = target?.getContext('2d', { willReadFrequently: true });
    if (!target || !context) return;
    if (target.width !== small.width || target.height !== small.height) { target.width = small.width; target.height = small.height; }
    context.drawImage(small, 0, 0);
    if (!plain) paintLook(context, look);
  }, [small, look, plain]);
  const scale = coverScale(sizeOf(small), frame, degrees(shot)) * shot.view.zoom;
  const vignette = plain ? 0 : look.adjust.vignette ?? 0;
  return <><canvas ref={canvas} className={settling ? 'is-settling' : ''} style={{ transform: `translate(-50%, -50%) translate(${shot.view.x * frame.width}px, ${shot.view.y * frame.width}px) rotate(${degrees(shot)}deg) scale(${shot.flip ? -scale : scale}, ${scale})` }} />
    {vignette > 0 && <i className="editor-vignette" style={{ background: `radial-gradient(circle ${Math.hypot(frame.width, frame.height) / 2}px at center, ${vignetteStops(vignette).map(([stop, color]) => `${color} ${stop * 100}%`).join(', ')})` }} />}</>;
}

function FilterThumb({ shot, id }: { shot: Shot; id: Look['filter'] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { small } = shot;
  useEffect(() => {
    const context = canvas.current?.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    const side = Math.min(small.width, small.height);
    context.drawImage(small, (small.width - side) / 2, (small.height - side) / 2, side, side, 0, 0, 132, 132);
    paintLook(context, { ...PLAIN, filter: id });
  }, [small, id]);
  return <canvas ref={canvas} width={132} height={132} />;
}

function Dial({ label, value, from, to = 1, unit = 100, onChange }: { label: string; value: number; from: number; to?: number; unit?: number; onChange(value: number): void }) {
  const zero = -from / (to - from);
  const at = (value - from) / (to - from);
  return <label className="editor-dial" style={{ '--zero': zero, '--at': at } as CSSProperties}><span>{label}</span><output>{Math.round(value * unit)}</output>
    <input type="range" min={from} max={to} step={(to - from) / 200} value={value} onDoubleClick={() => onChange(0)} onChange={(event) => {
      const next = Number(event.target.value);
      // Se siente dónde queda el centro.
      const snapped = Math.abs(next) < (to - from) * .015 ? 0 : next;
      if (snapped === 0 && value !== 0) workoutHaptics.tap();
      onChange(snapped);
    }} /></label>;
}

function Editor({ start, mode, action, onDone, onClose }: { start: EditorStart; mode: EditorMode; action: string; onDone(edited: Edited): Promise<unknown> | void; onClose(): void }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(start.index ?? 0);
  const [chosenRatio, setRatio] = useState<number | null>(mode === 'avatar' ? 1 : start.ratio ?? null);
  const [tab, setTab] = useState<'crop' | 'filter' | 'adjust'>('crop');
  const [tool, setTool] = useState<Adjustment>('brightness');
  const [touching, setTouching] = useState(false);
  const [settling, setSettling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [space, setSpace] = useState<Size>({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);

  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  useEffect(() => {
    let live = true;
    const known = start.shots ?? [];
    Promise.all(start.sources.map(async (url, position): Promise<Shot> => { const key = Math.max(-1, ...known.map((item) => item.key)) + 1 + position; const full = await readPhoto(url); return { key, full, small: shrink(full, full.width, full.height, PREVIEW), view: START, quarter: 0, angle: 0, flip: false, look: PLAIN }; }))
      .then((next) => { if (live) setShots([...known, ...next]); }, (reason: Error) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [start]);
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return undefined;
    const measure = () => setSpace({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  const shot = shots?.[index];
  const ratio = chosenRatio ?? (shots ? naturalRatio(shots[0], mode) : 1);
  const frame = fitFrame(ratio, mode === 'avatar' ? { width: space.width - 24, height: space.height - 24 } : space);
  const change = useCallback((next: Partial<Shot> | ((shot: Shot) => Partial<Shot>)) => setShots((current) => current && current.map((item, position) => position === index ? { ...item, ...(typeof next === 'function' ? next(item) : next) } : item)), [index]);
  const settle = () => { setSettling(true); change((item) => ({ view: clampView(item.view, sizeOf(item.full), frame, degrees(item)) })); window.setTimeout(() => setSettling(false), 260); };
  const center = () => { const box = surface.current?.getBoundingClientRect(); return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 }; };
  const zoomBy = (factor: number, x: number, y: number) => change((item) => { const middle = center(); return { view: zoomAt(item.view, factor, { x: x - middle.x, y: y - middle.y }, frame.width) }; });
  const lastTap = useRef(0);
  const wheelEnd = useRef(0);
  const cropping = tab === 'crop';
  useGesture(surface, {
    onStart: () => { setTouching(true); setSettling(false); },
    onMove: ({ dx, dy, scale, x, y }) => {
      if (!cropping) return;
      if (scale !== 1) zoomBy(scale, x, y);
      change((item) => {
        const next = { ...item.view, x: item.view.x + dx / frame.width, y: item.view.y + dy / frame.width };
        // Fuera del marco cuesta más trabajo moverla: se siente el límite.
        const held = clampView(next, sizeOf(item.full), frame, degrees(item));
        return { view: { x: held.x + (next.x - held.x) * .55, y: held.y + (next.y - held.y) * .55, zoom: Math.max(.6, next.zoom) } };
      });
    },
    onEnd: ({ moved, held }) => {
      setTouching(false);
      if (!cropping) return;
      if (moved < 8 && held < 260) { const now = performance.now(); if (now - lastTap.current < 320) { change({ view: START }); workoutHaptics.tap(); } lastTap.current = now; }
      settle();
    },
    onWheel: (factor, x, y) => { if (!cropping) return; zoomBy(factor, x, y); window.clearTimeout(wheelEnd.current); wheelEnd.current = window.setTimeout(settle, 140); },
  }, Boolean(shot));

  const reframe = (next: number | null) => { setRatio(next); setSettling(true); setShots((current) => { if (!current) return current; const size = fitFrame(next ?? naturalRatio(current[0], mode), space); return current.map((item) => ({ ...item, view: clampView(item.view, sizeOf(item.full), size, degrees(item)) })); }); window.setTimeout(() => setSettling(false), 260); };
  const turn = () => { workoutHaptics.tap(); change((item) => ({ quarter: (item.quarter + 3) % 4, view: START })); };
  const finish = async () => {
    if (!shots || busy) return;
    setBusy(true);
    setError('');
    // Un cuadro para que se vea el indicador antes de la cuenta pesada.
    await new Promise((resolve) => { window.setTimeout(resolve, 30); });
    try { await onDone({ photos: shots.map((item) => render(item, ratio, mode)), ratio, shots }); } catch (reason) { setError(errorText(reason, 'No pudimos preparar la fotografía.')); setBusy(false); }
  };
  const look = shot?.look ?? PLAIN;
  const comparing = touching && !cropping;
  return <div className="media-editor">
    <header><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button><h2>{mode === 'avatar' ? 'Foto de perfil' : 'Editar'}</h2><button type="button" className="pill-button is-primary" disabled={!shots || busy} onClick={() => void finish()}>{busy ? <IonSpinner /> : action}</button></header>
    <div className="editor-stage" ref={stage}>{shot ? <div ref={surface} className={`editor-frame${mode === 'avatar' ? ' is-round' : ''}${touching && cropping ? ' is-touching' : ''}`} style={{ width: frame.width, height: frame.height }} role="img" aria-label={cropping ? 'Arrastra y pellizca para encuadrar' : 'Mantén presionado para ver la original'}>
      <Framed shot={shot} frame={frame} plain={comparing} settling={settling} />{cropping && <span className="editor-grid" aria-hidden="true" />}{mode === 'avatar' && <span className="editor-mask" aria-hidden="true" />}</div> : !error && <IonSpinner />}</div>
    {error && <p className="media-error" role="alert">{error}</p>}
    {shots && shot && <div className="editor-panel">
      {shots.length > 1 && <div className="editor-shots" role="tablist" aria-label="Fotos">{shots.map((item, position) => <button type="button" role="tab" key={item.key} aria-selected={position === index} aria-label={t`Foto ${position + 1} de ${shots.length}`} onClick={() => setIndex(position)}><FilterThumb shot={item} id={item.look.filter} /></button>)}
        {!isPlain(look) && <button type="button" className="editor-all" onClick={() => { workoutHaptics.tap(); setShots(shots.map((item) => ({ ...item, look }))); }}><IonIcon icon={copyOutline} />Mismo color en todas</button>}</div>}
      <div className="editor-tool" key={tab}>
        {tab === 'crop' && <><Dial label="Enderezar" value={shot.angle} from={-30} to={30} unit={1} onChange={(angle) => change((item) => ({ angle, view: clampView(item.view, sizeOf(item.full), frame, item.quarter * 90 + angle) }))} />
          <div className="editor-row"><button type="button" onClick={turn}><IonIcon icon={refreshOutline} className="is-mirrored" />Girar</button><button type="button" onClick={() => { workoutHaptics.tap(); change((item) => ({ flip: !item.flip, view: { ...item.view, x: -item.view.x }, angle: -item.angle, quarter: (4 - item.quarter) % 4 })); }}><IonIcon icon={swapHorizontalOutline} />Voltear</button>
            {mode !== 'avatar' && <span className="editor-ratios" role="group" aria-label="Proporción"><button type="button" aria-pressed={chosenRatio === null} onClick={() => reframe(null)}>Original</button>{RATIOS.map(({ label, value }) => <button type="button" key={label} translate="no" aria-pressed={chosenRatio === value} onClick={() => reframe(value)}>{label}</button>)}</span>}</div></>}
        {tab === 'filter' && <>{look.filter !== 'normal' ? <Dial label="Intensidad" value={look.strength} from={0} onChange={(strength) => change({ look: { ...look, strength } })} /> : <p className="editor-hint">Mantén presionada la foto para compararla.</p>}
          <div className="editor-strip">{FILTERS.map(({ id, name }) => <button type="button" key={id} aria-pressed={look.filter === id} onClick={() => { workoutHaptics.tap(); change({ look: { ...look, filter: id, strength: 1 } }); }}><FilterThumb shot={shot} id={id} />{name}</button>)}</div></>}
        {tab === 'adjust' && <>{ADJUSTMENTS.filter(({ id }) => id === tool).map(({ id, name, from }) => <Dial key={id} label={name} value={look.adjust[id] ?? 0} from={from} onChange={(value) => change({ look: { ...look, adjust: { ...look.adjust, [id]: value } } })} />)}
          <div className="editor-strip is-tools">{ADJUSTMENTS.map(({ id, name, icon }) => <button type="button" key={id} aria-pressed={tool === id} className={look.adjust[id] ? 'is-changed' : ''} onClick={() => setTool(id)}><span><IonIcon icon={icon} /></span>{name}</button>)}</div></>}
      </div>
      <nav className="editor-tabs" role="tablist" aria-label="Herramientas">
        {([['crop', 'Encuadrar', cropOutline], ['filter', 'Filtros', invertModeOutline], ['adjust', 'Ajustar', optionsOutline]] as const).map(([id, name, icon]) => <button type="button" role="tab" key={id} aria-selected={tab === id} onClick={() => setTab(id)}><IonIcon icon={icon} />{name}</button>)}
        <button type="button" disabled={isPlain(look) && !shot.angle && !shot.quarter && !shot.flip && shot.view.zoom === 1 && !shot.view.x && !shot.view.y} onClick={() => { workoutHaptics.tap(); change({ view: START, quarter: 0, angle: 0, flip: false, look: PLAIN }); }}><IonIcon icon={returnUpBackOutline} />Restablecer</button></nav>
    </div>}
  </div>;
}

/** Editor a pantalla completa. Se abre al pasarle fotos y se cierra con `null`. */
export function PhotoEditor({ start, mode = 'post', action = 'Listo', onDone, onClose }: { start: EditorStart | null; mode?: EditorMode; action?: string; onDone(edited: Edited): Promise<unknown> | void; onClose(): void }) {
  // Lo último se sigue viendo mientras la pantalla baja.
  const [shown, setShown] = useState(start);
  if (start && start !== shown) setShown(start);
  return <IonModal className="full-modal" isOpen={Boolean(start)} onDidDismiss={() => { setShown(null); onClose(); }}>{shown && <Editor start={shown} mode={mode} action={action} onDone={onDone} onClose={onClose} />}</IonModal>;
}
