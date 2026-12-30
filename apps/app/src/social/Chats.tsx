import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { alertCircle, arrowUndo, arrowUp, cameraOutline, chatbubbleEllipsesOutline, checkmark, checkmarkDone, closeOutline, copyOutline, createOutline, ellipsisHorizontal, flagOutline, heart, notificationsOffOutline, timeOutline, trashOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { localDateKey, mergeMessages, translate, uiLocale, type Chat, type ChatMessage, type ChatSummary, type ReactionKind, type SocialPerson } from '@vitamate/domain';
import { setBadge } from '../services/inbox';
import { connectTyping, isLive, listenLive } from '../services/live';
import { setKeyboardAccessory } from '../services/nativePlatform';
import { networkApi, type NewChatMessage } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { pickPhoto, stableUrl, uploadPhoto, useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { ago, CardArt, ReportSheet } from './PostCard';
import { errorText, Sheet } from './Sheets';
import { Avatar, burst, Name, REACTIONS, SheetFrame } from './ui';
import { useHiddenTabs } from './useHiddenTabs';

const preview = (message: ChatMessage) => message.deleted ? 'Mensaje eliminado' : message.body ? message.body : message.photo ? 'Foto' : message.ref?.type === 'post' ? 'Publicación' : 'Historia';
const clock = (iso: string) => new Date(iso).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' });

function Ticks({ message, readAt }: { message: Pick<ChatMessage, 'createdAt'>; readAt: string | null }) {
  const read = Boolean(readAt && Date.parse(readAt) >= Date.parse(message.createdAt));
  return <IonIcon className={`ticks${read ? ' is-read' : ''}`} icon={read ? checkmarkDone : checkmark} aria-label={read ? 'Leído' : 'Enviado'} />;
}

export function ChatsPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [picking, setPicking] = useState(false);
  const { data, error, refresh } = useRemote(`chats:${social.userId}`, networkApi.chats);
  useIonViewDidEnter(() => { void refresh(); });
  useEffect(() => listenLive(() => { if (window.location.pathname === '/social/mensajes') void refresh(); }), [refresh]);
  const friends = social.overview?.friends ?? [];
  const open = (id: string) => router.push(`/social/mensajes/${id}`);
  const start = () => friends.length ? setPicking(true) : say('Agrega a alguien para poder escribirle.');
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar title="Mensajes"><button type="button" aria-label="Mensaje nuevo" onClick={start}><IonIcon icon={createOutline} /></button></NavBar>
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={6} /> : data.length ? <div className="chat-list">{data.map((chat) => <ChatRow key={chat.person.id} chat={chat} onOpen={() => open(chat.person.id)} />)}</div>
        : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={chatbubbleEllipsesOutline} /></span><h2>Escríbele a alguien</h2><p>Platica con tus amigos, mándales fotos y pónganse de acuerdo para entrenar.</p><button type="button" className="pill-button is-primary" onClick={start}>Mensaje nuevo</button></section>}
    </main></IonContent>
    <Sheet open={picking} onClose={() => setPicking(false)}><SheetFrame title="Mensaje nuevo" onClose={() => setPicking(false)}><div className="settings-group">{friends.map((person) => <button type="button" className="settings-row social-row" key={person.id} onClick={() => { setPicking(false); open(person.id); }}><Avatar person={person} /><Name person={person} /></button>)}</div></SheetFrame></Sheet>{toast}</IonPage>;
}

function ChatRow({ chat, onOpen }: { chat: ChatSummary; onOpen(): void }) {
  const { last } = chat;
  const own = Boolean(last.body && !last.deleted);
  return <button type="button" className={`chat-row${chat.unread ? ' is-unread' : ''}`} onClick={onOpen}><Avatar person={chat.person} size={54} /><span><strong translate="no">{chat.person.name}</strong><small>{last.mine && !last.deleted && <Ticks message={last} readAt={chat.readAt} />}{own ? <span translate="no">{preview(last)}</span> : <span>{preview(last)}</span>}</small></span>
    <span className="chat-row-side"><time>{ago(last.createdAt)}</time>{chat.unread > 0 ? <b>{chat.unread > 99 ? '99+' : chat.unread}</b> : chat.muted ? <IonIcon icon={notificationsOffOutline} aria-label="Silenciado" /> : null}</span></button>;
}

type Pending = { message: ChatMessage; draft: NewChatMessage; preview: string | null; failed: boolean };
const LIVE_MS = 25_000;
const POLL_MS = 4_000;
const TYPING_MS = 4_000;
const PAGE = 40;

export function ChatPage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id: string }>();
  return <Conversation key={id} id={id} social={social} />;
}

function Conversation({ id, social }: { id: string; social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const me = social.userId ?? '';
  const known = social.overview?.friends.find((friend) => friend.id === id);
  const { data: chat, error, refresh, update } = useRemote<Chat>(`chat:${me}:${id}`, () => networkApi.chat(id));
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [ended, setEnded] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState<{ message: ChatMessage; box: DOMRect } | null>(null);
  const [options, setOptions] = useState(false);
  const [source, setSource] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const [visible, setVisible] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const channel = useRef<ReturnType<typeof connectTyping> | null>(null);
  const loadingOlder = useRef(false);
  const read = useRef('');
  const { check } = social;
  useHiddenTabs();
  useIonViewDidEnter(() => { setVisible(true); setKeyboardAccessory(false); void refresh(); });
  useIonViewWillLeave(() => { setVisible(false); setKeyboardAccessory(true); });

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
  useEffect(() => {
    if (!visible || !me) return undefined;
    let timer = 0;
    channel.current = connectTyping(me, id, () => { setTyping(true); window.clearTimeout(timer); timer = window.setTimeout(() => setTyping(false), TYPING_MS); });
    return () => { window.clearTimeout(timer); channel.current?.close(); channel.current = null; setTyping(false); };
  }, [visible, me, id]);

  const messages = useMemo(() => mergeMessages(mergeMessages(older, chat?.messages ?? []), pending.filter(({ message }) => !chat?.messages.some((item) => item.id === message.id)).map(({ message }) => message)), [older, chat, pending]);
  // Conserva las páginas viejas aunque la primera página avance.
  useEffect(() => { if (chat) setOlder((current) => mergeMessages(current, chat.messages)); }, [chat]);
  useEffect(() => { if (chat) setPending((current) => { const next = current.filter(({ message }) => !chat.messages.some((item) => item.id === message.id)); return next.length === current.length ? current : next; }); }, [chat]);
  const received = [...(chat?.messages ?? [])].reverse().find(({ mine }) => !mine);
  useEffect(() => {
    if (!received || !visible || document.hidden || read.current === received.id) return;
    read.current = received.id;
    setTyping(false);
    void networkApi.readChat(id, received.createdAt).then(() => { setBadge(Math.max(0, social.counts.chats + social.counts.notices - 1), id); return check(); }).catch(() => { read.current = ''; });
  }, [received, visible, id, check, social.counts]);

  const bottom = useCallback((smooth = true) => list.current?.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' }), []);
  const newest = messages[messages.length - 1];
  useLayoutEffect(() => { if (newest?.mine) bottom(); }, [newest?.id, newest?.mine, bottom]);
  const scrolled = () => {
    const element = list.current;
    if (!element) return;
    // La lista está anclada abajo: subir da valores negativos.
    setAway(element.scrollTop < -320);
    if (ended || loadingOlder.current || !messages.length || (chat?.messages.length ?? 0) < PAGE) return;
    if (element.scrollHeight + element.scrollTop - element.clientHeight > 500) return;
    loadingOlder.current = true;
    networkApi.chat(id, messages[0].createdAt).then((next) => { if (next.messages.length < PAGE) setEnded(true); setOlder((current) => mergeMessages(next.messages, current)); }, () => setEnded(true)).finally(() => { loadingOlder.current = false; });
  };

  const deliver = async (item: Pending) => {
    const key = item.message.id;
    setPending((current) => [...current.filter(({ message }) => message.id !== key), { ...item, failed: false }]);
    try {
      let { draft } = item;
      if (item.preview && !draft.photo) {
        draft = { ...draft, photo: await uploadPhoto(item.preview) };
        // Si falla el envío, no se vuelve a subir la foto.
        setPending((current) => current.map((other) => other.message.id === key ? { ...other, draft } : other));
        item = { ...item, draft };
      }
      const sent = await networkApi.sendMessage(id, draft);
      update((current) => ({ ...current, messages: mergeMessages(current.messages, [sent]) }));
    } catch (reason) {
      setPending((current) => current.map((other) => other.message.id === key ? { ...other, failed: true } : other));
      say(errorText(reason));
    }
  };
  const compose = (body: string, image: string | null) => {
    const key = crypto.randomUUID();
    const message: ChatMessage = { id: key, mine: true, createdAt: new Date(Math.max(Date.now(), newest ? Date.parse(newest.createdAt) + 1 : 0)).toISOString(), deleted: false, body, photo: image, ref: null, reactions: [], replyTo: reply ? { id: reply.id, mine: reply.mine, body: reply.body ?? '', hasPhoto: Boolean(reply.photo), deleted: reply.deleted } : null };
    setReply(null);
    void deliver({ message, preview: image, failed: false, draft: { id: key, body, photo: null, replyTo: reply?.id ?? null, ref: null } });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    workoutHaptics.tap();
    compose(body, null);
    setText('');
    if (field.current) { field.current.style.height = 'auto'; field.current.focus(); }
  };
  const sendPhoto = async (from: 'camera' | 'photos') => { try { const image = await pickPhoto(from); if (image) compose('', image); } catch (reason) { say(errorText(reason)); } };
  const react = async (message: ChatMessage, kind: ReactionKind) => {
    const before = message.reactions ?? [];
    const next = before.some((item) => item.mine && item.kind === kind) ? null : kind;
    const apply = (reactions: ChatMessage['reactions']) => { const change = (items: ChatMessage[]) => items.map((item) => item.id === message.id ? { ...item, reactions } : item); setOlder(change); update((current) => ({ ...current, messages: change(current.messages) })); };
    apply([...before.filter(({ mine }) => !mine), ...(next ? [{ kind: next, mine: true }] : [])]);
    if (next) workoutHaptics.tap();
    try { await networkApi.react(message.id, next); } catch (reason) { apply(before); say(errorText(reason)); }
  };
  const remove = async (message: ChatMessage) => {
    try { await networkApi.deleteMessage(message.id); const change = (items: ChatMessage[]) => items.map((item) => item.id === message.id ? { id: item.id, mine: item.mine, createdAt: item.createdAt, deleted: true } : item); setOlder(change); update((current) => ({ ...current, messages: change(current.messages) })); } catch (reason) { say(errorText(reason)); }
  };
  const setting = async (changes: { muted?: boolean; clear?: boolean }, done: string) => {
    try { await networkApi.chatOptions(id, changes); if (changes.clear) { setOlder([]); setEnded(true); update((current) => ({ ...current, messages: [] })); } await refresh(); say(done); } catch (reason) { say(errorText(reason)); }
  };
  const person: SocialPerson | undefined = chat?.person ?? known;
  const canWrite = chat ? chat.open : Boolean(known);

  return <IonPage className="app-page chat-page"><IonContent fullscreen scrollY={false}><main className="chat-shell">
    <NavBar back="/social/mensajes" title={person ? <button type="button" className="chat-person" onClick={() => router.push(`/social/persona/${id}`)}><Avatar person={person} size={36} /><span><strong translate="no">{person.name}</strong><small className={typing ? 'is-typing' : ''}>{typing ? 'Escribiendo…' : known?.activeToday ? 'Hoy ya tuvo actividad' : <span translate="no">{`@${person.username}`}</span>}</small></span></button> : ''}>{chat && <button type="button" aria-label="Opciones del chat" onClick={() => setOptions(true)}><IonIcon icon={ellipsisHorizontal} /></button>}</NavBar>
    <div className="chat-scroll" ref={list} onScroll={scrolled}><div className="chat-messages" role="log" aria-label="Mensajes">
      {!chat && !messages.length ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <div className="social-loading"><IonSpinner aria-label="Cargando" /></div> : !messages.length && person ? <div className="chat-empty"><Avatar person={person} size={76} /><strong translate="no">{person.name}</strong><p>Todavía no hay mensajes. Rompe el hielo.</p></div> : null}
      {messages.map((message, index) => {
        const before = messages[index - 1];
        const after = messages[index + 1];
        const day = localDateKey(new Date(message.createdAt));
        const newDay = !before || localDateKey(new Date(before.createdAt)) !== day;
        const joins = (other?: ChatMessage) => Boolean(other && other.mine === message.mine && Math.abs(Date.parse(other.createdAt) - Date.parse(message.createdAt)) < 120_000);
        const waiting = pending.find((item) => item.message.id === message.id);
        return <div key={message.id} className="chat-item">{newDay && <p className="chat-day">{dayLabel(day)}</p>}
          <Bubble message={message} name={person?.name ?? ''} first={newDay || !joins(before)} last={!joins(after)} readAt={chat?.readAt ?? null} state={waiting ? waiting.failed ? 'failed' : 'sending' : 'sent'} hidden={menu?.message.id === message.id}
            onMenu={(box) => { workoutHaptics.tap(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setMenu({ message, box }); }} onReply={() => { setReply(message); field.current?.focus(); }} onHeart={(origin) => { if (!message.reactions?.some((item) => item.mine && item.kind === 'heart')) burst(origin, heart); void react(message, 'heart'); }} onRetry={() => { if (waiting) void deliver(waiting); }} onPhoto={setPhoto} onPost={(post) => router.push(`/social/publicacion/${post}`)} /></div>;
      })}
      {typing && <div className="bubble-row"><div className="bubble typing" aria-label="Escribiendo…"><i /><i /><i /></div></div>}
    </div></div>
    {away && <button type="button" className="chat-down" aria-label="Ir al último mensaje" onClick={() => bottom()}><IonIcon icon={arrowUp} /></button>}
    {canWrite ? <form className="chat-composer" onSubmit={submit}>
      {reply && <div className="chat-reply"><span><strong translate="no">{reply.mine ? translate('Tú') : person?.name}</strong><small translate="no">{reply.body || translate(preview(reply))}</small></span><button type="button" aria-label="Quitar respuesta" onClick={() => setReply(null)}><IonIcon icon={closeOutline} /></button></div>}
      <button type="button" className="chat-tool" aria-label="Mandar una foto" onClick={() => setSource(true)}><IonIcon icon={cameraOutline} /></button>
      <div className="chat-field"><textarea ref={field} rows={1} maxLength={2_000} value={text} aria-label="Escribe un mensaje" placeholder="Mensaje" onChange={(event) => { setText(event.target.value); if (event.target.value) channel.current?.typing(); event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`; }} /></div>
      <button type="submit" className={`chat-send${text.trim() ? ' is-ready' : ''}`} aria-label="Enviar" disabled={!text.trim()} onPointerDown={(event) => event.preventDefault()}><IonIcon icon={arrowUp} /></button></form>
      : chat && <p className="chat-closed">Sólo pueden escribirse quienes son amigos.</p>}
  </main></IonContent>
    {menu && <MessageMenu message={menu.message} box={menu.box} canWrite={canWrite} onClose={() => setMenu(null)} onReact={(kind) => { setMenu(null); void react(menu.message, kind); }} onReply={() => { setReply(menu.message); setMenu(null); window.setTimeout(() => field.current?.focus(), 50); }}
      onCopy={() => { void navigator.clipboard.writeText(menu.message.body ?? '').then(() => say('Copiado.'), () => say('No pudimos copiarlo.')); setMenu(null); }} onDelete={() => { void remove(menu.message); setMenu(null); }} onReport={() => { setReporting(menu.message.id); setMenu(null); }} />}
    <IonActionSheet isOpen={source} onDidDismiss={() => setSource(false)} buttons={[{ text: 'Tomar foto', handler: () => { void sendPhoto('camera'); } }, { text: 'Elegir foto', handler: () => { void sendPhoto('photos'); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={options} onDidDismiss={() => setOptions(false)} buttons={[{ text: chat?.muted ? 'Activar avisos de este chat' : 'Silenciar este chat', handler: () => { void setting({ muted: !chat?.muted }, chat?.muted ? 'Avisos activados.' : 'Chat silenciado.'); } }, { text: 'Vaciar chat para mí', role: 'destructive', handler: () => { void setting({ clear: true }, 'Vaciaste el chat. La otra persona conserva el suyo.'); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonModal className="full-modal" isOpen={Boolean(photo)} onDidDismiss={() => setPhoto(null)}>{photo && <button type="button" className="photo-viewer" aria-label="Cerrar" onClick={() => setPhoto(null)}><img src={photo} alt="Foto del chat" /></button>}</IonModal>
    {reporting && <ReportSheet open type="message" id={reporting} onClose={() => setReporting(null)} onDone={() => { setReporting(null); say('Gracias por avisarnos. Lo vamos a revisar.'); }} />}{toast}</IonPage>;
}

function dayLabel(day: string): string {
  const today = localDateKey();
  if (day === today) return 'Hoy';
  if (day === localDateKey(new Date(Date.now() - 86_400_000))) return 'Ayer';
  return new Date(`${day}T12:00:00`).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

const SWIPE = 56;
function Bubble({ message, name, first, last, readAt, state, hidden, onMenu, onReply, onHeart, onRetry, onPhoto, onPost }: { message: ChatMessage; name: string; first: boolean; last: boolean; readAt: string | null; state: 'sent' | 'sending' | 'failed'; hidden: boolean; onMenu(box: DOMRect): void; onReply(): void; onHeart(origin: { x: number; y: number }): void; onRetry(): void; onPhoto(url: string): void; onPost(id: string): void }) {
  const row = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const gesture = useRef({ on: false, x: 0, y: 0, dx: 0, side: false, held: false, timer: 0, tapped: 0 });
  const usable = state === 'sent' && !message.deleted;
  useEffect(() => { const state = gesture.current; return () => window.clearTimeout(state.timer); }, []);
  const offset = (value: number, animate: boolean) => { if (!row.current) return; row.current.style.transition = animate ? 'transform 260ms cubic-bezier(.23, 1, .32, 1)' : 'none'; row.current.style.transform = value ? `translateX(${value}px)` : ''; row.current.style.setProperty('--pull', String(Math.min(1, value / SWIPE))); };
  const down = (event: ReactPointerEvent) => {
    if (!usable) return;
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
      if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) { current.on = false; return; }
      current.side = true;
      row.current?.setPointerCapture(event.pointerId);
    }
    // Después del punto de respuesta ofrece resistencia.
    const next = dx < SWIPE ? Math.max(0, dx) : SWIPE + (dx - SWIPE) * .25;
    if (current.dx < SWIPE && next >= SWIPE) workoutHaptics.tap();
    current.dx = next;
    offset(next, false);
  };
  const up = (event: ReactPointerEvent) => {
    const current = gesture.current;
    window.clearTimeout(current.timer);
    if (!current.on) return;
    current.on = false;
    if (current.side) { offset(0, true); if (current.dx >= SWIPE) onReply(); return; }
    if (current.held) return;
    if (event.timeStamp - current.tapped < 300) { current.tapped = 0; onHeart({ x: event.clientX, y: event.clientY }); } else current.tapped = event.timeStamp;
  };
  const cancel = () => { const current = gesture.current; window.clearTimeout(current.timer); if (current.side) offset(0, true); current.on = false; };
  const photo = message.photo ? stableUrl(message.photo) : '';
  const post = message.ref?.type === 'post' ? message.ref : null;
  return <div ref={row} className={`bubble-row${message.mine ? ' is-mine' : ''}${first ? ' is-first' : ''}${last ? ' is-last' : ''}${message.reactions?.length ? ' has-reactions' : ''}`} style={{ visibility: hidden ? 'hidden' : undefined }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(event) => { event.preventDefault(); if (usable && bubble.current && !gesture.current.held) onMenu(bubble.current.getBoundingClientRect()); }}>
    <span className="bubble-pull" aria-hidden="true"><IonIcon icon={arrowUndo} /></span>
    <div ref={bubble} className={`bubble${photo && !message.body ? ' is-photo' : ''}${message.deleted ? ' is-deleted' : ''}${state === 'failed' ? ' is-failed' : ''}`}><BubbleBody message={message} name={name} photo={photo} post={post} onPhoto={() => { if (usable) onPhoto(photo); }} onPost={onPost} />
      <span className="bubble-meta"><time>{clock(message.createdAt)}</time>{message.mine && !message.deleted && (state === 'sending' ? <IonIcon icon={timeOutline} aria-label="Enviando" /> : state === 'failed' ? <IonIcon icon={alertCircle} aria-label="No se envió" /> : <Ticks message={message} readAt={readAt} />)}</span>
      {message.reactions && message.reactions.length > 0 && <span className="bubble-reactions">{message.reactions.map((reaction, index) => <IonIcon key={`${reaction.kind}-${index}`} className={`is-${reaction.kind}`} icon={REACTIONS[reaction.kind].icon} aria-label={REACTIONS[reaction.kind].label} />)}</span>}</div>
    {state === 'failed' && <button type="button" className="bubble-retry" onClick={onRetry}>No se envió. Reintentar</button>}</div>;
}

function BubbleBody({ message, name, photo, post, onPhoto, onPost }: { message: ChatMessage; name: string; photo: string; post: Extract<ChatMessage['ref'], { type: 'post' }> | null; onPhoto?(): void; onPost?(id: string): void }) {
  if (message.deleted) return <p>Mensaje eliminado</p>;
  return <>{message.replyTo && <span className="bubble-quote"><strong translate="no">{message.replyTo.mine ? translate('Tú') : name}</strong><small translate="no">{message.replyTo.deleted ? translate('Mensaje eliminado') : message.replyTo.body || translate(message.replyTo.hasPhoto ? 'Foto' : 'Publicación')}</small></span>}
    {message.ref?.type === 'story' && <span className="bubble-quote"><small>{message.mine ? 'Respondiste a su historia' : 'Respondió a tu historia'}</small></span>}
    {post && (post.post ? <button type="button" className="bubble-post" onClick={() => onPost?.(post.id)}><span className="bubble-post-head"><Avatar person={post.post.author} size={24} /><strong translate="no">{post.post.author.name}</strong></span>{post.post.photo && <img src={stableUrl(post.post.photo)} alt="Foto de la publicación" draggable={false} />}{post.post.card && !post.post.photo && <CardArt card={post.post.card} small />}{post.post.body && <small translate="no">{post.post.body}</small>}</button> : <span className="bubble-quote"><small>Esta publicación ya no está disponible.</small></span>)}
    {photo && <button type="button" className="bubble-photo" aria-label="Ver foto" onClick={onPhoto}><img src={photo} alt="Foto del chat" draggable={false} /></button>}
    {message.body && <p translate="no">{message.body}</p>}</>;
}

/** El mensaje se levanta en su lugar, con reacciones arriba y acciones abajo. */
function MessageMenu({ message, box, canWrite, onReact, onReply, onCopy, onDelete, onReport, onClose }: { message: ChatMessage; box: DOMRect; canWrite: boolean; onReact(kind: ReactionKind): void; onReply(): void; onCopy(): void; onDelete(): void; onReport(): void; onClose(): void }) {
  const actions = [
    ...(canWrite ? [{ label: 'Responder', icon: arrowUndo, run: onReply, danger: false }] : []),
    ...(message.body ? [{ label: 'Copiar', icon: copyOutline, run: onCopy, danger: false }] : []),
    message.mine ? { label: 'Eliminar para ambos', icon: trashOutline, run: onDelete, danger: true } : { label: 'Reportar', icon: flagOutline, run: onReport, danger: true },
  ];
  const below = actions.length * 46 + 12;
  const height = Math.min(box.height, window.innerHeight - below - 200);
  const top = Math.max(120, Math.min(box.top, window.innerHeight - height - below - 40));
  const photo = message.photo ? stableUrl(message.photo) : '';
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  return <div className={`message-menu${message.mine ? ' is-mine' : ''}`} role="dialog" aria-label="Opciones del mensaje" onClick={onClose}>
    <div style={{ top, [message.mine ? 'right' : 'left']: message.mine ? window.innerWidth - box.right : box.left, '--from': `${box.top - top}px` } as CSSProperties}>
      {canWrite && <div className="reaction-bar">{(Object.keys(REACTIONS) as ReactionKind[]).map((kind, index) => <button type="button" key={kind} style={{ '--i': index } as CSSProperties} className={`is-${kind}${message.reactions?.some((item) => item.mine && item.kind === kind) ? ' is-on' : ''}`} aria-label={REACTIONS[kind].label} onClick={(event) => { event.stopPropagation(); onReact(kind); }}><IonIcon icon={REACTIONS[kind].icon} /></button>)}</div>}
      <div className={`bubble-row is-last${message.mine ? ' is-mine' : ''}`}><div className={`bubble${photo && !message.body ? ' is-photo' : ''}`} style={{ width: box.width, maxWidth: 'none', maxHeight: height, overflow: 'hidden' }}><BubbleBody message={message} name="" photo={photo} post={message.ref?.type === 'post' ? message.ref : null} /></div></div>
      <div className="message-actions">{actions.map(({ label, icon, run, danger }) => <button type="button" key={label} className={danger ? 'is-danger' : ''} onClick={(event) => { event.stopPropagation(); run(); }}>{label}<IonIcon icon={icon} /></button>)}</div>
    </div></div>;
}
