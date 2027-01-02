import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { chevronForward, mailOutline, people as peopleIcon, personAddOutline, settingsOutline } from 'ionicons/icons';
import { t, type SocialConnection, type SocialPerson } from '@vitamate/domain';
import { openRequests } from '../seal/chats';
import { listenLive } from '../services/live';
import { networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { ChatRow } from './Chats';
import { useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { usePersonRows } from './People';
import { errorText, RequestSheet, Sheet, SocialSettings } from './Sheets';
import { Avatar, burst, centerOf, Name } from './ui';

/** En Avisos: una sola fila que lleva a quienes quieren ser tus amigos. */
export function FriendRequestsRow({ social, onOpen }: { social: SocialState; onOpen(): void }) {
  const incoming = social.overview?.incoming ?? [];
  const [first, second] = incoming;
  return <button type="button" className={`requests-row${first ? ' is-new' : ''}`} onClick={onOpen}>{first ? <span className={`requests-faces${second ? ' is-two' : ''}`}>{second && <Avatar person={second} size={36} />}<Avatar person={first} size={second ? 36 : 46} /></span> : <i><IonIcon icon={personAddOutline} /></i>}
    <span><strong>Solicitudes de amistad</strong><small>{first ? incoming.length === 1 ? <span translate="no">{first.name}</span> : incoming.length === 2 ? t`${first.name} y 1 persona más` : t`${first.name} y ${incoming.length - 1} personas más` : 'Aprueba o ignora a quien quiera agregarte'}</small></span>{first && <b>{incoming.length}</b>}<IonIcon icon={chevronForward} /></button>;
}

/** Solicitudes de amistad: las que llegaron, las que mandaste y personas que quizá conozcas. */
export function FriendRequestsPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [person, setPerson] = useState<SocialPerson | null>(null);
  /** Ya se respondió aquí: la fila se va sin esperar al servidor. */
  const [gone, setGone] = useState<string[]>([]);
  const { overview } = social;
  const suggested = useRemote<SocialConnection[]>(`suggested:${social.userId ?? ''}`, async () => social.userId ? networkApi.search('') : []);
  const { row, forget } = usePersonRows(social, say, ({ id }) => router.push(`/social/persona/${id}`));
  const refresh = () => Promise.all([social.refresh(), suggested.refresh()]).then(() => { setGone([]); forget(); });
  useIonViewDidEnter(() => { void refresh(); });
  const incoming = (overview?.incoming ?? []).filter(({ id }) => !gone.includes(id));
  const outgoing = (overview?.outgoing ?? []).filter(({ id }) => !gone.includes(id));
  const others = (suggested.data ?? []).filter(({ id, relation }) => relation !== 'incoming' && relation !== 'requested' && relation !== 'friend' && !incoming.some((item) => item.id === id));
  const answer = async (target: SocialPerson, action: () => Promise<unknown>, done = '') => {
    setGone((now) => [...now, target.id]);
    try { await social.run(action); if (done) say(done); } catch (reason) { setGone((now) => now.filter((id) => id !== target.id)); say(errorText(reason)); }
  };
  const accept = (target: SocialPerson) => { workoutHaptics.done(); return answer(target, () => socialApi.acceptFriend(target.id), t`Tú y ${target.name} ya son amigos.`); };
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page people-page"><NavBar back="/social/avisos" title="Solicitudes de amistad" />
      {!overview ? social.error ? <LoadError text={social.error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : <>
        {incoming.length ? <div className="settings-group">{incoming.map((item) => <div className="settings-row social-row people-row has-two" key={item.id}><button type="button" className="social-open" aria-label={t`Ver quién es ${item.name}`} onClick={() => setPerson(item)}><Avatar person={item} size={50} /><Name person={item} /></button>
          <button type="button" className="pill-button is-primary" onClick={(event) => { burst(centerOf(event.currentTarget), peopleIcon, '#7a9f1c'); void accept(item); }}>Aceptar</button><button type="button" className="pill-button" aria-label={t`Rechazar a ${item.name}`} onClick={() => void answer(item, () => socialApi.removeFriend(item.id))}>Eliminar</button></div>)}</div>
          : <p className="requests-none">No tienes solicitudes por responder.</p>}
        {outgoing.length > 0 && <section><header className="people-head"><h2>Enviadas</h2></header><div className="settings-group">{outgoing.map((item) => <div className="settings-row social-row people-row" key={item.id}><button type="button" className="social-open" onClick={() => router.push(`/social/persona/${item.id}`)}><Avatar person={item} size={50} /><Name person={item} /></button><button type="button" className="pill-button" onClick={() => void answer(item, () => socialApi.removeFriend(item.id))}>Cancelar</button></div>)}</div></section>}
        {others.length > 0 && <section><header className="people-head"><h2>Quizá te interesen</h2></header><div className="settings-group">{others.map((item) => row(item))}</div></section>}</>}
    </main></IonContent>
    <Sheet open={Boolean(person)} onClose={() => setPerson(null)}>{person && <RequestSheet person={person} onClose={() => setPerson(null)} onAccept={async () => { setPerson(null); await accept(person); }}
      onReject={async () => { await social.run(() => socialApi.removeFriend(person.id)); say('Rechazaste la solicitud. No le avisamos.'); setPerson(null); }} onBlocked={async (text) => { await social.refresh(); say(text); setPerson(null); }} />}</Sheet>{toast}</IonPage>;
}

/** Mensajes de personas que todavía no son tus amigos. Leerlos no les avisa. */
export function ChatRequestsPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [settings, setSettings] = useState(false);
  const { data, error, refresh } = useRemote(`chat-requests:${social.userId}`, openRequests);
  useIonViewDidEnter(() => { void refresh(); });
  useEffect(() => listenLive(() => { if (window.location.pathname === '/social/mensajes/solicitudes') void refresh(); }), [refresh]);
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar back="/social/mensajes" title="Solicitudes"><button type="button" aria-label="Quién puede escribirte" onClick={() => setSettings(true)}><IonIcon icon={settingsOutline} /></button></NavBar>
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : data.length ? <><p className="requests-note">Abre una para ver quién es. No sabrá que la viste hasta que la aceptes.</p><div className="chat-list">{data.map((chat) => <ChatRow key={chat.person.id} chat={chat} draft="" onOpen={() => router.push(`/social/mensajes/${chat.person.id}`)} />)}</div></>
        : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={mailOutline} /></span><h2>Sin solicitudes</h2><p>Aquí llegan los mensajes de quienes todavía no son tus amigos. Tú decides si los aceptas.</p></section>}
    </main></IonContent>
    <Sheet open={settings} onClose={() => setSettings(false)}><SocialSettings social={social} onMessage={say} onClose={() => setSettings(false)} /></Sheet>{toast}</IonPage>;
}

/** Al pie del chat: aceptar, borrar o bloquear a quien escribió. */
export function RequestBar({ person, declined, onAnswer, onBlock }: { person: SocialPerson; declined: boolean; onAnswer(accept: boolean): Promise<void>; onBlock(): void }) {
  const [busy, setBusy] = useState(false);
  const answer = (accept: boolean) => { if (busy) return; setBusy(true); void onAnswer(accept).finally(() => setBusy(false)); };
  return <div className="request-bar"><strong>{declined ? t`Borraste la solicitud de ${person.name}` : t`${person.name} quiere escribirte`}</strong><p>{declined ? 'No se lo dijimos. Si cambias de opinión, puedes aceptarla.' : 'Si aceptas, podrán platicar y verá cuándo lees sus mensajes. Si no, no se entera.'}</p>
    <div><button type="button" className="is-danger" disabled={busy} onClick={onBlock}>Bloquear</button>{!declined && <button type="button" disabled={busy} onClick={() => answer(false)}>Eliminar</button>}<button type="button" className="is-primary" disabled={busy} onClick={() => answer(true)}>{busy ? <IonSpinner /> : 'Aceptar'}</button></div></div>;
}
