import { errorText } from '../services/errorText';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { IonActionSheet, IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { addCircleOutline, addOutline, chevronBack, chevronForward, chevronUp, closeOutline, downloadOutline, ellipsisHorizontal, eyeOffOutline, eyeOutline, personCircleOutline, heart, heartOutline, send, volumeHigh, volumeMute } from 'ionicons/icons';
import { t, type KeptStory, type SocialPerson, type SocialStory, type StoryGroup, type StoryResult, type StorySticker } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { cssFilter, type FilterId } from '../media/look';
import { publishedOverlay, publishedPhoto } from '../media/story';
import { savePhoto, saveVideo } from '../services/gallery';
import { StoryInsights } from './StoryInsights';
import { createTrail, rubber, useMotion, type Trail } from '../media/spring';
import { placed, StageFrame, StickerView, useStage } from '../media/Stage';
import { useCoverFeed, useSound } from '../media/music';
import { sendSealed } from '../seal/chats';
import { networkApi } from '../services/network';
import { setNativeTheme } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl } from './data';
import { GuideArt, guideText } from './Guide';
import { PinStory } from './Highlights';
import { MusicName, MusicSheet, trackOf } from './Music';
import { ago, AudienceMark, ReportSheet } from './PostCard';
import { StoryPeople, TaggedList } from './Tagging';
import { Avatar, burst, centerOf, useSubmit, Verified } from './ui';

export function StoryRail({ me, groups, live, onOpen, onCreate }: { me: SocialPerson; live?: ReactNode; groups: StoryGroup[]; onOpen(index: number): void; onCreate(): void }) {
  const mine = groups.findIndex(({ person }) => person.id === me.id);
  return <div className="story-rail" aria-label="Historias">
    <span className="story-item"><button type="button" aria-label={mine < 0 ? 'Crear una historia' : 'Ver tu historia'} onClick={() => mine < 0 ? onCreate() : onOpen(mine)}><Avatar person={me} size={62} ring={mine < 0 ? undefined : 'seen'} /><small>Tu historia</small></button>
      <button type="button" className="story-add" aria-label="Agregar a tu historia" onClick={onCreate}><IonIcon icon={addOutline} /></button></span>
    {live}
    {groups.map((group, index) => group.person.id === me.id ? null : <span className="story-item" key={group.person.id}><button type="button" aria-label={t`Historia de ${group.person.name}`} onClick={() => onOpen(index)}><Avatar person={group.person} size={62} ring={group.seen ? 'seen' : 'new'} /><small translate="no">{group.person.name}</small></button></span>)}
  </div>;
}

/** En una pieza de VITAMATE, la encuesta también sale en el idioma de quien la ve. */
const stickersOf = ({ media }: SocialStory): StorySticker[] => {
  const text = media?.guide && guideText(media.guide);
  return (media?.stickers ?? []).map((sticker) => sticker.type === 'poll' && text?.options ? { ...sticker, question: text.question ?? sticker.question, options: text.options } : sticker);
};

const STORY_MS = 6_000;
const NO_VOTES: StoryResult = { choice: null, answered: false, counts: [0, 0, 0, 0] };
// El sonido se recuerda de una historia a otra.
let quiet = false;

/** Foto o video con lo que lleva encima. */
function StoryMediaView({ story, paused, muted, onReady, onWaiting, onBlocked }: { story: SocialStory; paused: boolean; muted: boolean; onReady(): void; onWaiting(waiting: boolean): void; onBlocked(): void }) {
  const player = useRef<HTMLVideoElement>(null);
  const [broken, setBroken] = useState(false);
  const { media } = story;
  const start = media?.start ?? 0;
  useEffect(() => {
    const element = player.current;
    if (!element) return;
    element.muted = muted;
    if (paused) { element.pause(); return; }
    void element.play().catch((reason: unknown) => { if (reason instanceof DOMException && reason.name === 'NotAllowedError') { element.muted = true; onBlocked(); void element.play().catch(() => undefined); } });
  }, [paused, muted, onBlocked, broken]);
  if (!media?.video || broken) return <>{story.photo && <>{!media && <img className="story-blur" src={stableUrl(story.photo)} alt="" aria-hidden="true" />}<img className={media ? 'is-full' : ''} src={stableUrl(story.photo)} alt={story.body || 'Historia'} draggable={false} decoding="sync" onLoad={onReady} onError={onReady} /></>}</>;
  const frame = media.frame ?? { x: .5, y: .5, scale: 1, rotation: 0 };
  return <><video ref={player} className="stage-base" src={stableUrl(media.video)} poster={undefined} playsInline preload="auto" aria-label={story.body || 'Video de la historia'}
    style={{ ...placed({ ...frame, scale: 1 }), width: `${frame.scale * 100}%`, filter: cssFilter(media.filter), transform: `translate(-50%, -50%) rotate(${frame.rotation}deg)${media.flip ? ' scaleX(-1)' : ''}` }}
    onLoadedMetadata={(event) => { if (start) event.currentTarget.currentTime = start; }} onPlaying={() => { onWaiting(false); onReady(); }} onWaiting={() => onWaiting(true)} onTimeUpdate={(event) => { if (event.currentTarget.currentTime >= start + (media.duration ?? 60)) event.currentTarget.pause(); }} onError={() => setBroken(true)} />
    {media.overlay && <img className="is-full" src={stableUrl(media.overlay)} alt="" draggable={false} />}</>;
}

/** La original de una historia compartida, completa encima de la que se está viendo. */
function SharedStory({ id, size, muted, onAuthor, onClose, onGone }: { id: string; size: { width: number; height: number }; muted: boolean; onAuthor(): void; onClose(): void; onGone(text: string): void }) {
  const [group, setGroup] = useState<StoryGroup | null>(null);
  const [ready, setReady] = useState(false);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    let live = true;
    networkApi.story(id).then((next) => { if (live) setGroup(next); }, (reason: unknown) => { if (live) gone.current(errorText(reason)); });
    return () => { live = false; };
  }, [id]);
  const story = group?.stories[0];
  const quietly = useCallback(() => undefined, []);
  return <div className="story-shared" role="dialog" aria-label="Historia completa" onClick={onClose} onPointerDown={(event) => event.stopPropagation()}>
    <StageFrame size={size} background={story?.media?.colors} className={`story-stage tone-${story?.tone ?? 6}${story?.photo ? ' has-photo' : ''}`}>
      <div className="story-touch">{story && <StoryMediaView story={story} paused={false} muted={muted || Boolean(story.media?.muted)} onReady={() => setReady(true)} onWaiting={quietly} onBlocked={quietly} />}{story && !story.media && story.body && <p translate="no">{story.body}</p>}
        {story && stickersOf(story).map((sticker, index) => <div key={index} className="stage-layer is-still" style={placed(sticker)}><StickerView sticker={sticker} /></div>)}{(!story || (story.photo && !ready)) && <IonSpinner />}</div>
      <header><div>{group && <button type="button" className="story-who" onClick={(event) => { event.stopPropagation(); onAuthor(); }}><Avatar person={group.person} size={34} /><strong translate="no">{group.person.name}<Verified person={group.person} /></strong></button>}{story && <small>{ago(story.createdAt)}</small>}<button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div></header>
    </StageFrame></div>;
}

/** La historia de al lado, ya a la vista mientras se desliza hacia ella. */
function StoryPeek({ group, index, size, side }: { group: StoryGroup; index: number; size: { width: number; height: number }; side: 1 | -1 }) {
  const story = group.stories[index] ?? group.stories[0];
  if (!story) return null;
  const { media } = story;
  return <div className={`story-peek ${side > 0 ? 'is-next' : 'is-previous'}`} aria-hidden="true"><StageFrame size={size} background={media?.colors} className={`story-stage tone-${story.tone}${story.photo ? ' has-photo' : ''}`}>
    <div className="story-touch">{story.photo && <>{!media && <img className="story-blur" src={stableUrl(story.photo)} alt="" />}<img className={media ? 'is-full' : ''} src={stableUrl(story.photo)} alt="" decoding="async" draggable={false} /></>}{media?.guide && <GuideArt guide={media.guide} story />}{!media && story.body && <p translate="no">{story.body}</p>}</div>
    <header><div className="story-bars">{group.stories.map((item, place) => <span key={item.id}><i className={place < index ? 'is-done' : ''} /></span>)}</div><div><span className="story-who"><Avatar person={group.person} size={34} /><strong translate="no">{group.person.name}<Verified person={group.person} /></strong></span><small>{ago(story.createdAt)}</small></div></header></StageFrame></div>;
}

const GAP = 14;
interface Grab { id: number; at: number; x: number; y: number; axis: '' | 'x' | 'up' | 'down' | 'reply'; from: number; trail: Trail }

export function StoryViewer({ groups: current, start, storyId, myId, kept, highlight, onClose, onChanged }: { /** Desde el archivo: ya no la ve nadie más. */ kept?: boolean; /** Desde el perfil: se queda fija y ya no se responde. */ highlight?: { title: string; onEdit(): void }; groups: StoryGroup[]; start: number; storyId?: string; myId: string; onClose(): void; onChanged(): void }) {
  // El inicio se actualiza por detrás; lo que se está viendo no debe cambiar de lugar.
  const [groups] = useState(current);
  useCoverFeed();
  const router = useIonRouter();
  const first = (index: number) => { const position = groups[index]?.stories.findIndex(({ seen }) => !seen) ?? 0; return groups[index]?.person.id === myId ? 0 : Math.max(0, position); };
  const [place, setPlace] = useState(() => ({ group: start, story: storyId ? Math.max(0, groups[start]?.stories.findIndex(({ id }) => id === storyId) ?? 0) : first(start) }));
  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, Record<string, StoryResult>>>({});
  const [loaded, setLoaded] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState(quiet);
  const [insights, setInsights] = useState(false);
  /** El dedo está subiendo la lista de quién la vio. */
  const [pulling, setPulling] = useState(false);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [late, setLate] = useState(false);
  /** Lo que cambió desde que se abrió, como una mención nueva. */
  const [changed, setChanged] = useState<Record<string, Partial<SocialStory>>>({});
  const [mentioning, setMentioning] = useState(false);
  const [listing, setListing] = useState(false);
  const [shared, setShared] = useState<string | null>(null);
  const grab = useRef<Grab | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const foot = useRef<HTMLElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const size = useStage(holder, typing);
  const width = () => holder.current?.clientWidth || window.innerWidth;
  const height = () => surface.current?.clientHeight || window.innerHeight;
  // Todo esto se pinta sin pasar por React: así va al ritmo de la pantalla.
  const slide = useMotion((x) => { if (track.current) { track.current.style.transform = x ? `translate3d(${x}px, 0, 0)` : ''; track.current.classList.toggle('is-sliding', x !== 0); } });
  const sink = useMotion((y) => { if (surface.current) surface.current.style.transform = y ? `translate3d(0, ${y}px, 0) scale(${1 - Math.max(0, Math.min(.12, y / 3_000))})` : ''; });
  const rise = useMotion((part) => {
    if (panel.current) { panel.current.style.transform = `translate3d(0, ${(1 - part) * 100}%, 0)`; panel.current.style.visibility = part > 0 ? 'visible' : 'hidden'; }
    if (holder.current) { holder.current.style.transform = part ? `scale(${1 - .12 * part})` : ''; holder.current.style.opacity = part ? String(1 - .6 * part) : ''; }
    if (foot.current) foot.current.style.opacity = part ? String(Math.max(0, 1 - part * 4)) : '';
  }, 0, .002);
  useEffect(() => () => { slide.stop(); sink.stop(); rise.stop(); }, [slide, sink, rise]);
  // La siguiente persona ya quedó al centro: la tira regresa a su lugar en el mismo cuadro.
  useLayoutEffect(() => slide.set(0), [place.group, slide]);
  const { busy, submit } = useSubmit();
  const group = groups[place.group];
  const base = group?.stories[place.story];
  const story = useMemo(() => base && changed[base.id] ? { ...base, ...changed[base.id] } : base, [base, changed]);
  const mine = group?.person.id === myId;
  const paused = held || typing || deleting || insights || pulling || saving || reporting || menu || naming || pinning || mentioning || listing || shared !== null || busy;
  const music = story?.media?.music;
  const song = trackOf(music);
  const blank = Boolean(story?.photo && loaded !== story.id) || waiting;
  const sounding = useSound(song, !paused && !muted && !blank, `story:${place.group}:${place.story}`, () => setMuted(true));
  // La historia espera un momento a su música; si tarda, sigue sin ella.
  useEffect(() => { setLate(false); const timer = window.setTimeout(() => setLate(true), 2_500); return () => window.clearTimeout(timer); }, [story?.id]);
  const loading = blank || (Boolean(song) && !late && sounding === 'loading');
  const isLiked = story ? liked[story.id] ?? story.liked : false;

  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  useEffect(() => { if (story && !mine && !story.seen) void networkApi.seeStory(story.id).catch(() => undefined); }, [story, mine]);
  // La siguiente se descarga y se prepara antes de llegar a ella.
  useEffect(() => { const next = group?.stories[place.story + 1] ?? groups[place.group + 1]?.stories[0]; if (next?.photo) { const image = new Image(); image.src = stableUrl(next.photo); void image.decode().catch(() => undefined); } }, [group, groups, place]);
  useEffect(() => { if (!note) return undefined; const timer = window.setTimeout(() => setNote(''), 2_200); return () => window.clearTimeout(timer); }, [note]);

  const move = (step: 1 | -1, person = false, velocity = 0) => {
    if (slide.moving()) slide.finish();
    setNote('');
    setWaiting(false);
    const next = place.story + step;
    if (!person && group?.stories[next]) return setPlace({ ...place, story: next });
    const other = place.group + step;
    if (!groups[other]) return step === 1 ? onClose() : setPlace({ ...place, story: 0 });
    return slide.to(-step * (width() + GAP), velocity, () => setPlace({ group: other, story: first(other) }));
  };
  const show = (on: boolean, velocity = 0) => { if (on && !insights) workoutHaptics.tap(); setInsights(on); setPulling(false); rise.to(on ? 1 : 0, velocity); };
  const keys = useRef(move);
  keys.current = move;
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (event.target instanceof HTMLInputElement) return; if (event.key === 'ArrowRight') keys.current(1); else if (event.key === 'ArrowLeft') keys.current(-1); else if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [onClose]);
  if (!group || !story) return null;

  const down = (event: PointerEvent) => {
    if (grab.current || event.button > 0 || (event.target as Element).closest('button, a, input, form, .stage-layer')) return;
    if (typing && document.activeElement instanceof HTMLElement) { document.activeElement.blur(); return; }
    // Un toque a media transición la termina y cuenta para la historia que ya se ve.
    slide.finish();
    sink.stop();
    rise.stop();
    const risen = rise.get() > 0;
    grab.current = { id: event.pointerId, at: performance.now(), x: event.clientX, y: event.clientY, axis: risen ? 'up' : '', from: rise.get(), trail: createTrail() };
    grab.current.trail.add(event.clientX, event.clientY);
    if (risen) setPulling(true);
    setHeld(true);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* el dedo ya se levantó */ }
  };
  const drag = (event: PointerEvent) => {
    const held = grab.current;
    if (held?.id !== event.pointerId) return;
    held.trail.add(event.clientX, event.clientY);
    if (!held.axis) {
      const dx = event.clientX - held.x;
      const dy = event.clientY - held.y;
      if (Math.hypot(dx, dy) < 8) return;
      held.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : dy > 0 ? 'down' : mine ? 'up' : 'reply';
      // El movimiento empieza en cero: nada brinca al reconocer hacia dónde va.
      held.x = event.clientX;
      held.y = event.clientY;
      if (held.axis === 'up') setPulling(true);
    }
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (held.axis === 'x') slide.set(groups[place.group + (dx < 0 ? 1 : -1)] ? dx : rubber(dx, width()));
    else if (held.axis === 'up') rise.set(Math.max(0, Math.min(1, held.from - dy / height())));
    else if (held.axis === 'down') sink.set(Math.max(0, dy));
    else sink.set(rubber(Math.min(0, dy), height() * .3));
  };
  const up = (event: PointerEvent) => {
    const held = grab.current;
    if (held?.id !== event.pointerId) return undefined;
    grab.current = null;
    setHeld(false);
    const lost = event.type === 'pointercancel';
    const { vx, vy } = lost ? { vx: 0, vy: 0 } : held.trail.speed();
    // Se decide por a dónde iba el dedo, no sólo por dónde se soltó.
    if (held.axis === 'x') {
      const ahead = slide.get() + vx * .18;
      const step = ahead < 0 ? 1 : -1;
      if (!lost && Math.abs(ahead) > width() * .36 && slide.get() * ahead > 0) { if (groups[place.group + step]) return move(step, true, vx); if (step === 1) return onClose(); }
      return slide.to(0, vx);
    }
    if (held.axis === 'up') return show(!lost && rise.get() - vy / height() * .2 > .34, -vy / height());
    if (held.axis === 'down') { if (!lost && sink.get() + vy * .18 > 150) return onClose(); return sink.to(0, vy); }
    if (held.axis === 'reply') { const far = sink.get(); sink.to(0); if (!lost && far < -12 && !group.person.official) field.current?.focus(); return undefined; }
    if (lost || performance.now() - held.at > 260) return undefined;
    const box = event.currentTarget.getBoundingClientRect();
    return move(event.clientX - box.left - (box.width - size.width) / 2 < size.width * .32 ? -1 : 1);
  };
  const like = (event: React.MouseEvent) => {
    const next = !isLiked;
    setLiked((known) => ({ ...known, [story.id]: next }));
    if (next) { burst(centerOf(event.currentTarget), heart); workoutHaptics.tap(); }
    void networkApi.seeStory(story.id, next, group.person.id).catch(() => setLiked((known) => ({ ...known, [story.id]: !next })));
  };
  const reply = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (body) void submit(async () => {
      try { await sendSealed(group.person.id, { id: crypto.randomUUID(), body, replyTo: null, ref: { type: 'story', id: story.id } }); setText(''); setNote('Mensaje enviado'); }
      catch (reason) { setNote(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  };
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { media } = story;
      const text = media?.video ? await saveVideo({ video: { url: stableUrl(media.video), flip: media.flip }, start: media.start ?? 0, duration: media.duration ?? 15, muted: Boolean(media.muted), frame: media.frame ?? { x: .5, y: .5, scale: 1, rotation: 0 }, colors: media.colors ?? ['#23282c', '#101214'], filter: (media.filter ?? 'normal') as FilterId, overlay: await publishedOverlay(media), music: song })
        : await savePhoto(await publishedPhoto(story));
      workoutHaptics.done();
      setNote(text);
    } catch (reason) { setNote(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); } finally { setSaving(false); }
  };
  const remove = () => void submit(async () => { try { await networkApi.deleteStory(story.id); onChanged(); onClose(); } catch (reason) { setNote(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); } });
  const archive = (on: boolean) => void submit(async () => { try { await networkApi.archiveStory(story.id, on); onChanged(); onClose(); } catch (reason) { setNote(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); } });
  const known = results[story.id] ?? story.results ?? {};
  const answer = (sticker: number, choice: { choice?: number; body?: string }) => {
    workoutHaptics.tap();
    void networkApi.answerStory(story.id, group.person.id, { sticker, ...choice }).then((next) => setResults((all) => ({ ...all, [story.id]: next })), (reason: Error) => setNote(errorText(reason)));
  };
  const person = (id: string) => { onClose(); window.setTimeout(() => router.push(`/social/persona/${id}`), 260); };
  const goTo = (path: string) => { onClose(); window.setTimeout(() => router.push(path), 260); };
  /** En las orillas se avanza o regresa, como en el resto de la historia. Con el teclado, x es 0 y abre. */
  const inside = (x: number, action: () => void) => {
    const box = surface.current?.querySelector('.story-stage')?.getBoundingClientRect();
    const at = box && x ? (x - box.left) / box.width : .5;
    if (at < .25 || at > .75) return move(at < .25 ? -1 : 1);
    return action();
  };
  const people = story.people ?? [];
  const drawn = (story.media?.stickers ?? []).some((sticker) => sticker.type === 'mention' && sticker.userId === myId && !sticker.gone);
  const named = !mine && (drawn || people.some(({ id }) => id === myId));
  const live = !kept && !highlight;
  const unmention = () => void submit(async () => {
    try {
      await networkApi.unmentionStory(story.id);
      setChanged((known) => ({ ...known, [story.id]: { named: false, repostable: false, people: people.filter(({ id }) => id !== myId), media: story.media && { ...story.media, stickers: story.media.stickers?.map((sticker) => sticker.type === 'mention' && sticker.userId === myId ? { ...sticker, gone: true, username: '' } : sticker) } } }));
      setNote('Quitamos tu mención.');
    } catch (reason) { setNote(errorText(reason)); }
  });
  const ms = (story.media?.video ? (story.media.duration ?? 15) * 1_000 : song ? song.seconds * 1_000 : STORY_MS * (reducedMotion() ? 2 : 1));
  const sound = Boolean(song || (story.media?.video && !story.media.muted));
  return <div className={`story-viewer${held ? ' is-held' : ''}`} ref={surface}>
    <div className="story-holder" ref={holder}><div className="story-track" ref={track} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}>
      {groups[place.group - 1] && <StoryPeek key={groups[place.group - 1].person.id} group={groups[place.group - 1]} index={first(place.group - 1)} size={size} side={-1} />}
      {groups[place.group + 1] && <StoryPeek key={groups[place.group + 1].person.id} group={groups[place.group + 1]} index={first(place.group + 1)} size={size} side={1} />}
      <div className="story-person" key={`${group.person.id}:now`}>
      <StageFrame size={size} background={story.media?.colors} className={`story-stage tone-${story.tone}${story.photo ? ' has-photo' : ''}`}>
        <div className="story-touch" key={story.id}>
          <StoryMediaView story={story} paused={paused} muted={muted || Boolean(story.media?.muted)} onReady={() => setLoaded(story.id)} onWaiting={setWaiting} onBlocked={() => setMuted(true)} />
          {story.media?.guide && <GuideArt guide={story.media.guide} story />}
          {!story.media && story.body && <p translate="no">{story.body}</p>}
          {stickersOf(story).map((sticker, index) => <div key={index} className="stage-layer" style={placed(sticker)}><StickerView sticker={sticker} author={mine} result={known[index] ?? (mine ? NO_VOTES : undefined)} onAnswer={highlight || (mine && sticker.type !== 'poll') ? undefined : (choice) => answer(index, choice)} onMention={sticker.type === 'mention' ? () => person(sticker.userId) : undefined} onPost={sticker.type === 'post' ? (x) => inside(x, () => goTo(`/social/publicacion/${sticker.postId}`)) : undefined}
            onStory={sticker.type === 'story' ? (x) => inside(x, () => sticker.open === 'author' ? goTo(`/social?historia=${sticker.storyId}`) : setShared(sticker.storyId)) : undefined} onTyping={setTyping} /></div>)}
          {loading && <IonSpinner />}
        </div>
        <header><div className={`story-bars${paused || loading ? ' is-paused' : ''}`}>{group.stories.map((item, index) => <span key={item.id}><i className={index < place.story ? 'is-done' : index === place.story ? 'is-running' : ''} style={{ animationDuration: `${index === place.story ? ms : STORY_MS}ms` }} onAnimationEnd={() => move(1)} /></span>)}</div>
          <div><button type="button" className="story-who" onClick={() => person(group.person.id)}><Avatar person={group.person} size={34} /><strong translate="no">{group.person.name}<Verified person={group.person} /></strong></button><small>{highlight && <b className="story-highlight" translate="no">{highlight.title} </b>}{ago(story.createdAt)}{story.audience !== 'followers' && <> <AudienceMark audience={story.audience} />{story.audience === 'close' && ' Mejores amigos'}</>}</small>
            {sound && <button type="button" aria-label={muted ? 'Activar sonido' : 'Quitar sonido'} onClick={() => { quiet = !muted; setMuted(!muted); }}><IonIcon icon={muted ? volumeMute : volumeHigh} /></button>}
            <button type="button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>
            <button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>
          {music && <MusicName music={music} playing={sounding === 'playing'} className="story-music" onClick={() => setNaming(true)} />}
          {people.length > 0 && <button type="button" className="story-with" onClick={() => mine && live ? setMentioning(true) : setListing(true)}><IonIcon icon={people.every(({ hidden }) => hidden) ? eyeOffOutline : personCircleOutline} /><span translate="no">{people.map(({ username }) => `@${username}`).join(', ')}</span></button>}</header>
      </StageFrame></div></div>
      <button type="button" className="story-arrow is-back" aria-label="Historia anterior" onClick={() => move(-1)}><IonIcon icon={chevronBack} /></button><button type="button" className="story-arrow" aria-label="Historia siguiente" onClick={() => move(1)}><IonIcon icon={chevronForward} /></button></div>
    {shared && <SharedStory id={shared} size={size} muted={muted} onClose={() => setShared(null)} onGone={(text) => { setShared(null); setNote(text); }} onAuthor={() => goTo(`/social?historia=${shared}`)} />}
    {live && story.repostable && !typing && <button type="button" className="story-repost" onClick={() => goTo(`/social?compartir=${story.id}`)}><IonIcon icon={addCircleOutline} />Agregar a tu historia</button>}
    {note && <p className="story-note" role="status">{note}</p>}
    <footer ref={foot}>{mine ? <div className="story-mine"><button type="button" className="story-views" onClick={() => show(true)}><IonIcon icon={eyeOutline} />{story.views === 1 ? '1 persona la vio' : t`${story.views ?? 0} personas la vieron`}<IonIcon icon={chevronUp} /></button>{!story.media?.guide && <button type="button" className="media-round" aria-label="Guardar en Fotos" disabled={saving} onClick={() => void save()}>{saving ? <IonSpinner /> : <IonIcon icon={downloadOutline} />}</button>}</div>
      : group.person.official || highlight ? <div className="story-only-like"><button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button></div>
      : <form onSubmit={reply}><input ref={field} value={text} maxLength={500} aria-label="Responder a la historia" placeholder="Responder…" enterKeyHint="send" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(event) => setText(event.target.value)} />{text.trim() ? <button type="submit" aria-label="Enviar" onPointerDown={(event) => event.preventDefault()}><IonIcon icon={send} /></button> : <button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button>}</form>}</footer>
    {mine && <StoryInsights stories={group.stories} index={place.story} open={insights} panel={panel} active={insights || pulling} saving={saving} onIndex={(next) => { setNote(''); setPlace({ ...place, story: next }); }} onClose={() => show(false)} onDrag={(by) => rise.set(Math.max(0, Math.min(1, 1 - by / height())))} onRelease={(speed) => show(rise.get() - speed / height() * .2 > .72, -speed / height())} onSave={() => void save()} onDelete={() => setDeleting(true)} onLeave={onClose} />}
    <IonActionSheet isOpen={deleting} header="¿Eliminar esta historia para siempre?" subHeader="Tampoco quedará en tu archivo." onDidDismiss={() => setDeleting(false)} buttons={[{ text: 'Eliminar para siempre', role: 'destructive', handler: remove }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
      ...(mine && live ? [{ text: people.length ? 'Cambiar menciones' : 'Mencionar a alguien', handler: () => { window.setTimeout(() => setMentioning(true), 250); } }] : []),
      ...(live && story.repostable ? [{ text: 'Agregar a tu historia', handler: () => goTo(`/social?compartir=${story.id}`) }] : []),
      ...(named && live ? [{ text: 'Quitar mi mención', handler: unmention }] : []),
      ...(mine ? [...(story.media?.guide ? [] : [{ text: 'Guardar en Fotos', handler: () => { void save(); } }]), { text: 'Ver quién la vio', handler: () => { show(true); } }, ...(highlight ? [{ text: 'Editar destacada', handler: highlight.onEdit }] : [{ text: 'Destacar en mi perfil', handler: () => { window.setTimeout(() => setPinning(true), 250); } }]), ...(!kept ? [{ text: 'Archivar ahora', handler: () => archive(true) }] : (story as Partial<KeptStory>).restorable ? [{ text: 'Volver a mostrarla', handler: () => archive(false) }] : []), { text: 'Eliminar para siempre', role: 'destructive', handler: () => { window.setTimeout(() => setDeleting(true), 250); } }]
        : [{ text: 'Reportar historia', role: 'destructive', handler: () => { window.setTimeout(() => setReporting(true), 250); } }]),
      { text: 'Cancelar', role: 'cancel' }]} />
    <IonModal isOpen={pinning} onDidDismiss={() => setPinning(false)}>{pinning && <PinStory story={story} me={group.person} onClose={() => setPinning(false)} onDone={(text) => { setPinning(false); setNote(text); }} />}</IonModal>
    <IonModal isOpen={mentioning} onDidDismiss={() => setMentioning(false)}>{mentioning && <StoryPeople story={story} onClose={() => setMentioning(false)} onSaved={(next) => { setMentioning(false); setChanged((known) => ({ ...known, [story.id]: { people: next.people ?? [] } })); setNote('Listo. Ya les avisamos.'); onChanged(); }} />}</IonModal>
    <TaggedList title="En esta historia" open={listing} people={people} onClose={() => setListing(false)} onLeave={onClose} />
    <MusicSheet music={naming && music ? music : null} onClose={() => setNaming(false)} onLeave={onClose} />
    <ReportSheet open={reporting} type="story" id={story.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onChanged(); onClose(); }} />
  </div>;
}
