import { useCallback, useEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { addCircleOutline, chatbubblesOutline, chevronForward, gridOutline, shareOutline, videocamOutline } from 'ionicons/icons';
import { t, type ChatSummary } from '@vitamate/domain';
import { closeSheets, openPath } from '../services/navigate';
import { workoutHaptics } from '../services/workoutActivity';
import { openChats } from '../seal/chats';
import { useRemote } from '../social/data';
import { Sheet } from '../social/Sheets';
import { Avatar, SheetFrame, Verified } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { SHARE_OFFER, type ShareOffer } from '../services/share';
import type { Picked } from './pick';
import { handOff, takeShared } from './shared';

/** Recibe lo que se comparte desde Fotos, o un logro de la app, y pregunta a quién mandarlo o dónde publicarlo. */
export function ShareHost({ social, premium }: { social: SocialState; premium: boolean }) {
  const [items, setItems] = useState<Picked[]>([]);
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<ShareOffer | null>(null);
  const next = useRef('');
  const check = useCallback(() => void takeShared().then((found) => { if (found.length) { next.current = ''; setItems(found); setOpen(true); } }), []);
  useEffect(() => {
    check();
    const offered = (event: Event) => {
      event.preventDefault();
      const detail = (event as CustomEvent<ShareOffer>).detail;
      next.current = '';
      setOffer(detail); setItems([{ kind: 'photo', url: URL.createObjectURL(detail.blob), file: detail.blob }]); setOpen(true);
    };
    window.addEventListener(SHARE_OFFER, offered);
    window.addEventListener('vitamate:shared', check);
    window.addEventListener('vitamate:native-resume', check);
    return () => { window.removeEventListener(SHARE_OFFER, offered); window.removeEventListener('vitamate:shared', check); window.removeEventListener('vitamate:native-resume', check); };
  }, [check]);
  const go = (path: string) => {
    workoutHaptics.tap();
    next.current = path;
    // Si había otra pantalla abierta encima, no debe quedar tapando el destino.
    closeSheets('.shared-strip');
    window.dispatchEvent(new Event('vitamate:share-leave'));
    setOpen(false);
  };
  return <Sheet open={open} onClose={() => { setOpen(false); if (next.current) { handOff(items); openPath(next.current); } next.current = ''; setItems([]); setOffer(null); }}>{items.length > 0 && <ShareTo items={items} social={social} premium={premium} onGo={go} onClose={() => setOpen(false)} elsewhere={offer ? () => { setOpen(false); void offer.elsewhere().catch(() => undefined); } : undefined} />}</Sheet>;
}

function ShareTo({ items, social, premium, elsewhere, onGo, onClose }: { elsewhere?(): void; items: Picked[]; social: SocialState; premium: boolean; onGo(path: string): void; onClose(): void }) {
  const { data } = useRemote<ChatSummary[]>(`chats:${social.userId}`, openChats);
  const [search, setSearch] = useState('');
  const friends = social.overview?.friends ?? [];
  const chats = (data ?? []).map(({ person }) => person);
  const all = [...chats, ...friends.filter(({ id }) => !chats.some((person) => person.id === id))];
  const needle = search.trim().toLocaleLowerCase();
  const shown = needle ? all.filter(({ name, username }) => name.toLocaleLowerCase().includes(needle) || username?.toLocaleLowerCase().includes(needle)) : all;
  const photos = items.filter(({ kind }) => kind === 'photo');
  const film = !photos.length;
  const doors = [
    { name: elsewhere ? 'Tu historia' : 'Historia', icon: addCircleOutline, path: '/social?crear=story&compartido=1' },
    { name: 'Publicación', icon: gridOutline, path: '/social?crear=post&compartido=1' },
    ...(film ? [{ name: 'Reel', icon: videocamOutline, path: '/social?crear=reel&compartido=1' }] : []),
    ...(!film && premium ? [{ name: 'VITACOACH', icon: chatbubblesOutline, path: '/coach?compartido=1' }] : []),
  ];
  return <SheetFrame title={elsewhere ? 'Compartir' : 'Enviar con VITAMATE'} onClose={onClose}>
    <div className="shared-strip" aria-label={film ? '1 video' : t`${photos.length} fotos`}>{items.map((item) => item.kind === 'photo' ? <img key={item.url} src={item.url} alt="" /> : <video key={item.url} src={`${item.url}#t=0.1`} muted playsInline preload="metadata" />)}</div>
    <div className="shared-doors" role="group" aria-label="Publicar">{doors.map(({ name, icon, path }) => <button type="button" key={name} onClick={() => onGo(path)}><IonIcon icon={icon} /><span>{name}</span></button>)}{elsewhere && <button type="button" onClick={elsewhere}><IonIcon icon={shareOutline} /><span>Otra app</span></button>}</div>
    <input className="forward-search" type="search" value={search} placeholder="Buscar" aria-label="Buscar chat" onChange={(event) => setSearch(event.target.value)} />
    <div className="forward-list">{shown.map((person) => <button type="button" key={person.id} onClick={() => onGo(`/social/mensajes/${person.id}?compartido=1`)}><Avatar person={person} size={44} /><span translate="no">{person.name}<Verified person={person} /></span><IonIcon icon={chevronForward} /></button>)}
      {!data && !shown.length && <div className="request-loading"><IonSpinner /></div>}{data && !shown.length && <p className="form-note">{needle ? 'No encontramos ese chat.' : 'Agrega a alguien para poder escribirle.'}</p>}</div>
  </SheetFrame>;
}
