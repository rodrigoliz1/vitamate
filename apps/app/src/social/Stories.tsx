import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { IonActionSheet, IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { addOutline, chevronBack, chevronForward, closeOutline, ellipsisHorizontal, eyeOutline, heart, heartOutline, send, volumeHigh, volumeMute } from 'ionicons/icons';
import { t, type SocialPerson, type SocialStory, type StoryGroup, type StoryResult, type StorySticker, type StoryViewerPerson } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { cssFilter } from '../media/look';
import { placed, StageFrame, StickerView, useStage } from '../media/Stage';
import { useCoverFeed, useSound } from '../media/music';
import { networkApi } from '../services/network';
import { setNativeTheme } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl } from './data';
import { GuideArt, guideText } from './Guide';
import { MusicName, MusicSheet, trackOf } from './Music';
import { ago, AudienceMark, ReportSheet } from './PostCard';
import { Avatar, burst, centerOf, useSubmit, Verified } from './ui';

export function StoryRail({ me, groups, onOpen, onCreate }: { me: SocialPerson; groups: StoryGroup[]; onOpen(index: number): void; onCreate(): void }) {
  const mine = groups.findIndex(({ person }) => person.id === me.id);
  return <div className="story-rail" aria-label="Historias">
    <span className="story-item"><button type="button" aria-label={mine < 0 ? 'Crear una historia' : 'Ver tu historia'} onClick={() => mine < 0 ? onCreate() : onOpen(mine)}><Avatar person={me} size={62} ring={mine < 0 ? undefined : 'seen'} /><small>Tu historia</small></button>
      <button type="button" className="story-add" aria-label="Agregar a tu historia" onClick={onCreate}><IonIcon icon={addOutline} /></button></span>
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
  if (!media?.video || broken) return <>{story.photo && <>{!media && <img className="story-blur" src={stableUrl(story.photo)} alt="" aria-hidden="true" />}<img className={media ? 'is-full' : ''} src={stableUrl(story.photo)} alt={story.body || 'Historia'} draggable={false} onLoad={onReady} onError={onReady} /></>}</>;
  const frame = media.frame ?? { x: .5, y: .5, scale: 1, rotation: 0 };
  return <><video ref={player} className="stage-base" src={stableUrl(media.video)} poster={undefined} playsInline preload="auto" aria-label={story.body || 'Video de la historia'}
    style={{ ...placed({ ...frame, scale: 1 }), width: `${frame.scale * 100}%`, filter: cssFilter(media.filter), transform: `translate(-50%, -50%) rotate(${frame.rotation}deg)${media.flip ? ' scaleX(-1)' : ''}` }}
    onLoadedMetadata={(event) => { if (start) event.currentTarget.currentTime = start; }} onPlaying={() => { onWaiting(false); onReady(); }} onWaiting={() => onWaiting(true)} onTimeUpdate={(event) => { if (event.currentTarget.currentTime >= start + (media.duration ?? 60)) event.currentTarget.pause(); }} onError={() => setBroken(true)} />
    {media.overlay && <img className="is-full" src={stableUrl(media.overlay)} alt="" draggable={false} />}</>;
}

export function StoryViewer({ groups: current, start, storyId, myId, onClose, onChanged }: { groups: StoryGroup[]; start: number; storyId?: string; myId: string; onClose(): void; onChanged(): void }) {
  // El inicio se actualiza por detrás; lo que se está viendo no debe cambiar de lugar.
  const [groups] = useState(current);
  useCoverFeed();
  const router = useIonRouter();
  const first = (index: number) => { const position = groups[index]?.stories.findIndex(({ seen }) => !seen) ?? 0; return groups[index]?.person.id === myId ? 0 : Math.max(0, position); };
  const [place, setPlace] = useState(() => ({ group: start, story: storyId ? Math.max(0, groups[start]?.stories.findIndex(({ id }) => id === storyId) ?? 0) : first(start), from: 0 }));
  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, Record<string, StoryResult>>>({});
  const [loaded, setLoaded] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState(quiet);
  const [viewers, setViewers] = useState<StoryViewerPerson[] | null>(null);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [late, setLate] = useState(false);
  const press = useRef({ at: 0, x: 0, y: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const size = useStage(holder, typing);
  const { busy, submit } = useSubmit();
  const group = groups[place.group];
  const story = group?.stories[place.story];
  const mine = group?.person.id === myId;
  const paused = held || typing || Boolean(viewers) || reporting || menu || naming || busy;
  const music = story?.media?.music;
  const track = trackOf(music);
  const blank = Boolean(story?.photo && loaded !== story.id) || waiting;
  const sounding = useSound(track, !paused && !muted && !blank, `story:${place.group}:${place.story}`, () => setMuted(true));
  // La historia espera un momento a su música; si tarda, sigue sin ella.
  useEffect(() => { setLate(false); const timer = window.setTimeout(() => setLate(true), 2_500); return () => window.clearTimeout(timer); }, [story?.id]);
  const loading = blank || (Boolean(track) && !late && sounding === 'loading');
  const isLiked = story ? liked[story.id] ?? story.liked : false;

  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  useEffect(() => { if (story && !mine && !story.seen) void networkApi.seeStory(story.id).catch(() => undefined); }, [story, mine]);
  // La siguiente se descarga antes de llegar a ella.
  useEffect(() => { const next = group?.stories[place.story + 1] ?? groups[place.group + 1]?.stories[0]; if (next?.photo) new Image().src = stableUrl(next.photo); }, [group, groups, place]);
  useEffect(() => { if (!note) return undefined; const timer = window.setTimeout(() => setNote(''), 2_200); return () => window.clearTimeout(timer); }, [note]);

  const move = (step: 1 | -1, person = false) => {
    setNote('');
    setWaiting(false);
    const next = place.story + step;
    if (!person && group?.stories[next]) return setPlace({ ...place, story: next, from: 0 });
    const other = place.group + step;
    if (!groups[other]) return step === 1 ? onClose() : setPlace({ ...place, story: 0, from: 0 });
    return setPlace({ group: other, story: first(other), from: step });
  };
  const keys = useRef(move);
  keys.current = move;
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (event.target instanceof HTMLInputElement) return; if (event.key === 'ArrowRight') keys.current(1); else if (event.key === 'ArrowLeft') keys.current(-1); else if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [onClose]);
  if (!group || !story) return null;

  const down = (event: PointerEvent) => {
    if ((event.target as Element).closest('.stage-layer')) return;
    if (typing && document.activeElement instanceof HTMLElement) { document.activeElement.blur(); return; }
    press.current = { at: Date.now(), x: event.clientX, y: event.clientY };
    setHeld(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const drag = (event: PointerEvent) => {
    const y = event.clientY - press.current.y;
    if (held && surface.current) surface.current.style.transform = y > 0 ? `translateY(${y}px) scale(${1 - Math.min(.12, y / 3_000)})` : '';
  };
  const up = (event: PointerEvent) => {
    if (!held) return undefined;
    setHeld(false);
    const dx = event.clientX - press.current.x;
    const dy = event.clientY - press.current.y;
    const quick = Date.now() - press.current.at < 260;
    if (dy > 110 || (quick && dy > 50)) return onClose();
    if (surface.current) { surface.current.style.transition = 'transform 220ms cubic-bezier(.23,1,.32,1)'; surface.current.style.transform = ''; window.setTimeout(() => { if (surface.current) surface.current.style.transition = ''; }, 230); }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return move(dx < 0 ? 1 : -1, true);
    if (quick && Math.hypot(dx, dy) < 12) { const box = event.currentTarget.getBoundingClientRect(); return move(event.clientX - box.left < box.width * .32 ? -1 : 1); }
    return undefined;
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
      try { await networkApi.sendMessage(group.person.id, { id: crypto.randomUUID(), body, photo: null, replyTo: null, ref: { type: 'story', id: story.id } }); setText(''); setNote('Mensaje enviado'); }
      catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  };
  const known = results[story.id] ?? story.results ?? {};
  const answer = (sticker: number, choice: { choice?: number; body?: string }) => {
    workoutHaptics.tap();
    void networkApi.answerStory(story.id, group.person.id, { sticker, ...choice }).then((next) => setResults((all) => ({ ...all, [story.id]: next })), (reason: Error) => setNote(reason.message));
  };
  const person = (id: string) => { onClose(); window.setTimeout(() => router.push(`/social/persona/${id}`), 260); };
  const ms = (story.media?.video ? (story.media.duration ?? 15) * 1_000 : track ? track.seconds * 1_000 : STORY_MS * (reducedMotion() ? 2 : 1));
  const sound = Boolean(track || (story.media?.video && !story.media.muted));
  return <div className={`story-viewer${held ? ' is-held' : ''}`} ref={surface}>
    <div className="story-holder" ref={holder}><div className={`story-person${place.from ? place.from > 0 ? ' from-right' : ' from-left' : ''}`} key={group.person.id}>
      <StageFrame size={size} background={story.media?.colors} className={`story-stage tone-${story.tone}${story.photo ? ' has-photo' : ''}`}>
        <div className="story-touch" key={story.id} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => setHeld(false)}>
          <StoryMediaView story={story} paused={paused} muted={muted || Boolean(story.media?.muted)} onReady={() => setLoaded(story.id)} onWaiting={setWaiting} onBlocked={() => setMuted(true)} />
          {story.media?.guide && <GuideArt guide={story.media.guide} story />}
          {!story.media && story.body && <p translate="no">{story.body}</p>}
          {stickersOf(story).map((sticker, index) => <div key={index} className="stage-layer" style={placed(sticker)}><StickerView sticker={sticker} author={mine} result={known[index] ?? (mine ? NO_VOTES : undefined)} onAnswer={mine && sticker.type !== 'poll' ? undefined : (choice) => answer(index, choice)} onMention={sticker.type === 'mention' ? () => person(sticker.userId) : undefined} onTyping={setTyping} /></div>)}
          {loading && <IonSpinner />}
        </div>
        <header><div className={`story-bars${paused || loading ? ' is-paused' : ''}`}>{group.stories.map((item, index) => <span key={item.id}><i className={index < place.story ? 'is-done' : index === place.story ? 'is-running' : ''} style={{ animationDuration: `${index === place.story ? ms : STORY_MS}ms` }} onAnimationEnd={() => move(1)} /></span>)}</div>
          <div><button type="button" className="story-who" onClick={() => person(group.person.id)}><Avatar person={group.person} size={34} /><strong translate="no">{group.person.name}<Verified person={group.person} /></strong></button><small>{ago(story.createdAt)}{story.audience !== 'followers' && <> <AudienceMark audience={story.audience} />{story.audience === 'close' && ' Mejores amigos'}</>}</small>
            {sound && <button type="button" aria-label={muted ? 'Activar sonido' : 'Quitar sonido'} onClick={() => { quiet = !muted; setMuted(!muted); }}><IonIcon icon={muted ? volumeMute : volumeHigh} /></button>}
            <button type="button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>
            <button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>
          {music && <MusicName music={music} playing={sounding === 'playing'} className="story-music" onClick={() => setNaming(true)} />}</header>
        {note && <p className="story-note" role="status">{note}</p>}
      </StageFrame></div>
      <button type="button" className="story-arrow is-back" aria-label="Historia anterior" onClick={() => move(-1)}><IonIcon icon={chevronBack} /></button><button type="button" className="story-arrow" aria-label="Historia siguiente" onClick={() => move(1)}><IonIcon icon={chevronForward} /></button></div>
    <footer>{mine ? <button type="button" className="story-views" onClick={() => void networkApi.storyViewers(story.id).then(setViewers).catch(() => setNote('No pudimos cargar esto. Inténtalo de nuevo.'))}><IonIcon icon={eyeOutline} />{story.views === 1 ? '1 persona la vio' : t`${story.views ?? 0} personas la vieron`}</button>
      : group.person.official ? <div className="story-only-like"><button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button></div>
      : <form onSubmit={reply}><input value={text} maxLength={500} aria-label="Responder a la historia" placeholder="Responder…" enterKeyHint="send" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(event) => setText(event.target.value)} />{text.trim() ? <button type="submit" aria-label="Enviar" onPointerDown={(event) => event.preventDefault()}><IonIcon icon={send} /></button> : <button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button>}</form>}</footer>
    <IonModal isOpen={Boolean(viewers)} onDidDismiss={() => setViewers(null)} initialBreakpoint={.5} breakpoints={[0, .5, .9]}>{viewers && <div className="modal-card social-form"><header><div><h2>Quién la vio</h2></div></header>{viewers.length ? <div className="settings-group">{viewers.map((viewer) => <div className="settings-row social-row" key={viewer.id}><Avatar person={viewer} /><span><strong translate="no">{viewer.name}<Verified person={viewer} /></strong>{Boolean(viewer.answers?.length) && <small translate="no">{viewer.answers?.join(' · ')}</small>}</span>{viewer.liked && <IonIcon className="viewer-like" icon={heart} aria-label="Le gustó" />}</div>)}</div> : <p>Todavía nadie. Dura 24 horas.</p>}</div>}</IonModal>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
      mine ? { text: 'Eliminar historia', role: 'destructive', handler: () => { void submit(async () => { try { await networkApi.deleteStory(story.id); onChanged(); onClose(); } catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } }); } }
        : { text: 'Reportar historia', role: 'destructive', handler: () => { window.setTimeout(() => setReporting(true), 250); } },
      { text: 'Cancelar', role: 'cancel' }]} />
    <MusicSheet music={naming && music ? music : null} onClose={() => setNaming(false)} onLeave={onClose} />
    <ReportSheet open={reporting} type="story" id={story.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onChanged(); onClose(); }} />
  </div>;
}
