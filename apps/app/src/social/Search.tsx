import { useEffect, useMemo, useRef, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { chevronForward, closeCircle, closeOutline, peopleCircleOutline, searchOutline, shareOutline, timeOutline } from 'ionicons/icons';
import { t, type HashtagInfo, type SocialConnection, type SocialPost } from '@vitamate/domain';
import { watchRoom } from '../live/engine';
import { LiveCircles, useLiveRooms } from '../live/Rail';
import { networkApi, type Discovered } from '../services/network';
import { shareInvite } from '../services/share';
import { ProductCard } from '../shop/parts';
import '../shop/shop.css';
import type { SocialState } from '../state/useSocial';
import { useRemote, waiting } from './data';
import { postsCount, useFound } from './Hashtags';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { usePersonRows } from './People';
import { GridSkeleton, PostGrid } from './PostGrid';
import { forgetPeople, forgetPerson, forgetSearch, forgetSearches, recentPeople, recentSearches, rememberPerson, rememberSearch } from './recent';
import { errorText } from './Sheets';
import { GameCover } from '../games/art';
import { canSee, useCoins } from '../services/coins';
import type { Place } from './places';

type Tab = 'all' | 'app' | 'people' | 'reels' | 'posts' | 'tags' | 'shop';
const TABS: Array<[Tab, string]> = [['all', 'Todo'], ['app', 'En VITAMATE'], ['people', 'Cuentas'], ['reels', 'Reels'], ['posts', 'Publicaciones'], ['tags', 'Hashtags'], ['shop', 'Productos']];
const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Buscador: lo que hay en la app, cuentas, publicaciones, reels, hashtags y productos. */
export function SearchPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const me = social.overview?.me;
  const owner = me?.id ?? '';
  const [value, setValue] = useState('');
  const [active, setActive] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const [found, setFound] = useState<{ query: string; data: Discovered | null; error?: string } | null>(null);
  const [turn, setTurn] = useState(0);
  const [ids, setIds] = useState<string[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const [visible, setVisible] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLIonContentElement>(null);
  const explore = useRemote<SocialPost[]>(`explore:${owner}`, () => owner ? networkApi.explore() : waiting(), (known, fresh) => known.length > 24 ? known : fresh);
  const trends = useRemote<HashtagInfo[]>(`trends:${owner}`, () => owner ? networkApi.tags() : waiting());
  const recent = useRemote<SocialConnection[]>(`recent:${owner}`, async () => owner ? networkApi.people(recentPeople(owner)) : []);
  const suggested = useRemote<SocialConnection[]>(`suggested:${owner}`, async () => owner ? networkApi.search('') : []);
  const live = useLiveRooms(social.userId, false, visible);
  const [exploring, setExploring] = useState<'more' | 'busy' | 'end'>('more');
  const query = value.replace(/\s+/g, ' ').trim();
  const words = query.replace(/^[@#]/, '');
  const mark = /^[@#]/.exec(query)?.[0];
  const ready = words.length > 1;

  const open = (person: SocialConnection) => { setIds(rememberPerson(owner, person.id)); field.current?.blur(); router.push(`/social/persona/${person.id}`); };
  const { row, forget } = usePersonRows(social, say, open);
  useIonViewDidEnter(() => { setVisible(true); setIds(recentPeople(owner)); setAsked(recentSearches(owner)); void Promise.all([recent.refresh(), suggested.refresh(), trends.refresh(), explore.refresh()]).then(forget); setTurn((current) => current + 1); }, [owner]);
  useEffect(() => { setIds(recentPeople(owner)); setAsked(recentSearches(owner)); }, [owner]);
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    const timer = window.setTimeout(() => { networkApi.discover(query).then((data) => { if (live) setFound({ query, data }); }, (reason) => { if (live) setFound({ query, data: null, error: errorText(reason) }); }); }, 240);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query, ready, turn]);
  useEffect(() => { setTab(mark === '@' ? 'people' : mark === '#' ? 'tags' : 'all'); }, [mark]);

  const remember = () => { if (ready) setAsked(rememberSearch(owner, query)); };
  const ask = (text: string) => { setValue(text); setActive(true); setAsked(rememberSearch(owner, text)); void content.current?.scrollToTop(0); };
  const openTag = (tag: HashtagInfo) => { setAsked(rememberSearch(owner, `#${tag.shown}`)); field.current?.blur(); router.push(`/social/etiqueta/${encodeURIComponent(tag.shown)}`); };
  const leave = () => { setValue(''); setActive(false); field.current?.blur(); void content.current?.scrollToTop(0); };
  const refresh = () => active && ready ? networkApi.discover(query).then((data) => setFound({ query, data }), (reason) => say(errorText(reason))) : networkApi.explore().then((posts) => { explore.update(() => posts); setExploring('more'); void trends.refresh(); }, (reason) => say(errorText(reason)));
  const moreToSee = async () => {
    if (exploring !== 'more' || !explore.data) return;
    setExploring('busy');
    try { const page = await networkApi.explore(explore.data.map(({ id }) => id).slice(-400)); explore.update((posts) => [...posts, ...page.filter(({ id }) => !posts.some((post) => post.id === id))]); setExploring(page.length < 24 || explore.data.length > 350 ? 'end' : 'more'); } catch { setExploring('end'); }
  };

  const kind = tab === 'reels' || tab === 'posts' ? tab : null;
  const [settled, setSettled] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setSettled(words), 320); return () => window.clearTimeout(timer); }, [words]);
  const deep = useFound(owner, mark === '#' ? { tag: settled.replace(/[^\p{L}\p{N}_]/gu, ''), kind: kind ?? 'reels' } : { q: settled, kind: kind ?? 'reels' }, active && Boolean(kind) && settled === words && mark !== '@');

  const fresh = found?.query === query;
  const data = found?.data ?? null;
  // Mientras llega la búsqueda nueva se filtra lo anterior: la lista no parpadea.
  const people = (data?.people ?? []).filter(({ username, name }) => fresh || username.startsWith(plain(words)) || plain(name).includes(plain(words)));
  const tags = (data?.tags ?? []).filter(({ tag }) => fresh || tag.startsWith(plain(words)));
  const rooms = useMemo(() => ready ? (live.data ?? []).filter(({ mine, title, host }) => !mine && [title, host.name, host.username].some((text) => plain(text).includes(plain(words)))) : [], [live.data, ready, words]);
  // Juegos, lecturas, cursos y secciones se buscan en el teléfono: salen al instante y sin conexión.
  const { tables } = useCoins();
  const [catalog, setCatalog] = useState<{ find(query: string): Place[] } | null>(null);
  useEffect(() => { if (!active || catalog) return undefined; let on = true; void import('./places').then(({ findPlaces, places }) => { if (!on) return; const all = places(); setCatalog({ find: (text) => findPlaces(all, text) }); }, () => undefined); return () => { on = false; }; }, [active, catalog]);
  const inside = useMemo(() => ready && !mark && catalog ? catalog.find(words).filter(({ game }) => !game || canSee(game, tables)) : [], [ready, mark, catalog, words, tables]);
  const nothing = fresh && data && !inside.length && !people.length && !tags.length && !data.posts.length && !data.products.length && !rooms.length;
  const share = () => { if (me) void shareInvite(me.username).then((copied) => { if (copied) say('Copiamos tu enlace.'); }).catch(() => say('No pudimos abrir el menú para compartir.')); };
  const tagRow = (tag: HashtagInfo) => <button type="button" className="settings-row tag-row" key={tag.tag} onClick={() => openTag(tag)}><span aria-hidden="true">#</span><span><strong translate="no">{`#${tag.shown}`}</strong><small>{postsCount(tag.posts)}</small></span><IonIcon icon={chevronForward} /></button>;
  const none = (title: string) => <div className="people-none"><h2>{title}</h2><p>Revisa cómo se escribe o prueba con otras palabras.</p></div>;
  const head = (title: string, go?: Tab) => <header className="people-head"><h2>{title}</h2>{go && <button type="button" onClick={() => { setTab(go); void content.current?.scrollToTop(0); }}>Ver todo</button>}</header>;
  const products = (list: Discovered['products'], grid: boolean) => <div className={grid ? 'shop-grid' : 'shop-row-items'}>{list.map((product) => <ProductCard key={product.id} product={product} onOpen={() => { remember(); router.push(`/social/tienda/p/${product.id}`); }} onMessage={say} />)}</div>;

  const placeRow = (place: Place) => <button type="button" className="settings-row place-row" key={place.id} onClick={() => { remember(); field.current?.blur(); router.push(place.path); }}>{place.game ? <i className="is-game"><GameCover game={place.game} /></i> : <i><IonIcon icon={place.icon} /></i>}<span><strong translate="no">{place.title}</strong><small translate="no">{place.note}</small></span><IonIcon icon={chevronForward} /></button>;
  const placeList = (list: Place[]) => <div className="settings-group">{list.map(placeRow)}</div>;

  const seen = ids.flatMap((id) => recent.data?.find((person) => person.id === id) ?? []);
  const others = (suggested.data ?? []).filter(({ id }) => !ids.includes(id));
  const outgoing = social.overview?.outgoing ?? [];

  const results = () => {
    if (kind) return deep.data ? deep.data.length ? <PostGrid posts={deep.data} more={deep.more} onMore={() => void deep.next()} /> : none(kind === 'reels' ? 'No encontramos reels' : 'No encontramos publicaciones') : deep.error ? <LoadError text={deep.error} onRetry={() => void deep.refresh()} /> : mark === '@' ? none('Quita la arroba para buscar aquí') : <GridSkeleton />;
    if (tab === 'app') return inside.length ? placeList(inside) : none('No encontramos eso en VITAMATE');
    const insideFew = inside.length > 0 && <section key="app">{head('En VITAMATE', inside.length > 4 ? 'app' : undefined)}{placeList(inside.slice(0, 4))}</section>;
    if (!data && tab === 'all' && insideFew) return <>{insideFew}{found?.error && fresh ? <LoadError text={found.error} onRetry={() => setTurn((current) => current + 1)} /> : <Skeleton rows={3} />}</>;
    if (!data) return found?.error && fresh ? <LoadError text={found.error} onRetry={() => setTurn((current) => current + 1)} /> : <Skeleton rows={5} />;
    if (tab === 'people') return people.length ? <div className="settings-group">{people.map((person) => row(person))}</div> : fresh ? <div className="people-none"><h2>{t`Sin cuentas para «${words}»`}</h2><p>Revisa cómo se escribe o mándale tu enlace para que te agregue.</p><button type="button" className="pill-button is-primary" onClick={share}>Compartir mi enlace</button></div> : <Skeleton rows={4} />;
    if (tab === 'tags') return tags.length ? <div className="settings-group">{tags.map(tagRow)}</div> : fresh ? none('No encontramos ese hashtag') : <Skeleton rows={4} />;
    if (tab === 'shop') return data.products.length ? products(data.products, true) : fresh ? <div className="people-none"><h2>No encontramos productos</h2><p>Busca en VITASHOP con filtros por precio, categoría y envío.</p><button type="button" className="pill-button is-primary" onClick={() => router.push('/social/tienda')}>Ir a VITASHOP</button></div> : <Skeleton rows={4} />;
    if (nothing) return <div className="people-none"><h2>{t`Sin resultados para «${query}»`}</h2><p>Revisa cómo se escribe o prueba con otras palabras.</p></div>;
    return <>
      {rooms.length > 0 && <section>{head('En vivo ahora')}<div className="search-lives">{rooms.map((room) => <button type="button" key={room.id} onClick={() => void watchRoom(room.id, room, say)}><i className="live-tag">EN VIVO</i><strong translate="no">{room.title || room.host.name}</strong><small translate="no">{`@${room.host.username}`}</small></button>)}</div></section>}
      {insideFew}
      {people.length > 0 && <section>{head('Cuentas', people.length > 4 ? 'people' : undefined)}<div className="settings-group">{people.slice(0, 4).map((person) => row(person))}</div></section>}
      {tags.length > 0 && <section>{head('Hashtags', tags.length > 3 ? 'tags' : undefined)}<div className="settings-group">{tags.slice(0, 3).map(tagRow)}</div></section>}
      {data.products.length > 0 && <section className="shop-row search-shop">{head('En VITASHOP', data.products.length > 3 ? 'shop' : undefined)}{products(data.products.slice(0, 8), false)}</section>}
      {data.posts.length > 0 && <section>{head('Publicaciones y reels')}<PostGrid posts={data.posts} /></section>}</>;
  };

  return <IonPage className="app-page"><IonContent ref={content} fullscreen>
    <IonRefresher slot="fixed" disabled={active && !ready} onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className={`page-shell sub-page people-page search-page${active ? ' is-active' : ''}`}>
      <NavBar title={<form className="search-form" role="search" onSubmit={(event) => { event.preventDefault(); remember(); field.current?.blur(); }}><label className="people-search"><IonIcon icon={searchOutline} aria-hidden="true" /><input ref={field} type="search" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={60} value={value} aria-label="Buscar" placeholder="Personas, juegos, audiolibros…" onFocus={() => setActive(true)} onChange={(event) => { setActive(true); setValue(event.target.value); void content.current?.scrollToTop(0); }} />{value && <button type="button" aria-label="Borrar búsqueda" onClick={() => { setValue(''); field.current?.focus(); }}><IonIcon icon={closeCircle} /></button>}</label>{active && <button type="button" className="search-cancel" onClick={leave}>Cancelar</button>}</form>} />
      {!me ? <Skeleton /> : active && ready ? <>
        <div className="search-tabs" role="tablist" aria-label="Tipo de resultado">{TABS.map(([id, name]) => <button type="button" role="tab" key={id} aria-selected={tab === id} onClick={(event) => { setTab(id); event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); void content.current?.scrollToTop(0); }}>{name}</button>)}</div>
        <div className="search-results" onClickCapture={remember}>{results()}</div>
      </> : active ? <>
        {asked.length > 0 && <section><header className="people-head"><h2>Búsquedas recientes</h2><button type="button" onClick={() => setAsked(forgetSearches(owner))}>Borrar</button></header><div className="settings-group">{asked.map((text) => <div className="settings-row asked-row" key={text}><button type="button" onClick={() => ask(text)}><IonIcon icon={timeOutline} /><span translate="no">{text}</span></button><button type="button" className="people-forget" aria-label={t`Quitar «${text}» de recientes`} onClick={() => setAsked(forgetSearch(owner, text))}><IonIcon icon={closeOutline} /></button></div>)}</div></section>}
        {seen.length > 0 && <section><header className="people-head"><h2>Cuentas recientes</h2><button type="button" onClick={() => setIds(forgetPeople(owner))}>Borrar</button></header><div className="settings-group">{seen.map((person) => row(person, () => setIds(forgetPerson(owner, person.id))))}</div></section>}
        {!suggested.data ? suggested.error ? <LoadError text={suggested.error} onRetry={() => void suggested.refresh()} /> : <Skeleton rows={4} /> : others.length > 0 && <section>{head('Quizá te interesen')}<div className="settings-group">{others.map((person) => row(person))}</div></section>}
        {outgoing.length > 0 && <section>{head('Esperando respuesta')}<div className="settings-group">{outgoing.map((person) => row({ ...person, relation: 'requested' }))}</div></section>}
        <button type="button" className="social-share-row meet-door" onClick={() => router.push('/social/conocer')}><span><strong>Conocer gente</strong><small>Personas con tus mismos gustos y metas.</small></span><IonIcon icon={peopleCircleOutline} /></button>
        <button type="button" className="social-share-row" onClick={share}><span><strong translate="no">{`@${me.username}`}</strong><small>Comparte tu enlace: al abrirlo te llega su solicitud.</small></span><IonIcon icon={shareOutline} /></button>
      </> : <>
        {(live.data ?? []).some(({ mine }) => !mine) && <div className="story-rail search-rail"><LiveCircles rooms={live.data ?? []} say={say} /></div>}
        {Boolean(trends.data?.length) && <nav className="tag-chips" aria-label="Hashtags del momento">{trends.data!.slice(0, 12).map((tag) => <button type="button" key={tag.tag} translate="no" onClick={() => openTag(tag)}>{`#${tag.shown}`}</button>)}</nav>}
        {!explore.data ? explore.error ? <LoadError text={explore.error} onRetry={() => void explore.refresh()} /> : <GridSkeleton /> : explore.data.length ? <PostGrid mixed posts={explore.data} more={exploring !== 'end' && explore.data.length >= 24} onMore={() => void moreToSee()} />
          : <><section className="empty-state"><span className="social-empty-icon"><IonIcon icon={searchOutline} /></span><h2>Aquí aparecerá lo que se publica</h2><p>Fotos y reels de perfiles abiertos. Mientras, busca a quien ya entrena contigo.</p><button type="button" className="pill-button is-primary" onClick={() => field.current?.focus()}>Buscar personas</button></section></>}
      </>}
    </main></IonContent>{toast}</IonPage>;
}
