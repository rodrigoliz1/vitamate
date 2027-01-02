import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { useBackTo } from '../services/useBack';
import { alertCircle, call as callIcon, callOutline, playSharp, videocam, videocamOutline, arrowRedo, arrowUndo, arrowUp, downloadOutline, cameraOutline, chatbubbleEllipsesOutline, checkmark, checkmarkDone, closeOutline, chevronForward, copyOutline, createOutline, gameControllerOutline, searchOutline, ellipsisHorizontal, fitnessOutline, eyeOffOutline, eyeOutline, flagOutline, heart, hourglassOutline, informationCircleOutline, lockClosedOutline, micOutline, notificationsOffOutline, pencilOutline, peopleOutline, timeOutline, trashOutline } from 'ionicons/icons';
import { useLocation, useParams } from 'react-router-dom';
import { arrivedUntil, canEdit, GAME_NAMES, messageState, localDateKey, type BoardGame, type SocialConnection, mergeMessages, sportOf, t, translate, dateText, uiLocale, VOICE_SECONDS, type CallRef, type Chat, type ChatEvent, type ChatMessage, type SharedWorkout, type ChatSummary, type ReactionKind, type SocialPerson } from '@vitamate/domain';
import { setBadge } from '../services/inbox';
import { connectTyping, isLive, listenLive } from '../services/live';
import { setKeyboardAccessory, setNativeTheme } from '../services/nativePlatform';
import { networkApi } from '../services/network';
import { gamesApi } from '../services/games';
import { syncCoins } from '../services/coins';
import { editSealed, openChat, openChats, openOnce, openRequests, openTemporary, type OnceView } from '../seal/chats';
import { openRef, useFile } from '../seal/files';
import { peerState, useSeal } from '../seal/keys';
import { ChatSeal, CodeNudge, PeerChanged, SealGate, SealNote } from '../seal/SealUi';
import { workoutHaptics } from '../services/workoutActivity';
import type { PrivateLog } from '../state/usePrivate';
import type { SocialState } from '../state/useSocial';
import type { WorkoutSession } from '@vitamate/domain';
import { ChatCamera, type ChatFilm, type ChatMedia } from '../media/ChatCamera';
import { RecordBar, VoicePlayer } from '../media/VoiceNote';
import { useVoiceNote, type Recording } from '../media/voice';
import { plainFetch } from '../services/video';
import { PhotoViewer } from '../media/Zoom';
import { openPath } from '../services/navigate';
import type { Picked } from '../media/pick';
import { takeHandOff } from '../media/shared';
import { VitaSticker } from '../stickers/art';
import { keepSticker } from '../stickers/library';
import { StickerPanel, type StickerPick } from '../stickers/Panel';
import { stableUrl, useRemote } from './data';
import { canForward, ForwardSheet } from './Forward';
import { GroupInfo, membersText, NewGroup } from './Groups';
import { placeCall } from './calls';
import { dropOutgoing, sendOutgoing, useOutbox } from './outbox';
import { keepDraft, readDraft } from './drafts';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { MessageInfo } from './MessageInfo';
import { AcceptWorkout, ActivityForm, WorkoutCard, type NewActivity } from './ActivityForm';
import { PrivateCard, PrivateSpace } from './PrivateSpace';
import { ago, CardArt, ReportSheet, Rich } from './PostCard';
import { errorText, Sheet } from './Sheets';
import { ProductCardIn } from './Links';
import { PairFlame } from './Streak';
import { GameCard, MentionCard } from './ChatCards';
import { RequestBar } from './Requests';
import { BlockSheet } from './Sheets';
import { Avatar, burst, Name, REACTIONS, SheetFrame, toneOf, Verified } from './ui';
import { useHoldToClear, usePullToToggle } from './usePullToToggle';
import { useHiddenTabs } from './useHiddenTabs';

/** El menú de juegos sólo se carga cuando alguien quiere jugar. */
const ChatInvite = lazy(() => import('../games/Hub').then((module) => ({ default: module.ChatInvite })));

const preview = (message: ChatMessage) => message.deleted ? 'Mensaje eliminado' : message.unreadable ? 'Mensaje cifrado' : message.event ? eventText(message, message.event) : message.temporary ? 'Mensaje temporal' : message.sticker ? 'Sticker' : message.ref?.type === 'workout' ? message.ref.workout ? t`Ejercicio: ${translate(sportOf(message.ref.workout.sport).name)}` : 'Ejercicio juntos' : message.ref?.type === 'call' ? callText(message.ref, message.mine) : message.ref?.type === 'private' ? 'Mensaje privado' : message.ref?.type === 'mention' ? message.mine ? 'Le mencionaste en tu historia' : 'Te mencionó en su historia' : message.ref?.type === 'game' ? message.ref.match ? t`Partida: ${translate(GAME_NAMES[message.ref.match.game])}` : 'Partida' : message.once ? message.once.video ? 'Video para ver una vez' : 'Foto para ver una vez' : message.body ? message.body : message.voice ? 'Nota de voz' : message.film ? 'Video' : message.photos ? t`${message.photos.length} fotos` : message.photo ? 'Foto' : message.ref?.type === 'post' ? message.ref.post?.reel ? 'Reel' : 'Publicación' : 'Historia';
const callText = ({ video, state }: CallRef, mine: boolean) => state === 'ended' ? video ? 'Videollamada' : 'Llamada' : state === 'declined' ? mine ? 'No contestó' : 'Llamada rechazada' : mine ? 'Sin respuesta' : video ? 'Videollamada perdida' : 'Llamada perdida';
const lasted = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
/** Sólo lo que escribió una persona se deja sin traducir. */
const isWritten = (message: ChatMessage) => Boolean(message.body && !message.unreadable && !message.deleted && !message.temporary && !message.once);
function eventText(message: ChatMessage, event: ChatEvent): string {
  const { mine } = message;
  const name = message.from?.name ?? '';
  switch (event.type) {
    case 'created': return mine ? 'Creaste el grupo' : t`${name} creó el grupo`;
    case 'left': return mine ? 'Saliste del grupo' : t`${name} salió del grupo`;
    case 'photo': return mine ? 'Cambiaste la foto del grupo' : t`${name} cambió la foto del grupo`;
    case 'added': return mine ? t`Agregaste a ${event.name}` : t`${name} agregó a ${event.name}`;
    case 'removed': return mine ? t`Quitaste a ${event.name}` : t`${name} quitó a ${event.name}`;
    case 'renamed': return mine ? t`Cambiaste el nombre a «${event.name}»` : t`${name} cambió el nombre a «${event.name}»`;
    default: return '';
  }
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Ticks({ message, readAt, arrived = 0 }: { message: Pick<ChatMessage, 'createdAt' | 'receipt'>; readAt: string | null; arrived?: number }) {
  const state = messageState(message, readAt, arrived);
  return <IonIcon className={`ticks${state === 'seen' ? ' is-read' : ''}`} icon={state === 'sent' ? checkmark : checkmarkDone} aria-label={state === 'seen' ? 'Leído' : state === 'arrived' ? 'Entregado' : 'Enviado'} />;
}

export function ChatsPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [, toast] = useToast();
  const [picking, setPicking] = useState(false);
  const [grouping, setGrouping] = useState(false);
  const { data, error, refresh } = useRemote(`chats:${social.userId}`, openChats);
  const requests = useRemote(`chat-requests:${social.userId}`, openRequests);
  const reload = requests.refresh;
  const { status } = useSeal();
  // Al abrir los chats con el código, lo que estaba cerrado se vuelve a leer.
  useEffect(() => { if (status === 'ready') void refresh(); }, [status, refresh]);
  useIonViewDidEnter(() => { void refresh(); void reload(); });
  useEffect(() => listenLive(() => { if (window.location.pathname === '/social/mensajes') { void refresh(); void reload(); } }), [refresh, reload]);
  const friends = social.overview?.friends ?? [];
  const open = (id: string) => router.push(`/social/mensajes/${id}`);
  const start = () => setPicking(true);
  const asked = requests.data ?? [];
  const fresh = asked.filter(({ unread }) => unread > 0).length;
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar title="Mensajes"><button type="button" aria-label="Mensaje nuevo" onClick={start}><IonIcon icon={createOutline} /></button></NavBar><SealGate /><CodeNudge />
      {asked.length > 0 && <button type="button" className={`requests-row${fresh ? ' is-new' : ''}`} onClick={() => router.push('/social/mensajes/solicitudes')}><span className={`requests-faces${asked[1] ? ' is-two' : ''}`}>{asked[1] && <Avatar person={asked[1].person} size={36} />}<Avatar person={asked[0].person} size={asked[1] ? 36 : 46} /></span><span><strong>Solicitudes de mensaje</strong><small>{asked.length === 1 ? '1 persona quiere escribirte' : t`${asked.length} personas quieren escribirte`}</small></span>{fresh > 0 && <b>{fresh}</b>}<IonIcon icon={chevronForward} /></button>}
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={6} /> : data.length ? <div className="chat-list">{data.map((chat) => <ChatRow key={chat.person.id} chat={chat} draft={readDraft(social.userId ?? '', chat.person.id)} onOpen={() => open(chat.person.id)} />)}</div>
        : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={chatbubbleEllipsesOutline} /></span><h2>Escríbele a alguien</h2><p>Platica con tus amigos, mándales fotos y pónganse de acuerdo para entrenar.</p><button type="button" className="pill-button is-primary" onClick={start}>Mensaje nuevo</button></section>}
    </main></IonContent>
    <Sheet open={picking} onClose={() => setPicking(false)}><SheetFrame title="Mensaje nuevo" onClose={() => setPicking(false)}><button type="button" className="settings-group settings-row group-action" onClick={() => { setPicking(false); window.setTimeout(() => setGrouping(true), 320); }}><IonIcon icon={peopleOutline} />Crear un grupo</button><WriteTo friends={friends} onPick={(id) => { setPicking(false); open(id); }} /></SheetFrame></Sheet>
    <Sheet open={grouping} onClose={() => setGrouping(false)}><NewGroup friends={friends} onClose={() => setGrouping(false)} onCreated={(id) => { setGrouping(false); open(id); }} /></Sheet>{toast}</IonPage>;
}

/** Tus amigos y, al escribir un nombre, cualquier persona: a quien no es tu amigo le llega como solicitud. */
function WriteTo({ friends, onPick }: { friends: SocialPerson[]; onPick(id: string): void }) {
  const [value, setValue] = useState('');
  const [found, setFound] = useState<{ query: string; people: SocialConnection[] } | null>(null);
  const query = value.trim().replace(/^@/, '');
  useEffect(() => {
    if (query.length < 2) return undefined;
    let active = true;
    const timer = window.setTimeout(() => { networkApi.search(query).then((people) => { if (active) setFound({ query, people }); }, () => { if (active) setFound({ query, people: [] }); }); }, 240);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);
  const needle = query.toLocaleLowerCase();
  const known = needle ? friends.filter(({ name, username }) => name.toLocaleLowerCase().includes(needle) || username.toLocaleLowerCase().includes(needle)) : friends;
  const others = query.length > 1 ? (found?.people ?? []).filter(({ id, official, relation }) => !official && relation !== 'friend' && !friends.some((friend) => friend.id === id)) : [];
  const row = (person: SocialPerson, note?: string) => <button type="button" className="settings-row social-row" key={person.id} onClick={() => onPick(person.id)}><Avatar person={person} /><Name person={person}>{note && <><span translate="no">{`@${person.username}`}</span>{` · ${translate(note)}`}</>}</Name></button>;
  return <><label className="people-search write-search"><IonIcon icon={searchOutline} aria-hidden="true" /><input type="search" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={60} placeholder="Buscar a alguien" aria-label="Buscar a alguien" value={value} onChange={(event) => setValue(event.target.value)} /></label>
    {known.length > 0 && <div className="settings-group">{known.map((person) => row(person))}</div>}
    {others.length > 0 && <><h3>Más personas</h3><div className="settings-group">{others.map((person) => row(person, 'Le llegará como solicitud'))}</div></>}
    {!known.length && !others.length && <p className="social-note">{query.length < 2 ? 'Busca por nombre o username.' : found?.query === query ? 'No encontramos a nadie con ese nombre.' : 'Buscando…'}</p>}</>;
}

export function ChatRow({ chat, draft, onOpen }: { chat: ChatSummary; draft: string; onOpen(): void }) {
  const last = chat.last?.empty ? null : chat.last;
  const waiting = chat.fleeting?.unread ?? 0;
  const line = last ? preview(last) : chat.fleeting?.total ? 'Chat temporal' : 'Sin mensajes';
  const author = chat.group && last && !last.mine && !last.event && !last.deleted ? last.from?.name : '';
  return <button type="button" className={`chat-row${chat.unread || waiting ? ' is-unread' : ''}`} onClick={onOpen}><Avatar person={chat.person} size={54} /><span><strong translate="no">{chat.person.name}<Verified person={chat.person} /><PairFlame streak={chat.streak} /></strong><small>{draft ? null : last?.mine && !last.deleted && !last.event && <Ticks message={last} readAt={chat.readAt} />}{draft ? <><em className="chat-draft">Borrador:</em> <span translate="no">{draft}</span></> : last && isWritten(last) ? <span translate="no">{author ? `${author}: ${line}` : line}</span> : <span>{author ? `${author}: ${translate(line)}` : line}</span>}</small></span>
    <span className="chat-row-side">{(last || chat.fleeting?.at) && <time>{ago(waiting && chat.fleeting?.at ? chat.fleeting.at : (last?.createdAt ?? chat.fleeting?.at)!)}</time>}{waiting > 0 && <b className="is-fleeting" aria-label={t`${waiting} temporales sin leer`}><IonIcon icon={hourglassOutline} />{waiting}</b>}{chat.unread > 0 ? <b>{chat.unread > 99 ? '99+' : chat.unread}</b> : chat.muted ? <IonIcon icon={notificationsOffOutline} aria-label="Silenciado" /> : null}</span></button>;
}

const LIVE_MS = 25_000;
const POLL_MS = 4_000;
const TYPING_MS = 4_000;
const PAGE = 40;

/** Lo que el chat necesita del historial propio para el ejercicio con amigos. */
export interface Training { weightKg: number; sessions: WorkoutSession[]; add(activity: NewActivity): void }

export function ChatPage({ social, training, log }: { social: SocialState; training: Training; log: PrivateLog }) {
  const { id } = useParams<{ id: string }>();
  return <Conversation key={id} id={id} social={social} training={training} log={log} />;
}

function Conversation({ id, social, training, log }: { id: string; social: SocialState; training: Training; log: PrivateLog }) {
  const backTo = useBackTo();
  const router = useIonRouter();
  const [say, toast] = useToast();
  const me = social.userId ?? '';
  const known = social.overview?.friends.find((friend) => friend.id === id);
  // El chat temporal es otro espacio: tiene sus propios mensajes y nunca se mezclan.
  const asked = new URLSearchParams(useLocation().search).get('temporal') === '1';
  const [temporary, setTemporary] = useState(asked);
  useEffect(() => { if (asked) setTemporary(true); }, [asked]);
  const { data: chat, error, refresh, update } = useRemote<Chat>(`chat:${me}:${id}${temporary ? ':temporal' : ''}`, () => temporary ? openTemporary(id) : openChat(id));
  const seal = useSeal();
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [ended, setEnded] = useState(false);
  const outbox = useOutbox(me, id);
  const pending = useMemo(() => outbox.filter(({ message }) => Boolean(message.temporary) === temporary), [outbox, temporary]);
  const [text, setText] = useState('');
  const keep = (next: string) => { if (!temporary) keepDraft(me ?? '', id, next); };
  // Lo que dejó a medias sigue ahí al volver.
  useEffect(() => { if (!asked) setText((now) => now || readDraft(me ?? '', id)); }, [asked, me, id]);
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState<{ message: ChatMessage; box: DOMRect } | null>(null);
  const [options, setOptions] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  /** Abierta con lo que ya se eligió; vacía, con la cámara. */
  const [camera, setCamera] = useState<Picked[] | null>(null);
  const place = useLocation();
  useEffect(() => {
    if (place.pathname !== `/social/mensajes/${id}` || !new URLSearchParams(place.search).has('compartido')) return;
    const items = takeHandOff();
    if (items.length) setCamera(items);
    openPath(`/social/mensajes/${id}`, true);
  }, [place.pathname, place.search, id]);
  const [film, setFilm] = useState<ChatMessage | null>(null);
  const [photo, setPhoto] = useState<{ list: string[]; index: number } | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [once, setOnce] = useState<OnceView | null>(null);
  const [opening, setOpening] = useState('');
  const [info, setInfo] = useState(false);
  /** Eliminados sólo para mí: una respuesta pedida antes ya no los regresa. */
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [detail, setDetail] = useState('');
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [away, setAway] = useState(false);
  const [visible, setVisible] = useState(false);
  const [moving, setMoving] = useState<'new' | SharedWorkout | null>(null);
  const [secret, setSecret] = useState(false);
  /** «pick» deja elegir el juego; una revancha ya trae cuál. */
  const [playing, setPlaying] = useState<'pick' | BoardGame | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [sealing, setSealing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const channel = useRef<ReturnType<typeof connectTyping> | null>(null);
  const loadingOlder = useRef(false);
  const read = useRef('');
  const { check } = social;
  useHiddenTabs();
  useIonViewDidEnter(() => { setVisible(true); setKeyboardAccessory(false); void refresh(); });
  useIonViewWillLeave(() => { setVisible(false); setKeyboardAccessory(true); });
  useEffect(() => { if (seal.status === 'ready') { setOlder([]); void refresh(); } }, [seal.status, refresh]);

  // Lo nuevo llega por señal; el reloj es el respaldo.
  useEffect(() => {
    if (!visible) return undefined;
    let last = Date.now();
    const reload = () => { last = Date.now(); void refresh(); };
    const stop = listenLive(({ event, actor }) => { if (event === 'poll' || !actor || actor === id) reload(); });
    const timer = window.setInterval(() => { if (!document.hidden && Date.now() - last >= (isLive() ? LIVE_MS : POLL_MS)) reload(); }, 1_000);
    const resume = () => { if (!document.hidden) reload(); };
    document.addEventListener('visibilitychange', resume);
    return () => { stop(); window.clearInterval(timer); document.removeEventListener('visibilitychange', resume); };
  }, [visible, id, refresh]);
  const isGroup = Boolean(chat?.group);
  useEffect(() => { if (!visible || !temporary) return undefined; setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, [visible, temporary]);
  useEffect(() => {
    if (!visible || !me || isGroup) return undefined;
    let timer = 0;
    channel.current = connectTyping(me, id, () => { setTyping(true); window.clearTimeout(timer); timer = window.setTimeout(() => setTyping(false), TYPING_MS); });
    return () => { window.clearTimeout(timer); channel.current?.close(); channel.current = null; setTyping(false); };
  }, [visible, me, id, isGroup]);

  const messages = useMemo(() => mergeMessages(mergeMessages(temporary ? [] : older, chat?.messages ?? []), pending.filter(({ message }) => !chat?.messages.some((item) => item.id === message.id)).map(({ message }) => message)).filter((message) => !gone.has(message.id)), [older, chat, pending, temporary, gone]);
  const arrived = useMemo(() => arrivedUntil(messages), [messages]);
  const detailed = messages.find((message) => message.id === detail);
  // Conserva las páginas viejas aunque la primera página avance.
  // Si llegó más de una página de golpe, unirlas dejaría un hueco: se empieza de nuevo.
  useEffect(() => {
    if (!chat || chat.temporary) return;
    const ids = new Set(chat.messages.map((message) => message.id));
    const gap = chat.messages.length >= PAGE && older.length > 0 && !older.some((message) => ids.has(message.id));
    if (gap) setEnded(false);
    setOlder((current) => gap ? chat.messages : mergeMessages(current, chat.messages));
  // Sólo al llegar una respuesta nueva.
  }, [chat]);
  useEffect(() => {
    if (!chat) return;
    const sent = pending.filter(({ state }) => state === 'sent').map(({ message }) => message);
    if (sent.length) update((current) => ({ ...current, messages: mergeMessages(sent, current.messages) }));
    const arrived = pending.filter(({ state, message }) => state === 'sent' || chat.messages.some((item) => item.id === message.id)).map(({ message }) => message.id);
    if (arrived.length) dropOutgoing(me, id, arrived);
  }, [chat, pending, update, me, id]);
  const received = [...(chat?.messages ?? [])].reverse().find(({ mine }) => !mine);
  useEffect(() => {
    if (!received || !visible || document.hidden || read.current === received.id) return;
    read.current = received.id;
    setTyping(false);
    void (temporary ? networkApi.readTemporary : networkApi.readChat)(id, received.createdAt).then(() => { setBadge(Math.max(0, social.counts.chats + social.counts.notices - 1), id); return check(); }).catch(() => { read.current = ''; });
  }, [received, visible, id, check, social.counts, temporary]);

  const bottom = useCallback((smooth = true) => list.current?.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' }), []);
  const newest = messages[messages.length - 1];
  useLayoutEffect(() => { if (newest?.mine) bottom(); }, [newest?.id, newest?.mine, bottom]);
  const scrolled = () => {
    const element = list.current;
    if (!element) return;
    // La lista está anclada abajo: subir da valores negativos.
    setAway(element.scrollTop < -320);
    if (temporary || ended || loadingOlder.current || !messages.length || (chat?.messages.length ?? 0) < PAGE) return;
    if (element.scrollHeight + element.scrollTop - element.clientHeight > 500) return;
    loadingOlder.current = true;
    openChat(id, messages[0].createdAt).then((next) => { if (next.messages.length < PAGE) setEnded(true); setOlder((current) => mergeMessages(next.messages, current)); loadingOlder.current = false; }, () => window.setTimeout(() => { loadingOlder.current = false; }, 3_000));
  };

  const deliver = async (item: (typeof pending)[number]) => { const reason = await sendOutgoing(me, id, item); if (reason) say(errorText(reason)); else if (!chat?.open) void refresh(); };
  const compose = ({ body = '', images = [], voice, film: shot, single = false, sticker }: { sticker?: StickerPick; body?: string; images?: string[]; voice?: Recording; film?: ChatFilm; single?: boolean }) => {
    const key = crypto.randomUUID();
    const message: ChatMessage = { id: key, mine: true, createdAt: new Date(Math.max(Date.now(), newest ? Date.parse(newest.createdAt) + 1 : 0)).toISOString(), deleted: false, body, photo: single ? null : images[0] ?? null, ref: null, reactions: [],
      replyTo: reply ? { id: reply.id, mine: reply.mine, name: reply.from?.name, body: reply.body ?? '', hasPhoto: Boolean(reply.photo), hasVoice: Boolean(reply.voice), hasVideo: Boolean(reply.film), hasSticker: Boolean(reply.sticker), deleted: reply.deleted } : null,
      ...(images.length > 1 ? { photos: images } : {}), ...(voice ? { voice: { clip: voice.url, seconds: voice.seconds, peaks: voice.peaks } } : {}), ...(shot && !single ? { film: { video: shot.clip.url, start: shot.start, seconds: shot.length, ratio: shot.clip.width / shot.clip.height, flip: Boolean(shot.clip.flip), muted: shot.muted } } : {}), ...(sticker ? { sticker: 'id' in sticker ? { id: sticker.id } : { image: URL.createObjectURL(sticker.image) } } : {}), ...(single ? { once: { opened: false, ...(shot ? { video: true } : {}) } } : {}), ...(temporary ? { temporary } : {}) };
    setReply(null);
    void deliver({ message, previews: images, voice, film: shot, ...(sticker && 'image' in sticker ? { sticker: sticker.image } : {}), state: 'sending', draft: { ...(sticker && 'id' in sticker ? { sticker: { id: sticker.id } } : {}), id: key, body, replyTo: message.replyTo?.id ?? null, ref: null, ...(message.replyTo ? { quote: { body: message.replyTo.body.slice(0, 140), photo: message.replyTo.hasPhoto, voice: message.replyTo.hasVoice, video: message.replyTo.hasVideo, sticker: message.replyTo.hasSticker } } : {}), ...(single ? { once: true } : {}), ...(temporary ? { temporary } : {}) } });
  };
  const sendMedia = ({ photos, film: shot, body, once: single }: ChatMedia) => { setCamera(null); compose({ body, images: shot ? [shot.cover] : photos, film: shot, single }); if (text) clearField(false); };
  const saveSticker = async (message: ChatMessage) => { try { if (!message.sticker?.image) return; await keepSticker(me, await (await plainFetch(await openRef(message.sticker.image))).blob()); say('Guardado en tus stickers.'); } catch (reason) { say(errorText(reason)); } };
  const voice = useVoiceNote({ limit: VOICE_SECONDS, onDone: (recording) => compose({ voice: recording }), onError: say });
  const clearField = (focus = true) => { if (editing) setText(temporary ? '' : readDraft(me ?? '', id)); else { setText(''); keep(''); } if (field.current) { field.current.style.height = 'auto'; if (focus) field.current.focus(); } };
  const patch = (key: string, change: (message: ChatMessage) => ChatMessage) => { const apply = (items: ChatMessage[]) => items.map((item) => item.id === key ? change(item) : item); setOlder(apply); update((current) => ({ ...current, messages: apply(current.messages) })); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    workoutHaptics.tap();
    if (editing) {
      const before = editing;
      setEditing(null);
      clearField();
      if (body === before.body) return;
      patch(before.id, (message) => ({ ...message, body, edited: true }));
      editSealed(id, before, body).then((saved) => patch(before.id, () => saved)).catch((reason) => { patch(before.id, () => before); say(errorText(reason)); });
      return;
    }
    compose({ body });
    clearField();
  };
  const edit = (message: ChatMessage) => { setReply(null); setEditing(message); setText(message.body ?? ''); window.setTimeout(() => { const element = field.current; if (!element) return; element.focus(); element.style.height = 'auto'; element.style.height = `${element.scrollHeight}px`; element.setSelectionRange(element.value.length, element.value.length); }, 50); };
  const see = async (message: ChatMessage) => {
    if (opening) return;
    setOpening(message.id);
    try { const view = await openOnce(message.id); setOnce(view); patch(message.id, (current) => ({ ...current, once: { ...current.once, opened: true } })); } catch (reason) { say(errorText(reason)); void refresh(); } finally { setOpening(''); }
  };
  const closeOnce = () => { if (once && 'video' in once) URL.revokeObjectURL(once.video); setOnce(null); };
  const canFade = Boolean((chat ? chat.friends ?? chat.open : known) && !isGroup);
  /** Todavía no acepta: sólo puede recibir texto. */
  const asking = chat && !chat.open ? chat.request ?? 'closed' : null;
  const plainOnly = asking === 'none' || asking === 'sent';
  /** Entrar y salir es sólo de quien lo hace, y no borra nada. */
  const fade = () => { workoutHaptics.done(); setReply(null); if (editing) { setEditing(null); clearField(false); } read.current = ''; setTemporary(!temporary); if (temporary && asked) router.push(`/social/mensajes/${id}`, 'none', 'replace'); };
  const pull = usePullToToggle(list, canFade && !voice.recording, fade);
  const wipe = async () => {
    const before = chat?.messages ?? [];
    dropOutgoing(me, id, pending.map(({ message }) => message.id));
    update((current) => ({ ...current, messages: [] }));
    try { await networkApi.clearTemporary(id); workoutHaptics.done(); say('Vaciaste tu chat temporal. La otra persona conserva el suyo.'); await refresh(); } catch (reason) { update((current) => ({ ...current, messages: before })); say(errorText(reason)); }
  };
  const wiping = useHoldToClear(list, temporary && messages.length > 0 && !voice.recording, () => void wipe());
  const react = async (message: ChatMessage, kind: ReactionKind) => {
    const before = message.reactions ?? [];
    const next = before.some((item) => item.mine && item.kind === kind) ? null : kind;
    const apply = (reactions: ChatMessage['reactions']) => patch(message.id, (item) => ({ ...item, reactions }));
    apply([...before.filter(({ mine }) => !mine), ...(next ? [{ kind: next, mine: true }] : [])]);
    if (next) workoutHaptics.tap();
    try { await networkApi.react(message.id, next); } catch (reason) { apply(before); say(errorText(reason)); }
  };
  const remove = async (message: ChatMessage) => {
    try { await networkApi.deleteMessage(message.id); if (message.temporary) { update((current) => ({ ...current, messages: current.messages.filter((item) => item.id !== message.id) })); return; } patch(message.id, ({ id: key, mine, createdAt, from }) => ({ id: key, mine, createdAt, from, deleted: true })); } catch (reason) { say(errorText(reason)); }
  };
  const hide = async (message: ChatMessage) => {
    setGone((current) => new Set([...current, message.id]));
    try { await networkApi.hideMessage(message.id); update((current) => ({ ...current, messages: current.messages.filter((item) => item.id !== message.id) })); } catch (reason) { setGone((current) => new Set([...current].filter((item) => item !== message.id))); say(errorText(reason)); }
  };
  const setting = async (changes: { muted?: boolean; clear?: boolean }, done: string) => {
    try { await networkApi.chatOptions(id, changes); if (changes.clear) { setOlder([]); setEnded(true); update((current) => ({ ...current, messages: [] })); } await refresh(); say(done); } catch (reason) { say(errorText(reason)); }
  };
  const person: SocialPerson | undefined = chat?.person ?? known;
  const savedWorkouts = useMemo(() => new Set(training.sessions.flatMap(({ shared }) => shared ? [shared.id] : [])), [training.sessions]);
  // Lo que ya está aceptado y falta guardar se recoge una vez.
  const collected = useRef(new Set<string>());
  useEffect(() => {
    if (!log.settings.on) return;
    const fresh = (chat?.messages ?? []).filter(({ mine, ref }) => !mine && ref?.type === 'private' && ref.kind === 'entry' && ref.status === 'accepted' && !collected.current.has(ref.id));
    if (!fresh.length) return;
    for (const { ref } of fresh) if (ref?.type === 'private') collected.current.add(ref.id);
    void log.sync();
  }, [chat, log]);
  const answerPrivate = async (message: ChatMessage, accept: boolean) => {
    if (message.ref?.type !== 'private') return;
    const { kind, id: key } = message.ref;
    if (kind === 'couple') await networkApi.answerCouple(id, accept); else await networkApi.answerPrivate(key, accept);
    if (accept) { if (!log.settings.on) log.set({ on: true }); await log.sync(); say(kind === 'couple' ? 'Listo, ya está activo.' : 'Guardado en tu calendario.'); workoutHaptics.done(); }
    await refresh();
  };
  const answerGame = async (message: ChatMessage, accept: boolean) => {
    if (message.ref?.type !== 'game') return;
    const { id: key, match } = message.ref;
    try { await gamesApi.answer(key, accept); if (match?.stake) void syncCoins(true); if (accept) { workoutHaptics.done(); router.push(`/juegos/partida/${key}`); } } catch (reason) { say(errorText(reason)); }
    await refresh();
  };
  const answerRequest = async (accept: boolean) => {
    try { await networkApi.answerRequest(id, accept); workoutHaptics.done(); void check(); if (!accept) { backTo('/social/mensajes/solicitudes'); return; } read.current = ''; await refresh(); } catch (reason) { say(errorText(reason)); }
  };
  const cardFor = (message: ChatMessage): ReactNode => message.deleted ? null : message.ref?.type === 'workout' ? <WorkoutCard workout={message.ref.workout} mine={message.mine} saved={savedWorkouts.has(message.ref.id)} onAccept={() => { if (message.ref?.type === 'workout' && message.ref.workout) setMoving(message.ref.workout); }}
      onDecline={() => { if (message.ref?.type === 'workout') void networkApi.answerWorkout(message.ref.id, false).then(refresh).catch((reason) => say(errorText(reason))); }} />
    : message.ref?.type === 'call' ? <CallCard item={message.ref} mine={message.mine} onCall={() => { if (person && message.ref?.type === 'call') void placeCall(person, message.ref.video, say); }} />
    : message.ref?.type === 'private' ? <PrivateCard item={message.ref} mine={message.mine} name={person?.name ?? ''} onAnswer={(accept) => answerPrivate(message, accept)} onBlock={async () => { await networkApi.mutePrivate(id, true); await refresh(); say('Bloqueado. Ya no recibirás solicitudes privadas de esta persona.'); }} />
    : message.ref?.type === 'mention' ? <MentionCard item={message.ref} mine={message.mine} onOpen={() => router.push(`/social?historia=${message.ref?.type === 'mention' ? message.ref.id : ''}`)} onShare={() => router.push(`/social?compartir=${message.ref?.type === 'mention' ? message.ref.id : ''}`)} />
    : message.ref?.type === 'game' ? <GameCard item={message.ref} mine={message.mine} onAnswer={(accept) => answerGame(message, accept)} onOpen={() => { if (message.ref?.type === 'game') router.push(`/juegos/partida/${message.ref.id}`); }} onAgain={() => { if (message.ref?.type === 'game' && message.ref.match) setPlaying(message.ref.match.game); }} /> : null;
  const canWrite = (chat ? chat.open || asking === 'none' || (asking === 'sent' && (chat.left ?? 0) > pending.filter(({ state }) => state === 'sending').length) : Boolean(known)) && seal.status !== 'locked' && seal.status !== 'failed';
  const changed = chat ? (chat.group?.members ?? [chat.person]).filter((member) => member.id !== me && peerState(member.id).changed) : [];

  return <IonPage className={`app-page chat-page${temporary ? ' is-temporary' : ''}`}><IonContent fullscreen scrollY={false}><main className="chat-shell">
    <NavBar back={asking === 'received' ? '/social/mensajes/solicitudes' : '/social/mensajes'} title={person ? <button type="button" className="chat-person" onClick={() => { if (isGroup) setInfo(true); else router.push(`/social/persona/${id}`); }}><Avatar person={person} size={36} /><span><strong translate="no">{person.name}<Verified person={person} /><PairFlame streak={chat?.streak} /></strong><small className={typing ? 'is-typing' : ''}>{typing ? 'Escribiendo…' : chat?.group ? membersText(chat.group.members.length) : known?.activeToday ? 'Hoy ya tuvo actividad' : <span translate="no">{`@${person.username}`}</span>}</small></span></button> : ''}>{canFade && person && <><button type="button" aria-label="Llamar" onClick={() => void placeCall(person, false, say)}><IonIcon icon={callOutline} /></button><button type="button" aria-label="Videollamada" onClick={() => void placeCall(person, true, say)}><IonIcon icon={videocamOutline} /></button></>}{chat && <button type="button" aria-label="Opciones del chat" onClick={() => setOptions(true)}><IonIcon icon={ellipsisHorizontal} /></button>}</NavBar>
    {temporary && <div className="chat-room"><IonIcon icon={hourglassOutline} /><span><strong>Chat temporal</strong><small>Cada mensaje dura 24 horas. Para vaciarlo antes, desliza hacia abajo y sostén 5 segundos.</small></span><button type="button" onClick={fade}>Salir</button></div>}
    <SealGate />{changed.length > 0 && <PeerChanged people={changed} onCompare={isGroup ? undefined : () => setSealing(true)} />}
    <div className="chat-scroll" ref={list} onScroll={scrolled}><div className="chat-messages" role="log" aria-label="Mensajes">
      {!chat && !messages.length ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <div className="social-loading"><IonSpinner aria-label="Cargando" /></div> : !messages.length && person ? <div className="chat-empty"><Avatar person={person} size={76} /><strong translate="no">{person.name}<Verified person={person} /></strong><p>{temporary ? 'Lo que escriban aquí no aparece en el chat normal y se borra en 24 horas.' : asking === 'none' ? 'Todavía no son amigos. Tu mensaje le llegará como solicitud y podrás mandarle hasta 3 mientras decide.' : canWrite ? 'Todavía no hay mensajes. Rompe el hielo.' : 'Todavía no hay mensajes.'}</p></div> : null}
      {chat && (temporary || ended || (chat.messages.length < PAGE && older.length < PAGE)) && <SealNote onOpen={() => setSealing(true)} />}
      {messages.map((message, index) => {
        const before = messages[index - 1];
        const after = messages[index + 1];
        const day = localDateKey(new Date(message.createdAt));
        const newDay = !before || localDateKey(new Date(before.createdAt)) !== day;
        const joins = (other?: ChatMessage) => Boolean(other && other.mine === message.mine && !other.event && other.from?.id === message.from?.id && Math.abs(Date.parse(other.createdAt) - Date.parse(message.createdAt)) < 120_000);
        const waiting = pending.find((item) => item.message.id === message.id);
        return <div key={message.id} className="chat-item">{newDay && <p className="chat-day">{dayLabel(day)}</p>}
          {message.event ? <p className="chat-event">{eventText(message, message.event)}</p> : <Bubble message={message} card={cardFor(message)} name={person?.name ?? ''} group={isGroup} opening={opening === message.id} first={newDay || !joins(before)} last={!joins(after)} readAt={chat?.readAt ?? null} arrived={arrived} state={waiting ? waiting.state : 'sent'} hidden={menu?.message.id === message.id}
            onMenu={(box) => { workoutHaptics.tap(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setMenu({ message, box }); }} onInfo={() => setDetail(message.id)} onReply={() => { setReply(message); field.current?.focus(); }} onHeart={(origin) => { if (!message.reactions?.some((item) => item.mine && item.kind === 'heart')) burst(origin, heart); void react(message, 'heart'); }} onRetry={() => { if (waiting) void deliver(waiting); }} onPhoto={(url, all) => setPhoto({ list: all, index: Math.max(0, all.indexOf(url)) })} onOnce={() => void see(message)} onFilm={() => setFilm(message)} onPerson={(other) => router.push(`/social/persona/${other}`)} onPost={(post, reel) => router.push(reel ? `/social/reels/${post}` : `/social/publicacion/${post}`)} />}</div>;
      })}
      {typing && <div className="bubble-row"><div className="bubble typing" aria-label="Escribiendo…"><i /><i /><i /></div></div>}
    </div></div>
    {wiping}
    {pull.element(temporary)}
    {away && <button type="button" className="chat-down" aria-label="Ir al último mensaje" onClick={() => bottom()}><IonIcon icon={arrowUp} /></button>}
    {canWrite ? voice.recording ? <div className="chat-composer"><RecordBar voice={voice} /></div> : <form className="chat-composer" onSubmit={submit}>
      {editing ? <div className="chat-reply"><span><strong>Editar mensaje</strong><small translate="no">{editing.body}</small></span><button type="button" aria-label="Dejar de editar" onClick={() => { setEditing(null); clearField(); }}><IonIcon icon={closeOutline} /></button></div>
        : reply && <div className="chat-reply"><span><strong translate="no">{reply.mine ? translate('Tú') : reply.from?.name ?? person?.name}</strong><small translate="no">{isWritten(reply) ? reply.body : translate(preview(reply))}</small></span><button type="button" aria-label="Quitar respuesta" onClick={() => setReply(null)}><IonIcon icon={closeOutline} /></button></div>}
      {asking === 'sent' && !editing && <p className="chat-asking">{chat?.left === 1 ? 'Solicitud enviada. Puedes mandarle 1 mensaje más.' : t`Solicitud enviada. Puedes mandarle ${chat?.left ?? 0} mensajes más.`}</p>}
      <span className="chat-tools">{!plainOnly && <button type="button" className="chat-tool" aria-label="Cámara y fotos" disabled={Boolean(editing)} onClick={() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setCamera([]); }}><IonIcon icon={cameraOutline} /></button>}
      {canFade && !temporary && !text && !editing && <button type="button" className="chat-tool" aria-label="Registrar ejercicio juntos" onClick={() => setMoving('new')}><IonIcon icon={fitnessOutline} /></button>}
      {canFade && !temporary && !text && !editing && <button type="button" className="chat-tool" aria-label="Invitar a jugar" onClick={() => setPlaying('pick')}><IonIcon icon={gameControllerOutline} /></button>}</span>
      <div className="chat-field"><textarea ref={field} rows={1} maxLength={2_000} value={text} aria-label="Escribe un mensaje" placeholder={temporary ? 'Mensaje temporal' : 'Mensaje'} onChange={(event) => { setText(event.target.value); if (!editing) keep(event.target.value); if (event.target.value) channel.current?.typing(); event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`; }} onKeyDown={(event) => { if (event.key === 'Escape' && editing) { setEditing(null); clearField(); } }} />{!text && !editing && !plainOnly && <button type="button" className="chat-sticker" aria-label="Stickers" onClick={() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setStickers(true); }}><StickerIcon /></button>}</div>
      {text.trim() || editing || plainOnly ? <button type="submit" className={`chat-send${text.trim() ? ' is-ready' : ''}`} aria-label={editing ? 'Guardar cambios' : 'Enviar'} disabled={!text.trim()} onPointerDown={(event) => event.preventDefault()}><IonIcon icon={editing ? checkmark : arrowUp} /></button>
        : <button type="button" className="chat-tool chat-mic" aria-label="Grabar nota de voz" onPointerDown={voice.press} onClick={(event) => { if (event.detail === 0) void voice.start(); }}><IonIcon icon={micOutline} /></button>}</form>
      : chat && person && (asking === 'received' || asking === 'declined') ? <RequestBar person={person} declined={asking === 'declined'} onAnswer={answerRequest} onBlock={() => setBlocking(true)} />
      : asking && <p className="chat-closed">{asking === 'sent' ? t`Solicitud enviada. Podrás seguir escribiendo cuando ${person?.name ?? ''} la acepte.` : asking === 'closed' ? 'Esta persona sólo recibe mensajes de sus amigos.' : null}</p>}
  </main></IonContent>
    {menu && <MessageMenu message={menu.message} card={cardFor(menu.message)} box={menu.box} canWrite={canWrite} onEdit={() => { edit(menu.message); setMenu(null); }} onClose={() => setMenu(null)} onReact={(kind) => { setMenu(null); void react(menu.message, kind); }} onReply={() => { setReply(menu.message); setMenu(null); window.setTimeout(() => field.current?.focus(), 50); }}
      onCopy={() => { void navigator.clipboard.writeText(menu.message.body ?? '').then(() => say('Copiado.'), () => say('No pudimos copiarlo.')); setMenu(null); }} onForward={() => { const { message } = menu; setMenu(null); setForwarding(message); }} onKeep={() => { void saveSticker(menu.message); setMenu(null); }} onDelete={() => { setDeleting(menu.message); setMenu(null); }} onInfo={() => { setDetail(menu.message.id); setMenu(null); }} onReport={() => { setReporting(menu.message); setMenu(null); }} />}
    <IonActionSheet isOpen={Boolean(deleting)} header="¿Eliminar este mensaje?" onDidDismiss={() => setDeleting(null)} buttons={[...(deleting?.mine && !deleting.deleted && deleting.ref?.type !== 'call' ? [{ text: 'Eliminar para todos', role: 'destructive', handler: () => { void remove(deleting); } }] : []), { text: 'Eliminar para mí', role: 'destructive', handler: () => { if (deleting) void hide(deleting); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <Sheet open={Boolean(detailed)} onClose={() => setDetail('')}>{detailed && <MessageInfo message={detailed} state={messageState(detailed, chat?.readAt ?? null, arrived)} members={chat?.group?.members} onClose={() => setDetail('')} />}</Sheet>
    <ChatCamera open={camera !== null} items={camera ?? undefined} name={person?.name ?? ''} canOnce={!isGroup} caption={text} onClose={() => setCamera(null)} onSend={sendMedia} />
    <Sheet open={stickers} onClose={() => setStickers(false)}><StickerPanel owner={me} onClose={() => setStickers(false)} onPick={(sticker) => { setStickers(false); compose({ sticker }); }} /></Sheet>
    <Sheet open={Boolean(forwarding)} onClose={() => setForwarding(null)}>{forwarding && <ForwardSheet message={forwarding} friends={social.overview?.friends ?? []} onClose={() => setForwarding(null)} onDone={(text) => { setForwarding(null); say(text); void refresh(); }} />}</Sheet>
    <Sheet open={moving !== null} onClose={() => setMoving(null)}>{moving === 'new' ? person && <ActivityForm weightKg={training.weightKg} friends={[person]} initialFriend={id} onClose={() => setMoving(null)} onSave={(activity, count) => { training.add(activity); setMoving(null); say(count ? 'Guardado en tu historial y enviado.' : 'Guardado en tu historial.'); void refresh(); }} />
      : moving && <AcceptWorkout workout={moving} weightKg={training.weightKg} myId={me} onClose={() => setMoving(null)} onSave={(activity) => { training.add(activity); setMoving(null); say('Quedó en tu historial.'); void refresh(); }} />}</Sheet>
    <Sheet open={playing !== null} onClose={() => setPlaying(null)}>{playing && person && <Suspense fallback={<div className="request-loading"><IonSpinner aria-label="Cargando" /></div>}><ChatInvite friend={person} friends={social.overview?.friends ?? []} first={playing === 'pick' ? null : playing} onClose={() => setPlaying(null)} onMade={() => { setPlaying(null); workoutHaptics.done(); say('Invitación enviada.'); void refresh(); }} /></Suspense>}</Sheet>
    <Sheet open={blocking} onClose={() => setBlocking(false)}>{blocking && person && <BlockSheet person={person} onClose={() => setBlocking(false)} onBack={() => setBlocking(false)} onBlocked={async (text) => { setBlocking(false); await social.refresh(); void check(); say(text); window.setTimeout(() => backTo('/social/mensajes'), 300); }} />}</Sheet>
    {chat && <Sheet open={sealing} onClose={() => setSealing(false)}><ChatSeal chat={chat} id={id} onClose={() => setSealing(false)} /></Sheet>}
    {chat?.private && person && <Sheet open={secret} onClose={() => setSecret(false)}><PrivateSpace person={person} state={chat.private} log={log} onChanged={async (done) => { await refresh(); if (done) say(done); }} onClose={() => setSecret(false)} /></Sheet>}
    {chat?.group && <Sheet open={info} onClose={() => setInfo(false)}><GroupInfo chat={chat} myId={me} friends={social.overview?.friends ?? []} onClose={() => setInfo(false)} onChanged={refresh} onMessage={say} onMuted={() => void setting({ muted: !chat.muted }, chat.muted ? 'Avisos activados.' : 'Chat silenciado.')} onLeft={() => { setInfo(false); window.setTimeout(() => backTo('/social/mensajes'), 300); }} /></Sheet>}
    <IonActionSheet isOpen={options} onDidDismiss={() => setOptions(false)} buttons={[...(isGroup ? [{ text: 'Información del grupo', handler: () => { window.setTimeout(() => setInfo(true), 250); } }] : []), ...(canFade && !temporary ? [{ text: 'Invitar a jugar', handler: () => { window.setTimeout(() => setPlaying('pick'), 250); } }, { text: 'Registrar ejercicio juntos', handler: () => { window.setTimeout(() => setMoving('new'), 250); } }] : []), { text: 'Cifrado del chat', handler: () => { window.setTimeout(() => setSealing(true), 250); } }, ...(canFade && chat?.private?.adult ? [{ text: 'Privado', handler: () => { window.setTimeout(() => setSecret(true), 250); } }] : []), ...(canFade ? [{ text: temporary ? 'Salir del chat temporal' : 'Activar chat temporal', handler: fade }] : []), { text: chat?.muted ? 'Activar avisos de este chat' : 'Silenciar este chat', handler: () => { void setting({ muted: !chat?.muted }, chat?.muted ? 'Avisos activados.' : 'Chat silenciado.'); } }, temporary ? { text: 'Vaciar chat temporal', role: 'destructive', handler: () => { void wipe(); } } : { text: 'Vaciar chat para mí', role: 'destructive', handler: () => { void setting({ clear: true }, isGroup ? 'Vaciaste el chat. Los demás conservan el suyo.' : 'Vaciaste el chat. La otra persona conserva el suyo.'); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <PhotoViewer photo={useFile(photo ? photo.list[photo.index] : null) || null} alt="Foto del chat" place={photo && photo.list.length > 1 ? { index: photo.index, count: photo.list.length, onStep: (by) => setPhoto((current) => current && { ...current, index: Math.max(0, Math.min(current.list.length - 1, current.index + by)) }) } : undefined} onClose={() => setPhoto(null)} />
    <IonModal className="full-modal is-photo" isOpen={Boolean(once)} onDidDismiss={closeOnce}>{once && <div className="once-view" onContextMenu={(event) => event.preventDefault()}>{'photo' in once ? <img src={once.photo} alt="Foto para ver una vez" draggable={false} /> : <OnceFilm view={once} />}<p>Al cerrar ya no se puede volver a abrir.</p><button type="button" className="media-round" aria-label="Cerrar" onClick={closeOnce}><IonIcon icon={closeOutline} /></button></div>}</IonModal>
    <IonModal className="full-modal is-photo" isOpen={Boolean(film)} onDidDismiss={() => setFilm(null)}>{film?.film && <FilmView film={film.film} body={film.body ?? ''} onClose={() => setFilm(null)} />}</IonModal>
    {reporting && <ReportSheet open type="message" id={reporting.id} message={reporting} onClose={() => setReporting(null)} onDone={() => { setReporting(null); say('Gracias por avisarnos. Lo vamos a revisar.'); }} />}{toast}</IonPage>;
}

function dayLabel(day: string): string {
  const today = localDateKey();
  if (day === today) return 'Hoy';
  if (day === localDateKey(new Date(Date.now() - 86_400_000))) return 'Ayer';
  return dateText(new Date(`${day}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long' });
}

const SWIPE = 56;
function Bubble({ message, card, name, group, opening, first, last, readAt, arrived, state, hidden, onMenu, onReply, onInfo, onHeart, onRetry, onPhoto, onOnce, onFilm, onPerson, onPost }: { message: ChatMessage; card: ReactNode; name: string; group: boolean; opening: boolean; first: boolean; last: boolean; readAt: string | null; arrived: number; state: 'sent' | 'sending' | 'failed'; hidden: boolean; onMenu(box: DOMRect): void; onReply(): void; onInfo(): void; onHeart(origin: { x: number; y: number }): void; onRetry(): void; onPhoto(url: string, all: string[]): void; onOnce(): void; onFilm(): void; onPerson(id: string): void; onPost(id: string, reel: boolean): void }) {
  const row = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const gesture = useRef({ on: false, x: 0, y: 0, dx: 0, side: false, held: false, timer: 0, tapped: 0 });
  const sent = state === 'sent';
  const usable = sent && !message.deleted;
  /** Hacia la izquierda, los propios enseñan a qué hora llegaron y se leyeron. */
  const tells = usable && Boolean(message.mine && message.receipt);
  useEffect(() => { const state = gesture.current; return () => window.clearTimeout(state.timer); }, []);
  const offset = (value: number, animate: boolean) => { if (!row.current) return; row.current.style.transition = animate ? 'transform 260ms cubic-bezier(.23, 1, .32, 1)' : 'none'; row.current.style.transform = value ? `translateX(${value}px)` : ''; row.current.style.setProperty('--pull', String(Math.max(0, Math.min(1, value / SWIPE)))); row.current.style.setProperty('--tell', String(Math.max(0, Math.min(1, -value / SWIPE)))); };
  const down = (event: ReactPointerEvent) => {
    if (!sent) return;
    const current = gesture.current;
    Object.assign(current, { on: true, x: event.clientX, y: event.clientY, dx: 0, side: false, held: false });
    window.clearTimeout(current.timer);
    current.timer = window.setTimeout(() => { if (!current.on || current.side || !bubble.current) return; current.held = true; onMenu(bubble.current.getBoundingClientRect()); }, 380);
  };
  const move = (event: ReactPointerEvent) => {
    const current = gesture.current;
    if (!current.on || current.held) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.side) {
      if (Math.hypot(dx, dy) < 10) return;
      window.clearTimeout(current.timer);
      if (!usable || (dx <= 0 && !tells) || Math.abs(dy) > Math.abs(dx)) { current.on = false; return; }
      current.side = true;
      row.current?.setPointerCapture(event.pointerId);
    }
    // Después del punto de respuesta ofrece resistencia.
    const far = Math.abs(dx);
    const pulled = far < SWIPE ? far : SWIPE + (far - SWIPE) * .25;
    const next = dx > 0 ? pulled : tells ? -pulled : 0;
    if (Math.abs(current.dx) < SWIPE && Math.abs(next) >= SWIPE) workoutHaptics.tap();
    current.dx = next;
    offset(next, false);
  };
  const up = (event: ReactPointerEvent) => {
    const current = gesture.current;
    window.clearTimeout(current.timer);
    if (!current.on) return;
    current.on = false;
    if (current.side) { offset(0, true); if (current.dx >= SWIPE) onReply(); else if (current.dx <= -SWIPE) onInfo(); return; }
    if (current.held || !usable) return;
    if (event.timeStamp - current.tapped < 300) { current.tapped = 0; onHeart({ x: event.clientX, y: event.clientY }); } else current.tapped = event.timeStamp;
  };
  const cancel = () => { const current = gesture.current; window.clearTimeout(current.timer); if (current.side) offset(0, true); current.on = false; };
  const photos = photosOf(message);
  const post = message.ref?.type === 'post' ? message.ref : null;
  const from = group && !message.mine ? message.from : undefined;
  return <div ref={row} className={`bubble-row${from ? ' has-face' : ''}${message.mine ? ' is-mine' : ''}${first ? ' is-first' : ''}${last ? ' is-last' : ''}${message.reactions?.length ? ' has-reactions' : ''}`} style={{ visibility: hidden ? 'hidden' : undefined }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(event) => { event.preventDefault(); if (sent && bubble.current && !gesture.current.held) onMenu(bubble.current.getBoundingClientRect()); }}>
    <span className="bubble-pull" aria-hidden="true"><IonIcon icon={arrowUndo} /></span>{tells && <span className="bubble-pull is-tell" aria-hidden="true"><IonIcon icon={informationCircleOutline} /></span>}
    {from && last && <button type="button" className="bubble-face" aria-label={t`Abrir a ${from.name}`} onClick={() => onPerson(from.id)}><Avatar person={from} size={28} /></button>}
    <div ref={bubble} className={`bubble${(photos.length || message.film) && !message.body ? ' is-photo' : ''}${message.voice ? ' is-voice' : ''}${message.sticker && !message.deleted ? ' is-sticker' : ''}${message.temporary ? ' is-fleeting' : ''}${message.deleted ? ' is-deleted' : ''}${state === 'failed' ? ' is-failed' : ''}`}>{from && first && <strong className={`bubble-name tone-${toneOf(from.id)}`} translate="no">{from.name}</strong>}{card ?? <BubbleBody message={message} name={name} photos={photos} post={post} opening={opening} onOnce={() => { if (usable) onOnce(); }} onFilm={() => { if (usable) onFilm(); }} onPhoto={(url) => { if (usable) onPhoto(url, photos); }} onPost={onPost} />}
      <span className="bubble-meta">{message.plain && !message.deleted && <span>Sin cifrar</span>}{message.edited && !message.deleted && <span>Editado</span>}<time>{clock(message.createdAt)}</time>{message.mine && !message.deleted && (state === 'sending' ? <IonIcon icon={timeOutline} aria-label="Enviando" /> : state === 'failed' ? <IonIcon icon={alertCircle} aria-label="No se envió" /> : <Ticks message={message} readAt={readAt} arrived={arrived} />)}</span>
      {message.reactions && message.reactions.length > 0 && <span className="bubble-reactions">{message.reactions.map((reaction, index) => <IonIcon key={`${reaction.kind}-${index}`} className={`is-${reaction.kind}`} icon={REACTIONS[reaction.kind].icon} aria-label={REACTIONS[reaction.kind].label} />)}</span>}</div>
    {state === 'failed' && <button type="button" className="bubble-retry" onClick={onRetry}>No se envió. Reintentar</button>}</div>;
}

const photosOf = (message: ChatMessage): string[] => message.once || message.film ? [] : (message.photos ?? (message.photo ? [message.photo] : [])).map(stableUrl);

function BubbleBody({ message, name, photos, post, opening, onOnce, onFilm, onPhoto, onPost }: { message: ChatMessage; name: string; photos: string[]; post: Extract<ChatMessage['ref'], { type: 'post' }> | null; opening?: boolean; onOnce?(): void; onFilm?(): void; onPhoto?(url: string): void; onPost?(id: string, reel: boolean): void }) {
  if (message.deleted) return <p>Mensaje eliminado</p>;
  if (message.unreadable) return <p className="bubble-sealed"><IonIcon icon={lockClosedOutline} />{message.unreadable === 'locked' ? 'Se envió para otra llave tuya y no se puede leer en este dispositivo.' : 'No pudimos comprobar este mensaje, así que no lo abrimos.'}</p>;
  const { replyTo } = message;
  const shown = photos.slice(0, 4);
  return <>{message.forwarded && <span className="bubble-forwarded"><IonIcon icon={arrowRedo} />Reenviado</span>}{replyTo && <span className="bubble-quote"><strong translate="no">{replyTo.mine ? translate('Tú') : replyTo.name ?? name}</strong><small translate="no">{replyTo.deleted ? translate('Mensaje eliminado') : replyTo.body || translate(replyTo.hasSticker ? 'Sticker' : replyTo.hasVideo ? 'Video' : replyTo.hasPhoto ? 'Foto' : replyTo.hasVoice ? 'Nota de voz' : 'Mensaje')}</small></span>}
    {message.ref?.type === 'story' && <span className="bubble-quote"><small>{message.mine ? 'Respondiste a su historia' : 'Respondió a tu historia'}</small></span>}
    {post && (post.post ? <button type="button" className={`bubble-post${post.post.reel ? ' is-reel' : ''}`} onClick={() => onPost?.(post.id, Boolean(post.post?.reel))}><span className="bubble-post-head"><Avatar person={post.post.author} size={24} /><strong translate="no">{post.post.author.name}<Verified person={post.post.author} /></strong></span>{post.post.photo && <img src={stableUrl(post.post.photo)} alt="Foto de la publicación" draggable={false} />}{post.post.card && !post.post.photo && <CardArt card={post.post.card} small />}{post.post.body && <small translate="no">{post.post.body}</small>}</button> : <span className="bubble-quote"><small>Esta publicación ya no está disponible.</small></span>)}
    {message.once && <button type="button" className="bubble-once" disabled={message.mine || message.once.opened || opening} onClick={onOnce}>{opening ? <IonSpinner /> : <IonIcon icon={message.once.opened ? eyeOffOutline : eyeOutline} />}<span>{message.once.opened ? message.once.video ? message.mine ? 'Ya vio tu video' : 'Ya viste el video' : message.mine ? 'La abrió' : 'Ya la abriste' : message.mine ? message.once.video ? 'Video para ver una vez' : 'Foto para ver una vez' : message.once.video ? 'Toca para ver el video una vez' : 'Toca para ver una vez'}</span></button>}
    {message.film && <button type="button" className="bubble-photo bubble-film" aria-label="Ver video" onClick={onFilm}>{message.photo && <SealedPhoto src={message.photo} alt="" />}<IonIcon icon={playSharp} /><small>{lasted(message.film.seconds)}</small></button>}
    {message.sticker && <span className="bubble-sticker">{message.sticker.id ? <VitaSticker id={message.sticker.id} title /> : <SealedPhoto src={message.sticker.image!} alt="Sticker" />}</span>}
    {message.voice && <VoicePlayer note={message.voice} link={() => openRef(message.voice!.clip)} />}
    {shown.length === 1 ? <button type="button" className="bubble-photo" aria-label="Ver foto" onClick={() => onPhoto?.(shown[0])}><SealedPhoto src={shown[0]} alt="Foto del chat" /></button>
      : shown.length > 1 && <div className={`bubble-album is-${shown.length}`}>{shown.map((url, index) => <button type="button" key={url} aria-label={t`Foto ${index + 1} de ${photos.length}`} onClick={() => onPhoto?.(url)}><SealedPhoto src={url} alt="" />{index === 3 && photos.length > 4 && <b translate="no">{`+${photos.length - 4}`}</b>}</button>)}</div>}
    {message.body && <><p translate="no"><Rich text={message.body} /></p><ProductCardIn text={message.body} /></>}</>;
}

/** Se abre en el dispositivo; mientras, guarda su lugar. */
function SealedPhoto({ src, alt }: { src: string; alt: string }) {
  const url = useFile(src);
  if (url) return <img src={url} alt={alt} draggable={false} />;
  return <span className="photo-wait">{url === null ? <small>No se pudo abrir la foto</small> : <IonSpinner aria-label="Cargando" />}</span>;
}

const StickerIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.500 12.500V8.500a5 5 0 0 0-5-5h-7a5 5 0 0 0-5 5v7a5 5 0 0 0 5 5h4zM20.500 12.500c-5 0-8 3-8 8M8.500 9.500v.5M14.500 9.500v.5M8.500 13.500c1 1 2 1.500 3.200 1.500" /></svg>;

/** Registro de una llamada; tocarlo vuelve a llamar. */
function CallCard({ item, mine, onCall }: { item: CallRef; mine: boolean; onCall(): void }) {
  const lost = item.state !== 'ended';
  return <button type="button" className={`bubble-call${lost && !mine ? ' is-lost' : ''}`} onClick={onCall}><span><IonIcon icon={item.video ? videocam : callIcon} /></span><span><strong>{callText(item, mine)}</strong><small>{item.state === 'ended' ? lasted(item.seconds) : 'Toca para llamar'}</small></span></button>;
}

function FilmView({ film, body, onClose }: { film: NonNullable<ChatMessage['film']>; body: string; onClose(): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const { start = 0, seconds } = film;
  const url = useFile(film.video);
  useEffect(() => { const element = video.current; if (!element || !url) return; element.currentTime = start; void element.play().catch(() => undefined); }, [start, url]);
  // En la web el archivo puede venir completo: sólo se enseña la parte elegida.
  return <div className="film-view">{!url && <span className="photo-wait">{url === null ? <small>No se pudo abrir el video</small> : <IonSpinner aria-label="Cargando" />}</span>}<video ref={video} src={url || undefined} controls playsInline muted={film.muted} style={film.flip ? { transform: 'scaleX(-1)' } : undefined} onTimeUpdate={(event) => { const element = event.currentTarget; if (element.currentTime > start + seconds + .15) { element.pause(); element.currentTime = start; } }} />{body && <p translate="no">{body}</p>}<button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>;
}

/** Un video de una sola vez: sin controles ni menú para guardarlo. Tocar lo pausa. */
function OnceFilm({ view: { video: url, film: { start, seconds, flip, muted } } }: { view: Extract<OnceView, { video: string }> }) {
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = video.current!;
    // Con sonido; si el teléfono no lo permite sin tocar antes, empieza en silencio.
    const play = () => { element.currentTime = start; element.muted = muted; void element.play().catch(() => { element.muted = true; void element.play().catch(() => undefined); }); };
    if (element.readyState) play(); else element.addEventListener('loadedmetadata', play, { once: true });
    let frame = 0;
    const tick = () => { if (bar.current) bar.current.style.transform = `scaleX(${element.ended ? 1 : Math.min(1, Math.max(0, (element.currentTime - start) / seconds))})`; if (element.currentTime > start + seconds + .1) element.pause(); frame = requestAnimationFrame(tick); };
    tick();
    return () => { cancelAnimationFrame(frame); element.removeEventListener('loadedmetadata', play); element.pause(); };
  }, [url, start, seconds, muted]);
  return <><video ref={video} src={url} playsInline disablePictureInPicture disableRemotePlayback aria-label="Video para ver una vez" style={flip ? { transform: 'scaleX(-1)' } : undefined} onClick={(event) => { const element = event.currentTarget; if (!element.paused) { element.pause(); return; } if (element.ended || element.currentTime >= start + seconds - .1) element.currentTime = start; element.muted = muted; void element.play(); }} /><i className="once-bar" aria-hidden="true"><i ref={bar} /></i></>;
}

/** El mensaje se levanta en su lugar, con reacciones arriba y acciones abajo. */
function MessageMenu({ message, card, box, canWrite: writes, onInfo, onEdit, onReact, onReply, onCopy, onForward, onKeep, onDelete, onReport, onClose }: { onForward(): void; onKeep(): void; message: ChatMessage; card: ReactNode; box: DOMRect; canWrite: boolean; onInfo(): void; onEdit(): void; onReact(kind: ReactionKind): void; onReply(): void; onCopy(): void; onDelete(): void; onReport(): void; onClose(): void }) {
  const canWrite = writes && !message.deleted;
  const actions = [
    ...(canWrite ? [{ label: 'Responder', icon: arrowUndo, run: onReply, danger: false }] : []),
    ...(canWrite && canEdit(message) && !message.film && !message.sticker && !message.forwarded ? [{ label: 'Editar', icon: pencilOutline, run: onEdit, danger: false }] : []),
    ...(message.body && !message.deleted && !message.unreadable && !message.temporary ? [{ label: 'Copiar', icon: copyOutline, run: onCopy, danger: false }] : []),
    ...(canForward(message) ? [{ label: 'Reenviar', icon: arrowRedo, run: onForward, danger: false }] : []),
    ...(message.sticker?.image ? [{ label: 'Guardar sticker', icon: downloadOutline, run: onKeep, danger: false }] : []),
    ...(message.mine && message.receipt && !message.deleted ? [{ label: 'Información', icon: informationCircleOutline, run: onInfo, danger: false }] : []),
    ...(!message.mine && !message.deleted && message.ref?.type !== 'call' ? [{ label: 'Reportar', icon: flagOutline, run: onReport, danger: true }] : []),
    { label: 'Eliminar', icon: trashOutline, run: onDelete, danger: true },
  ];
  const below = actions.length * 46 + 12;
  const height = Math.min(box.height, window.innerHeight - below - 200);
  const top = Math.max(120, Math.min(box.top, window.innerHeight - height - below - 40));
  const photos = photosOf(message);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  return <div className={`message-menu${message.mine ? ' is-mine' : ''}`} role="dialog" aria-label="Opciones del mensaje" onClick={onClose}>
    <div style={{ top, [message.mine ? 'right' : 'left']: message.mine ? window.innerWidth - box.right : box.left, '--from': `${box.top - top}px` } as CSSProperties}>
      {canWrite && <div className="reaction-bar">{(Object.keys(REACTIONS) as ReactionKind[]).map((kind, index) => <button type="button" key={kind} style={{ '--i': index } as CSSProperties} className={`is-${kind}${message.reactions?.some((item) => item.mine && item.kind === kind) ? ' is-on' : ''}`} aria-label={REACTIONS[kind].label} onClick={(event) => { event.stopPropagation(); onReact(kind); }}><IonIcon icon={REACTIONS[kind].icon} /></button>)}</div>}
      <div className={`bubble-row is-last${message.mine ? ' is-mine' : ''}`}><div className={`bubble${(photos.length || message.film) && !message.body ? ' is-photo' : ''}${message.voice ? ' is-voice' : ''}${message.sticker && !message.deleted ? ' is-sticker' : ''}${message.temporary ? ' is-fleeting' : ''}`} style={{ width: box.width, maxWidth: 'none', maxHeight: height, overflow: 'hidden' }}>{card ?? <BubbleBody message={message} name="" photos={photos} post={message.ref?.type === 'post' ? message.ref : null} />}</div></div>
      <div className="message-actions">{actions.map(({ label, icon, run, danger }) => <button type="button" key={label} className={danger ? 'is-danger' : ''} onClick={(event) => { event.stopPropagation(); run(); }}>{label}<IonIcon icon={icon} /></button>)}</div>
    </div></div>;
}
