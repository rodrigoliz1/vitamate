import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { bookmarkOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import type { SocialPerson } from '@vitamate/domain';
import { networkApi } from '../services/network';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { Feed } from './Feed';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { errorText } from './Sheets';
import { useMentionable } from './Tagging';
import { Avatar } from './ui';

/** Lleva de `@nombre` al perfil de esa persona. */
export function MentionPage({ social }: { social: SocialState }) {
  const { username } = useParams<{ username: string }>();
  const router = useIonRouter();
  const [error, setError] = useState('');
  const [turn, setTurn] = useState(0);
  const me = social.overview?.me;
  useIonViewDidEnter(() => setTurn((value) => value + 1));
  useEffect(() => {
    if (!turn || !me) return undefined;
    let live = true;
    const open = (id: string) => router.push(`/social/persona/${id}`, 'none', 'replace');
    if (me.username === username) { open(me.id); return undefined; }
    networkApi.search(username).then((people) => {
      if (!live) return;
      const found = people.find((person) => person.username === username);
      if (found) open(found.id); else setError('No encontramos a esa persona.');
    }, (reason) => { if (live) setError(errorText(reason)); });
    return () => { live = false; };
  }, [turn, me, username, router]);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page"><NavBar title={<h1 translate="no">{`@${username}`}</h1>} />{error ? <LoadError text={error} onRetry={() => { setError(''); setTurn((value) => value + 1); }} /> : <Skeleton tall />}</main></IonContent></IonPage>;
}

export function SavedPage({ social }: { social: SocialState }) {
  const [say, toast] = useToast();
  const myId = social.overview?.me?.id ?? '';
  const { data, error, refresh, update } = useRemote(`saved:${myId}`, networkApi.saved);
  useIonViewDidEnter(() => { void refresh(); });
  // Una página basta: el servidor entrega las cien más recientes.
  const shown = data?.filter(({ saved }) => saved) ?? null;
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar title="Guardadas" />
      <Feed whole posts={shown} error={error} author={null} myId={myId} friends={social.overview?.friends ?? []} onUpdate={update} onRetry={() => void refresh()} onMessage={say}
        empty={<section className="empty-state"><span className="social-empty-icon"><IonIcon icon={bookmarkOutline} /></span><h2>Nada guardado</h2><p>Guarda publicaciones con el separador para volver a verlas. Sólo tú sabes cuáles son.</p></section>} />
    </main></IonContent>{toast}</IonPage>;
}

/** Sugiere a quién mencionar mientras se escribe `@`. */
export function MentionHints({ text, people, onPick }: { text: string; people: SocialPerson[]; onPick(text: string): void }) {
  const typed = /(?:^|\s)@([a-z0-9_]{0,20})$/i.exec(text)?.[1].toLowerCase();
  const { people: asked } = useMentionable(typed);
  if (typed === undefined) return null;
  // Lo que ya está en el teléfono sale al instante; después se suma quien se encuentre en VITAMATE.
  const found = [...new Map([...people, ...asked ?? []].map((person) => [person.id, person])).values()].filter(({ name, username }) => username.startsWith(typed) || name.toLocaleLowerCase().split(' ').some((word) => word.startsWith(typed))).slice(0, 12);
  if (!found.length) return null;
  return <div className="mention-hints" role="listbox" aria-label="Mencionar">{found.map((person) => <button type="button" role="option" aria-selected={false} key={person.id} onPointerDown={(event) => event.preventDefault()} onClick={() => onPick(`${text.slice(0, text.length - typed.length)}${person.username} `)}><Avatar person={person} size={28} /><span translate="no">{person.username}</span></button>)}</div>;
}
