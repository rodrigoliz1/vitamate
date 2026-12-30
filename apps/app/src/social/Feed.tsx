import { useEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { imagesOutline } from 'ionicons/icons';
import type { SocialPerson, SocialPost } from '@vitamate/domain';
import { AdSlot, useAds } from '../shop/AdSlot';
import { networkApi } from '../services/network';
import { PostCard, SharePost } from './PostCard';
import { Sheet } from './Sheets';
import { LoadError, Skeleton } from './page';

const PAGE = 20;
/** Al actualizar llega la primera página: lo ya cargado se conserva si empata con ella. */
export function joinPosts(known: SocialPost[], fresh: SocialPost[]): SocialPost[] {
  const ids = new Set(fresh.map(({ id }) => id));
  if (fresh.length < PAGE || !known.some(({ id }) => ids.has(id))) return fresh;
  const oldest = Date.parse(fresh[fresh.length - 1].createdAt);
  return [...fresh, ...known.filter(({ id, createdAt }) => !ids.has(id) && Date.parse(createdAt) < oldest)];
}

/** Lista de publicaciones con páginas. Sirve igual para el inicio y para un perfil. */
export function Feed({ ads: showsAds, whole, posts, error, author, myId, friends, empty, onUpdate, onRetry, onMessage }: { /** Sólo las novedades llevan anuncios. */ ads?: boolean; /** Ya está completa: no hay más páginas. */ whole?: boolean; posts: SocialPost[] | null; error: string; author: string | null; myId: string; friends: SocialPerson[]; empty: React.ReactNode; onUpdate(change: (posts: SocialPost[]) => SocialPost[]): void; onRetry(): void; onMessage(text: string): void }) {
  const { ads, drop } = useAds('feed', 3, Boolean(showsAds));
  const [sharing, setSharing] = useState<SocialPost | null>(null);
  // El final se recuerda por la última publicación: si la lista cambia, se vuelve a buscar.
  const [endedAt, setEndedAt] = useState('');
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const last = posts?.[posts.length - 1];
  const more = Boolean(!whole && posts && posts.length >= PAGE && last?.id !== endedAt);
  useEffect(() => {
    if (!more || failed || !last || !end.current) return undefined;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setLoading(true);
      networkApi.posts(author, last.createdAt).then((next) => {
        if (!active) return;
        if (next.length < PAGE) setEndedAt(next[next.length - 1]?.id ?? last.id);
        onUpdate((current) => [...current, ...next.filter(({ id }) => !current.some((post) => post.id === id))]);
      }, () => { if (active) setFailed(true); }).finally(() => setLoading(false));
    }, { rootMargin: '600px' });
    observer.observe(end.current);
    return () => { active = false; observer.disconnect(); };
  }, [more, failed, last, author, onUpdate]);
  if (!posts) return error ? <LoadError text={error} onRetry={onRetry} /> : <Skeleton tall />;
  if (!posts.length) return <>{empty}</>;
  return <div className="feed">{posts.flatMap((post, index) => [<PostCard key={post.id} post={post} myId={myId} onShare={setSharing} onMessage={onMessage}
    onChange={(next) => onUpdate((current) => current.map((item) => item.id === next.id ? next : item))} onRemoved={(id) => onUpdate((current) => current.filter((item) => item.id !== id))} />,
    // El primero después de tres publicaciones; luego, cada ocho.
    ...(index % 8 === 2 && ads[(index - 2) / 8] ? [<AdSlot key={ads[(index - 2) / 8].serve} ad={ads[(index - 2) / 8]} onDrop={() => drop(ads[(index - 2) / 8].id)} onMessage={onMessage} />] : [])])}
    {more && <div ref={end} className="feed-end">{failed ? <button type="button" className="pill-button" onClick={() => setFailed(false)}>Cargar más</button> : loading && <IonSpinner />}</div>}
    <Sheet open={Boolean(sharing)} onClose={() => setSharing(null)}>{sharing && <SharePost post={sharing} friends={friends} onClose={() => setSharing(null)} onSent={onMessage} />}</Sheet></div>;
}

export function EmptyFeed({ title, text, action, onAction }: { title: string; text: string; action?: string; onAction?(): void }) {
  return <section className="empty-state empty-feed"><span className="social-empty-icon"><IonIcon icon={imagesOutline} /></span><h2>{title}</h2><p>{text}</p>{action && <button type="button" className="pill-button is-primary" onClick={onAction}>{action}</button>}</section>;
}
