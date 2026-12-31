import { useEffect, useRef } from 'react';
import { IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { copyOutline, play } from 'ionicons/icons';
import { t, uiLocale, type SocialPost } from '@vitamate/domain';
import { stableUrl } from './data';
import { CardArt } from './PostCard';

export const compact = (value: number) => new Intl.NumberFormat(uiLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value);

/** Mosaico de publicaciones y reels. Con `mixed`, algunos videos ocupan dos renglones, como en Descubrir. */
export function PostGrid({ posts, mixed, more, onMore }: { posts: SocialPost[]; mixed?: boolean; more?: boolean; onMore?(): void }) {
  const router = useIonRouter();
  const end = useRef<HTMLDivElement>(null);
  const latest = useRef(onMore);
  latest.current = onMore;
  // `posts.length` vuelve a observar: si la página nueva no llena la pantalla, se pide la siguiente.
  useEffect(() => { if (!more || !end.current) return undefined; const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) latest.current?.(); }, { rootMargin: '700px' }); observer.observe(end.current); return () => observer.disconnect(); }, [more, posts.length]);
  return <><div className={`post-grid${mixed ? ' is-mixed' : ''}`}>{posts.map((post, index) => <button type="button" key={post.id} className={mixed && post.video && (index % 10 === 2 || index % 10 === 5) ? 'is-tall' : ''} aria-label={post.video ? t`Reel de ${post.author.name}` : t`Publicación de ${post.author.name}`} onClick={() => router.push(post.video ? `/social/reels/${post.id}` : `/social/publicacion/${post.id}`)}>
    {post.photos[0] ? <img src={stableUrl(post.photos[0])} alt="" loading="lazy" decoding="async" draggable={false} /> : post.card ? <span className="post-grid-card"><CardArt card={post.card} small /></span> : <span className="post-grid-text" translate="no">{post.body}</span>}
    {post.video ? <i><IonIcon icon={play} />{post.views ? compact(post.views) : null}</i> : post.photos.length > 1 && <IonIcon className="post-grid-many" icon={copyOutline} />}</button>)}</div>
    {more && <div ref={end} className="feed-end"><IonSpinner /></div>}</>;
}
export const GridSkeleton = () => <div className="post-grid" role="status" aria-label="Cargando">{Array.from({ length: 12 }, (_, index) => <span className="is-loading" key={index} />)}</div>;
