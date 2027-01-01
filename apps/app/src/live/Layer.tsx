import { steadyVideo } from '../media/steady';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { IonActionSheet, IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { addOutline, bagHandleOutline, cameraReverseOutline, checkmarkCircle, chevronDown, chevronForward, closeOutline, ellipseOutline, ellipsisHorizontal, eyeOutline, heart, micOffOutline, micOutline, pin, pinOutline, send, storefrontOutline, videocamOffOutline, videocamOutline, volumeMute } from 'ionicons/icons';
import { LIVE_COMMENT, LIVE_PRODUCTS, LIVE_TITLE, t, type LiveComment, type ShopCard, type ShopPanel, type SocialAudience, type SocialPerson } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { liveApi } from '../services/liveRooms';
import { setKeyboardAccessory, setNativeTheme } from '../services/nativePlatform';
import { shareLive } from '../services/share';
import { shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { money, ProductPhoto } from '../shop/parts';
import { AudiencePicker, useMyOpen } from '../social/CloseFriends';
import { useRemote } from '../social/data';
import { LoadError, Skeleton, useToast } from '../social/page';
import { ReportSheet } from '../social/PostCard';
import { errorText, Sheet } from '../social/Sheets';
import { Avatar, CountUp, Name, SheetFrame, useSubmit, Verified } from '../social/ui';
import { closeLive, flipLive, forgetLive, goLive, hideComment, loadShelf, muteLive, noteOpened, pinProduct, removePerson, say as comment, sendHeart, setShelf, shrinkLive, toggleLiveCamera, toggleLiveMic, useLiveRoom, type LiveView } from './engine';
import './live.css';

const clock = (seconds: number) => { const hours = Math.floor(seconds / 3_600); return `${hours ? `${hours}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}` : Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
const short = (count: number) => count < 1_000 ? String(count) : count < 1_000_000 ? `${Math.floor(count / 100) / 10}K` : `${Math.floor(count / 100_000) / 10}M`;

/** Vive sobre toda la app: la transmisión sigue mientras se mira un producto. */
export function LiveLayer({ userId }: { userId: string | null }) {
  const view = useLiveRoom();
  const [say, toast] = useToast();
  useEffect(() => () => forgetLive(), [userId]);
  const full = Boolean(view && !view.small);
  useEffect(() => { if (!full) return undefined; if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setNativeTheme('dark'); setKeyboardAccessory(false); return () => { setKeyboardAccessory(true); setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }; }, [full]);
  if (!view) return <>{toast}</>;
  return <>{view.role === 'viewer' && <Sound view={view} />}
    {view.phase === 'over' ? <Over view={view} /> : view.small ? <Mini view={view} /> : view.phase === 'setup' || view.phase === 'starting' ? <Setup view={view} say={say} /> : <Room view={view} say={say} />}{toast}</>;
}

/** El sonido no depende de lo que se vea. Si el teléfono no deja empezar con sonido, se ofrece prenderlo. */
function Sound({ view }: { view: LiveView }) {
  const element = useRef<HTMLAudioElement>(null);
  const { stream, muted } = view;
  useEffect(() => { const audio = element.current; if (!audio) return; audio.srcObject = stream; audio.muted = muted; if (stream && !muted) void audio.play().catch((reason: unknown) => { if (reason instanceof DOMException && reason.name === 'NotAllowedError') muteLive(true); }); }, [stream, muted]);
  return <audio ref={element} autoPlay />;
}
function Picture({ view }: { view: LiveView }) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => { const video = element.current; if (!video) return undefined; video.srcObject = view.stream; if (!view.stream) return undefined; void video.play().catch(() => undefined); return steadyVideo(video); }, [view.stream]);
  return <video ref={element} className={view.role === 'host' && view.front ? 'is-mirrored' : ''} muted playsInline autoPlay />;
}

function Setup({ view, say }: { view: LiveView; say(text: string): void }) {
  const [title, setTitle] = useState('');
  const [audience, setAudience] = useState<SocialAudience>('everyone');
  const open = useMyOpen();
  const [products, setProducts] = useState<ShopCard[]>([]);
  const [sheet, setSheet] = useState<'products' | 'audience' | null>(null);
  const [count, setCount] = useState(0);
  const { data: panel } = useRemote<ShopPanel>('shop-panel', () => shopApi.panel());
  const seller = Boolean(panel?.store && panel.seller);
  const begin = () => goLive({ title: title.trim(), audience, products: products.map(({ id }) => id) }).catch((reason: unknown) => { setCount(0); say(errorText(reason)); });
  useEffect(() => { if (!count) return undefined; workoutHaptics.tap(); const timer = window.setTimeout(() => { if (count > 1) setCount(count - 1); else void begin(); }, 900); return () => window.clearTimeout(timer); }, [count]);
  const names: Record<SocialAudience, string> = { everyone: 'Todos', followers: 'Seguidores', friends: 'Amigos', close: 'Mejores amigos' };
  const busy = count > 0 || view.phase === 'starting';
  return <section className="live is-setup" role="dialog" aria-label="Transmitir en vivo"><Picture view={view} />
    <header className="live-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={() => void closeLive()}><IonIcon icon={closeOutline} /></button><i /><button type="button" className="media-round" aria-label="Cambiar de cámara" disabled={view.busy || !view.stream} onClick={() => void flipLive()}><IonIcon icon={cameraReverseOutline} /></button></header>
    {count > 0 && <b className="live-count" key={count} role="status">{count}</b>}
    <form className="live-setup" aria-hidden={busy} onSubmit={(event) => { event.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setCount(3); }}>
      <input value={title} maxLength={LIVE_TITLE} enterKeyHint="done" placeholder="¿De qué va tu transmisión?" aria-label="Título" onChange={(event) => setTitle(event.target.value)} />
      <div className="live-options"><button type="button" onClick={() => setSheet('audience')}><IonIcon icon={eyeOutline} /><span><small>Quién la ve</small><strong>{names[audience === 'everyone' && open === false ? 'followers' : audience]}</strong></span></button>
        {seller && <button type="button" onClick={() => setSheet('products')}><IonIcon icon={bagHandleOutline} /><span><small>Productos</small><strong>{products.length ? products.length === 1 ? '1 producto' : t`${products.length} productos` : 'Agregar'}</strong></span></button>}</div>
      <button type="submit" className="live-go" disabled={!view.stream || busy}>{view.stream && view.phase !== 'starting' ? 'Transmitir en vivo' : <IonSpinner />}</button>
      <p>Tu transmisión no se graba. Al terminar, ya nadie puede verla.</p></form>
    <Sheet open={sheet === 'audience'} onClose={() => setSheet(null)}><SheetFrame title="Quién la ve" onClose={() => setSheet(null)}><AudiencePicker value={audience} everyone onChange={setAudience} /><button type="button" className="pill-button is-primary is-wide" onClick={() => setSheet(null)}>Listo</button></SheetFrame></Sheet>
    <Sheet open={sheet === 'products'} onClose={() => setSheet(null)}>{sheet === 'products' && <PickProducts chosen={products.map(({ id }) => id)} onClose={() => setSheet(null)} onDone={async (next) => { setProducts(next); setSheet(null); }} />}</Sheet></section>;
}

/** Los productos propios que saldrán en el mostrador, en el orden en que se eligen. */
function PickProducts({ chosen, onClose, onDone }: { chosen: string[]; onClose(): void; onDone(products: ShopCard[]): Promise<void> }) {
  const { data, error, refresh } = useRemote<ShopPanel>('shop-panel', () => shopApi.panel());
  const [ids, setIds] = useState(chosen);
  const { busy, error: failed, submit } = useSubmit();
  const list = data?.products.filter(({ paused, hidden }) => !paused && !hidden) ?? [];
  return <SheetFrame title="Productos en pantalla" onClose={onClose}><p>Elige lo que vas a mostrar. Durante la transmisión fijas uno y quien te ve puede abrirlo.</p>
    {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={3} /> : !list.length ? <p className="social-note">Todavía no tienes productos a la venta.</p>
      : <div className="live-pick">{list.map((product) => { const place = ids.indexOf(product.id); return <button type="button" role="checkbox" aria-checked={place >= 0} key={product.id} onClick={() => { if (place < 0 && ids.length >= LIVE_PRODUCTS) return; workoutHaptics.tap(); setIds(place < 0 ? [...ids, product.id] : ids.filter((id) => id !== product.id)); }}><ProductPhoto url={product.photo} title={product.title} /><span><strong translate="no">{product.title}</strong><small>{money(product.price)}</small></span><IonIcon icon={place >= 0 ? checkmarkCircle : ellipseOutline} /></button>; })}</div>}
    {failed && <p className="form-error" role="alert">{failed}</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={busy || !data} onClick={() => void submit(() => onDone(ids.flatMap((id) => list.find((product) => product.id === id) ?? [])))}>{busy ? <IonSpinner /> : 'Listo'}</button></SheetFrame>;
}

const TONES = ['#ff5a5f', '#ff8a4c', '#afd83a', '#ff7ab8', '#7cc4ff'];
/** Un corazón que sube flotando. Se dibuja fuera de React: pueden ser muchos por segundo. */
function floatHeart(box: HTMLElement | null, at?: { x: number; y: number }): void {
  if (!box || reducedMotion() || box.childElementCount > 40) return;
  const item = document.createElement('i');
  const area = box.getBoundingClientRect();
  const x = at ? at.x - area.left : area.width - 40 - Math.random() * 16;
  const y = at ? at.y - area.top : area.height - 76;
  const size = 22 + Math.random() * 16;
  item.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;color:${TONES[Math.floor(Math.random() * TONES.length)]}`;
  item.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21C5 15.500 2 12 2 8.200A5.200 5.200 0 0 1 12 6a5.200 5.200 0 0 1 10 2.200C22 12 19 15.500 12 21z"/></svg>';
  box.append(item);
  const sway = (Math.random() - .5) * 90;
  item.animate([{ transform: 'translate(-50%, -50%) scale(.2)', opacity: 0 }, { transform: `translate(calc(-50% + ${sway * .3}px), -90px) scale(1.1)`, opacity: 1, offset: .22 }, { transform: `translate(calc(-50% + ${-sway * .5}px), -210px) scale(1)`, opacity: .9, offset: .6 }, { transform: `translate(calc(-50% + ${sway}px), -340px) scale(.8)`, opacity: 0 }], { duration: 2_100 + Math.random() * 900, easing: 'cubic-bezier(.2, .6, .4, 1)' }).onfinish = () => item.remove();
}

function Room({ view, say }: { view: LiveView; say(text: string): void }) {
  const router = useIonRouter();
  const room = view.room;
  const host = view.role === 'host';
  const sky = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [sheet, setSheet] = useState<'shelf' | 'people' | 'pick' | null>(null);
  const [menu, setMenu] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [picked, setPicked] = useState<LiveComment | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1_000); return () => window.clearInterval(timer); }, []);
  const rained = useRef(view.rain);
  useEffect(() => { const more = Math.min(12, view.rain - rained.current); rained.current = view.rain; for (let index = 0; index < more; index += 1) window.setTimeout(() => floatHeart(sky.current), index * 130); }, [view.rain]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const element = list.current; if (element && element.scrollHeight - element.scrollTop - element.clientHeight < 160) element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' }); }, [view.comments.length]);
  if (!room) return <section className="live"><Waiting view={view} /></section>;
  const act = (work: Promise<unknown>, done?: string) => void work.then(() => { if (done) say(done); }, (reason: unknown) => say(errorText(reason)));
  const love = (at?: { x: number; y: number }) => { if (host) return; workoutHaptics.tap(); sendHeart(); floatHeart(sky.current, at); };
  const openProduct = (product: ShopCard) => { noteOpened(product.id); setSheet(null); shrinkLive(true); router.push(`/social/tienda/p/${product.id}`); };
  const openPerson = (person: SocialPerson) => { shrinkLive(true); router.push(`/social/persona/${person.id}`); };
  const submit = (event: FormEvent) => { event.preventDefault(); const body = text.trim(); if (!body) return; setText(''); void comment(body).catch((reason: unknown) => { setText(body); say(errorText(reason)); }); };
  const seconds = Math.max(0, Math.floor((now - Date.parse(room.startedAt)) / 1_000));
  return <section className={`live${host ? ' is-host' : ''}`} role="dialog" aria-label={t`Transmisión de ${room.host.name}`}>
    <div className="live-picture" onDoubleClick={(event) => love({ x: event.clientX, y: event.clientY })}><Picture view={view} />{host && !view.camera && <Quiet person={room.host} text="Tu cámara está apagada" />}</div>
    {!host && view.phase !== 'live' && <Waiting view={view} />}
    <header className="live-top"><button type="button" className="live-who" onClick={() => host ? undefined : openPerson(room.host)}><Avatar person={room.host} size={36} /><span><strong translate="no">{room.host.name}<Verified person={room.host} /></strong><small>{clock(seconds)}</small></span></button><i />
      <span className="live-tag">EN VIVO</span><button type="button" className="live-eyes" aria-label={t`${room.viewers} viendo`} disabled={!host} onClick={() => setSheet('people')}><IonIcon icon={eyeOutline} />{short(room.viewers)}</button>
      <button type="button" className="live-mini-button" aria-label="Minimizar" onClick={() => shrinkLive(true)}><IonIcon icon={chevronDown} /></button><button type="button" className="live-mini-button" aria-label={host ? 'Terminar' : 'Salir'} onClick={() => host ? setLeaving(true) : void closeLive()}><IonIcon icon={closeOutline} /></button></header>
    {room.title && <p className="live-title" translate="no">{room.title}</p>}
    {host && view.phase === 'weak' && <p className="live-weak" role="status">Reconectando…</p>}
    <div className="live-sky" ref={sky} aria-hidden="true" />
    <div className="live-bottom">
      <div className="live-comments" ref={list} role="log" aria-label="Comentarios">{view.comments.map((item) => item.kind === 'join' ? <p className="is-join" key={item.id}><b translate="no">{item.person.name}</b> se unió</p>
        : <button type="button" key={item.id} onClick={() => setPicked(item)}><Avatar person={item.person} size={30} /><span><b translate="no">{item.person.name}{item.host && <i>Quien transmite</i>}</b><span translate="no">{item.body}</span></span></button>)}</div>
      {room.pinned && <div className="live-pinned" key={room.pinned.id}><button type="button" onClick={() => openProduct(room.pinned as ShopCard)}><ProductPhoto url={room.pinned.photo} title={room.pinned.title} /><span><small>{host ? 'En pantalla' : 'Se está mostrando'}</small><strong translate="no">{room.pinned.title}</strong><b>{money(room.pinned.price)}{room.pinned.before && <s>{money(room.pinned.before)}</s>}</b></span>{!host && <em>Ver</em>}</button>{host && <button type="button" className="live-unpin" aria-label="Quitar de pantalla" onClick={() => act(pinProduct(null))}><IonIcon icon={closeOutline} /></button>}</div>}
      <form className="live-bar" onSubmit={submit}>{(room.products > 0 || host) && (room.products > 0 || room.pinned) && <button type="button" className="live-bag" aria-label={t`Productos: ${room.products}`} onClick={() => setSheet('shelf')}><IonIcon icon={bagHandleOutline} /><b>{room.products}</b></button>}
        <label><input value={text} maxLength={LIVE_COMMENT} enterKeyHint="send" autoComplete="off" placeholder="Comenta algo" aria-label="Comentario" onChange={(event) => setText(event.target.value)} />{text.trim() && <button type="submit" aria-label="Enviar"><IonIcon icon={send} /></button>}</label>
        {host ? <><button type="button" className={`live-tool${view.mic ? '' : ' is-off'}`} aria-label={view.mic ? 'Silenciar' : 'Activar micrófono'} aria-pressed={!view.mic} onClick={toggleLiveMic}><IonIcon icon={view.mic ? micOutline : micOffOutline} /></button><button type="button" className="live-tool" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button></>
          : <><button type="button" className="live-tool" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button><button type="button" className="live-heart" aria-label="Mandar un corazón" onClick={() => love()}><IonIcon icon={heart} /></button></>}</form></div>
    {!host && view.muted && <button type="button" className="live-unmute" onClick={() => muteLive(false)}><IonIcon icon={volumeMute} />Toca para oír</button>}
    <Sheet open={sheet === 'shelf'} onClose={() => setSheet(null)}>{sheet === 'shelf' && <Shelf view={view} onOpen={openProduct} onPin={(product) => act(pinProduct(product))} onEdit={() => setSheet('pick')} onClose={() => setSheet(null)} />}</Sheet>
    <Sheet open={sheet === 'pick'} onClose={() => setSheet(null)}>{sheet === 'pick' && <PickLive view={view} onClose={() => setSheet(null)} />}</Sheet>
    <Sheet open={sheet === 'people'} onClose={() => setSheet(null)}>{sheet === 'people' && <People id={room.id} onOpen={openPerson} onRemove={(person) => act(removePerson(person.id), 'Ya no puede ver esta transmisión.')} onClose={() => setSheet(null)} />}</Sheet>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[...(host ? [{ text: 'Cambiar de cámara', icon: cameraReverseOutline, handler: () => void flipLive() }, { text: view.camera ? 'Apagar cámara' : 'Prender cámara', icon: view.camera ? videocamOffOutline : videocamOutline, handler: toggleLiveCamera }, { text: 'Productos', icon: storefrontOutline, handler: () => { window.setTimeout(() => setSheet(room.products ? 'shelf' : 'pick'), 250); } }] : []),
      ...(room.audience === 'everyone' ? [{ text: 'Compartir', handler: () => act(shareLive(room.id).then((copied) => { if (copied) say('Copiamos el enlace.'); })) }] : []), ...(host ? [] : [{ text: 'Reportar', role: 'destructive', handler: () => setReporting(true) }]), { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={leaving} header="¿Terminar la transmisión?" onDidDismiss={() => setLeaving(false)} buttons={[{ text: 'Terminar', role: 'destructive', handler: () => void closeLive() }, { text: 'Seguir en vivo', role: 'cancel' }]} />
    <IonActionSheet isOpen={Boolean(picked)} header={picked?.person.name} subHeader={picked?.body} onDidDismiss={() => setPicked(null)} buttons={[...(picked && !picked.mine ? [{ text: 'Ver perfil', handler: () => openPerson(picked.person) }] : []), ...(picked && (picked.mine || host) ? [{ text: 'Quitar comentario', role: 'destructive', handler: () => { act(hideComment(picked.id)); } }] : []), ...(picked && host && !picked.mine ? [{ text: 'Sacar de la transmisión', role: 'destructive', handler: () => { act(removePerson(picked.person.id), 'Ya no puede ver esta transmisión.'); } }] : []), { text: 'Cancelar', role: 'cancel' }]} />
    <ReportSheet open={reporting} type="live" id={room.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); void closeLive(); say('Gracias. Lo revisará una persona del equipo.'); }} /></section>;
}

const Quiet = ({ person, text }: { person: SocialPerson; text: string }) => <div className="live-quiet"><Avatar person={person} size={112} /><p>{text}</p></div>;
function Waiting({ view }: { view: LiveView }) {
  return <div className="live-quiet is-waiting" role="status">{view.room ? <Avatar person={view.room.host} size={112} /> : <IonSpinner />}<p>{view.phase === 'weak' ? 'Reconectando…' : 'Entrando a la transmisión…'}</p>{view.phase === 'joining' && !view.room && <button type="button" className="pill-button" onClick={() => void closeLive()}>Cancelar</button>}</div>;
}

function Shelf({ view, onOpen, onPin, onEdit, onClose }: { view: LiveView; onOpen(product: ShopCard): void; onPin(product: ShopCard | null): void; onEdit(): void; onClose(): void }) {
  const [error, setError] = useState('');
  const { shelf } = view;
  const load = () => { setError(''); void loadShelf().catch((reason: unknown) => setError(errorText(reason))); };
  useEffect(() => { if (!shelf) load(); }, [shelf]);
  const host = view.role === 'host';
  const pinned = view.room?.pinned?.id;
  return <SheetFrame title="Productos" onClose={onClose}>{!shelf ? error ? <LoadError text={error} onRetry={load} /> : <Skeleton rows={3} /> : <div className="live-pick">{shelf.map((product, index) => <div key={product.id} className={pinned === product.id ? 'is-pinned' : ''}><button type="button" onClick={() => onOpen(product)}><span className="live-number">{index + 1}</span><ProductPhoto url={product.photo} title={product.title} /><span><strong translate="no">{product.title}</strong><small>{product.stock ? money(product.price) : 'Agotado'}</small></span>{!host && <IonIcon icon={chevronForward} />}</button>
    {host && <button type="button" className="live-pin" aria-pressed={pinned === product.id} onClick={() => onPin(pinned === product.id ? null : product)}><IonIcon icon={pinned === product.id ? pin : pinOutline} />{pinned === product.id ? 'Quitar' : 'Mostrar'}</button>}</div>)}</div>}
    {host && <button type="button" className="pill-button is-wide" onClick={onEdit}><IonIcon icon={addOutline} />Cambiar productos</button>}</SheetFrame>;
}
function PickLive({ view, onClose }: { view: LiveView; onClose(): void }) {
  const [chosen, setChosen] = useState<string[] | null>(view.shelf ? view.shelf.map(({ id }) => id) : view.room?.products ? null : []);
  useEffect(() => { if (!chosen && view.room) void liveApi.shelf(view.room.id).then((list) => setChosen(list.map(({ id }) => id)), () => setChosen([])); }, [chosen, view.room]);
  return chosen ? <PickProducts chosen={chosen} onClose={onClose} onDone={async (next) => { await setShelf(next.map(({ id }) => id)); onClose(); }} /> : <SheetFrame title="Productos en pantalla" onClose={onClose}><Skeleton rows={3} /></SheetFrame>;
}
function People({ id, onOpen, onRemove, onClose }: { id: string; onOpen(person: SocialPerson): void; onRemove(person: SocialPerson): void; onClose(): void }) {
  const { data, error, refresh, update } = useRemote<SocialPerson[]>(`live-people:${id}`, () => liveApi.people(id));
  return <SheetFrame title="Quién está viendo" onClose={onClose}>{!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={3} /> : data.length ? <div className="settings-group">{data.map((person) => <div className="settings-row social-row" key={person.id}><button type="button" className="live-person" onClick={() => onOpen(person)}><Avatar person={person} /><Name person={person} /></button><button type="button" className="live-out" onClick={() => { onRemove(person); update((list) => list.filter((item) => item.id !== person.id)); }}>Sacar</button></div>)}</div> : <p className="social-note">Todavía no entra nadie. Avisamos a quienes te siguen.</p>}</SheetFrame>;
}

function Over({ view }: { view: LiveView }) {
  const { summary, room } = view;
  const stats = summary ? [['Personas', summary.people], ['Al mismo tiempo', summary.peak], ['Corazones', summary.hearts], ['Comentarios', summary.comments], ...(room?.products ? [['Vieron un producto', summary.opened]] : [])] as Array<[string, number]> : [];
  return <section className="live is-over" role="dialog" aria-label="Fin de la transmisión"><div className="live-end">{room && <Avatar person={room.host} size={104} />}<h2>{view.note}</h2>{room && view.role === 'viewer' && <p translate="no">{room.host.name}</p>}
    {summary && <><p>{t`Duró ${clock(summary.seconds)}`}</p><dl>{stats.map(([name, value]) => <div key={name}><dd><CountUp value={value} /></dd><dt>{name}</dt></div>)}</dl></>}{view.role === 'host' && !summary && <IonSpinner />}</div>
    <button type="button" className="live-go" onClick={() => void closeLive()}>{view.role === 'host' ? 'Listo' : 'Cerrar'}</button></section>;
}

/** Ventana pequeña: se arrastra a la esquina que menos estorbe. */
function Mini({ view }: { view: LiveView }) {
  const box = useRef<HTMLDivElement>(null);
  const grab = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [place, setPlace] = useState({ right: true, bottom: true });
  const drag = (dx: number, dy: number) => { if (box.current) box.current.style.translate = `${dx}px ${dy}px`; };
  const drop = (event: React.PointerEvent) => {
    const held = grab.current; const element = box.current;
    grab.current = null;
    if (!held || !element) return;
    if (!held.moved) { drag(0, 0); if (!(event.target as Element).closest('.live-mini-close')) shrinkLive(false); return; }
    const before = element.getBoundingClientRect();
    setPlace({ right: before.left + before.width / 2 > window.innerWidth / 2, bottom: before.top + before.height / 2 > window.innerHeight / 2 });
    requestAnimationFrame(() => { drag(0, 0); const after = element.getBoundingClientRect(); element.animate([{ translate: `${before.left - after.left}px ${before.top - after.top}px` }, { translate: '0 0' }], { duration: reducedMotion() ? 1 : 380, easing: 'cubic-bezier(.22, 1.12, .36, 1)' }); });
  };
  return <div ref={box} className={`live-mini${place.right ? ' is-right' : ''}${place.bottom ? ' is-bottom' : ''}`} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); grab.current = { x: event.clientX, y: event.clientY, left: 0, top: 0, moved: false }; }}
    onPointerMove={(event) => { const held = grab.current; if (!held) return; const dx = event.clientX - held.x; const dy = event.clientY - held.y; if (Math.hypot(dx, dy) > 6) held.moved = true; if (held.moved) drag(dx, dy); }} onPointerUp={drop} onPointerCancel={drop}>
    <Picture view={view} /><span className="live-tag">EN VIVO</span><button type="button" className="live-mini-open" aria-label="Volver a la transmisión" onClick={(event) => { if (event.detail === 0) shrinkLive(false); }} />
    {view.role === 'viewer' && <button type="button" className="live-mini-close" aria-label="Salir de la transmisión" onPointerDown={(event) => event.stopPropagation()} onClick={() => void closeLive()}><IonIcon icon={closeOutline} /></button>}</div>;
}
