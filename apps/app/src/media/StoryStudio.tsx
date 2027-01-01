import { errorText } from '../services/errorText';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Capacitor } from '@capacitor/core';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { arrowForwardOutline, arrowUndoOutline, at, expandOutline, eyeOffOutline, barChartOutline, brushOutline, calendarOutline, chevronBack, closeOutline, colorFilterOutline, colorPaletteOutline, contrastOutline, createOutline, cutOutline, downloadOutline, flashOutline, happyOutline, helpCircleOutline, people, removeOutline, reorderThreeOutline, ribbonOutline, star, textOutline, timeOutline, trashOutline, volumeHighOutline, volumeMuteOutline, musicalNotesOutline } from 'ionicons/icons';
import { STORY_MUSIC_SECONDS, type PostMusic, STORY_SECONDS, t, type Placement, type SocialAudience, type SocialPerson, type SocialPost, type SocialStory, type StoryMedia, type StorySticker } from '@vitamate/domain';
import { savePhoto, saveVideo } from '../services/gallery';
import { networkApi } from '../services/network';
import { setNativeTheme } from '../services/nativePlatform';
import { grabFrames, readClip, uploadVideo, type VideoClip } from '../services/video';
import { workoutHaptics } from '../services/workoutActivity';
import type { CardChoice } from '../social/PostCard';
import { CloseFriends, useCloseFriends } from '../social/CloseFriends';
import { HiddenChoice, PeoplePicker } from '../social/Tagging';
import { SheetFrame } from '../social/ui';
import { useGesture } from './gesture';
import { cssFilter, FILTERS, paintLook, PLAIN, type FilterId } from './look';
import { readPhoto, shrink } from './pick';
import { dropDraft, keepDraft, openLayers, photoBlob, saveLayer, thumbOf, videoBlob, type SavedMedia, type StoryDraft } from './draftStore';
import { MusicPicker } from './MusicPicker';
import { useCoverFeed, useSound } from './music';
import { placed, StageFrame, StickerView, useStage } from './Stage';
import { COLORS, drawStroke, drawStrokes, edgeColors, FONTS, HEIGHT, inks, interactive, loadCardArt, paintLayer, renderOverlay, renderScene, stampOf, startFrame, storyStampOf, TONES, WIDTH, type Base, type Layer, type LayerKind, type Pen, type PostStamp, type StoryStamp, type Stroke, type TextStyle } from './story';

type Media = { kind: 'photo'; full: HTMLCanvasElement; small: HTMLCanvasElement } | { kind: 'video'; clip: VideoClip } | { kind: 'text' };
type Mode = 'move' | 'text' | 'draw' | 'filter' | 'trim';
const HOME: Placement = { x: .5, y: .5, scale: 1, rotation: 0 };
export const NEW_TEXT: TextStyle = { text: '', font: 'clasica', color: '#ffffff', back: 'none', align: 'center', size: 88 };
const errorOf = (reason: unknown) => errorText(reason, 'No se pudo. Inténtalo de nuevo.');

/** Con qué se abre el editor: lo que se tomó, un texto, una publicación o un borrador. */
export type StoryStart = { kind: 'photo'; photo: HTMLCanvasElement } | { kind: 'video'; source: Pick<VideoClip, 'url' | 'path' | 'file' | 'flip' | 'zoom'> } | { kind: 'text' } | { kind: 'post'; post: SocialPost } | { kind: 'story'; story: SocialStory; person: SocialPerson } | { kind: 'draft'; id: string; data: StoryDraft };
interface Opened { media: Media; stamp: PostStamp | null; shared?: StoryStamp; saved?: Omit<StoryDraft, 'media' | 'layers'> & { id: string; layers: Layer[] } }

async function openStart(start: StoryStart): Promise<Opened> {
  const photo = (full: HTMLCanvasElement): Media => ({ kind: 'photo', full, small: shrink(full, full.width, full.height, 1_200) });
  if (start.kind === 'text') return { media: { kind: 'text' }, stamp: null };
  if (start.kind === 'photo') return { media: photo(start.photo), stamp: null };
  if (start.kind === 'video') return { media: { kind: 'video', clip: await readClip(start.source) }, stamp: null };
  if (start.kind === 'post') return { media: { kind: 'text' }, stamp: await stampOf(start.post) };
  if (start.kind === 'story') return { media: { kind: 'text' }, stamp: null, shared: await storyStampOf(start.story, start.person) };
  const { id, data: { media, layers, ...rest } } = start;
  const [ready] = await Promise.all([openLayers(layers, async (post) => stampOf(await networkApi.post(post)), async (story) => { const group = await networkApi.story(story); return storyStampOf(group.stories[0], group.person); }), ...layers.map((layer) => layer.kind === 'card' ? loadCardArt(layer.card) : null)]);
  const saved = { ...rest, id, layers: ready };
  if (media.kind === 'text') return { media, stamp: null, saved };
  const url = URL.createObjectURL(media.kind === 'photo' ? media.photo : media.file);
  if (media.kind === 'photo') { try { return { media: photo(await readPhoto(url)), stamp: null, saved }; } finally { URL.revokeObjectURL(url); } }
  return { media: { kind: 'video', clip: { ...media.clip, url, file: media.file } }, stamp: null, saved };
}

export function StoryStudio({ owner, start, choices, music, onDone, onKept, onBack }: { /** De quién son los borradores. */ owner: string; start: StoryStart; choices: CardChoice[]; music?: PostMusic | null; onDone(): void; /** Se guardó como borrador. */ onKept(): void; onBack(error?: string): void }) {
  useCoverFeed();
  const [opened, setOpened] = useState<Opened | null>(null);
  const leave = useRef(onBack);
  leave.current = onBack;
  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  useEffect(() => { let live = true; void openStart(start).then((next) => { if (live) setOpened(next); }, (reason) => { if (live) leave.current(errorOf(reason)); }); return () => { live = false; }; }, [start]);
  if (!opened) return <div className="studio is-opening"><IonSpinner /><p>{start.kind === 'video' ? 'Preparando video…' : start.kind === 'post' ? 'Preparando la publicación…' : start.kind === 'story' ? 'Preparando la historia…' : 'Preparando…'}</p></div>;
  return <Editor {...opened} owner={owner} choices={choices} initialMusic={opened.saved ? opened.saved.music : music ?? null} onBack={() => onBack()} onKept={onKept} onDone={onDone} />;
}

const loadCover = (url: string) => readPhoto(url, 640);
const musicLayer = ({ title = '', artist = '' }: PostMusic, look = 0): LayerKind => ({ kind: 'music', title, artist, look });

function Editor({ owner, media, saved: kept, choices, initialMusic, stamp, shared, onBack, onKept, onDone }: Opened & { owner: string; onKept(): void; choices: CardChoice[]; initialMusic: PostMusic | null; onBack(): void; onDone(): void }) {
  const video = media.kind === 'video' ? media.clip : null;
  const natural = useMemo(() => media.kind === 'photo' ? { width: media.full.width, height: media.full.height } : video ?? { width: WIDTH, height: HEIGHT }, [media, video]);
  const [mode, setMode] = useState<Mode>(media.kind === 'text' && !stamp && !shared && !kept ? 'text' : 'move');
  const [frame, setFrame] = useState<Placement>(() => kept ? kept.frame : media.kind === 'text' ? HOME : { ...startFrame(natural), scale: startFrame(natural).scale * (video?.zoom ?? 1) });
  const [colors, setColors] = useState<[string, string]>(() => kept ? kept.colors : media.kind === 'photo' ? edgeColors(media.small) : stamp?.photo ? edgeColors(stamp.photo) : shared ? edgeColors(shared.photo) : media.kind === 'text' ? TONES[0] : ['#23282c', '#101214']);
  const [filter, setFilter] = useState<FilterId>(kept?.filter ?? 'normal');
  const [layers, setLayers] = useState<Layer[]>(() => kept ? kept.layers : shared ? [{ ...HOME, id: 1, kind: 'story', story: shared, look: 0, open: 'full' }] : stamp ? [{ ...HOME, id: 1, kind: 'post', post: stamp, look: 0 }] : initialMusic ? [{ ...HOME, y: .78, id: 1, ...musicLayer(initialMusic) } as Layer] : []);
  const [music, setMusic] = useState(initialMusic);
  const [picking, setPicking] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>(kept?.strokes ?? []);
  /** Menciones ocultas: no van en la imagen. */
  const [secret, setSecret] = useState<SocialPerson[]>(kept?.people ?? []);
  const carried = layers.find((layer): layer is Extract<Layer, { kind: 'story' }> => layer.kind === 'story');
  const [editing, setEditing] = useState<Layer | null>(null);
  const [tray, setTray] = useState(false);
  const [muted, setMuted] = useState(kept?.muted ?? initialMusic?.kind === 'track');
  const [clip, setClip] = useState(() => kept?.clip ?? ({ start: 0, length: Math.min(STORY_SECONDS, video?.duration ?? 0) }));
  const [dragging, setDragging] = useState<number | null>(null);
  const [overTrash, setOverTrash] = useState(false);
  const [guides, setGuides] = useState({ x: false, y: false });
  const [thumbs, setThumbs] = useState<HTMLCanvasElement[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const close = useCloseFriends();
  const holder = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const size = useStage(holder, mode === 'text');
  const nextId = useRef(Math.max(1, ...layers.map(({ id }) => id)));

  useEffect(() => {
    if (!video) return undefined;
    let live = true;
    const count = 9;
    void grabFrames(video.url, Array.from({ length: count }, (_, index) => video.duration * (index + .5) / count), 220, (canvas, index) => { if (live && !index && !kept) setColors(edgeColors(canvas)); })
      .then((next) => { if (live) setThumbs(next); }, () => undefined);
    return () => { live = false; };
  }, [video, kept]);

  const add = (layer: LayerKind, at: Partial<Placement> = {}) => {
    if ('sticker' in layer && layers.filter(interactive).length >= 6) { setError('Caben hasta 6 menciones, encuestas y preguntas.'); return; }
    setError('');
    const id = nextId.current += 1;
    // Lo nuevo no cae justo encima de lo anterior.
    const shift = layers.filter((item) => Math.abs(item.y - .5) < .02).length * .17;
    setLayers((current) => [...current, { ...HOME, y: .5 + shift, ...at, ...layer, id } as Layer]);
    workoutHaptics.tap();
  };
  const patch = (id: number, change: (layer: Layer) => Partial<Placement>) => setLayers((current) => current.map((layer) => layer.id === id ? { ...layer, ...change(layer) } as Layer : layer));

  // ---------- Música ----------
  const seconds = video ? clip.length : STORY_MUSIC_SECONDS;
  const track = music?.kind === 'track' ? { ...music, seconds } : null;
  useSound(track, !busy && !picking && !leaving && !choosing, 'studio');
  const choose = (next: PostMusic | null) => {
    setPicking(false);
    setMusic(next);
    // Con pista, el sonido del video se quita; se puede volver a activar.
    if (video && next?.kind === 'track') setMuted(true);
    if (!next) { setLayers((current) => current.filter(({ kind }) => kind !== 'music')); return; }
    if (layers.some(({ kind }) => kind === 'music')) setLayers((current) => current.map((layer) => layer.kind === 'music' ? { ...layer, title: next.title ?? '', artist: next.artist ?? '' } : layer));
    else add(musicLayer(next), { y: .78 });
  };

  // ---------- Gestos ----------
  const grabbed = useRef<{ id: number | null; x: number; y: number; rotation: number }>({ id: null, x: 0, y: 0, rotation: 0 });
  const snapped = useRef({ x: false, y: false, turn: false, trash: false });
  const hit = (x: number, y: number): number | null => {
    const nodes = [...stage.current?.querySelectorAll<HTMLElement>('[data-layer]') ?? []].reverse();
    for (const node of nodes) {
      const box = node.getBoundingClientRect();
      const pad = Math.max(10, (56 - Math.min(box.width, box.height)) / 2);
      if (x > box.left - pad && x < box.right + pad && y > box.top - pad && y < box.bottom + pad) return Number(node.dataset.layer);
    }
    return null;
  };
  useGesture(stage, {
    onStart: (event, fingers) => {
      if (fingers > 1) return;
      const id = hit(event.clientX, event.clientY);
      const target = layers.find((layer) => layer.id === id) ?? frame;
      grabbed.current = { id, x: target.x, y: target.y, rotation: target.rotation };
      snapped.current = { x: false, y: false, turn: false, trash: false };
      // Lo que se toca pasa al frente.
      if (id !== null) setLayers((current) => { const layer = current.find((item) => item.id === id); return layer ? [...current.filter((item) => item.id !== id), layer] : current; });
    },
    onMove: ({ dx, dy, scale, rotation, x, y }) => {
      const held = grabbed.current;
      if (held.id === null && media.kind === 'text') return;
      held.x += dx / size.width;
      held.y += dy / size.height;
      held.rotation += rotation;
      const near = { x: Math.abs(held.x - .5) < .018, y: Math.abs(held.y - .5) < .012, turn: Math.abs(held.rotation - Math.round(held.rotation / 90) * 90) < 4 };
      const box = stage.current?.getBoundingClientRect();
      const trash = Boolean(held.id !== null && box && Math.abs(x - box.left - box.width / 2) < 52 && y > box.bottom - 92);
      if ((near.x && !snapped.current.x) || (near.y && !snapped.current.y) || (rotation !== 0 && near.turn && !snapped.current.turn) || trash !== snapped.current.trash) workoutHaptics.tap();
      snapped.current = { ...near, trash };
      setGuides({ x: near.x, y: near.y });
      setOverTrash(trash);
      const next = (current: Placement, min: number, max: number) => ({ x: near.x ? .5 : held.x, y: near.y ? .5 : held.y, rotation: near.turn ? Math.round(held.rotation / 90) * 90 : held.rotation, scale: Math.min(max, Math.max(min, current.scale * scale)) });
      if (held.id === null) setFrame((current) => next(current, .3, 6)); else { setDragging(held.id); patch(held.id, (current) => next(current, .25, 5)); }
    },
    onEnd: ({ moved, held: time }) => {
      const { id } = grabbed.current;
      setGuides({ x: false, y: false });
      setDragging(null);
      setOverTrash(false);
      if (id !== null && snapped.current.trash && moved > 8) { workoutHaptics.set(); if (layers.find((layer) => layer.id === id)?.kind === 'music') setMusic(null); setLayers((current) => current.filter((layer) => layer.id !== id)); return; }
      if (moved > 8 || time > 350) return;
      const layer = layers.find((item) => item.id === id);
      if (!layer) { setEditing(null); setMode('text'); return; }
      if (layer.kind === 'text') { setEditing(layer); setMode('text'); return; }
      if ('look' in layer) { workoutHaptics.tap(); setLayers((current) => current.map((item) => item.id === id && 'look' in item ? { ...item, look: item.look + 1 } : item)); }
    },
    onWheel: (factor, x, y) => { const id = hit(x, y); if (id !== null) patch(id, (layer) => ({ scale: Math.min(5, Math.max(.25, layer.scale * factor)) })); else if (media.kind !== 'text') setFrame((current) => ({ ...current, scale: Math.min(6, Math.max(.3, current.scale * factor)) })); },
  }, mode === 'move' && !busy && size.width > 0);

  // ---------- Video ----------
  useEffect(() => {
    const element = player.current;
    if (!element) return undefined;
    element.muted = muted;
    if (busy) { element.pause(); return undefined; }
    void element.play().catch(() => { element.muted = true; void element.play().catch(() => undefined); });
    const loop = window.setInterval(() => { if (element.currentTime >= clip.start + clip.length - .04 || element.currentTime < clip.start - .3 || element.ended) { element.currentTime = clip.start; void element.play().catch(() => undefined); } }, 60);
    return () => window.clearInterval(loop);
  }, [muted, clip, busy]);

  /** Todo lo que se necesita para dibujarla, igual para publicar que para guardar. */
  const compose = async () => {
    const base: Base = media.kind === 'photo' ? { source: media.full, ...natural } : { source: null, ...natural };
    if (video) { const [cover] = await grabFrames(video.url, [clip.start + .05], 1_280); Object.assign(base, { source: cover, width: cover.width, height: cover.height, flip: video.flip }); }
    return base;
  };
  const keep = async () => {
    if (busy) return;
    setError('');
    setBusy(video ? 'Guardando video…' : 'Guardando…');
    await new Promise((resolve) => { window.setTimeout(resolve, 40); });
    try {
      setSaved(video ? await saveVideo({ video, start: clip.start, duration: clip.length, muted, frame, colors, filter, overlay: renderOverlay({ strokes, layers }, true), music: track })
        : await savePhoto(renderScene({ base: await compose(), frame, filter, colors, strokes, layers }, true)));
      workoutHaptics.done();
    } catch (reason) { setError(errorOf(reason)); } finally { setBusy(''); }
  };
  useEffect(() => { if (!saved) return undefined; const timer = window.setTimeout(() => setSaved(''), 2_600); return () => window.clearTimeout(timer); }, [saved]);

  const publish = async (audience: SocialAudience) => {
    if (busy) return;
    setError('');
    setBusy('Preparando…');
    await new Promise((resolve) => { window.setTimeout(resolve, 40); });
    try {
      const stickers: StorySticker[] = layers.flatMap((layer) => {
        const at = { x: layer.x, y: layer.y, scale: layer.scale, rotation: layer.rotation };
        if (interactive(layer)) return [{ ...layer.sticker, ...at }];
        if (layer.kind === 'story') { const face = paintLayer(layer, .2); return face ? [{ type: 'story' as const, storyId: layer.story.id, open: layer.open, width: Math.round(face.width), height: Math.min(HEIGHT, Math.round(face.height)), ...at }] : []; }
        const painted = layer.kind === 'post' ? paintLayer(layer, .2) : null;
        return painted && layer.kind === 'post' ? [{ type: 'post' as const, postId: layer.post.id, width: Math.round(painted.width), height: Math.min(1_920, Math.round(painted.height)), ...at }] : [];
      });
      const base = await compose();
      const extra: StoryMedia = { colors, stickers, ...(music ? { music: track ?? music } : {}) };
      if (video) {
        const overlay = renderOverlay({ strokes, layers });
        setBusy('Subiendo video…');
        const [sent, overlayPath] = await Promise.all([uploadVideo(video, clip.start, clip.length, muted), overlay ? networkApi.uploadPhoto(overlay) : null]);
        Object.assign(extra, { video: sent.path, overlay: overlayPath, start: sent.start, duration: clip.length, muted, flip: Boolean(video.flip), filter, frame } satisfies StoryMedia);
      }
      setBusy('Publicando…');
      const photo = await networkApi.uploadPhoto(renderScene({ base, frame, filter, colors, strokes, layers }));
      const words = layers.flatMap((layer) => layer.kind === 'text' ? [layer.style.text.trim()] : []).join(' ').slice(0, 200);
      await networkApi.createStory({ photo, body: words, tone: 0, audience, media: extra, people: secret.map(({ id }) => ({ id, hidden: true })) });
      if (kept) void dropDraft(kept.id).catch(() => undefined);
      workoutHaptics.done();
      onDone();
    } catch (reason) { setError(errorOf(reason)); setBusy(''); }
  };
  /** Todo se guarda como estaba, para seguir editando otro día. */
  const keepAsDraft = async () => {
    if (busy) return;
    setLeaving(false);
    setError('');
    setBusy('Guardando borrador…');
    try {
      const cover = await loadCover(renderScene({ base: await compose(), frame, filter, colors, strokes, layers }, true));
      const stored: SavedMedia = media.kind === 'photo' ? { kind: 'photo', photo: await photoBlob(media.full) } : media.kind === 'video'
        ? { kind: 'video', file: await videoBlob(media.clip), clip: { width: media.clip.width, height: media.clip.height, duration: media.clip.duration, flip: media.clip.flip, zoom: media.clip.zoom } } : { kind: 'text' };
      const text = layers.flatMap((layer) => layer.kind === 'text' ? [layer.style.text.trim()] : []).join(' ').slice(0, 80);
      await keepDraft({ id: kept?.id ?? crypto.randomUUID(), owner, kind: 'story', thumb: thumbOf(cover), text, data: { media: stored, frame, colors, filter, layers: layers.map(saveLayer), people: secret, strokes, music, muted, clip } });
      workoutHaptics.done();
      onKept();
    } catch (reason) { setError(errorOf(reason)); setBusy(''); }
  };

  const saveText = (style: TextStyle) => {
    setMode('move');
    setEditing(null);
    if (editing) setLayers((current) => style.text.trim() ? current.map((layer) => layer.id === editing.id && layer.kind === 'text' ? { ...layer, style } : layer) : current.filter((layer) => layer.id !== editing.id));
    else if (style.text.trim()) add({ kind: 'text', style });
  };
  const touched = Boolean(layers.length || strokes.length || kept || media.kind !== 'text');
  const back = () => touched ? setLeaving(true) : onBack();
  const empty = media.kind === 'text' && !layers.length && !strokes.length;
  const unit = size.width / WIDTH;
  const tools = mode === 'move' && dragging === null && !busy;
  return <div className={`studio is-${mode}`}>
    <div className="studio-stage" ref={holder}><StageFrame size={size} frameRef={stage} background={colors}>
      {media.kind === 'photo' && <BasePhoto photo={media.small} filter={filter} frame={frame} />}
      {video && <video ref={player} className="stage-base" src={video.url} playsInline loop={false} style={{ ...placed({ ...frame, scale: 1 }), width: `${frame.scale * 100}%`, aspectRatio: `${video.width} / ${video.height}`, filter: cssFilter(filter), transform: `translate(-50%, -50%) rotate(${frame.rotation}deg)${video.flip ? ' scaleX(-1)' : ''}` }} />}
      <Drawing strokes={strokes} active={mode === 'draw'} onUndo={() => setStrokes((current) => current.slice(0, -1))} onDone={() => setMode('move')} onStroke={(stroke) => setStrokes((current) => [...current, stroke])} stage={stage} />
      {layers.map((layer) => layer.id === editing?.id ? null : <div key={layer.id} data-layer={layer.id} className={`stage-layer${dragging === layer.id && overTrash ? ' is-leaving' : ''}`} style={placed(layer)}>{interactive(layer) ? <StickerView sticker={layer.sticker} /> : <PaintedLayer layer={layer} unit={unit} busy={dragging === layer.id} />}</div>)}
      {guides.x && dragging !== null && <i className="stage-guide is-x" />}{guides.y && dragging !== null && <i className="stage-guide is-y" />}
      {empty && mode === 'move' && <p className="stage-empty">Toca para escribir</p>}
      {dragging !== null && <span className={`stage-trash${overTrash ? ' is-over' : ''}`}><IonIcon icon={trashOutline} /></span>}
    </StageFrame></div>

    {tools && <div className="studio-top"><button type="button" className="media-round" aria-label="Regresar" onClick={back}><IonIcon icon={touched ? closeOutline : chevronBack} /></button>
      <div className="studio-tools">
        <button type="button" className="media-round" aria-label="Texto" onClick={() => { setEditing(null); setMode('text'); }}><IonIcon icon={textOutline} /></button>
        <button type="button" className="media-round" aria-label="Stickers" onClick={() => setTray(true)}><IonIcon icon={happyOutline} /></button>
        <button type="button" className={`media-round${music ? ' is-on' : ''}`} aria-label="Música" onClick={() => setPicking(true)}><IonIcon icon={musicalNotesOutline} /></button>
        <button type="button" className="media-round" aria-label="Dibujar" onClick={() => setMode('draw')}><IonIcon icon={brushOutline} /></button>
        {media.kind === 'text' ? <button type="button" className="media-round" aria-label="Cambiar fondo" onClick={() => { workoutHaptics.tap(); setColors((current) => TONES[(TONES.findIndex((tone) => tone[0] === current[0]) + 1) % TONES.length]); }}><IonIcon icon={colorPaletteOutline} /></button>
          : <button type="button" className="media-round" aria-label="Filtros" onClick={() => setMode('filter')}><IonIcon icon={colorFilterOutline} /></button>}
        <button type="button" className="media-round" aria-label={video ? 'Guardar video' : 'Guardar imagen'} disabled={empty} onClick={() => void keep()}><IonIcon icon={downloadOutline} /></button>
        {video && <><button type="button" className="media-round" aria-label="Recortar video" onClick={() => setMode('trim')}><IonIcon icon={cutOutline} /></button><button type="button" className="media-round" aria-label={muted ? 'Activar sonido' : 'Quitar sonido'} aria-pressed={muted} onClick={() => { workoutHaptics.tap(); setMuted(!muted); }}><IonIcon icon={muted ? volumeMuteOutline : volumeHighOutline} /></button></>}
      </div></div>}
    {tools && (carried || secret.length > 0) && <div className="studio-chips">{carried && <button type="button" onClick={() => { workoutHaptics.tap(); setLayers((current) => current.map((layer) => layer.kind === 'story' ? { ...layer, open: layer.open === 'full' ? 'author' : 'full' } : layer)); }}><IonIcon icon={carried.open === 'full' ? expandOutline : arrowForwardOutline} />{carried.open === 'full' ? 'Al tocarla: se ve completa' : t`Al tocarla: va a la historia de @${carried.story.username}`}</button>}
      {secret.map((person) => <button type="button" key={person.id} aria-label={t`Quitar la mención oculta de ${person.name}`} onClick={() => setSecret((current) => current.filter(({ id }) => id !== person.id))}><IonIcon icon={eyeOffOutline} /><span translate="no">{`@${person.username}`}</span><IonIcon icon={closeOutline} /></button>)}</div>}
    {error && <p className="studio-note" role="alert">{error}</p>}
    {saved && !error && <p className="studio-note" role="status">{saved}</p>}
    {busy && <div className="studio-busy" role="status"><IonSpinner /><p>{busy}</p></div>}

    {mode === 'text' && <TextEditor initial={editing?.kind === 'text' ? editing.style : NEW_TEXT} unit={unit} onDone={saveText} />}
    {mode === 'filter' && <div className="studio-panel"><div className="editor-strip">{FILTERS.map(({ id, name }) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => { workoutHaptics.tap(); setFilter(id); }}><FilterFace source={media.kind === 'photo' ? media.small : thumbs[0]} id={id} />{name}</button>)}</div><button type="button" className="pill-button is-primary" onClick={() => setMode('move')}>Listo</button></div>}
    {mode === 'trim' && video && <div className="studio-panel"><Trim duration={video.duration} thumbs={thumbs} value={clip} onChange={setClip} onSeek={(time) => { if (player.current) player.current.currentTime = time; }} />{!Capacitor.isNativePlatform() && <p className="editor-hint">Desde la web se sube el video completo; sólo se muestra esta parte.</p>}<button type="button" className="pill-button is-primary" onClick={() => setMode('move')}>Listo</button></div>}
    {tools && <footer className="studio-send"><button type="button" disabled={empty} onClick={() => void publish('followers')}><IonIcon icon={people} />Tu historia</button><button type="button" disabled={empty} onClick={() => { if (close.data?.length) void publish('close'); else setChoosing(true); }}><IonIcon icon={star} />Mejores amigos</button></footer>}
    <IonModal isOpen={choosing} onDidDismiss={() => setChoosing(false)}>{choosing && <CloseFriends action="Guardar y publicar" onClose={() => setChoosing(false)} onSaved={(ids) => { setChoosing(false); void close.refresh(); if (ids.length) void publish('close'); }} />}</IonModal>

    <MusicPicker open={picking} seconds={seconds} value={music} onPick={choose} onClose={() => setPicking(false)} />
    <StickerTray open={tray} taken={[...secret.map(({ id }) => id), ...layers.flatMap((layer) => interactive(layer) && layer.sticker.type === 'mention' ? [layer.sticker.userId] : [])]} onSecret={(person) => { setTray(false); setSecret((current) => [...current, person]); workoutHaptics.tap(); }} choices={choices} onClose={() => setTray(false)} onAdd={async (layer) => { setTray(false); if (layer.kind === 'card') await loadCardArt(layer.card); add(layer); }} />
    {leaving && <div className="studio-ask" role="alertdialog" aria-label="¿Descartar la historia?"><div><h2>¿Descartar la historia?</h2><p>Puedes guardarla como borrador y seguir después. Se conserva 7 días en este dispositivo.</p><button type="button" className="is-main" disabled={empty} onClick={() => void keepAsDraft()}>Guardar borrador</button><button type="button" className="is-danger" onClick={onBack}>{kept ? 'Salir sin guardar cambios' : 'Descartar'}</button><button type="button" onClick={() => setLeaving(false)}>Seguir editando</button></div></div>}
  </div>;
}

function BasePhoto({ photo, filter, frame }: { photo: HTMLCanvasElement; filter: FilterId; frame: Placement }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => { const context = canvas.current?.getContext('2d', { willReadFrequently: true }); if (!context) return; context.drawImage(photo, 0, 0); paintLook(context, { ...PLAIN, filter }); }, [photo, filter]);
  return <canvas ref={canvas} className="stage-base" width={photo.width} height={photo.height} style={{ ...placed({ ...frame, scale: 1 }), width: `${frame.scale * 100}%` }} />;
}
function FilterFace({ source, id }: { source?: HTMLCanvasElement; id: FilterId }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const context = canvas.current?.getContext('2d', { willReadFrequently: true }); if (!context || !source) return; const side = Math.min(source.width, source.height); context.drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, 132, 132); paintLook(context, { ...PLAIN, filter: id }); }, [source, id]);
  return <canvas ref={canvas} width={132} height={132} />;
}

/** Se vuelve a pintar nítido cuando se suelta; mientras se mueve sólo se estira. */
export function PaintedLayer({ layer, unit, busy }: { layer: Layer; unit: number; busy: boolean }) {
  const target = useRef<HTMLSpanElement>(null);
  const density = useRef(1);
  if (!busy) density.current = Math.round(Math.min(3, Math.max(.4, layer.scale * unit * Math.min(3, window.devicePixelRatio || 1))) * 4) / 4 || .25;
  const key = JSON.stringify('style' in layer ? layer.style : 'card' in layer ? [layer.card, layer.look] : layer.kind === 'music' ? [layer.title, layer.artist, layer.look] : layer.kind === 'post' ? [layer.post.id, layer.look] : layer.kind === 'story' ? [layer.story.id, layer.look] : 'look' in layer ? [layer.kind, layer.look, layer.at] : '');
  const latest = useRef(layer);
  latest.current = layer;
  const sharp = density.current;
  useLayoutEffect(() => {
    const painted = paintLayer(latest.current, sharp);
    if (!painted || !target.current) return;
    painted.canvas.style.width = `${painted.width * unit}px`;
    painted.canvas.style.height = `${painted.height * unit}px`;
    target.current.replaceChildren(painted.canvas);
  }, [key, sharp, unit]);
  return <span ref={target} role="img" aria-label={layer.kind === 'text' ? layer.style.text : 'Sticker'} />;
}

const PENS: Array<{ id: Pen; name: string; icon: string }> = [{ id: 'pen', name: 'Pluma', icon: createOutline }, { id: 'marker', name: 'Marcador', icon: brushOutline }, { id: 'neon', name: 'Neón', icon: flashOutline }, { id: 'eraser', name: 'Borrador', icon: removeOutline }];
export function Drawing({ height = HEIGHT, strokes, active, stage, onStroke, onUndo, onDone }: { height?: number; strokes: Stroke[]; active: boolean; stage: RefObject<HTMLDivElement | null>; onStroke(stroke: Stroke): void; onUndo(): void; onDone(): void }) {
  const done = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const [pen, setPen] = useState<Pen>('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(16);
  const [drawing, setDrawing] = useState(false);
  const current = useRef<Stroke | null>(null);
  useLayoutEffect(() => { const context = done.current?.getContext('2d'); if (context) drawStrokes(context, strokes, height); live.current?.getContext('2d')?.clearRect(0, 0, WIDTH, height); }, [strokes, height]);
  useEffect(() => {
    const element = stage.current;
    if (!active || !element) return undefined;
    const point = (event: PointerEvent): [number, number] => { const box = element.getBoundingClientRect(); return [(event.clientX - box.left) / box.width * WIDTH, (event.clientY - box.top) / box.height * height]; };
    const paint = () => {
      const stroke = current.current;
      if (!stroke) return;
      if (stroke.pen === 'eraser') { const context = done.current?.getContext('2d'); if (context) drawStroke(context, stroke); return; }
      const context = live.current?.getContext('2d');
      if (context) { context.clearRect(0, 0, WIDTH, height); drawStroke(context, stroke); }
    };
    const down = (event: PointerEvent) => { if (current.current || event.button > 0 || (event.target as Element).closest('.draw-tools')) return; element.setPointerCapture(event.pointerId); current.current = { pen, color, size, points: [point(event)] }; setDrawing(true); paint(); };
    const move = (event: PointerEvent) => { const stroke = current.current; if (!stroke) return; const steps = event.getCoalescedEvents?.() ?? []; for (const step of steps.length ? steps : [event]) stroke.points.push(point(step)); paint(); };
    const up = () => { const stroke = current.current; current.current = null; setDrawing(false); if (stroke) onStroke(stroke); };
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    return () => { element.removeEventListener('pointerdown', down); element.removeEventListener('pointermove', move); element.removeEventListener('pointerup', up); element.removeEventListener('pointercancel', up); };
  }, [active, stage, pen, color, size, height, onStroke]);
  return <><canvas ref={done} className="stage-ink" width={WIDTH} height={height} /><canvas ref={live} className="stage-ink" width={WIDTH} height={height} />
    {active && <div className={`draw-tools${drawing ? ' is-drawing' : ''}`}>
      <div className="draw-top"><button type="button" className="media-round" aria-label="Deshacer" disabled={!strokes.length} onClick={() => { workoutHaptics.tap(); onUndo(); }}><IonIcon icon={arrowUndoOutline} /></button><span className="draw-pens" role="group" aria-label="Pincel">{PENS.map(({ id, name, icon }) => <button type="button" key={id} aria-label={name} aria-pressed={pen === id} onClick={() => setPen(id)}><IonIcon icon={icon} /></button>)}</span><button type="button" className="pill-button is-primary" onClick={onDone}>Listo</button></div>
      <SizeSlider value={size} min={5} max={64} onChange={setSize} label="Grosor" />
      <Swatches value={color} onChange={(next) => { setColor(next); if (pen === 'eraser') setPen('pen'); }} /></div>}</>;
}
function SizeSlider({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange(value: number): void }) {
  return <label className="size-slider"><input type="range" aria-label={label} min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}
function Swatches({ value, onChange }: { value: string; onChange(color: string): void }) {
  return <div className="swatches" role="group" aria-label="Color">{COLORS.map((color, index) => <button type="button" key={color} aria-label={t`Color ${index + 1}`} aria-pressed={value === color} style={{ background: color }} onPointerDown={(event) => event.preventDefault()} onClick={() => { workoutHaptics.tap(); onChange(color); }} />)}</div>;
}

const ALIGN = ['center', 'left', 'right'] as const;
const BACKS = ['none', 'solid', 'soft'] as const;
export function TextEditor({ label = 'Texto de la historia', initial, unit, onDone }: { label?: string; initial: TextStyle; unit: number; onDone(style: TextStyle): void }) {
  const [style, setStyle] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);
  const font = FONTS.find(({ id }) => id === style.font) ?? FONTS[0];
  const { ink, fill } = inks(style);
  const fit = useCallback(() => { const element = field.current; if (element) { element.style.height = 'auto'; element.style.height = `${element.scrollHeight}px`; } }, []);
  useLayoutEffect(fit, [style, fit]);
  useEffect(() => { const element = field.current; element?.focus(); element?.setSelectionRange(element.value.length, element.value.length); }, []);
  // Tocar un botón no debe cerrar el teclado.
  const keep = (event: React.PointerEvent) => event.preventDefault();
  return <div className="text-editor" onClick={(event) => { if (event.target === event.currentTarget) onDone(style); }}>
    <div className="text-top"><button type="button" className="media-round" aria-label="Alineación" onPointerDown={keep} onClick={() => setStyle({ ...style, align: ALIGN[(ALIGN.indexOf(style.align) + 1) % 3] })}><IonIcon icon={reorderThreeOutline} className={`is-${style.align}`} /></button><button type="button" className="media-round" aria-label="Fondo del texto" aria-pressed={style.back !== 'none'} onPointerDown={keep} onClick={() => setStyle({ ...style, back: BACKS[(BACKS.indexOf(style.back) + 1) % 3] })}><IonIcon icon={contrastOutline} /></button><button type="button" className="pill-button is-primary" onPointerDown={keep} onClick={() => onDone(style)}>Listo</button></div>
    <SizeSlider value={style.size} min={42} max={190} label="Tamaño" onChange={(size) => setStyle({ ...style, size })} />
    <div className="text-field" onClick={(event) => { if (event.target === event.currentTarget) onDone(style); }}><textarea ref={field} rows={1} maxLength={240} aria-label={label} placeholder="Escribe algo" value={style.text} onChange={(event) => setStyle({ ...style, text: event.target.value })}
      style={{ color: ink, background: fill && style.text ? fill : undefined, fontFamily: font.family, fontWeight: font.weight, fontStyle: font.style, textAlign: style.align, textTransform: font.upper ? 'uppercase' : undefined, '--text-size': `${style.size * unit}px` } as CSSProperties} /></div>
    <div className="text-bottom"><div className="text-fonts" role="group" aria-label="Letra">{FONTS.map(({ id, name, family, weight, style: slant }) => <button type="button" key={id} aria-pressed={style.font === id} style={{ fontFamily: family, fontWeight: weight, fontStyle: slant }} onPointerDown={keep} onClick={() => setStyle({ ...style, font: id })}>{name}</button>)}</div>
      <Swatches value={style.color} onChange={(color) => setStyle({ ...style, color })} /></div>
  </div>;
}

export function Trim({ duration, thumbs, value, max = STORY_SECONDS, onChange, onSeek }: { /** Lo más que puede durar el tramo. */ max?: number; duration: number; thumbs: HTMLCanvasElement[]; value: { start: number; length: number }; onChange(value: { start: number; length: number }): void; onSeek(time: number): void }) {
  const track = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLSpanElement>(null);
  const held = useRef<{ part: 'start' | 'end' | 'all'; offset: number } | null>(null);
  useLayoutEffect(() => { strip.current?.replaceChildren(...thumbs); }, [thumbs]);
  const end = value.start + value.length;
  const timeAt = (x: number) => { const box = track.current?.getBoundingClientRect(); return box ? Math.min(duration, Math.max(0, (x - box.left) / box.width * duration)) : 0; };
  const down = (event: React.PointerEvent) => {
    const time = timeAt(event.clientX);
    const part = (event.target as HTMLElement).dataset.part as 'start' | 'end' | undefined;
    held.current = { part: part ?? 'all', offset: time - value.start };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent) => {
    const grip = held.current;
    if (!grip) return;
    const time = timeAt(event.clientX);
    const least = Math.min(1, duration);
    if (grip.part === 'all') { const start = Math.min(duration - value.length, Math.max(0, time - grip.offset)); onChange({ start, length: value.length }); return onSeek(start); }
    if (grip.part === 'start') { const start = Math.min(time, end - least); const stop = Math.min(end, start + max); onChange({ start, length: stop - start }); return onSeek(start); }
    const stop = Math.max(time, value.start + least);
    const start = Math.max(value.start, stop - max);
    onChange({ start, length: stop - start });
    return onSeek(Math.max(start, stop - .6));
  };
  const step = (part: 'start' | 'end') => (event: React.KeyboardEvent) => {
    const by = event.key === 'ArrowRight' ? .5 : event.key === 'ArrowLeft' ? -.5 : 0;
    if (!by) return;
    if (part === 'start') { const start = Math.min(end - 1, Math.max(0, end - max, value.start + by)); onChange({ start, length: end - start }); } else { const stop = Math.min(duration, value.start + max, Math.max(value.start + 1, end + by)); onChange({ start: value.start, length: stop - value.start }); }
  };
  return <div className="trim"><p>{t`${value.length.toFixed(1)} s de ${duration.toFixed(1)} s`}</p><div className="trim-track" ref={track} onPointerDown={down} onPointerMove={move} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}><span ref={strip} /><i style={{ left: 0, width: `${value.start / duration * 100}%` }} /><i style={{ right: 0, width: `${(1 - end / duration) * 100}%` }} />
    <div style={{ left: `${value.start / duration * 100}%`, width: `${value.length / duration * 100}%` }}><button type="button" data-part="start" aria-label="Inicio" onKeyDown={step('start')} /><button type="button" data-part="end" aria-label="Final" onKeyDown={step('end')} /></div></div></div>;
}

function StickerTray({ open, taken, onSecret, choices, onAdd, onClose }: { open: boolean; /** Ya mencionadas. */ taken: string[]; onSecret(person: SocialPerson): void; choices: CardChoice[]; onAdd(layer: LayerKind): Promise<void>; onClose(): void }) {
  const [step, setStep] = useState<'all' | 'mention' | 'poll' | 'question' | 'card'>('all');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [hidden, setHidden] = useState(false);
  const close = () => { setStep('all'); setQuestion(''); setOptions(['', '']); setHidden(false); onClose(); };
  const put = (layer: LayerKind) => { void onAdd(layer); close(); };
  const sticker = (next: Exclude<StorySticker, { type: 'post' | 'story' }>): LayerKind => ({ kind: next.type, sticker: next });
  const filled = options.map((option) => option.trim()).filter(Boolean);
  const titles = { all: 'Stickers', mention: 'Mencionar', poll: 'Encuesta', question: 'Pregunta', card: 'Tus logros' };
  return <IonModal className="sticker-modal" isOpen={open} onDidDismiss={close} initialBreakpoint={.62} breakpoints={[0, .62, .94]}>{open && <SheetFrame title={titles[step]} onClose={close}>
    {step === 'all' && <div className="sticker-grid">
      <button type="button" onClick={() => setStep('mention')}><IonIcon icon={at} />Mención</button><button type="button" onClick={() => setStep('poll')}><IonIcon icon={barChartOutline} />Encuesta</button><button type="button" onClick={() => setStep('question')}><IonIcon icon={helpCircleOutline} />Pregunta</button>
      <button type="button" onClick={() => put({ kind: 'time', look: 0, at: Date.now() })}><IonIcon icon={timeOutline} />Hora</button><button type="button" onClick={() => put({ kind: 'date', look: 0, at: Date.now() })}><IonIcon icon={calendarOutline} />Fecha</button><button type="button" disabled={!choices.length} onClick={() => setStep('card')}><IonIcon icon={ribbonOutline} />Logro</button></div>}
    {step === 'mention' && <><HiddenChoice hidden={hidden} onChange={setHidden} /><PeoplePicker skip={taken} onPick={(person) => { if (hidden) { onSecret(person); close(); } else put(sticker({ type: 'mention', userId: person.id, username: person.username, ...HOME })); }} /></>}
    {step === 'poll' && <form onSubmit={(event) => { event.preventDefault(); if (filled.length > 1) put(sticker({ type: 'poll', question: question.trim(), options: filled, ...HOME })); }}><label className="field"><span>Pregunta</span><input value={question} maxLength={80} placeholder="¿Pierna o espalda?" autoFocus onChange={(event) => setQuestion(event.target.value)} /></label>
      {options.map((option, index) => <label className="field" key={index}><span>{t`Opción ${index + 1}`}</span><input value={option} maxLength={28} onChange={(event) => setOptions(options.map((item, place) => place === index ? event.target.value : item))} /></label>)}
      {options.length < 4 && <button type="button" className="text-button" onClick={() => setOptions([...options, ''])}>Agregar opción</button>}<button type="submit" className="pill-button is-primary is-wide" disabled={filled.length < 2}>Agregar</button></form>}
    {step === 'question' && <form onSubmit={(event) => { event.preventDefault(); if (question.trim()) put(sticker({ type: 'question', question: question.trim(), ...HOME })); }}><label className="field"><span>Tu pregunta</span><input value={question} maxLength={80} placeholder="Pregúntame lo que quieras" autoFocus onChange={(event) => setQuestion(event.target.value)} /></label><p className="social-note">Verás las respuestas y quién las mandó.</p><button type="submit" className="pill-button is-primary is-wide" disabled={!question.trim()}>Agregar</button></form>}
    {step === 'card' && <div className="card-choices">{choices.map((choice) => <button type="button" key={choice.label} onClick={() => put({ kind: 'card', card: choice.card, look: 0 })}><ChoiceFace choice={choice} /></button>)}</div>}
  </SheetFrame>}</IonModal>;
}
function ChoiceFace({ choice }: { choice: CardChoice }) {
  const target = useRef<HTMLSpanElement>(null);
  useEffect(() => { let live = true; void loadCardArt(choice.card).then(() => { const painted = paintLayer({ ...HOME, id: 0, kind: 'card', card: choice.card, look: 0 }, 1); if (live && painted) { painted.canvas.style.width = '100%'; target.current?.replaceChildren(painted.canvas); } }); return () => { live = false; }; }, [choice]);
  return <span ref={target} role="img" aria-label={choice.label} />;
}
