import { useEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { imagesOutline } from 'ionicons/icons';
import type { SocialPerson, SocialPost } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { PostCard, SharePost } from './PostCard';
import { Sheet } from './Sheets';
import { LoadError, Skeleton } from './page';

const PAGE = 20;
/** Lista de publicaciones con páginas. Sirve igual para el inicio y para un perfil. */
export function Feed({ posts, error, author, myId, friends, empty, onUpdate, onRetry, onMessage }: { posts: SocialPost[] | null; error: string; author: string | null; myId: string; friends: SocialPerson[]; empty: React.ReactNode; onUpdate(change: (posts: SocialPost[]) => SocialPost[]): void; onRetry(): void; onMessage(text: string): void }) {
  const [sharing, setSharing] = useState<SocialPost | null>(null);
  const [ended, setEnded] = useState(false);
  const [loading, setLoading] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const last = posts?.[posts.length - 1];
  const more = Boolean(posts && posts.length >= PAGE && !ended);
  useEffect(() => {
    if (!more || !last || !end.current) return undefined;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setLoading(true);
      networkApi.posts(author, last.createdAt).then((next) => {
        if (!active) return;
        if (next.length < PAGE) setEnded(true);
        onUpdate((current) => [...current, ...next.filter(({ id }) => !current.some((post) => post.id === id))]);
      }, () => { if (active) setEnded(true); }).finally(() => setLoading(false));
    }, { rootMargin: '600px' });
    observer.observe(end.current);
    return () => { active = false; observer.disconnect(); };
  }, [more, last, author, onUpdate]);
  if (!posts) return error ? <LoadError text={error} onRetry={onRetry} /> : <Skeleton tall />;
  if (!posts.length) return <>{empty}</>;
  return <div className="feed">{posts.map((post) => <PostCard key={post.id} post={post} myId={myId} onShare={setSharing} onMessage={onMessage}
    onChange={(next) => onUpdate((current) => current.map((item) => item.id === next.id ? next : item))} onRemoved={(id) => onUpdate((current) => current.filter((item) => item.id !== id))} />)}
    {more && <div ref={end} className="feed-end">{loading && <IonSpinner />}</div>}
    <Sheet open={Boolean(sharing)} onClose={() => setSharing(null)}>{sharing && <SharePost post={sharing} friends={friends} onClose={() => setSharing(null)} onSent={onMessage} />}</Sheet></div>;
}

export function EmptyFeed({ title, text, action, onAction }: { title: string; text: string; action?: string; onAction?(): void }) {
  return <section className="empty-state empty-feed"><span className="social-empty-icon"><IonIcon icon={imagesOutline} /></span><h2>{title}</h2><p>{text}</p>{action && <button type="button" className="pill-button is-primary" onClick={onAction}>{action}</button>}</section>;
}
