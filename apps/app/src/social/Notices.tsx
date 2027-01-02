import { useEffect, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { call, gameController, radio, arrowUndo, at, barbell, chatbubble, flag, heart, helpCircle, notificationsOutline, people, personAdd, personCircle, repeat, pin, settingsOutline, sparkles, bagHandle, bookmark, star, storefront, footsteps, trashOutline } from 'ionicons/icons';
import { localDateKey, noticePath, noticeText, uiLocale, type SocialNotice, type SocialNoticeKind } from '@vitamate/domain';
import { NOTICE_EVENT } from '../services/inbox';
import { listenLive } from '../services/live';
import { networkApi } from '../services/network';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { errorText } from '../services/errorText';
import { SwipeRow } from './SwipeRow';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { ago } from './PostCard';
import { FriendRequestsRow } from './Requests';
import { Sheet, SocialSettings } from './Sheets';
import { Avatar, Verified } from './ui';

const ART: Record<SocialNoticeKind, { icon: string; tone: string }> = {
  request: { icon: personAdd, tone: '#45729c' }, accepted: { icon: people, tone: '#5a7a16' }, follow: { icon: personAdd, tone: '#8a5a86' },
  like: { icon: heart, tone: '#d9534a' }, story_like: { icon: heart, tone: '#d9534a' }, comment: { icon: chatbubble, tone: '#45729c' }, reply: { icon: arrowUndo, tone: '#45729c' }, comment_like: { icon: heart, tone: '#d9534a' }, comment_pin: { icon: pin, tone: '#8a5a86' }, mention: { icon: at, tone: '#8a5a86' }, story_mention: { icon: at, tone: '#8a5a86' }, tag: { icon: personCircle, tone: '#8a5a86' }, story_repost: { icon: repeat, tone: '#5a7a16' }, story_answer: { icon: helpCircle, tone: '#d9702f' }, message: { icon: chatbubble, tone: '#5a7a16' },
  cheer: { icon: sparkles, tone: '#b8861f' }, challenge: { icon: flag, tone: '#d9702f' }, challenge_joined: { icon: flag, tone: '#5a7a16' }, workout_accepted: { icon: barbell, tone: '#5a7a16' }, moment_reaction: { icon: sparkles, tone: '#5a7a16' }, missed_call: { icon: call, tone: '#b8432f' }, game_invite: { icon: gameController, tone: '#3d5f9c' }, game_turn: { icon: gameController, tone: '#5a7a16' }, game_over: { icon: gameController, tone: '#b8861f' }, live: { icon: radio, tone: '#b8432f' },
  run_live: { icon: footsteps, tone: '#b8432f' }, run_club: { icon: footsteps, tone: '#5a7a16' }, run_event: { icon: footsteps, tone: '#45729c' },
  shop_order: { icon: bagHandle, tone: '#5a7a16' }, shop_message: { icon: chatbubble, tone: '#45729c' }, shop_question: { icon: storefront, tone: '#8a5a86' }, shop_answer: { icon: storefront, tone: '#5a7a16' }, shop_review: { icon: star, tone: '#b8861f' }, shop_saved: { icon: bookmark, tone: '#d9702f' },
};

/** Como se lee el tiempo: hoy, la semana y lo demás. */
const when = (iso: string) => { const days = (Date.now() - Date.parse(iso)) / 86_400_000; return localDateKey(new Date(iso)) === localDateKey() ? 'Hoy' : days < 7 ? 'Últimos 7 días' : 'Antes'; };

export function NoticesPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [settings, setSettings] = useState(false);
  const { data, error, refresh, update } = useRemote(`notices:${social.userId}`, networkApi.notices);
  const [visible, setVisible] = useState(false);
  /** Lo borrado no vuelve a verse aunque una respuesta anterior todavía lo traiga. */
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const [opened, setOpened] = useState('');
  const [emptying, setEmptying] = useState<0 | 1 | 2>(0);
  const { check } = social;
  useIonViewDidEnter(() => { setVisible(true); void refresh(); });
  useIonViewDidLeave(() => setVisible(false));
  // Se ven primero como nuevos; al salir ya quedan leídos.
  useEffect(() => { if (visible && data?.some(({ read }) => !read)) void networkApi.readNotices().then(check).catch(() => undefined); }, [visible, data, check]);
  useEffect(() => visible ? listenLive(({ event }) => { if (event === 'poll') void refresh(); }) : undefined, [visible, refresh]);
  const incoming = social.overview?.incoming ?? [];
  const list = data?.filter((notice) => !gone.has(notice.id) && !(notice.kind === 'request' && incoming.some(({ id }) => id === notice.actor.id))) ?? [];
  const erase = async (ids: string[], action: () => Promise<unknown>) => {
    setOpened('');
    setGone((current) => new Set([...current, ...ids]));
    try { await action(); update((current) => current.filter(({ id }) => !ids.includes(id))); void check(); return true; } catch (reason) { setGone((current) => new Set([...current].filter((id) => !ids.includes(id)))); say(errorText(reason)); return false; }
  };
  const empty = async () => { if (data?.length && await erase(data.map(({ id }) => id), () => networkApi.emptyNotices(data[0].createdAt))) say('Notificaciones vaciadas.'); };
  const row = (notice: SocialNotice) => <SwipeRow key={notice.id} open={opened === notice.id} onOpen={(open) => setOpened(open ? notice.id : '')} onDelete={() => void erase([notice.id], () => networkApi.deleteNotice(notice.id))}><button type="button" className={`notice-row${notice.read ? '' : ' is-new'}`} onClick={() => router.push(notice.kind === 'request' ? `/social/persona/${notice.actor.id}` : noticePath(notice))}><span className="notice-face"><Avatar person={notice.actor} size={46} /><i style={{ background: (ART[notice.kind] ?? ART.accepted).tone }}><IonIcon icon={(ART[notice.kind] ?? ART.accepted).icon} /></i></span><span><strong translate="no">{notice.actor.name}<Verified person={notice.actor} /></strong><small translate="no">{noticeText(notice, uiLocale() === 'en-US')}</small></span><time>{ago(notice.createdAt)}</time></button></SwipeRow>;
  const fresh = list.filter(({ read }) => !read);
  const old = list.filter(({ read }) => read);
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar title="Avisos">{list.length > 0 && <button type="button" aria-label="Vaciar notificaciones" onClick={() => { setOpened(''); setEmptying(1); }}><IonIcon icon={trashOutline} /></button>}<button type="button" aria-label="Ajustes de amigos" onClick={() => setSettings(true)}><IonIcon icon={settingsOutline} /></button></NavBar>
      <FriendRequestsRow social={social} onOpen={() => router.push('/social/solicitudes')} />
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={5} /> : !list.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={notificationsOutline} /></span><h2>Sin novedades</h2><p>Aquí verás retos, me gusta y comentarios.</p></section>
        : <>{fresh.length > 0 && <section className="notice-list"><h2>Nuevos</h2>{fresh.map(row)}</section>}{['Hoy', 'Últimos 7 días', 'Antes'].map((name) => { const part = old.filter(({ createdAt }) => when(createdAt) === name); return part.length > 0 && <section className="notice-list" key={name}><h2>{name}</h2>{part.map(row)}</section>; })}</>}
    </main></IonContent>
    <IonAlert isOpen={emptying === 1} header="¿Vaciar tus notificaciones?" message="Se quitan todas las de esta lista. Tus mensajes y solicitudes de amistad se quedan." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Continuar', role: 'confirm' }]} onDidDismiss={({ detail }) => setEmptying(detail.role === 'confirm' ? 2 : 0)} />
    <IonAlert isOpen={emptying === 2} header="¿Seguro?" message="Ya no se pueden recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Vaciar todo', role: 'destructive' }]} onDidDismiss={({ detail }) => { setEmptying(0); if (detail.role === 'destructive') void empty(); }} />
    <Sheet open={settings} onClose={() => setSettings(false)}><SocialSettings social={social} onMessage={say} onClose={() => setSettings(false)} /></Sheet>{toast}</IonPage>;
}

/** Aviso dentro de la app cuando no hay permiso de notificaciones. */
export function NoticeBanner() {
  const router = useIonRouter();
  const [notice, setNotice] = useState<SocialNotice | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { const show = (event: Event) => { setLeaving(false); setNotice((event as CustomEvent<SocialNotice>).detail); }; window.addEventListener(NOTICE_EVENT, show); return () => window.removeEventListener(NOTICE_EVENT, show); }, []);
  useEffect(() => { if (!notice) return undefined; const timer = window.setTimeout(() => setLeaving(true), 4_500); return () => window.clearTimeout(timer); }, [notice]);
  useEffect(() => { if (!leaving) return undefined; const timer = window.setTimeout(() => { setNotice(null); setLeaving(false); }, 220); return () => window.clearTimeout(timer); }, [leaving]);
  if (!notice) return null;
  return <button type="button" key={notice.id} className={`notice-banner${leaving ? ' is-leaving' : ''}`} role="status" onPointerMove={(event) => { if (event.movementY < -4) setLeaving(true); }} onClick={() => { setLeaving(true); router.push(noticePath(notice)); }}><Avatar person={notice.actor} /><span><strong translate="no">{notice.actor.name}<Verified person={notice.actor} /></strong><small translate="no">{noticeText(notice, uiLocale() === 'en-US')}</small></span></button>;
}
