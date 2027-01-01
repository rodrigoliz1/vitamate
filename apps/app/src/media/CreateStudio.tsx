import { errorText } from '../services/errorText';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Capacitor } from '@capacitor/core';
import { IonIcon, IonSpinner } from '@ionic/react';
import { albumsOutline, cameraOutline, cameraReverseOutline, closeOutline, colorPaletteOutline, flash, flashOff, gridOutline, imagesOutline, radioOutline, refreshOutline, resizeOutline, sparklesOutline, swapHorizontalOutline, textOutline, trashOutline, videocamOutline } from 'ionicons/icons';
import { POST_VIDEO_SECONDS, REEL_SECONDS, STORY_SECONDS, t, type PostMusic, type SocialPost, type StoryGroup } from '@vitamate/domain';
import { setNativeTheme } from '../services/nativePlatform';
import { readClip, type VideoClip } from '../services/video';
import { workoutHaptics } from '../services/workoutActivity';
import type { CardChoice } from '../social/PostCard';
import { cellBox, fitCells, FORMATS, GAPS, LAYOUTS, renderCollage, TONES, type Box, type CollagePhoto } from './collage';
import { clampView, coverScale, fitFrame, START, zoomAt, type Size } from './geometry';
import { useGesture } from './gesture';
import { DraftsSheet, useDrafts } from './Drafts';
import type { Draft, PostDraft } from './draftStore';
import { ShelfFace } from './Gallery';
import { pickMedia, readPhoto, shrink, type Picked } from './pick';
import { StageFrame, useStage } from './Stage';
import { StoryStudio, type StoryStart } from './StoryStudio';
import { LastLook } from './LastLook';
import { useLiveCamera, useShutter } from './useLiveCamera';

export type CreateMode = 'post' | 'story' | 'collage' | 'reel' | 'live' | 'moment';
/** Lo que pasa de la cámara al redactor de publicaciones o reels. */
export interface ComposeStart { reel: boolean; sources?: string[]; clip?: VideoClip; draft?: { id: string; data: PostDraft } }

const MODES: Array<{ id: CreateMode; name: string }> = [{ id: 'post', name: 'Publicación' }, { id: 'story', name: 'Historia' }, { id: 'collage', name: 'Collage' }, { id: 'reel', name: 'Reel' }, { id: 'live', name: 'En vivo' }, { id: 'moment', name: 'Momento' }];
const SECONDS: Record<CreateMode, number> = { post: POST_VIDEO_SECONDS, story: STORY_SECONDS, reel: REEL_SECONDS, collage: 0, live: 0, moment: 0 };
const INTRO: Record<CreateMode, { title: string; text: string }> = {
  post: { title: 'Nueva publicación', text: 'Hasta 4 fotos o un video.' }, story: { title: 'Tu historia', text: 'Se ve 24 horas y luego queda en tu archivo.' }, collage: { title: 'Collage', text: 'De 2 a 6 fotos en una sola imagen.' },
  reel: { title: 'Nuevo reel', text: 'Un video de hasta 3 minutos. Se ve mejor en vertical.' }, live: { title: 'En vivo', text: 'Transmite ahora a quienes te siguen.' }, moment: { title: 'Tu momento de hoy', text: 'Una foto con las dos cámaras, una vez al día.' },
};
const POST_RATIO = .8;
const errorOf = (reason: unknown) => errorText(reason, 'No se pudo. Inténtalo de nuevo.');
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const full = (size: Size): Box => ({ left: 0, top: 0, ...size });
const centered = (ratio: number, size: Size): Box => { const box = fitFrame(ratio, size); return { left: (size.width - box.width) / 2, top: (size.height - box.height) / 2, ...box }; };
const place = ({ left, top, width, height }: Box): CSSProperties => ({ left, top, width, height });
let nextKey = 0;

interface Props { owner: string; mode?: CreateMode; choices: CardChoice[]; music?: PostMusic | null; /** Algo ya elegido para la historia, como lo que se comparte desde Fotos. */ given?: Picked; /** Publicación que se lleva a la historia. */ post?: SocialPost | null; /** Historia de alguien más que se comparte en la tuya. */ shared?: StoryGroup | null; onStory(): void; onKept(): void; onCompose(start: ComposeStart): void; onLive(): void; onMoment(): void; onClose(): void }

/** Una sola cámara para todo lo que se comparte: se desliza entre publicación, historia, collage, reel y en vivo. */
export function CreateStudio({ owner, mode: first = 'story', choices, music, given, post, shared, onStory, onKept, onCompose, onLive, onMoment, onClose }: Props) {
  const [mode, setMode] = useState<CreateMode>(first);
  const [story, setStory] = useState<StoryStart | null>(() => shared?.stories[0] ? { kind: 'story', story: shared.stories[0], person: shared.person } : post ? { kind: 'post', post } : given?.kind === 'video' ? { kind: 'video', source: given } : null);
  const [error, setError] = useState('');
  const collage = useCollage();
  const [reading, setReading] = useState(given?.kind === 'photo');
  useEffect(() => { if (given?.kind !== 'photo') return; void readPhoto(given.url).then((photo) => setStory({ kind: 'photo', photo }), (reason) => setError(errorOf(reason))).finally(() => setReading(false)); }, [given]);
  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  if (story) return <StoryStudio owner={owner} start={story} choices={choices} music={music} onDone={onStory} onKept={onKept} onBack={(failed) => { if (post || shared) { onClose(); return; } setError(failed ?? ''); setStory(null); }} />;
  if (reading) return <div className="studio is-camera chat-studio is-waiting"><IonSpinner /></div>;
  return <Camera owner={owner} mode={mode} collage={collage} error={error} onError={setError} onMode={(next) => { workoutHaptics.tap(); setError(''); setMode(next); }} onStory={setStory} onCompose={onCompose} onLive={onLive} onMoment={onMoment} onClose={onClose} />;
}

// ---------- Collage ----------

function useCollage() {
  const [layout, setLayout] = useState(LAYOUTS[5]);
  const [photos, setPhotos] = useState<Array<CollagePhoto | null>>(() => layout.cells.map(() => null));
  const [format, setFormat] = useState(0);
  const [gap, setGap] = useState(1);
  const [tone, setTone] = useState(0);
  /** Foto elegida para cambiarla o moverla. */
  const [chosen, setChosen] = useState<number | null>(null);
  const [swapping, setSwapping] = useState(false);
  const next = photos.indexOf(null);
  const put = (canvases: HTMLCanvasElement[], at: number | null = null) => {
    const fresh = canvases.map((canvas): CollagePhoto => ({ key: nextKey += 1, full: canvas, small: shrink(canvas, canvas.width, canvas.height, 900), view: START }));
    setPhotos((current) => {
      if (at !== null) return current.map((photo, index) => index === at ? fresh[0] ?? photo : photo);
      const free = current.flatMap((photo, index) => photo ? [] : [index]);
      return current.map((photo, index) => photo ?? fresh[free.indexOf(index)] ?? null);
    });
    setChosen(null);
  };
  const patch = (index: number, change: (photo: CollagePhoto) => CollagePhoto) => setPhotos((current) => current.map((photo, position) => position === index && photo ? change(photo) : photo));
  const swap = (a: number, b: number) => setPhotos((current) => current.map((photo, index) => index === a ? current[b] : index === b ? current[a] : photo));
  return {
    layout, photos, format: FORMATS[format], gap: GAPS[gap], tone: TONES[tone], chosen, swapping, next, put, patch, swap, setChosen, setSwapping, count: photos.filter(Boolean).length,
    choose: (id: string) => { const found = LAYOUTS.find((item) => item.id === id)!; setLayout(found); setPhotos((current) => fitCells(current, found.cells.length)); setChosen(null); },
    remove: (index: number) => { setPhotos((current) => current.map((photo, position) => position === index ? null : photo)); setChosen(null); },
    turnFormat: () => setFormat((format + 1) % FORMATS.length), turnGap: () => setGap((gap + 1) % GAPS.length), turnTone: () => setTone((tone + 1) % TONES.length),
    clear: () => { setPhotos(layout.cells.map(() => null)); setChosen(null); },
    render: () => renderCollage(layout, photos, FORMATS[format].ratio, GAPS[gap], TONES[tone]),
  };
}
type Collage = ReturnType<typeof useCollage>;

function CellPhoto({ photo, box }: { photo: CollagePhoto; box: Box }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { small } = photo;
  useLayoutEffect(() => { canvas.current?.getContext('2d')?.drawImage(small, 0, 0); }, [small]);
  const scale = coverScale(small, box, 0) * photo.view.zoom;
  return <canvas ref={canvas} width={small.width} height={small.height} style={{ transform: `translate(-50%, -50%) translate(${photo.view.x * box.width}px, ${photo.view.y * box.width}px) scale(${scale})` }} />;
}

function CollageStage({ collage, area, live, onPick }: { collage: Collage; area: Box; /** Lugar donde se ve la cámara. */ live: number; onPick(index: number): void }) {
  const holder = useRef<HTMLDivElement>(null);
  const held = useRef<{ index: number; x: number; y: number; zoom: number } | null>(null);
  const { layout, photos, gap, tone, chosen, swapping } = collage;
  const boxes = layout.cells.map((cell) => cellBox(cell, area, gap));
  const at = (x: number, y: number) => {
    const frame = holder.current?.getBoundingClientRect();
    return frame ? boxes.findIndex((box) => x >= frame.left + box.left && x <= frame.left + box.left + box.width && y >= frame.top + box.top && y <= frame.top + box.top + box.height) : -1;
  };
  const move = (index: number, dx: number, dy: number, scale: number, x: number, y: number) => {
    const frame = holder.current?.getBoundingClientRect();
    if (!frame) return;
    const box = boxes[index];
    const point = { x: x - frame.left - box.left - box.width / 2, y: y - frame.top - box.top - box.height / 2 };
    collage.patch(index, (photo) => { const view = zoomAt(photo.view, scale, point, box.width); return { ...photo, view: clampView({ ...view, x: view.x + dx / box.width, y: view.y + dy / box.width }, photo.small, box, 0) }; });
  };
  useGesture(holder, {
    onStart: (event, fingers) => { if (fingers === 1) { const index = at(event.clientX, event.clientY); held.current = index < 0 ? null : { index, x: 0, y: 0, zoom: 1 }; } },
    onMove: ({ dx, dy, scale, x, y }) => { const target = held.current; if (target && photos[target.index]) move(target.index, dx, dy, scale, x, y); },
    onEnd: ({ moved }) => {
      const index = held.current?.index ?? -1;
      if (moved > 8 || index < 0) return;
      workoutHaptics.tap();
      if (swapping && chosen !== null) { collage.swap(chosen, index); collage.setSwapping(false); collage.setChosen(null); return; }
      if (!photos[index]) { if (index !== live) onPick(index); return; }
      collage.setChosen(chosen === index ? null : index);
    },
    onWheel: (factor, x, y) => { const index = at(x, y); if (photos[index]) move(index, 0, 0, factor, x, y); },
  });
  return <div ref={holder} className={`collage${swapping ? ' is-swapping' : ''}`} role="group" aria-label="Collage" style={{ ...place(area), background: tone }}>
    {boxes.map((box, index) => { const photo = photos[index]; return <div key={index} role="button" tabIndex={0} aria-label={photo ? t`Foto ${index + 1} de ${boxes.length}` : t`Lugar ${index + 1} de ${boxes.length}, vacío`} className={`collage-cell${chosen === index ? ' is-chosen' : ''}${photo ? '' : ' is-empty'}`} style={{ ...place(box), borderRadius: gap ? area.width * .014 : 0 }}
      onKeyDown={(event) => { if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); if (photo) collage.setChosen(chosen === index ? null : index); else onPick(index); }}>{photo ? <CellPhoto photo={photo} box={box} /> : index !== live && <span translate="no">{index + 1}</span>}</div>; })}
  </div>;
}

const LayoutIcon = ({ id }: { id: string }) => <svg viewBox="0 0 24 24" aria-hidden="true">{LAYOUTS.find((item) => item.id === id)!.cells.map(({ x, y, w, h }, index) => <rect key={index} x={x * 22 + 1.6} y={y * 22 + 1.6} width={w * 22 - 1.2} height={h * 22 - 1.2} rx="1.6" />)}</svg>;

// ---------- Cámara ----------

function Camera({ owner, mode, collage, error, onError, onMode, onStory, onCompose, onLive, onMoment, onClose }: { owner: string; mode: CreateMode; collage: Collage; error: string; onError(text: string): void; onMode(mode: CreateMode): void; onStory(start: StoryStart): void; onCompose(start: ComposeStart): void; onLive(): void; onMoment(): void; onClose(): void }) {
  const holder = useRef<HTMLDivElement>(null);
  const size = useStage(holder);
  const frame = useRef<HTMLDivElement>(null);
  const { drafts, refresh } = useDrafts(owner);
  const [listing, setListing] = useState(false);
  const [layouts, setLayouts] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [light, setLight] = useState(false);
  const [glow, setGlow] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const step = (by: 1 | -1) => { const next = MODES[MODES.findIndex(({ id }) => id === mode) + by]; if (next) onMode(next.id); };
  const work = async (action: () => Promise<void>) => { if (busy) return; setBusy(true); onError(''); try { await action(); } catch (reason) { onError(errorOf(reason)); } finally { setBusy(false); } };
  const openClip = (source: Pick<VideoClip, 'url' | 'path' | 'file' | 'flip' | 'zoom'>) => { if (mode === 'story') onStory({ kind: 'video', source }); else void work(async () => onCompose({ reel: mode === 'reel', clip: await readClip(source) })); };
  const camera = useLiveCamera({
    frame, seconds: SECONDS[mode], pinch: mode !== 'collage', onSwipe: step,
    onPhoto: (photo) => { if (mode === 'collage') collage.put([photo]); else if (mode === 'post') onCompose({ reel: false, sources: [photo.toDataURL('image/jpeg', .94)] }); else onStory({ kind: 'photo', photo }); },
    onVideo: (file, flip, zoom) => openClip({ url: URL.createObjectURL(file), file, flip, zoom }),
  });
  const { video, state, facing, silent, recording, lens, zoom, zoomTo, canRecord } = camera;
  const collaging = mode === 'collage';
  const area = collaging ? centered(collage.format.ratio, size) : full(size);
  const cell = collage.layout.cells[collage.next];
  const inside = collaging ? cell ? cellBox(cell, area, collage.gap) : null : mode === 'post' ? centered(POST_RATIO, size) : full(size);
  const view = inside && collaging ? { ...inside, left: inside.left + area.left, top: inside.top + area.top } : inside;
  const ratio = view ? view.width / view.height : 9 / 16;
  const seeing = state === 'live' && Boolean(view);
  const snap = async () => {
    if (!seeing || busy) return;
    // Con la cámara frontal, la pantalla hace de luz.
    if (light && facing === 'user') { setGlow(true); await new Promise((resolve) => { window.setTimeout(resolve, 260); }); }
    await camera.snap(ratio, light);
    setGlow(false);
  };
  const hold = useShutter(camera, () => void snap(), ratio);
  useEffect(() => { if (!recording) { setElapsed(0); return undefined; } const from = Date.now(); const timer = window.setInterval(() => setElapsed((Date.now() - from) / 1_000), 250); return () => window.clearInterval(timer); }, [recording]);

  const pick = (at: number | null = null) => void work(async () => {
    const limit = mode === 'collage' ? at !== null ? 1 : Math.max(1, collage.photos.length - collage.count) : mode === 'post' ? 4 : 1;
    const items = await pickMedia({ source: 'photos', videos: mode === 'reel' ? 'only' : mode !== 'collage', limit });
    if (!items.length) return;
    const photos = items.filter(({ kind }) => kind === 'photo');
    if (mode === 'collage') { collage.put(await Promise.all(photos.map(({ url }) => readPhoto(url, 1_600))), at); return; }
    // Un video va solo; si se eligieron fotos y videos juntos se quedan las fotos.
    if (!photos.length) { if (mode === 'story') onStory({ kind: 'video', source: items[0] }); else onCompose({ reel: mode === 'reel', clip: await readClip(items[0]) }); return; }
    if (mode === 'post') onCompose({ reel: false, sources: photos.map(({ url }) => url) }); else onStory({ kind: 'photo', photo: await readPhoto(photos[0].url) });
  });
  /** La cámara del sistema, cuando no hay una en vivo. */
  const system = (source: 'camera' | 'video') => void work(async () => {
    const [item] = await pickMedia({ source });
    if (!item) return;
    if (source === 'video') { if (mode === 'story') onStory({ kind: 'video', source: item }); else onCompose({ reel: mode === 'reel', clip: await readClip(item) }); return; }
    if (mode === 'collage') collage.put([await readPhoto(item.url, 1_600)]); else if (mode === 'post') onCompose({ reel: false, sources: [item.url] }); else onStory({ kind: 'photo', photo: await readPhoto(item.url) });
  });
  const finish = () => { if (!collage.count) return; workoutHaptics.done(); const canvas = collage.render(); if (collage.format.id === 'story') onStory({ kind: 'photo', photo: canvas }); else onCompose({ reel: false, sources: [canvas.toDataURL('image/jpeg', .94)] }); };
  const openDraft = (draft: Draft) => { setListing(false); window.setTimeout(() => { if (draft.kind === 'story') onStory({ kind: 'draft', id: draft.id, data: draft.data }); else onCompose({ reel: draft.kind === 'reel', draft }); }, 260); };
  const close = () => { if (collage.count) setLeaving(true); else onClose(); };
  const touch = Capacitor.isNativePlatform() || matchMedia('(pointer: coarse)').matches;
  const door = mode === 'live' || mode === 'moment';
  const ready = collaging && collage.next < 0;
  const steps = [lens.min, 1, 2, 5].filter((value, index, all) => value >= lens.min && value <= lens.max && all.indexOf(value) === index);
  const { chosen } = collage;

  return <div className={`studio is-camera is-create is-${mode}${recording ? ' is-recording' : ''}`} style={{ '--side': `max(0px, (100% - ${size.width}px) / 2)` } as CSSProperties}>
    <div className="studio-stage" ref={holder}><div className="create-stage" style={{ width: size.width, height: size.height }}>
      <StageFrame frameRef={frame} size={size} className="is-dark is-zoomable">{null}</StageFrame>
      {collaging && size.width > 0 && <CollageStage collage={collage} area={area} live={state === 'live' ? collage.next : -1} onPick={pick} />}
      <div className={`create-live${state === 'live' ? ' is-placed' : ''}${view ? '' : ' is-away'}`} style={{ ...place(view ?? full(size)), borderRadius: collaging ? collage.gap ? area.width * .014 : 0 : mode === 'post' ? 0 : 18 }}>{state !== 'none' && <LastLook facing={facing} />}<video ref={video} className={`camera-live${facing === 'user' ? ' is-mirrored' : ''}${state === 'live' ? ' is-on' : ''}`} style={lens.own || zoom === 1 ? undefined : { scale: String(zoom) }} muted playsInline autoPlay /></div>
      {(state === 'opening' || busy) && <IonSpinner />}
      {state === 'none' && !collaging && <div className="camera-start"><h2>{INTRO[mode].title}</h2><p>{INTRO[mode].text}</p>
        {door ? <button type="button" onClick={mode === 'live' ? onLive : onMoment}><IonIcon icon={mode === 'live' ? radioOutline : cameraOutline} />{mode === 'live' ? 'Transmitir en vivo' : 'Abrir momentos'}</button> : <>
          <button type="button" disabled={busy} onClick={() => pick()}><IonIcon icon={mode === 'reel' ? videocamOutline : imagesOutline} />{mode === 'reel' ? 'Elegir un video' : 'Elegir foto o video'}</button>
          {touch && mode !== 'reel' && <button type="button" disabled={busy} onClick={() => system('camera')}><IonIcon icon={cameraOutline} />Tomar foto</button>}
          {touch && <button type="button" disabled={busy} onClick={() => system('video')}><IonIcon icon={videocamOutline} />Grabar video</button>}
          {mode === 'story' && <button type="button" onClick={() => onStory({ kind: 'text' })}><IonIcon icon={textOutline} />Escribir</button>}</>}</div>}
      {door && state !== 'none' && <div className="create-door" key={mode}><h2>{INTRO[mode].title}</h2><p>{INTRO[mode].text}</p></div>}
      {error && <p className="studio-note" role="alert">{error}</p>}
      {seeing && !door && !collaging && steps.length > 1 && <div className="camera-zoom" role="group" aria-label="Acercamiento">{steps.map((value, index) => { const on = zoom >= value && zoom < (steps[index + 1] ?? Infinity); return <button type="button" key={value} aria-pressed={on} aria-label={t`Acercar ${value} veces`} onClick={() => zoomTo(value)}>{`${on ? Math.round(zoom * 10) / 10 : value}${on ? '×' : ''}`}</button>; })}</div>}
      {seeing && !recording && !error && !door && !collaging && <p className="camera-hint" key={mode}>{mode === 'reel' ? 'Toca para grabar y vuelve a tocar para terminar.' : canRecord ? silent ? 'Toca para foto. Mantén para video sin sonido.' : 'Toca para foto. Mantén para video.' : 'Toca para tomar la foto.'}</p>}
    </div></div>
    {glow && <i className="chat-glow" />}

    <div className="studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={close}><IonIcon icon={closeOutline} /></button>
      {recording ? <span className="chat-clock" role="timer">{clock(elapsed)}</span> : seeing && !door && (camera.torch || facing === 'user') && <button type="button" className={`media-round${light ? ' is-on' : ''}`} aria-label={light ? 'Apagar flash' : 'Encender flash'} aria-pressed={light} onClick={() => { workoutHaptics.tap(); setLight(!light); }}><IonIcon icon={light ? flash : flashOff} /></button>}
      {drafts.length > 0 && !recording ? <button type="button" className="create-drafts" onClick={() => setListing(true)}><IonIcon icon={albumsOutline} />Borradores<b>{drafts.length}</b></button> : <span className="create-gap" />}</div>

    {!recording && (mode === 'story' || collaging) && <div className="create-tools" key={mode}>
      {mode === 'story' ? <><button type="button" onClick={() => onStory({ kind: 'text' })}><i><IonIcon icon={textOutline} /></i><span>Crear</span></button><button type="button" onClick={() => onMode('collage')}><i><IonIcon icon={gridOutline} /></i><span>Collage</span></button></>
        : <><button type="button" aria-expanded={layouts} onClick={() => { workoutHaptics.tap(); setLayouts(!layouts); }}><i><LayoutIcon id={collage.layout.id} /></i><span>Diseño</span></button>
          <button type="button" aria-label={t`Formato: ${collage.format.label}`} onClick={() => { workoutHaptics.tap(); collage.turnFormat(); }}><i className="create-ratio" translate="no">{collage.format.label}</i><span>Formato</span></button>
          <button type="button" onClick={() => { workoutHaptics.tap(); collage.turnGap(); }}><i><IonIcon icon={resizeOutline} /></i><span>Espacio</span></button>
          <button type="button" onClick={() => { workoutHaptics.tap(); collage.turnTone(); }}><i style={{ background: collage.tone, color: collage.tone === '#101214' ? 'white' : '#101214' }}><IonIcon icon={colorPaletteOutline} /></i><span>Fondo</span></button></>}</div>}

    <footer className="create-foot">
      {collaging && layouts && <div className="collage-layouts" role="radiogroup" aria-label="Diseño del collage">{LAYOUTS.map(({ id, cells }) => <button type="button" role="radio" key={id} aria-checked={collage.layout.id === id} aria-label={t`${cells.length} fotos`} onClick={() => { workoutHaptics.tap(); collage.choose(id); }}><LayoutIcon id={id} /></button>)}</div>}
      {collaging && chosen !== null && <div className="collage-actions" role="group" aria-label="Foto elegida">{collage.swapping ? <span>Toca la foto con la que se cambia.</span> : <><button type="button" onClick={() => pick(chosen)}><IonIcon icon={imagesOutline} />Cambiar</button><button type="button" onClick={() => { workoutHaptics.tap(); collage.setSwapping(true); }}><IonIcon icon={swapHorizontalOutline} />Mover</button><button type="button" onClick={() => { workoutHaptics.tap(); collage.remove(chosen); }}><IonIcon icon={state === 'live' ? refreshOutline : trashOutline} />{state === 'live' ? 'Repetir' : 'Quitar'}</button></>}</div>}
      {(state !== 'none' || collaging) && <div className="camera-bar">
        <button type="button" className="media-round" aria-label={mode === 'reel' ? 'Elegir un video' : 'Elegir foto o video'} disabled={busy || door || ready} onClick={() => pick()}><ShelfFace key={mode} kind={mode === 'reel' ? 'videos' : collaging ? 'photos' : 'all'} /></button><span />
        {ready || (collaging && state === 'none') ? <button type="button" className="create-next" disabled={!ready && (busy || state === 'opening')} onClick={() => ready ? finish() : pick()}>{ready ? 'Continuar' : 'Elegir fotos'}</button>
          : door ? <button type="button" className={`create-go is-${mode}`} onClick={mode === 'live' ? onLive : onMoment} aria-label={mode === 'live' ? 'Transmitir en vivo' : 'Abrir momentos'}><IonIcon icon={mode === 'live' ? radioOutline : sparklesOutline} /></button>
            : mode === 'reel' ? <button type="button" className={`camera-shutter is-film${recording ? ' is-on' : ''}`} disabled={!canRecord || busy} style={{ '--limit': `${REEL_SECONDS}s` } as CSSProperties} aria-label={recording ? 'Terminar video' : 'Grabar video'} onClick={() => { if (recording) camera.finish(); else camera.record(); }}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>
              : collaging ? <button type="button" className="camera-shutter" disabled={!seeing || busy} aria-label={t`Tomar foto ${collage.count + 1} de ${collage.photos.length}`} onClick={() => void snap()}><i /></button>
                : <button type="button" className="camera-shutter" disabled={!seeing || busy} style={{ '--limit': `${SECONDS[mode]}s` } as CSSProperties} aria-label={t`Tomar foto. Mantén presionado para grabar hasta ${SECONDS[mode]} segundos`} {...hold}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>}
        <span />{state === 'none' ? <span /> : <button type="button" className="media-round" aria-label="Cambiar de cámara" disabled={ready || mode === 'moment'} onClick={camera.turn}><IonIcon icon={cameraReverseOutline} /></button>}</div>}
      <ModeStrip mode={mode} hidden={recording} onMode={onMode} />
    </footer>
    <DraftsSheet open={listing} drafts={drafts} onOpen={openDraft} onChange={refresh} onClose={() => setListing(false)} />
    {leaving && <div className="studio-ask" role="alertdialog" aria-label="¿Descartar el collage?"><div><h2>¿Descartar el collage?</h2><p>Perderás las fotos que acomodaste. Si continúas a la historia puedes guardarla como borrador.</p><button type="button" className="is-danger" onClick={onClose}>Descartar</button><button type="button" onClick={() => setLeaving(false)}>Seguir editando</button></div></div>}
  </div>;
}

/** Los modos se deslizan con el dedo; el del centro es el que está activo. */
function ModeStrip({ mode, hidden, onMode }: { mode: CreateMode; hidden: boolean; onMode(mode: CreateMode): void }) {
  const strip = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [offsets, setOffsets] = useState<number[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const measure = useCallback(() => {
    const items = [...row.current?.children ?? []] as HTMLElement[];
    const width = strip.current?.clientWidth ?? 0;
    setOffsets(items.map((item) => width / 2 - item.offsetLeft - item.offsetWidth / 2));
  }, []);
  useLayoutEffect(() => { measure(); const observer = new ResizeObserver(measure); if (strip.current) observer.observe(strip.current); if (row.current) observer.observe(row.current); return () => observer.disconnect(); }, [measure]);
  const index = MODES.findIndex(({ id }) => id === mode);
  const rest = offsets[index] ?? 0;
  const moved = useRef(0);
  useGesture(strip, {
    onStart: () => { moved.current = 0; },
    onMove: ({ dx }) => { moved.current += dx; setDrag(moved.current); },
    onEnd: ({ moved: far, x, vx, cancelled }) => {
      const at = rest + moved.current + (cancelled ? 0 : vx * .12);
      setDrag(null);
      const box = strip.current?.getBoundingClientRect();
      const items = [...row.current?.children ?? []] as HTMLElement[];
      const found = far < 8 ? items.findIndex((item) => { const { left, right } = item.getBoundingClientRect(); return x >= left && x <= right; }) : offsets.reduce((best, offset, place) => Math.abs(offset - at) < Math.abs(offsets[best] - at) ? place : best, index);
      if (box && found >= 0 && found !== index) onMode(MODES[found].id);
    },
  }, !hidden);
  const step = (by: number) => { const next = MODES[index + by]; if (next) { onMode(next.id); (row.current?.children[index + by] as HTMLElement | undefined)?.focus({ preventScroll: true }); } };
  return <div className={`create-modes${hidden ? ' is-hidden' : ''}`} ref={strip}><div ref={row} role="tablist" aria-label="Qué crear" className={drag === null ? '' : 'is-dragging'} style={{ transform: `translateX(${rest + (drag ?? 0)}px)` }}
    onKeyDown={(event) => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); step(event.key === 'ArrowRight' ? 1 : -1); } }}>
    {MODES.map(({ id, name }) => <button type="button" role="tab" key={id} aria-selected={mode === id} tabIndex={mode === id ? 0 : -1} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onMode(id); } }}>{name}</button>)}</div></div>;
}
