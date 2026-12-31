import { useEffect } from 'react';
import { IonContent, IonIcon, IonPage, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { bagHandleOutline, eyeOutline, radioOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t } from '@vitamate/domain';
import { listenLive } from '../services/live';
import { liveApi, type LiveRoom } from '../services/liveRooms';
import { stableUrl, useRemote, waiting } from '../social/data';
import { NavBar, useToast } from '../social/page';
import { Avatar } from '../social/ui';
import { watchRoom } from './engine';
import './live.css';

export function useLiveRooms(user: string | null | undefined, shop: boolean, on: boolean) {
  const remote = useRemote<LiveRoom[]>(`live:${user ?? ''}:${shop ? 1 : 0}`, () => user ? liveApi.now(shop) : waiting());
  const { refresh } = remote;
  useEffect(() => { if (!on || !user) return undefined; const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 25_000); const stop = listenLive(({ event, kind }) => { if (event === 'notice' && kind === 'live') void refresh(); }); return () => { window.clearInterval(timer); stop(); }; }, [on, user, refresh]);
  return remote;
}
/** Quién está al aire: círculos junto a las historias. */
export function LiveCircles({ rooms, say }: { rooms: LiveRoom[]; say(text: string): void }) {
  return <>{rooms.filter(({ mine }) => !mine).map((room) => <span className="story-item live-item" key={room.id}><button type="button" aria-label={t`${room.host.name} está en vivo`} onClick={() => void watchRoom(room.id, room, say)}><span className="live-ring"><Avatar person={room.host} size={58} /></span><b>EN VIVO</b><small translate="no">{room.host.name}</small></button></span>)}</>;
}
/** En la tienda: transmisiones con productos. */
export function LiveShelf({ rooms, say }: { rooms: LiveRoom[]; say(text: string): void }) {
  const list = rooms.filter(({ mine }) => !mine);
  return list.length ? <section className="shop-row live-row"><header><h2>En vivo ahora</h2></header><div>{list.map((room) => <button type="button" className="live-card" key={room.id} onClick={() => void watchRoom(room.id, room, say)}>
    {(room.pinned?.photo ?? room.photo) && <img src={stableUrl((room.pinned?.photo ?? room.photo) as string)} alt="" loading="lazy" draggable={false} />}<span className="live-card-top"><i className="live-tag">EN VIVO</i><i className="live-eyes"><IonIcon icon={eyeOutline} />{room.viewers}</i></span>
    <span className="live-card-low"><strong translate="no">{room.title || room.host.name}</strong><small><Avatar person={room.host} size={20} /><span translate="no">{room.host.name}</span><IonIcon icon={bagHandleOutline} />{room.products}</small></span></button>)}</div></section> : null;
}

/** Enlace o aviso: abre la transmisión y deja la app en Social. */
export function LiveLink({ user }: { user: string | null }) {
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const [say, toast] = useToast();
  const open = () => { if (!user) return; void watchRoom(id, null, say); router.push('/social', 'none', 'replace'); };
  useIonViewDidEnter(open, [user, id]);
  useEffect(() => { if (user && location.pathname === `/social/en-vivo/${id}`) open(); }, [user, id]);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page"><NavBar title="En vivo" /><section className="empty-state"><span className="social-empty-icon"><IonIcon icon={radioOutline} /></span><h2>Abriendo la transmisión…</h2></section></main></IonContent>{toast}</IonPage>;
}
