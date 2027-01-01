import { errorText } from '../services/errorText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { archiveOutline, cameraOutline, cameraReverseOutline, chatbubbleOutline, closeOutline, ellipsisHorizontal, lockClosed, notificationsOutline, refreshOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { useLocation } from 'react-router-dom';
import { localDateKey, momentAt, momentLate, t, uiLocale, type LockedMoment, type MomentsToday, type ReactionKind, type SocialMemory, type SocialMoment } from '@vitamate/domain';
import { Flame } from '../components/Medal';
import { shrink } from '../media/pick';
import { StageFrame, useStage } from '../media/Stage';
import { LastLook } from '../media/LastLook';
import { useLiveCamera } from '../media/useLiveCamera';
import { savePhoto } from '../services/gallery';
import { networkApi } from '../services/network';
import { setNativeTheme } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { stableUrl, uploadPhoto, useRemote, waiting } from './data';
import { ago, AudienceMark, ReportSheet } from './PostCard';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { Avatar, burst, centerOf, Name, REACTIONS, Segments, useSubmit } from './ui';

export interface MomentPrefs { on: boolean; set(changes: { momentNotices?: boolean; momentDay?: string }): void; askPermission(): Promise<unknown> }

const RATIO = 3 / 4;
const jpeg = (canvas: HTMLCanvasElement, side: number) => shrink(canvas, canvas.width, canvas.height, side).toDataURL('image/jpeg', .86);
const lateText = (late: number) => late < 60 ? t`${late} min tarde` : t`${Math.floor(late / 60)} h tarde`;
const clock = (at: Date) => at.toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' });

/** Las dos fotos en una sola imagen, para guardarla en Fotos. */
async function joined({ photo, front }: Pick<SocialMoment, 'photo' | 'front'>): Promise<string> {
  const load = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => resolve(image); image.onerror = () => reject(new Error('No pudimos abrir esa foto. Prueba con otra.')); image.src = stableUrl(url); });
  const [back, face] = await Promise.all([load(photo), front ? load(front) : null]);
  const canvas = document.createElement('canvas');
  canvas.width = back.naturalWidth; canvas.height = back.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(back, 0, 0);
  if (face) {
    const width = canvas.width * .3; const edge = canvas.width * .035;
    context.save(); context.beginPath(); context.roundRect(edge, edge, width, width / RATIO, width * .14); context.clip();
    context.drawImage(face, edge, edge, width, width / RATIO); context.restore();
    context.lineWidth = canvas.width * .006; context.strokeStyle = '#101214'; context.beginPath(); context.roundRect(edge, edge, width, width / RATIO, width * .14); context.stroke();
  }
  return canvas.toDataURL('image/jpeg', .9);
}

/** Foto grande con la otra encima. Al tocar la chica se intercambian. */
export function MomentPhoto({ photo, front, alt }: { photo: string; front: string | null; alt: string }) {
  const [swapped, setSwapped] = useState(false);
  const big = swapped && front ? front : photo;
  const small = swapped ? photo : front;
  return <div className="moment-photo"><img src={stableUrl(big)} alt={alt} loading="lazy" draggable={false} />
    {small && <button type="button" aria-label="Intercambiar fotos" onClick={() => { workoutHaptics.tap(); setSwapped(!swapped); }}><img src={stableUrl(small)} alt="" draggable={false} /></button>}</div>;
}

export function MomentCard({ moment, onChange, onRemoved, onMessage }: { moment: SocialMoment; onChange(next: SocialMoment): void; onRemoved(id: string): void; onMessage(text: string): void }) {
  const router = useIonRouter();
  const [menu, setMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reporting, setReporting] = useState(false);
  const own = moment.reactions.find(({ mine }) => mine)?.kind ?? null;
  const react = async (kind: ReactionKind, at: Element) => {
    const next = own === kind ? null : kind;
    const others = moment.reactions.filter(({ mine }) => !mine);
    if (next) { burst(centerOf(at), REACTIONS[next].icon); workoutHaptics.tap(); }
    onChange({ ...moment, reactions: next ? [...others, { person: { id: 'me', username: '', name: '', avatar: null } as SocialMoment['person'], kind: next, mine: true }] : others });
    try { await networkApi.reactMoment(moment.id, next); } catch (reason) { onChange(moment); onMessage((reason as Error).message); }
  };
  const others = moment.reactions.filter(({ mine }) => !mine);
  return <article className="moment-card">
    <header><button type="button" className="social-open" onClick={() => router.push(`/social/persona/${moment.person.id}`)}><Avatar person={moment.person} /><Name person={moment.person}>{ago(moment.createdAt)}{moment.late !== null && <> · {lateText(moment.late)}</>}{moment.audience === 'close' && <> · <AudienceMark audience="close" /></>}</Name></button>
      <button type="button" className="icon-button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button></header>
    <MomentPhoto photo={moment.photo} front={moment.front} alt={moment.body || t`Momento de ${moment.person.name}`} />
    {moment.body && <p translate="no">{moment.body}</p>}
    <footer>{moment.mine ? moment.reactions.length ? <ul className="moment-people">{moment.reactions.map(({ person, kind }) => <li key={person.id}><Avatar person={person} size={30} /><IonIcon icon={REACTIONS[kind].icon} aria-label={REACTIONS[kind].label} /></li>)}</ul> : <small>Todavía no hay reacciones.</small>
      : <><div className="moment-react" role="group" aria-label="Reaccionar">{(Object.keys(REACTIONS) as ReactionKind[]).map((kind) => { const count = others.filter((item) => item.kind === kind).length + Number(own === kind); return <button type="button" key={kind} aria-label={REACTIONS[kind].label} aria-pressed={own === kind} onClick={(event) => void react(kind, event.currentTarget)}><IonIcon icon={REACTIONS[kind].icon} />{count > 0 && <span>{count}</span>}</button>; })}</div>
        <button type="button" className="moment-reply" aria-label="Responder por mensaje" onClick={() => router.push(`/social/mensajes/${moment.person.id}`)}><IonIcon icon={chatbubbleOutline} /></button></>}</footer>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[...(moment.mine ? [{ text: 'Guardar en Fotos', handler: () => { void joined(moment).then(savePhoto).then(onMessage, (reason: Error) => onMessage(errorText(reason))); } }, { text: 'Eliminar para siempre', role: 'destructive', handler: () => { window.setTimeout(() => setDeleting(true), 250); } }]
      : [{ text: 'Reportar momento', role: 'destructive', handler: () => { window.setTimeout(() => setReporting(true), 250); } }]), { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={deleting} header="¿Eliminar este momento para siempre?" onDidDismiss={() => setDeleting(false)} buttons={[{ text: 'Eliminar para siempre', role: 'destructive', handler: () => { void networkApi.deleteMoment(moment.id).then(() => { onRemoved(moment.id); onMessage('Momento eliminado.'); }, (reason: Error) => onMessage(errorText(reason))); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <ReportSheet open={reporting} type="moment" id={moment.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onRemoved(moment.id); onMessage('Gracias por avisarnos. Ya no verás esto.'); }} />
  </article>;
}

/** Primero lo que se tiene enfrente y enseguida la propia cara. Sin álbum ni filtros. */
export function MomentCamera({ open, onClose, onDone }: { open: boolean; onClose(): void; onDone(moment: SocialMoment): void }) {
  return <IonModal className="full-modal" isOpen={open} onDidDismiss={onClose}>{open && <Studio onClose={onClose} onDone={onDone} />}</IonModal>;
}
const hasTwo = () => Capacitor.isNativePlatform() || matchMedia('(pointer: coarse)').matches;

function Studio({ onClose, onDone }: { onClose(): void; onDone(moment: SocialMoment): void }) {
  const [first, setFirst] = useState<HTMLCanvasElement | null>(null);
  const [second, setSecond] = useState<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'friends' | 'close'>('friends');
  const [count, setCount] = useState(0);
  const taken = useRef(new Date());
  const uploaded = useRef<{ photo: string; front: string | null } | null>(null);
  const { busy, error, submit } = useSubmit();
  const step = useRef<'back' | 'front'>('back');
  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  if (ready) return <div className="studio moment-studio is-ready">
    <div className="studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button><button type="button" className="media-pill" disabled={busy} onClick={() => { step.current = 'back'; uploaded.current = null; setFirst(null); setSecond(null); setReady(false); }}><IonIcon icon={refreshOutline} />Repetir</button></div>
    <Review first={first!} second={second} />
    <form onSubmit={(event) => { event.preventDefault(); void submit(async () => {
      uploaded.current ??= { photo: await uploadPhoto(jpeg(first!, 1_600)), front: second ? await uploadPhoto(jpeg(second, 1_080)) : null };
      const moment = await networkApi.createMoment({ day: localDateKey(taken.current), ...uploaded.current, body: body.trim(), audience, late: momentLate(taken.current) });
      workoutHaptics.done();
      onDone(moment);
    }); }}>
      <input value={body} maxLength={140} placeholder="¿Qué estás haciendo?" aria-label="Descripción" enterKeyHint="done" onChange={(event) => setBody(event.target.value)} />
      <Segments<'friends' | 'close'> label="Quién lo ve" value={audience} onChange={setAudience} options={[{ value: 'friends', label: 'Amigos' }, { value: 'close', label: 'Mejores amigos' }]} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="pill-button is-primary" disabled={busy}>{busy ? <IonSpinner /> : 'Compartir mi momento'}</button></form></div>;
  return <Live key={first ? 'front' : 'back'} first={first} count={count} setCount={setCount} onClose={onClose}
    onShot={(canvas) => { if (!first) { taken.current = new Date(); setFirst(canvas); if (!hasTwo()) setReady(true); } else { setSecond(canvas); setReady(true); } }} onSkip={() => setReady(true)} />;
}

function Review({ first, second }: { first: HTMLCanvasElement; second: HTMLCanvasElement | null }) {
  const [urls] = useState(() => ({ photo: jpeg(first, 1_200), front: second && jpeg(second, 800) }));
  return <div className="moment-review"><MomentPhoto photo={urls.photo} front={urls.front} alt="Tu momento" /></div>;
}

function Live({ first, count, setCount, onShot, onSkip, onClose }: { first: HTMLCanvasElement | null; count: number; setCount(value: number): void; onShot(canvas: HTMLCanvasElement): void; onSkip(): void; onClose(): void }) {
  // Cada cámara mide su propio espacio: al pasar a la segunda el anterior ya no existe.
  const holder = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const size = useStage(holder);
  const camera = useLiveCamera({ frame, seconds: 1, photoOnly: true, start: first ? 'user' : 'environment', onPhoto: onShot, onVideo: () => undefined });
  const { video, state, facing, snap } = camera;
  const shoot = useRef(snap);
  shoot.current = snap;
  // La segunda se toma sola: da tiempo de verse, no de posar.
  useEffect(() => {
    if (!first || state !== 'live') return undefined;
    let left = 3;
    setCount(left);
    const timer = window.setInterval(() => { left -= 1; setCount(left); if (left > 0) workoutHaptics.tap(); else { window.clearInterval(timer); void shoot.current(RATIO); } }, 800);
    return () => { window.clearInterval(timer); setCount(0); };
  }, [first, state, setCount]);
  const [small] = useState(() => first ? jpeg(first, 400) : '');
  return <div className="studio is-camera moment-studio">
    <div className="studio-stage" ref={holder}><StageFrame frameRef={frame} size={{ width: size.width, height: Math.min(size.height, size.width / RATIO) }} className="is-dark is-zoomable">
      {state !== 'none' && <LastLook facing={facing} />}<video ref={video} className={`camera-live${facing === 'user' ? ' is-mirrored' : ''}${state === 'live' ? ' is-on' : ''}`} muted playsInline autoPlay />
      {small && <img className="moment-first" src={small} alt="Primera foto" />}
      {state === 'opening' && <IonSpinner />}
      {state === 'none' && <div className="camera-start"><h2>No pudimos abrir la cámara</h2><p>Un momento se captura en vivo. Permite el acceso a Cámara para VITAMATE en Ajustes.</p>{first && <button type="button" onClick={onSkip}>Seguir con una foto</button>}</div>}
      {count > 0 && <b className="moment-count" key={count} aria-live="polite">{count}</b>}
    </StageFrame></div>
    <div className="studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button><p>{first ? 'Ahora tú' : 'Lo que tienes enfrente'}</p></div>
    {state !== 'none' && <footer className="camera-bar"><span /><span />
      {first ? <button type="button" className="media-pill" onClick={onSkip}>Omitir</button> : <button type="button" className="camera-shutter" disabled={state !== 'live'} aria-label="Tomar foto" onClick={() => void snap(RATIO)}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>}
      <span />{first || !hasTwo() ? <span /> : <button type="button" className="media-round" aria-label="Cambiar de cámara" onClick={camera.turn}><IonIcon icon={cameraReverseOutline} /></button>}</footer>}
  </div>;
}

const memoryText = (months: number) => months === 1 ? 'Hace un mes' : months === 6 ? 'Hace seis meses' : months === 12 ? 'Hace un año' : t`Hace ${months / 12} años`;
function Memories({ list }: { list: SocialMemory[] }) {
  const [open, setOpen] = useState<SocialMemory | null>(null);
  if (!list.length) return null;
  return <section><h2>Un día como hoy</h2><div className="memory-rail">{list.map((item) => <button type="button" key={item.id} onClick={() => setOpen(item)}><img src={stableUrl(item.photo)} alt="" loading="lazy" /><strong>{memoryText(item.months)}</strong></button>)}</div>
    <IonModal isOpen={Boolean(open)} onDidDismiss={() => setOpen(null)}>{open && <div className="modal-card"><header><div><h2>{memoryText(open.months)}</h2><p>{new Date(`${open.day}T12:00`).toLocaleDateString(uiLocale(), { dateStyle: 'long' })}</p></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setOpen(null)}><IonIcon icon={closeOutline} /></button></header><MomentPhoto photo={open.photo} front={open.front} alt={open.body || 'Recuerdo'} />{open.body && <p translate="no">{open.body}</p>}</div>}</IonModal></section>;
}

export const useMoments = (myId?: string) => useRemote<MomentsToday>(`moments:${myId ?? 'none'}`, () => myId ? networkApi.moments() : waiting());

/** Entrada desde Novedades. */
export function MomentDoor({ data, onOpen }: { data: MomentsToday | null; onOpen(): void }) {
  const people = data?.moments ?? [];
  const title = data?.mine ? 'Tu momento de hoy ya está' : people.length ? 'Tus amigos ya compartieron su momento' : 'Tu momento de hoy';
  const detail = data?.mine ? people.length ? t`${people.length} momentos de tus amigos` : 'Te avisamos cuando reaccionen.' : Date.now() < momentAt(new Date()).getTime() ? 'Dos fotos, sin filtros. Hazlo cuando quieras.' : 'Dos fotos, sin filtros: lo que ves y tu cara.';
  return <button type="button" className={`moment-door${data?.mine ? ' is-done' : ''}`} onClick={onOpen}><span className="moment-door-icon"><IonIcon icon={cameraOutline} /></span><span><strong>{title}</strong><small>{detail}</small></span>
    {people.length > 0 ? <span className="moment-faces">{people.slice(0, 3).map(({ person }) => <Avatar key={person.id} person={person} size={30} />)}</span> : data && data.streak > 1 ? <span className="moment-days"><Flame lit size={26} />{data.streak}</span> : null}</button>;
}

export function MomentsPage({ social, prefs }: { social: SocialState; prefs: MomentPrefs }) {
  const me = social.overview?.me;
  const router = useIonRouter();
  const location = useLocation();
  const [say, toast] = useToast();
  const [taking, setTaking] = useState(false);
  const [visible, setVisible] = useState(false);
  const { data, error, refresh, update } = useMoments(me?.id);
  useIonViewDidEnter(() => { setVisible(true); void refresh(); });
  useIonViewDidLeave(() => setVisible(false));
  const asked = visible && location.pathname === '/social/momentos' && location.search.includes('tomar=1');
  const ready = Boolean(data);
  const shared = Boolean(data?.mine);
  // Desde el aviso se abre la cámara, salvo que ya lo haya compartido.
  useEffect(() => { if (!asked || !ready) return; router.push('/social/momentos', 'none', 'replace'); if (!shared) setTaking(true); }, [asked, ready, shared, router]);
  const change = useCallback((next: SocialMoment) => update((current) => ({ ...current, mine: current.mine?.id === next.id ? next : current.mine, moments: current.moments.map((item) => item.id === next.id ? next : item) })), [update]);
  const drop = useCallback((id: string) => { update((current) => ({ ...current, mine: current.mine?.id === id ? null : current.mine, moments: current.moments.filter((item) => item.id !== id) })); void refresh(); }, [update, refresh]);
  const at = momentAt(new Date());
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page moments-page"><NavBar title="Momentos"><button type="button" aria-label="Archivo de momentos" onClick={() => router.push('/social/archivo?ver=moments')}><IonIcon icon={archiveOutline} /></button></NavBar>
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton tall /> : <>
        {data.mine ? <section><MomentCard moment={data.mine} onChange={change} onRemoved={(id) => { drop(id); prefs.set({ momentDay: '' }); }} onMessage={say} /></section>
          : <section className="moment-start"><h2>Así va tu día, tal como es</h2><p>Una foto de lo que tienes enfrente y otra de ti. {Date.now() < at.getTime() ? 'Hoy el momento llega por sorpresa, pero puedes adelantarte.' : t`El momento de hoy fue a las ${clock(at)}. Todavía puedes compartirlo.`}</p><button type="button" className="pill-button is-primary" onClick={() => setTaking(true)}><IonIcon icon={cameraOutline} />Capturar mi momento</button></section>}
        {data.streak > 0 && <section className="moment-streak"><Flame lit size={40} /><span><strong>{data.streak === 1 ? '1 día con momento' : t`${data.streak} días con momento`}</strong><small>Un día sin capturar por semana no rompe tu racha.</small></span></section>}
        {!prefs.on && Capacitor.isNativePlatform() && <button type="button" className="moment-notice" onClick={() => void prefs.askPermission().then(() => { prefs.set({ momentNotices: true }); say('Listo. Cada día llega a una hora distinta.'); }, (reason: Error) => say(errorText(reason)))}><IonIcon icon={notificationsOutline} /><span><strong>Avísame del momento</strong><small>Una vez al día, a la misma hora que a tus amigos.</small></span></button>}
        <Memories list={data.memories} />
        {data.moments.length > 0 && <section><h2>De tus amigos</h2>{data.moments.some(({ locked }) => locked) ? <Locked list={data.moments as LockedMoment[]} onTake={() => setTaking(true)} /> : <div className="moment-list">{(data.moments as SocialMoment[]).map((moment) => <MomentCard key={moment.id} moment={moment} onChange={change} onRemoved={drop} onMessage={say} />)}</div>}</section>}
        {!data.moments.length && <section className="empty-state"><h2>Aún no hay momentos de tus amigos</h2><p>Cuando compartan el suyo aparecerá aquí durante 24 horas.</p></section>}
        {prefs.on && <button type="button" className="text-button" onClick={() => { prefs.set({ momentNotices: false }); say('Ya no te avisaremos del momento.'); }}>Dejar de avisarme del momento</button>}
      </>}
    </main></IonContent>
    <MomentCamera open={taking} onClose={() => setTaking(false)} onDone={(moment) => { setTaking(false); prefs.set({ momentDay: moment.day }); update((current) => ({ ...current, mine: moment, streak: Math.max(1, current.streak) })); void refresh(); say('Tu momento ya se ve.'); }} />
    {toast}</IonPage>;
}

function Locked({ list, onTake }: { list: LockedMoment[]; onTake(): void }) {
  return <div className="moment-locked"><div className="moment-locked-faces">{list.slice(0, 6).map(({ person }) => <Avatar key={person.id} person={person} size={52} />)}</div><IonIcon icon={lockClosed} /><strong>{list.length === 1 ? t`${list[0].person.name} ya compartió el suyo` : t`${list.length} amigos ya compartieron el suyo`}</strong><p>Comparte tu momento para ver los de tus amigos.</p><button type="button" className="pill-button" onClick={onTake}>Capturar el mío</button></div>;
}
