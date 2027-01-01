import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { call, gameController, radio, arrowUndo, at, barbell, chatbubble, closeOutline, flag, heart, helpCircle, notificationsOutline, people, personAdd, personCircle, repeat, pin, settingsOutline, sparkles, bagHandle, bookmark, star, storefront, footsteps } from 'ionicons/icons';
import { noticePath, noticeText, t, uiLocale, type SocialNotice, type SocialNoticeKind, type SocialPerson } from '@vitamate/domain';
import { NOTICE_EVENT } from '../services/inbox';
import { listenLive } from '../services/live';
import { networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { ago } from './PostCard';
import { errorText, RequestSheet, Sheet, SocialSettings } from './Sheets';
import { Avatar, burst, centerOf, Name, Verified } from './ui';

const ART: Record<SocialNoticeKind, { icon: string; tone: string }> = {
  request: { icon: personAdd, tone: '#45729c' }, accepted: { icon: people, tone: '#5a7a16' }, follow: { icon: personAdd, tone: '#8a5a86' },
  like: { icon: heart, tone: '#d9534a' }, story_like: { icon: heart, tone: '#d9534a' }, comment: { icon: chatbubble, tone: '#45729c' }, reply: { icon: arrowUndo, tone: '#45729c' }, comment_like: { icon: heart, tone: '#d9534a' }, comment_pin: { icon: pin, tone: '#8a5a86' }, mention: { icon: at, tone: '#8a5a86' }, story_mention: { icon: at, tone: '#8a5a86' }, tag: { icon: personCircle, tone: '#8a5a86' }, story_repost: { icon: repeat, tone: '#5a7a16' }, story_answer: { icon: helpCircle, tone: '#d9702f' }, message: { icon: chatbubble, tone: '#5a7a16' },
  cheer: { icon: sparkles, tone: '#b8861f' }, challenge: { icon: flag, tone: '#d9702f' }, challenge_joined: { icon: flag, tone: '#5a7a16' }, workout_accepted: { icon: barbell, tone: '#5a7a16' }, moment_reaction: { icon: sparkles, tone: '#5a7a16' }, missed_call: { icon: call, tone: '#b8432f' }, game_invite: { icon: gameController, tone: '#3d5f9c' }, game_turn: { icon: gameController, tone: '#5a7a16' }, game_over: { icon: gameController, tone: '#b8861f' }, live: { icon: radio, tone: '#b8432f' },
  run_live: { icon: footsteps, tone: '#b8432f' }, run_club: { icon: footsteps, tone: '#5a7a16' }, run_event: { icon: footsteps, tone: '#45729c' },
  shop_order: { icon: bagHandle, tone: '#5a7a16' }, shop_message: { icon: chatbubble, tone: '#45729c' }, shop_question: { icon: storefront, tone: '#8a5a86' }, shop_answer: { icon: storefront, tone: '#5a7a16' }, shop_review: { icon: star, tone: '#b8861f' }, shop_saved: { icon: bookmark, tone: '#d9702f' },
};

/** Solicitudes por responder, con su hoja de detalle. */
export function Requests({ social, onMessage }: { social: SocialState; onMessage(text: string): void }) {
  const [person, setPerson] = useState<SocialPerson | null>(null);
  const [busy, setBusy] = useState('');
  const incoming = social.overview?.incoming ?? [];
  const accept = async (target: SocialPerson) => { await social.run(() => socialApi.acceptFriend(target.id)); workoutHaptics.done(); onMessage(t`Tú y ${target.name} ya son amigos.`); };
  const act = async (target: SocialPerson, action: () => Promise<unknown>) => { if (busy) return; setBusy(target.id); try { await action(); } catch (reason) { onMessage(errorText(reason)); } finally { setBusy(''); } };
  return <>{incoming.length > 0 && <section className="requests"><h2>Solicitudes</h2>{incoming.map((item) => <article key={item.id}><button type="button" className="social-open" aria-label={t`Ver quién es ${item.name}`} onClick={() => setPerson(item)}><Avatar person={item} size={48} /><Name person={item} /></button>
    <button type="button" className="icon-button" aria-label={t`Rechazar a ${item.name}`} disabled={Boolean(busy)} onClick={() => void act(item, () => social.run(() => socialApi.removeFriend(item.id)))}><IonIcon icon={closeOutline} /></button>
    <button type="button" className="pill-button is-primary" disabled={Boolean(busy)} onClick={(event) => { const origin = centerOf(event.currentTarget); void act(item, async () => { await accept(item); burst(origin, people, '#7a9f1c'); }); }}>{busy === item.id ? <IonSpinner /> : 'Aceptar'}</button></article>)}</section>}
    <Sheet open={Boolean(person)} onClose={() => setPerson(null)}>{person && <RequestSheet person={person} onClose={() => setPerson(null)} onAccept={async () => { await accept(person); setPerson(null); }}
      onReject={async () => { await social.run(() => socialApi.removeFriend(person.id)); onMessage('Rechazaste la solicitud. No le avisamos.'); setPerson(null); }} onBlocked={async (text) => { await social.refresh(); onMessage(text); setPerson(null); }} />}</Sheet></>;
}

export function NoticesPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [settings, setSettings] = useState(false);
  const { data, error, refresh } = useRemote(`notices:${social.userId}`, networkApi.notices);
  const [visible, setVisible] = useState(false);
  const { check } = social;
  useIonViewDidEnter(() => { setVisible(true); void refresh(); });
  useIonViewDidLeave(() => setVisible(false));
  // Se ven primero como nuevos; al salir ya quedan leídos.
  useEffect(() => { if (visible && data?.some(({ read }) => !read)) void networkApi.readNotices().then(check).catch(() => undefined); }, [visible, data, check]);
  useEffect(() => visible ? listenLive(({ event }) => { if (event === 'poll') void refresh(); }) : undefined, [visible, refresh]);
  const incoming = social.overview?.incoming ?? [];
  const list = data?.filter((notice) => !(notice.kind === 'request' && incoming.some(({ id }) => id === notice.actor.id))) ?? [];
  const row = (notice: SocialNotice) => <button type="button" key={notice.id} className={`notice-row${notice.read ? '' : ' is-new'}`} onClick={() => router.push(noticePath(notice))}><span className="notice-face"><Avatar person={notice.actor} size={46} /><i style={{ background: (ART[notice.kind] ?? ART.accepted).tone }}><IonIcon icon={(ART[notice.kind] ?? ART.accepted).icon} /></i></span><span><strong translate="no">{notice.actor.name}<Verified person={notice.actor} /></strong><small translate="no">{noticeText(notice, uiLocale() === 'en-US')}</small></span><time>{ago(notice.createdAt)}</time></button>;
  const fresh = list.filter(({ read }) => !read);
  const old = list.filter(({ read }) => read);
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar title="Avisos"><button type="button" aria-label="Ajustes de amigos" onClick={() => setSettings(true)}><IonIcon icon={settingsOutline} /></button></NavBar>
      <Requests social={social} onMessage={say} />
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={5} /> : !list.length && !incoming.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={notificationsOutline} /></span><h2>Sin novedades</h2><p>Aquí verás solicitudes, retos, me gusta y comentarios.</p></section>
        : <>{fresh.length > 0 && <section className="notice-list"><h2>Nuevos</h2>{fresh.map(row)}</section>}{old.length > 0 && <section className="notice-list">{fresh.length > 0 && <h2>Antes</h2>}{old.map(row)}</section>}</>}
    </main></IonContent>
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
