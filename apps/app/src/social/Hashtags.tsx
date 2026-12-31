import { useCallback, useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { pricetagOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, type HashtagInfo, type SocialPost } from '@vitamate/domain';
import { networkApi, type FindKind } from '../services/network';
import type { SocialState } from '../state/useSocial';
import { useRemote, waiting } from './data';
import { compact, GridSkeleton, PostGrid } from './PostGrid';
import { LoadError, NavBar } from './page';
import { Segments } from './ui';

export const postsCount = (posts: number) => posts === 1 ? '1 publicación' : t`${compact(posts)} publicaciones`;

/** Publicaciones por páginas para una búsqueda o un hashtag. */
export function useFound(owner: string, what: { q?: string; tag?: string; kind?: FindKind; recent?: boolean }, on = true) {
  const key = JSON.stringify(what);
  const ready = Boolean(on && owner && (what.tag || (what.q ?? '').length > 1));
  const remote = useRemote<SocialPost[]>(`found:${owner}:${key}:${ready ? 1 : 0}`, () => ready ? networkApi.find(what) : waiting());
  const { data, update } = remote;
  const [ended, setEnded] = useState('');
  const [busy, setBusy] = useState(false);
  const next = useCallback(async () => {
    if (busy || !data) return;
    setBusy(true);
    try { const page = await networkApi.find(JSON.parse(key) as typeof what, data.length); if (page.length < 24) setEnded(key); update((current) => [...current, ...page.filter(({ id }) => !current.some((post) => post.id === id))]); } catch { setEnded(key); } finally { setBusy(false); }
  }, [busy, data, key, update]);
  return { ...remote, more: Boolean(data && data.length >= 24 && ended !== key), next };
}

/** Todo lo publicado con un hashtag. */
export function HashtagPage({ social }: { social: SocialState }) {
  const { tag: raw } = useParams<{ tag: string }>();
  const tag = decodeURIComponent(raw);
  const router = useIonRouter();
  const owner = social.overview?.me?.id ?? '';
  const [view, setView] = useState<'top' | 'new' | 'reels'>('top');
  const info = useRemote<HashtagInfo>(`tag:${owner}:${tag}`, () => owner ? networkApi.tag(tag) : waiting());
  const found = useFound(owner, { tag, kind: view === 'reels' ? 'reels' : 'all', recent: view === 'new' });
  const refresh = () => Promise.all([info.refresh(), found.refresh()]);
  useIonViewDidEnter(() => { void refresh(); });
  const cover = found.data?.find(({ photos }) => photos[0]);
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page hashtag-page"><NavBar title={<h1 translate="no">{`#${info.data?.shown ?? tag}`}</h1>} />
      <section className="hashtag-head"><span aria-hidden="true">#</span><div><strong translate="no">{`#${info.data?.shown ?? tag}`}</strong><small>{info.data ? postsCount(info.data.posts) : ' '}</small></div>
        <button type="button" className="pill-button is-primary" onClick={() => router.push(`/social?etiqueta=${encodeURIComponent(info.data?.shown ?? tag)}`)}>Publicar</button></section>
      <Segments<'top' | 'new' | 'reels'> label="Orden" value={view} onChange={setView} options={[{ value: 'top', label: 'Populares' }, { value: 'new', label: 'Recientes' }, { value: 'reels', label: 'Reels' }]} />
      <div className="tab-panel" key={view}>{found.data ? found.data.length ? <PostGrid posts={found.data} more={found.more} onMore={() => void found.next()} /> : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={pricetagOutline} /></span><h2>{view === 'reels' ? 'Todavía no hay reels' : 'Todavía no hay publicaciones'}</h2><p>Usa este hashtag en lo que publiques y aparecerá aquí.</p></section>
        : found.error ? <LoadError text={found.error} onRetry={() => void refresh()} /> : <GridSkeleton />}</div>
      {cover && <p className="social-note">Sólo aparece lo que tienes permiso de ver.</p>}
    </main></IonContent></IonPage>;
}

/** Sugiere hashtags que ya se usan mientras se escribe `#`. */
export function TagHints({ text, onPick }: { text: string; onPick(text: string): void }) {
  const typed = /(?:^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]{0,40})$/u.exec(text)?.[1];
  const [found, setFound] = useState<{ typed: string; tags: HashtagInfo[] } | null>(null);
  useEffect(() => {
    if (typed === undefined) return undefined;
    let active = true;
    const timer = window.setTimeout(() => { networkApi.tags(typed).then((tags) => { if (active) setFound({ typed, tags }); }, () => undefined); }, typed ? 180 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [typed]);
  const list = typed === undefined ? [] : (found?.tags ?? []).filter(({ shown }) => shown !== typed.toLowerCase()).slice(0, 8);
  if (!list.length) return null;
  return <div className="mention-hints tag-hints" role="listbox" aria-label="Hashtags">{list.map((item) => <button type="button" role="option" aria-selected={false} key={item.tag} onPointerDown={(event) => event.preventDefault()} onClick={() => onPick(`${text.slice(0, text.length - (typed as string).length)}${item.shown} `)}><span translate="no">{`#${item.shown}`}</span><small>{compact(item.posts)}</small></button>)}</div>;
}
