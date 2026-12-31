import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { IonActionSheet, IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { addOutline, chevronBack, chevronForward, chevronUp, closeOutline, downloadOutline, ellipsisHorizontal, eyeOutline, heart, heartOutline, send, volumeHigh, volumeMute } from 'ionicons/icons';
import { t, type KeptStory, type SocialPerson, type SocialStory, type StoryGroup, type StoryResult, type StorySticker } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { cssFilter, type FilterId } from '../media/look';
import { publishedOverlay, publishedPhoto } from '../media/story';
import { savePhoto, saveVideo } from '../services/gallery';
import { StoryInsights } from './StoryInsights';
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
  if (!media?.video || broken) return <>{story.photo && <>{!media && <img className="story-blur" src={stableUrl(story.photo)} alt="" aria-hidden="true" />}<img className={media ? 'is-full' : ''} src={stableUrl(story.photo)} alt={story.body || 'Historia'} draggable={false} onLoad={onReady} onError={onReady} /></>}</>;
  const frame = media.frame ?? { x: .5, y: .5, scale: 1, rotation: 0 };
  return <><video ref={player} className="stage-base" src={stableUrl(media.video)} poster={undefined} playsInline preload="auto" aria-label={story.body || 'Video de la historia'}
    style={{ ...placed({ ...frame, scale: 1 }), width: `${frame.scale * 100}%`, filter: cssFilter(media.filter), transform: `translate(-50%, -50%) rotate(${frame.rotation}deg)${media.flip ? ' scaleX(-1)' : ''}` }}
    onLoadedMetadata={(event) => { if (start) event.currentTarget.currentTime = start; }} onPlaying={() => { onWaiting(false); onReady(); }} onWaiting={() => onWaiting(true)} onTimeUpdate={(event) => { if (event.currentTarget.currentTime >= start + (media.duration ?? 60)) event.currentTarget.pause(); }} onError={() => setBroken(true)} />
    {media.overlay && <img className="is-full" src={stableUrl(media.overlay)} alt="" draggable={false} />}</>;
}

export function StoryViewer({ groups: current, start, storyId, myId, kept, highlight, onClose, onChanged }: { /** Desde el archivo: ya no la ve nadie más. */ kept?: boolean; /** Desde el perfil: se queda fija y ya no se responde. */ highlight?: { title: string; onEdit(): void }; groups: StoryGroup[]; start: number; storyId?: string; myId: string; onClose(): void; onChanged(): void }) {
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
  const [insights, setInsights] = useState(false);
  const [lift, setLift] = useState(0);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [late, setLate] = useState(false);
  const press = useRef({ at: 0, x: 0, y: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const size = useStage(holder, typing);
  const { busy, submit } = useSubmit();
  const group = groups[place.group];
  const story = group?.stories[place.story];
  const mine = group?.person.id === myId;
  const paused = held || typing || deleting || insights || lift > 0 || saving || reporting || menu || naming || pinning || busy;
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
    // Hacia arriba sale quién la vio, pegado al dedo.
    if (held && mine) { const up = Math.abs(event.clientX - press.current.x) < -y ? Math.max(0, -y - 10) : lift > 0 ? Math.max(0, -y - 10) : 0; if (up !== lift) setLift(up); }
    if (held && surface.current) surface.current.style.transform = y > 0 ? `translateY(${y}px) scale(${1 - Math.min(.12, y / 3_000)})` : '';
  };
  const up = (event: PointerEvent) => {
    if (!held) return undefined;
    setHeld(false);
    setLift(0);
    const dx = event.clientX - press.current.x;
    const dy = event.clientY - press.current.y;
    const quick = Date.now() - press.current.at < 260;
    if (dy < -90 || (quick && dy < -40 && Math.abs(dy) > Math.abs(dx))) { if (mine) { workoutHaptics.tap(); setInsights(true); return undefined; } if (!group.person.official) { field.current?.focus(); return undefined; } }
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
      try { await sendSealed(group.person.id, { id: crypto.randomUUID(), body, replyTo: null, ref: { type: 'story', id: story.id } }); setText(''); setNote('Mensaje enviado'); }
      catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  };
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { media } = story;
      const text = media?.video ? await saveVideo({ video: { url: stableUrl(media.video), flip: media.flip }, start: media.start ?? 0, duration: media.duration ?? 15, muted: Boolean(media.muted), frame: media.frame ?? { x: .5, y: .5, scale: 1, rotation: 0 }, colors: media.colors ?? ['#23282c', '#101214'], filter: (media.filter ?? 'normal') as FilterId, overlay: await publishedOverlay(media), music: track })
        : await savePhoto(await publishedPhoto(story));
      workoutHaptics.done();
      setNote(text);
    } catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } finally { setSaving(false); }
  };
  const remove = () => void submit(async () => { try { await networkApi.deleteStory(story.id); onChanged(); onClose(); } catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } });
  const archive = (on: boolean) => void submit(async () => { try { await networkApi.archiveStory(story.id, on); onChanged(); onClose(); } catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } });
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
        <div className="story-touch" key={story.id} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => { setHeld(false); setLift(0); }}>
          <StoryMediaView story={story} paused={paused} muted={muted || Boolean(story.media?.muted)} onReady={() => setLoaded(story.id)} onWaiting={setWaiting} onBlocked={() => setMuted(true)} />
          {story.media?.guide && <GuideArt guide={story.media.guide} story />}
          {!story.media && story.body && <p translate="no">{story.body}</p>}
          {stickersOf(story).map((sticker, index) => <div key={index} className="stage-layer" style={placed(sticker)}><StickerView sticker={sticker} author={mine} result={known[index] ?? (mine ? NO_VOTES : undefined)} onAnswer={highlight || (mine && sticker.type !== 'poll') ? undefined : (choice) => answer(index, choice)} onMention={sticker.type === 'mention' ? () => person(sticker.userId) : undefined} onPost={sticker.type === 'post' ? (x) => {
            // En las orillas se avanza o regresa, como en el resto de la historia. Con el teclado, x es 0 y abre.
            const box = surface.current?.querySelector('.story-stage')?.getBoundingClientRect();
            const place = box && x ? (x - box.left) / box.width : .5;
            if (place < .25 || place > .75) return move(place < .25 ? -1 : 1);
            onClose(); window.setTimeout(() => router.push(`/social/publicacion/${sticker.postId}`), 260); } : undefined} onTyping={setTyping} /></div>)}
          {loading && <IonSpinner />}
        </div>
        <header><div className={`story-bars${paused || loading ? ' is-paused' : ''}`}>{group.stories.map((item, index) => <span key={item.id}><i className={index < place.story ? 'is-done' : index === place.story ? 'is-running' : ''} style={{ animationDuration: `${index === place.story ? ms : STORY_MS}ms` }} onAnimationEnd={() => move(1)} /></span>)}</div>
          <div><button type="button" className="story-who" onClick={() => person(group.person.id)}><Avatar person={group.person} size={34} /><strong translate="no">{group.person.name}<Verified person={group.person} /></strong></button><small>{highlight && <b className="story-highlight" translate="no">{highlight.title} </b>}{ago(story.createdAt)}{story.audience !== 'followers' && <> <AudienceMark audience={story.audience} />{story.audience === 'close' && ' Mejores amigos'}</>}</small>
            {sound && <button type="button" aria-label={muted ? 'Activar sonido' : 'Quitar sonido'} onClick={() => { quiet = !muted; setMuted(!muted); }}><IonIcon icon={muted ? volumeMute : volumeHigh} /></button>}
            <button type="button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>
            <button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>
          {music && <MusicName music={music} playing={sounding === 'playing'} className="story-music" onClick={() => setNaming(true)} />}</header>
      </StageFrame></div>
      <button type="button" className="story-arrow is-back" aria-label="Historia anterior" onClick={() => move(-1)}><IonIcon icon={chevronBack} /></button><button type="button" className="story-arrow" aria-label="Historia siguiente" onClick={() => move(1)}><IonIcon icon={chevronForward} /></button></div>
    {note && <p className="story-note" role="status">{note}</p>}
    <footer>{mine ? <div className="story-mine"><button type="button" className="story-views" onClick={() => setInsights(true)}><IonIcon icon={eyeOutline} />{story.views === 1 ? '1 persona la vio' : t`${story.views ?? 0} personas la vieron`}<IonIcon icon={chevronUp} /></button>{!story.media?.guide && <button type="button" className="media-round" aria-label="Guardar en Fotos" disabled={saving} onClick={() => void save()}>{saving ? <IonSpinner /> : <IonIcon icon={downloadOutline} />}</button>}</div>
      : group.person.official || highlight ? <div className="story-only-like"><button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button></div>
      : <form onSubmit={reply}><input ref={field} value={text} maxLength={500} aria-label="Responder a la historia" placeholder="Responder…" enterKeyHint="send" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(event) => setText(event.target.value)} />{text.trim() ? <button type="submit" aria-label="Enviar" onPointerDown={(event) => event.preventDefault()}><IonIcon icon={send} /></button> : <button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button>}</form>}</footer>
    {mine && <StoryInsights stories={group.stories} index={place.story} open={insights} lift={lift} saving={saving} onIndex={(next) => { setNote(''); setPlace({ ...place, story: next, from: 0 }); }} onClose={() => setInsights(false)} onSave={() => void save()} onDelete={() => setDeleting(true)} onLeave={onClose} />}
    <IonActionSheet isOpen={deleting} header="¿Eliminar esta historia para siempre?" subHeader="Tampoco quedará en tu archivo." onDidDismiss={() => setDeleting(false)} buttons={[{ text: 'Eliminar para siempre', role: 'destructive', handler: remove }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
      ...(mine ? [...(story.media?.guide ? [] : [{ text: 'Guardar en Fotos', handler: () => { void save(); } }]), { text: 'Ver quién la vio', handler: () => { setInsights(true); } }, ...(highlight ? [{ text: 'Editar destacada', handler: highlight.onEdit }] : [{ text: 'Destacar en mi perfil', handler: () => { window.setTimeout(() => setPinning(true), 250); } }]), ...(!kept ? [{ text: 'Archivar ahora', handler: () => archive(true) }] : (story as Partial<KeptStory>).restorable ? [{ text: 'Volver a mostrarla', handler: () => archive(false) }] : []), { text: 'Eliminar para siempre', role: 'destructive', handler: () => { window.setTimeout(() => setDeleting(true), 250); } }]
        : [{ text: 'Reportar historia', role: 'destructive', handler: () => { window.setTimeout(() => setReporting(true), 250); } }]),
      { text: 'Cancelar', role: 'cancel' }]} />
    <IonModal isOpen={pinning} onDidDismiss={() => setPinning(false)}>{pinning && <PinStory story={story} me={group.person} onClose={() => setPinning(false)} onDone={(text) => { setPinning(false); setNote(text); }} />}</IonModal>
    <MusicSheet music={naming && music ? music : null} onClose={() => setNaming(false)} onLeave={onClose} />
    <ReportSheet open={reporting} type="story" id={story.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onChanged(); onClose(); }} />
  </div>;
}
