import { errorText } from '../services/errorText';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { addOutline, cameraReverseOutline, closeOutline, createOutline, cropOutline, cutOutline, downloadOutline, flash, flashOff, imagesOutline, playSharp, send, timeOutline, trashOutline, videocamOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { POST_VIDEO_SECONDS, STORY_SECONDS, t, type Placement } from '@vitamate/domain';
import { savePhoto } from '../services/gallery';
import { setNativeTheme } from '../services/nativePlatform';
import { grabFrames, readClip, type VideoClip } from '../services/video';
import { workoutHaptics } from '../services/workoutActivity';
import { fitFrame, type Size } from './geometry';
import { takeItem } from './choose';
import { ShelfFace, Thumb, useLatest } from './Gallery';
import { useGesture } from './gesture';
import { PhotoEditor, type EditorStart } from './PhotoEditor';
import { pickMedia, readPhoto, shrink, type Picked } from './pick';
import type { ShelfItem } from './shelf';
import { placed } from './Stage';
import { Drawing, NEW_TEXT, PaintedLayer, TextEditor, Trim } from './StoryStudio';
import { renderPhoto, WIDTH, type Layer, type LayerKind, type Stroke, type TextStyle } from './story';
import { LastLook } from './LastLook';
import { useLiveCamera, useShutter } from './useLiveCamera';

/** Video listo para mandar: qué parte y con o sin sonido. `cover` es su primer cuadro. */
export interface ChatFilm { clip: VideoClip; start: number; length: number; muted: boolean; cover: string }
export interface ChatMedia { photos: string[]; film?: ChatFilm; body: string; once: boolean }
interface Shot { key: number; source: HTMLCanvasElement; small: HTMLCanvasElement; strokes: Stroke[]; layers: Layer[] }
/** `stills`: sólo fotos, y cuántas. `items`: ya se eligió qué mandar. */
interface Target { name: string; canOnce: boolean; caption: string; stills?: number; items?: Picked[] }
export const CHAT_PHOTOS = 10;
const HOME: Placement = { x: .5, y: .5, scale: 1, rotation: 0 };
const errorOf = (reason: unknown) => errorText(reason, 'No se pudo. Inténtalo de nuevo.');
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
let nextKey = 0;
const shotOf = (source: HTMLCanvasElement): Shot => ({ key: nextKey += 1, source, small: shrink(source, source.width, source.height, 1_400), strokes: [], layers: [] });
const painted = (shot: Shot) => renderPhoto(shot.source, shot.strokes, shot.layers);

/** Cámara del chat: se toma o se elige y de inmediato queda lista para mandar. */
export function ChatCamera({ open, onSend, onClose, ...target }: Target & { open: boolean; onSend(media: ChatMedia): void; onClose(): void }) {
  return <IonModal className="full-modal" isOpen={open} onDidDismiss={onClose}>{open && <Studio {...target} onSend={onSend} onClose={onClose} />}</IonModal>;
}

function Studio({ onSend, onClose, ...target }: Target & { onSend(media: ChatMedia): void; onClose(): void }) {
  const [shots, setShots] = useState<Shot[]>([]);
  const [clip, setClip] = useState<VideoClip | null>(null);
  const { stills, items: given } = target;
  const [opening, setOpening] = useState(Boolean(given?.length));
  const [error, setError] = useState('');
  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  const work = async (action: () => Promise<void>) => { setOpening(true); setError(''); try { await action(); } catch (reason) { setError(errorOf(reason)); } finally { setOpening(false); } };
  const openClip = (source: Pick<VideoClip, 'url' | 'path' | 'file' | 'flip' | 'zoom'>) => work(async () => setClip(await readClip(source)));
  const limit = stills ?? CHAT_PHOTOS;
  const pick = async (more = false) => {
    let items: Awaited<ReturnType<typeof pickMedia>> = [];
    try { items = await pickMedia({ source: 'photos', videos: !more && !stills, limit: limit - (more ? shots.length : 0) }); } catch (reason) { setError(errorOf(reason)); }
    await receive(items);
  };
  const receive = async (items: Picked[]) => {
    if (!items.length) return;
    // Un video va solo; si se eligieron fotos y videos juntos se mandan las fotos.
    const photos = items.filter(({ kind }) => kind === 'photo');
    if (!photos.length) { await openClip(items[0]); return; }
    await work(async () => { const next = (await Promise.all(photos.map(({ url }) => readPhoto(url)))).map(shotOf); setShots((current) => [...current, ...next].slice(0, limit)); });
  };
  const received = useRef(false);
  useEffect(() => { if (given?.length && !received.current) { received.current = true; void receive(given); } });
  /** Lo que ya venía elegido no pasó por la cámara: al descartarlo se regresa a donde estaba. */
  const back = (clear: () => void) => { if (given?.length) onClose(); else clear(); };
  const recent = async (item: ShelfItem) => { let items: Picked[] = []; await work(async () => { items = [await takeItem(item)]; }); await receive(items); };
  if (clip) return <FilmEditor {...target} clip={clip} onBack={() => back(() => setClip(null))} onSend={onSend} />;
  if (shots.length) return <PhotoStudio {...target} shots={shots} adding={opening} onShots={setShots} onBack={() => back(() => setShots([]))} onAdd={() => void pick(true)} onSend={onSend} />;
  if (given?.length) return <div className="chat-studio is-waiting"><div className="chat-studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>{opening ? <IonSpinner /> : error && <p className="chat-note" role="alert">{error}</p>}</div>;
  return <Camera stills={stills} error={error} opening={opening} onPhoto={(photo) => { setError(''); setShots([shotOf(photo)]); }} onVideo={(file, flip, zoom) => void openClip({ url: URL.createObjectURL(file), file, flip, zoom })} onPick={() => void pick()} onRecent={(item) => void recent(item)} onClose={onClose} />;
}

// ---------- Cámara ----------

function Camera({ stills, error, opening, onPhoto, onVideo, onPick, onRecent, onClose }: { stills?: number; error: string; opening: boolean; onPhoto(photo: HTMLCanvasElement): void; onVideo(file: Blob, flip: boolean, zoom: number): void; onPick(): void; onRecent(item: ShelfItem): void; onClose(): void }) {
  const frame = useRef<HTMLDivElement>(null);
  const camera = useLiveCamera({ frame, seconds: STORY_SECONDS, onPhoto, onVideo });
  const { video, state, facing, lens, zoom, zoomTo, recording } = camera;
  const canRecord = camera.canRecord && !stills;
  const [mode, setMode] = useState<'photo' | 'video'>('photo');
  const [light, setLight] = useState(false);
  const [glow, setGlow] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const ratio = () => { const box = frame.current; return box ? box.clientWidth / box.clientHeight : 9 / 16; };
  const snap = async () => {
    // Con la cámara frontal, la pantalla hace de luz.
    if (light && facing === 'user') { setGlow(true); await new Promise((resolve) => { window.setTimeout(resolve, 260); }); }
    await camera.snap(ratio(), light);
    setGlow(false);
  };
  const hold = useShutter({ ...camera, canRecord }, () => void snap());
  const toggle = () => { if (recording) camera.finish(); else camera.record(); };
  useEffect(() => { if (!recording) { setElapsed(0); return undefined; } const from = Date.now(); const timer = window.setInterval(() => setElapsed((Date.now() - from) / 1_000), 250); return () => window.clearInterval(timer); }, [recording]);
  const steps = [lens.min, 1, 2, 5].filter((step, index, all) => step >= lens.min && step <= lens.max && all.indexOf(step) === index);
  const nextZoom = () => zoomTo(steps.find((step) => step > zoom + .05) ?? steps[0]);
  return <div className={`chat-studio is-camera${recording ? ' is-recording' : ''}`}>
    <div className="chat-live" ref={frame}>{state !== 'none' && <LastLook facing={facing} />}<video ref={video} className={`camera-live${facing === 'user' ? ' is-mirrored' : ''}${state === 'live' ? ' is-on' : ''}`} style={lens.own || zoom === 1 ? undefined : { scale: String(zoom) }} muted playsInline autoPlay />
      {(state === 'opening' || opening) && <IonSpinner />}
      {state === 'none' && !opening && <div className="chat-pick"><h2>{stills ? 'Manda una foto' : 'Manda una foto o un video'}</h2><p>{stills ? t`Puedes elegir hasta ${stills} fotos juntas.` : 'Puedes elegir hasta 10 fotos juntas o un video.'}</p><button type="button" className="pill-button is-primary" onClick={onPick}><IonIcon icon={imagesOutline} />Elegir</button></div>}</div>
    {glow && <i className="chat-glow" />}
    <div className="chat-studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button>
      {recording && <span className="chat-clock" role="timer">{clock(elapsed)}</span>}
      {state === 'live' && !recording && (camera.torch || facing === 'user') && <button type="button" className={`media-round${light ? ' is-on' : ''}`} aria-label={light ? 'Apagar flash' : 'Encender flash'} aria-pressed={light} onClick={() => { workoutHaptics.tap(); setLight(!light); }}><IonIcon icon={light ? flash : flashOff} /></button>}</div>
    <footer className="chat-camera-foot">
      {error && <p className="studio-note" role="alert">{error}</p>}
      {!recording && <Recent stills={Boolean(stills)} disabled={opening} onOpen={onRecent} onAll={onPick} />}
      {state !== 'none' && <><div className="chat-shoot">
        <button type="button" className="media-round" aria-label="Abrir la galería" onClick={onPick}><ShelfFace kind={stills ? 'photos' : 'all'} /></button>
        {state === 'live' && steps.length > 1 ? <button type="button" className="media-round chat-zoom" aria-label="Acercamiento" onClick={nextZoom}>{`${Math.round(zoom * 10) / 10}×`}</button> : <span />}
        {mode === 'photo' ? <button type="button" className="camera-shutter" disabled={state !== 'live' || opening} style={{ '--limit': `${STORY_SECONDS}s` } as CSSProperties} aria-label={stills ? 'Tomar foto' : t`Tomar foto. Mantén presionado para grabar hasta ${STORY_SECONDS} segundos`} {...hold}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>
          : <button type="button" className={`camera-shutter is-film${recording ? ' is-on' : ''}`} disabled={!canRecord || opening} style={{ '--limit': `${STORY_SECONDS}s` } as CSSProperties} aria-label={recording ? 'Terminar video' : 'Grabar video'} onClick={toggle}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>}
        <span />
        <button type="button" className="media-round" aria-label="Cambiar de cámara" onClick={camera.turn}><IonIcon icon={cameraReverseOutline} /></button></div>
      {!stills && <div className="chat-modes" role="tablist" aria-label="Qué grabar">{([['video', 'Video'], ['photo', 'Foto']] as const).map(([id, name]) => <button type="button" role="tab" key={id} aria-selected={mode === id} disabled={id === 'video' && state === 'live' && !canRecord} onClick={() => { workoutHaptics.tap(); setMode(id); }}>{name}</button>)}</div>}</>}
    </footer></div>;
}

/** Tira con lo último que se guardó en el teléfono. El permiso se pide sólo si la persona lo toca. */
function Recent({ stills, disabled, onOpen, onAll }: { stills: boolean; disabled: boolean; onOpen(item: ShelfItem): void; onAll(): void }) {
  const { access, items, ask } = useLatest(30, stills ? 'photos' : 'all');
  if (access === 'ask') return <button type="button" className="chat-recent-ask" onClick={ask}><IonIcon icon={imagesOutline} />Ver mis fotos recientes aquí</button>;
  if (!items.length) return null;
  return <div className="chat-recent" role="group" aria-label="Lo más reciente">{items.map((item) => <button type="button" key={item.id} disabled={disabled} aria-label={item.video ? 'Video reciente' : 'Foto reciente'} onClick={() => { workoutHaptics.tap(); onOpen(item); }}><Thumb id={item.id} />{item.video && <small>{clock(item.seconds)}</small>}</button>)}
    <button type="button" className="is-more" aria-label="Abrir la galería" onClick={onAll}><IonIcon icon={imagesOutline} /></button></div>;
}

// ---------- Antes de mandar ----------

/** Texto, foto de una vez, para quién y enviar. Queda sobre el teclado. */
function SendBar({ name, body, once, busy, onBody, onOnce, onAdd, onFocus, onSend }: { name: string; body: string; once?: boolean; busy: boolean; onBody(body: string): void; onOnce?(): void; onAdd?(): void; onFocus(on: boolean): void; onSend(): void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const element = field.current; if (element) { element.style.height = 'auto'; if (element.scrollHeight) element.style.height = `${element.scrollHeight}px`; } }, [body]);
  return <form className="chat-send-bar" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
    <div className="chat-caption">{onAdd && <button type="button" aria-label="Agregar más fotos" onClick={onAdd}><IonIcon icon={addOutline} /></button>}
      <textarea ref={field} rows={1} maxLength={1_000} value={body} aria-label="Comentario" placeholder="Añadir un comentario" onFocus={() => onFocus(true)} onBlur={() => onFocus(false)} onChange={(event) => onBody(event.target.value)} />
      {onOnce && <button type="button" className={`chat-one${once ? ' is-on' : ''}`} aria-label="Ver una vez" aria-pressed={once} onPointerDown={(event) => event.preventDefault()} onClick={onOnce}><span>1</span></button>}</div>
    <div className="chat-send-row">{name ? <span className="chat-to" translate="no">{name}</span> : <span />}<button type="submit" className="chat-go" aria-label="Enviar" disabled={busy} onPointerDown={(event) => event.preventDefault()}>{busy ? <IonSpinner /> : <IonIcon icon={send} />}</button></div></form>;
}

/** Lo que se ve no se encoge al escribir: el teclado pasa por encima. */
function useSpace(typing: boolean) {
  const holder = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<Size>({ width: 0, height: 0 });
  const still = useRef(typing);
  still.current = typing;
  useLayoutEffect(() => {
    const element = holder.current?.parentElement;
    if (!element) return undefined;
    const measure = () => { if (!still.current && element.clientHeight) setSpace({ width: element.clientWidth, height: element.clientHeight }); };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [typing]);
  return { holder, space };
}

function PhotoStudio({ name, canOnce, caption, stills = CHAT_PHOTOS, shots, adding, onShots, onBack, onAdd, onSend }: Target & { onBack(): void; shots: Shot[]; adding: boolean; onShots(change: (shots: Shot[]) => Shot[]): void; onAdd(): void; onSend(media: ChatMedia): void }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<'move' | 'text' | 'draw'>('move');
  const [body, setBody] = useState(caption);
  const [once, setOnce] = useState(false);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<Layer | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [overTrash, setOverTrash] = useState(false);
  const [crop, setCrop] = useState<EditorStart | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { holder, space } = useSpace(typing || mode === 'text');
  const at = Math.min(index, shots.length - 1);
  const shot = shots[at];
  const ratio = shot.source.width / shot.source.height;
  const size = fitFrame(ratio, space);
  const unit = size.width / WIDTH;
  const single = canOnce && shots.length === 1;
  const change = (next: (shot: Shot) => Partial<Shot>) => onShots((current) => current.map((item) => item.key === shot.key ? { ...item, ...next(item) } : item));
  const say = (text: string) => { setNote(text); };
  useEffect(() => { if (!note) return undefined; const timer = window.setTimeout(() => setNote(''), 2_400); return () => window.clearTimeout(timer); }, [note]);
  const add = (layer: LayerKind) => { nextKey += 1; const id = nextKey; change(({ layers }) => ({ layers: [...layers, { ...HOME, y: Math.min(.85, .5 + layers.length * .1), ...layer, id } as Layer] })); workoutHaptics.tap(); };

  const grabbed = useRef<{ id: number | null; x: number; y: number; rotation: number; trash: boolean }>({ id: null, x: 0, y: 0, rotation: 0, trash: false });
  useGesture(stage, {
    onStart: (event, fingers) => {
      if (fingers > 1) return;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      let id: number | null = null;
      for (const node of [...stage.current?.querySelectorAll<HTMLElement>('[data-layer]') ?? []].reverse()) {
        const box = node.getBoundingClientRect();
        const pad = Math.max(10, (56 - Math.min(box.width, box.height)) / 2);
        if (event.clientX > box.left - pad && event.clientX < box.right + pad && event.clientY > box.top - pad && event.clientY < box.bottom + pad) { id = Number(node.dataset.layer); break; }
      }
      const target = shot.layers.find((layer) => layer.id === id) ?? HOME;
      grabbed.current = { id, x: target.x, y: target.y, rotation: target.rotation, trash: false };
    },
    onMove: ({ dx, dy, scale, rotation, x, y }) => {
      const held = grabbed.current;
      if (held.id === null) return;
      held.x += dx / size.width;
      held.y += dy / size.height;
      held.rotation += rotation;
      const straight = Math.abs(held.rotation - Math.round(held.rotation / 90) * 90) < 4 ? Math.round(held.rotation / 90) * 90 : held.rotation;
      const box = stage.current?.getBoundingClientRect();
      const trash = Boolean(box && Math.abs(x - box.left - box.width / 2) < 52 && y > box.bottom - 96);
      if (trash !== held.trash) workoutHaptics.tap();
      held.trash = trash;
      setOverTrash(trash);
      setDragging(held.id);
      change(({ layers }) => ({ layers: layers.map((layer) => layer.id === held.id ? { ...layer, x: held.x, y: held.y, rotation: straight, scale: Math.min(5, Math.max(.25, layer.scale * scale)) } as Layer : layer) }));
    },
    onEnd: ({ moved, held: time }) => {
      const { id, trash } = grabbed.current;
      setDragging(null);
      setOverTrash(false);
      if (id === null) return;
      if (trash && moved > 8) { workoutHaptics.set(); change(({ layers }) => ({ layers: layers.filter((layer) => layer.id !== id) })); return; }
      if (moved > 8 || time > 350) return;
      const layer = shot.layers.find((item) => item.id === id);
      if (layer?.kind === 'text') { setEditing(layer); setMode('text'); } else if (layer && 'look' in layer) { workoutHaptics.tap(); change(({ layers }) => ({ layers: layers.map((item) => item.id === id && 'look' in item ? { ...item, look: item.look + 1 } : item) })); }
    },
  }, mode === 'move' && size.width > 0);

  const saveText = (style: TextStyle) => {
    setMode('move');
    setEditing(null);
    if (editing) change(({ layers }) => ({ layers: style.text.trim() ? layers.map((layer) => layer.id === editing.id && layer.kind === 'text' ? { ...layer, style } : layer) : layers.filter((layer) => layer.id !== editing.id) }));
    else if (style.text.trim()) add({ kind: 'text', style });
  };
  const keep = async () => { try { say(await savePhoto(painted(shot))); workoutHaptics.done(); } catch (reason) { say(errorOf(reason)); } };
  const drop = () => { workoutHaptics.tap(); setIndex(Math.max(0, at - 1)); onShots((current) => current.filter(({ key }) => key !== shot.key)); };
  const deliver = async () => {
    if (busy) return;
    setBusy(true);
    // Un cuadro para que se vea que ya va, antes de preparar las fotos.
    await new Promise((resolve) => { window.setTimeout(resolve, 20); });
    try { workoutHaptics.done(); onSend({ photos: shots.map(painted), body: body.trim(), once: once && single }); } catch (reason) { say(errorOf(reason)); setBusy(false); }
  };
  const tools = mode === 'move' && dragging === null;
  return <div className="chat-studio">
    <div className={`chat-canvas${typing ? ' is-typing' : ''}`} ref={holder} style={{ height: space.height || undefined }}><div ref={stage} className="stage" style={{ width: size.width, height: size.height }}>
      <Still photo={shot.small} />
      <Drawing key={shot.key} height={Math.round(WIDTH / ratio)} strokes={shot.strokes} active={mode === 'draw'} stage={stage} onStroke={(stroke) => change(({ strokes }) => ({ strokes: [...strokes, stroke] }))} onUndo={() => change(({ strokes }) => ({ strokes: strokes.slice(0, -1) }))} onDone={() => setMode('move')} />
      {shot.layers.map((layer) => layer.id === editing?.id ? null : <div key={layer.id} data-layer={layer.id} className={`stage-layer${dragging === layer.id && overTrash ? ' is-leaving' : ''}`} style={placed(layer)}><PaintedLayer layer={layer} unit={unit} busy={dragging === layer.id} /></div>)}
      {dragging !== null && <span className={`stage-trash${overTrash ? ' is-over' : ''}`}><IonIcon icon={trashOutline} /></span>}</div></div>
    {tools && <div className="chat-studio-top"><button type="button" className="media-round" aria-label="Descartar y volver" onClick={onBack}><IonIcon icon={closeOutline} /></button><span>
      <button type="button" className="media-round" aria-label="Guardar imagen" onClick={() => void keep()}><IonIcon icon={downloadOutline} /></button>
      <button type="button" className="media-round" aria-label="Recortar y ajustar" onClick={() => setCrop({ sources: [shot.strokes.length || shot.layers.length ? painted(shot) : shot.source.toDataURL('image/jpeg', .94)] })}><IonIcon icon={cropOutline} /></button>
      <button type="button" className="media-round" aria-label="Poner la hora" onClick={() => add({ kind: 'time', look: 0, at: Date.now() })}><IonIcon icon={timeOutline} /></button>
      <button type="button" className="media-round is-letters" aria-label="Texto" onClick={() => { setEditing(null); setMode('text'); }}>Aa</button>
      <button type="button" className="media-round" aria-label="Dibujar" onClick={() => setMode('draw')}><IonIcon icon={createOutline} /></button></span></div>}
    {note && <p className="chat-note" role="status">{note}</p>}
    {tools && <footer className="chat-studio-foot">
      {(shots.length > 1 || adding) && <div className="chat-shots" role="tablist" aria-label="Fotos">{shots.map((item, position) => <button type="button" role="tab" key={item.key} aria-selected={position === at} aria-label={position === at ? 'Quitar esta foto' : t`Foto ${position + 1} de ${shots.length}`} onClick={() => position === at ? drop() : setIndex(position)}><Still photo={item.small} side={104} />{position === at && <IonIcon icon={trashOutline} />}</button>)}{adding && <IonSpinner />}</div>}
      <SendBar name={name} body={body} once={once} busy={busy || adding} onBody={setBody} onFocus={setTyping} onAdd={shots.length < stills ? () => { setOnce(false); onAdd(); } : undefined} onSend={() => void deliver()}
        onOnce={single ? () => { workoutHaptics.tap(); setOnce(!once); say(once ? 'Se quedará en el chat.' : 'Se podrá abrir una sola vez.'); } : undefined} /></footer>}
    {mode === 'text' && <TextEditor label="Texto sobre la foto" initial={editing?.kind === 'text' ? editing.style : NEW_TEXT} unit={unit} onDone={saveText} />}
    <PhotoEditor start={crop} mode="free" action="Listo" onClose={() => setCrop(null)} onDone={async ({ photos }) => { const next = await readPhoto(photos[0]); change(() => ({ source: next, small: shrink(next, next.width, next.height, 1_400), strokes: [], layers: [] })); setCrop(null); }} />
  </div>;
}

function Still({ photo, side }: { photo: HTMLCanvasElement; side?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const width = side ?? photo.width;
  const height = side ?? photo.height;
  useLayoutEffect(() => {
    const scale = Math.max(width / photo.width, height / photo.height);
    canvas.current?.getContext('2d')?.drawImage(photo, (width - photo.width * scale) / 2, (height - photo.height * scale) / 2, photo.width * scale, photo.height * scale);
  }, [photo, width, height]);
  return <canvas ref={canvas} className="chat-still" width={width} height={height} />;
}

function FilmEditor({ name, caption, canOnce, clip, onBack, onSend }: Target & { canOnce: boolean; clip: VideoClip; onBack(): void; onSend(media: ChatMedia): void }) {
  const [body, setBody] = useState(caption);
  const [cut, setCut] = useState({ start: 0, length: Math.min(POST_VIDEO_SECONDS, clip.duration) });
  const [muted, setMuted] = useState(false);
  const [once, setOnce] = useState(false);
  const [note, setNote] = useState('');
  const [trimming, setTrimming] = useState(clip.duration > POST_VIDEO_SECONDS);
  const [thumbs, setThumbs] = useState<HTMLCanvasElement[]>([]);
  const [typing, setTyping] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const player = useRef<HTMLVideoElement>(null);
  const { holder, space } = useSpace(typing);
  useEffect(() => { let live = true; void grabFrames(clip.url, Array.from({ length: 9 }, (_, index) => clip.duration * (index + .5) / 9), 220).then((next) => { if (live) setThumbs(next); }, () => undefined); return () => { live = false; }; }, [clip]);
  useEffect(() => {
    const element = player.current;
    if (!element) return undefined;
    element.muted = muted;
    if (!playing || busy) { element.pause(); return undefined; }
    void element.play().catch(() => { element.muted = true; void element.play().catch(() => undefined); });
    const loop = window.setInterval(() => { if (element.currentTime >= cut.start + cut.length - .04 || element.currentTime < cut.start - .3 || element.ended) { element.currentTime = cut.start; void element.play().catch(() => undefined); } }, 60);
    return () => window.clearInterval(loop);
  }, [muted, cut, playing, busy]);
  const deliver = async () => {
    if (busy) return;
    setBusy(true);
    try { const [cover] = await grabFrames(clip.url, [cut.start + .05], 900); workoutHaptics.done(); onSend({ photos: [], film: { clip, ...cut, muted, cover: cover.toDataURL('image/jpeg', .82) }, body: body.trim(), once: once && canOnce }); } catch (reason) { setError(errorOf(reason)); setBusy(false); }
  };
  useEffect(() => { if (!note) return undefined; const timer = window.setTimeout(() => setNote(''), 2_200); return () => window.clearTimeout(timer); }, [note]);
  const size = fitFrame(clip.width / clip.height, space);
  return <div className="chat-studio">
    <div className={`chat-canvas${typing ? ' is-typing' : ''}`} ref={holder} style={{ height: space.height || undefined }}><button type="button" className="chat-film" style={{ width: size.width, height: size.height }} aria-label={playing ? 'Pausar' : 'Reproducir'} onClick={() => setPlaying(!playing)}><video ref={player} src={clip.url} playsInline style={clip.flip ? { transform: 'scaleX(-1)' } : undefined} />{!playing && <IonIcon icon={playSharp} />}</button></div>
    <div className="chat-studio-top"><button type="button" className="media-round" aria-label="Descartar y volver" onClick={onBack}><IonIcon icon={closeOutline} /></button><span>
      <button type="button" className={`media-round${trimming ? ' is-on' : ''}`} aria-label="Recortar video" aria-pressed={trimming} onClick={() => setTrimming(!trimming)}><IonIcon icon={cutOutline} /></button>
      <button type="button" className="media-round" aria-label={muted ? 'Activar sonido' : 'Quitar sonido'} aria-pressed={muted} onClick={() => { workoutHaptics.tap(); setMuted(!muted); }}><IonIcon icon={muted ? volumeMuteOutline : volumeHighOutline} /></button></span></div>
    {error ? <p className="chat-note" role="alert">{error}</p> : note && <p className="chat-note" role="status">{note}</p>}
    <footer className="chat-studio-foot">{trimming && !typing && <Trim duration={clip.duration} thumbs={thumbs} value={cut} onChange={setCut} onSeek={(time) => { if (player.current) player.current.currentTime = time; }} />}
      {!trimming && !typing && <p className="chat-film-info"><IonIcon icon={videocamOutline} />{clock(cut.length)}</p>}
      <SendBar name={name} body={body} once={once} busy={busy} onBody={setBody} onFocus={setTyping} onOnce={canOnce ? () => { workoutHaptics.tap(); setOnce(!once); setNote(once ? 'Se quedará en el chat.' : 'Se podrá abrir una sola vez.'); } : undefined} onSend={() => void deliver()} /></footer></div>;
}
