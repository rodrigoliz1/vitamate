import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { bagHandleOutline, cartOutline, chevronForward, closeCircle, cubeOutline, ellipsisHorizontal, locationOutline, personCircleOutline, receiptOutline, searchOutline, shareOutline, shieldCheckmarkOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { parsePesos, SHOP_CATEGORY_NAMES, SHOP_CONDITION_NAMES, t, timeAgo, uiLocale, type ProductReel, type ShopAccount, type ShopCard, type ShopCondition, type ShopFilter, type ShopFront, type ShopOption, type ShopProduct, type ShopSort, type ShopStore } from '@vitamate/domain';
import { shareProduct } from '../services/share';
import { shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl, useRemote, waiting } from '../social/data';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText, Sheet } from '../social/Sheets';
import { Avatar, SheetFrame, useSubmit, Verified } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { AdSlot, useAds } from './AdSlot';
import { LiveShelf, useLiveRooms } from '../live/Rail';
import { AddressForm, AddressPicker } from './Address';
import { addToCart, noteAsked, noteSeen, seenProducts, useCart } from './cart';
import { Assurances, BANNERS, Banners, Categories, Promoted, QuickFilters, SearchPanel, Shelf, TopOffer } from './Front';
import { Price, ProductCard, SaveButton, shippingText, ShopReport, ShopSkeleton, Stars, Stepper, StoreFace, Switch } from './parts';
import './shop.css';

const PAGE = 24;
const SORTS: Record<ShopSort, string> = { best: 'Recomendados', new: 'Más nuevos', cheap: 'Menor precio', dear: 'Mayor precio' };

/** Catálogo por páginas para un filtro. */
function useCatalog(user: string, filter: ShopFilter) {
  const key = JSON.stringify(filter);
  const remote = useRemote<ShopCard[]>(`shop:${user}:${key}`, () => user ? shopApi.find(filter) : waiting());
  const [ended, setEnded] = useState('');
  const [loading, setLoading] = useState(false);
  const { data, update } = remote;
  const more = Boolean(data && data.length >= PAGE && ended !== key);
  const next = useCallback(async () => {
    if (loading || !data) return;
    setLoading(true);
    try { const page = await shopApi.find(JSON.parse(key) as ShopFilter, data.length); if (page.length < PAGE) setEnded(key); update((current) => [...current, ...page.filter(({ id }) => !current.some((item) => item.id === id))]); } catch { setEnded(key); } finally { setLoading(false); }
  }, [data, key, loading, update]);
  return { ...remote, more, loading, next };
}
function More({ on, onNext }: { on: boolean; onNext(): void }) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef(onNext);
  latest.current = onNext;
  useEffect(() => { if (!on || !element.current) return undefined; const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) latest.current(); }, { rootMargin: '500px' }); observer.observe(element.current); return () => observer.disconnect(); }, [on]);
  return on ? <div ref={element} className="feed-end"><IonSpinner /></div> : null;
}
export function CartButton({ user }: { user: string }) {
  const router = useIonRouter();
  const count = useCart(user).reduce((sum, line) => sum + line.count, 0);
  return <button type="button" className="has-count" aria-label={count ? t`Carrito: ${count}` : 'Carrito'} onClick={() => router.push('/social/tienda/carrito')}><IonIcon icon={cartOutline} />{count > 0 && <b key={count}>{count > 99 ? '99+' : count}</b>}</button>;
}

export function ShopPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const user = social.userId ?? '';
  const [say, toast] = useToast();
  const [text, setText] = useState('');
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<ShopFilter>({});
  const [sheet, setSheet] = useState<'filters' | 'address' | 'new-address' | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const plain = !Object.values(filter).some(Boolean);
  const catalog = useCatalog(user, filter);
  const front = useRemote<ShopFront>(`shop-home:${user}`, () => user ? shopApi.home() : waiting());
  const account = useRemote<ShopAccount>(`shop-account:${user}`, () => user ? shopApi.account() : waiting());
  const [visible, setVisible] = useState(false);
  const live = useLiveRooms(user, true, visible);
  const recent = useRemote<ShopCard[]>(`shop-recent:${user}`, () => user ? shopApi.cards(seenProducts(user)) : waiting());
  // Más de la categoría de lo último que vio, sin repetirlo.
  const liked = recent.data?.[0]?.category;
  const alike = useRemote<ShopCard[]>(`shop-alike:${user}:${liked ?? ''}`, () => user && liked ? shopApi.find({ category: liked }) : waiting());
  const { ads, drop } = useAds('shop', 5, Boolean(user));
  const refreshAll = () => Promise.all([catalog.refresh(), front.refresh(), account.refresh(), recent.refresh(), live.refresh()]);
  useIonViewDidEnter(() => { setVisible(true); void refreshAll(); });
  useIonViewDidLeave(() => setVisible(false));
  const open = (id: string) => router.push(`/social/tienda/p/${id}`);
  const content = useRef<HTMLIonContentElement>(null);
  const change = (next: ShopFilter) => { setFilter(next); void content.current?.scrollToTop(0); };
  const go = (next: ShopFilter) => { workoutHaptics.tap(); setText(next.q ?? ''); setSearching(false); field.current?.blur(); change(next); };
  const ask = (value: string) => { const q = value.replace(/\s+/g, ' ').trim(); if (q) noteAsked(user, q); go(q ? { ...filter, category: undefined, q } : { ...filter, q: undefined }); };
  const { category, sort, q, ...rest } = filter;
  const extra = Object.values(rest).filter(Boolean).length + (sort ? 1 : 0);
  const address = account.data?.addresses[0];
  const { offers = [], best = [], fresh = [], shelves = [], stores = [] } = front.data ?? {};
  const banners = BANNERS.filter(({ id }) => id !== 'offers' || offers.length > 0);
  const paid = ads.filter(({ product }) => product);
  const similar = (alike.data ?? []).filter(({ id }) => !recent.data?.some((product) => product.id === id));
  const row = (title: string, items: ShopCard[], all?: ShopFilter, ranked = false) => items.length > 0 && <section className={`shop-row${ranked ? ' is-ranked' : ''}`}><header><h2>{title}</h2>{all && <button type="button" onClick={() => go(all)}>Ver todo</button>}</header><div>{items.map((product) => <ProductCard key={product.id} product={product} onOpen={() => open(product.id)} onMessage={say} />)}</div></section>;
  const shelf = (item: ShopFront['shelves'][number]) => <Shelf key={item.category} category={item.category} products={item.products} onOpen={open} onAll={() => go({ category: item.category })} />;
  const title = q ? t`Resultados de «${q}»` : category ? SHOP_CATEGORY_NAMES[category] : filter.offer ? 'En oferta' : filter.free ? 'Envío gratis' : filter.condition ? SHOP_CONDITION_NAMES[filter.condition] : sort ? SORTS[sort] : 'Para ti';
  const total = catalog.data?.length ?? 0;
  return <IonPage className="app-page"><IonContent ref={content} fullscreen>
    <IonRefresher slot="fixed" disabled={searching} onIonRefresh={(event) => void refreshAll().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className={`page-shell sub-page shop-page shop-front${searching ? ' is-searching' : ''}`}><NavBar title="VITASHOP"><button type="button" aria-label="Mis compras" onClick={() => router.push('/social/tienda/pedidos')}><IonIcon icon={receiptOutline} /></button><button type="button" className={account.data?.todo ? 'has-dot' : ''} aria-label="Mi cuenta de compra" onClick={() => router.push('/social/tienda/cuenta')}><IonIcon icon={personCircleOutline} /></button><CartButton user={user} /></NavBar>
      <div className="shop-top"><form className="shop-search" role="search" onSubmit={(event) => { event.preventDefault(); ask(text); }}><label><IonIcon icon={searchOutline} aria-hidden="true" /><input ref={field} type="search" enterKeyHint="search" autoCapitalize="none" autoComplete="off" placeholder="Buscar productos y tiendas" aria-label="Buscar productos" value={text} maxLength={60} onFocus={() => { setSearching(true); void content.current?.scrollToTop(0); }} onChange={(event) => setText(event.target.value)} />{text && <button type="button" aria-label="Borrar búsqueda" onClick={() => { setText(''); if (q) change({ ...filter, q: undefined }); field.current?.focus(); }}><IonIcon icon={closeCircle} /></button>}</label>
        {searching && <button type="button" className="search-cancel" onClick={() => { setSearching(false); setText(q ?? ''); field.current?.blur(); }}>Cancelar</button>}</form></div>
      {searching ? <SearchPanel user={user} text={text} onAsk={ask} onFill={(value) => { setText(value); field.current?.focus(); }} onCategory={(item) => go({ category: item })} /> : <>
      {plain && account.data && <button type="button" className="shop-place" onClick={() => setSheet(account.data?.addresses.length ? 'address' : 'new-address')}><IonIcon icon={locationOutline} /><span>{address ? <>Enviar a <b translate="no">{`${address.line}, ${address.zip}`}</b></> : 'Agrega tu dirección de envío'}</span><IonIcon icon={chevronForward} /></button>}
      <QuickFilters value={filter} extra={extra} onChange={change} onMore={() => setSheet('filters')} />
      {plain && <Banners list={banners} ad={paid[0]} onDrop={drop} onGo={go} say={say} />}
      {!q && <Categories value={category} onPick={(item) => change({ ...filter, category: category === item ? undefined : item })} />}
      {plain && <>
        <LiveShelf rooms={live.data ?? []} say={say} />
        {offers[0] && <section className="shop-row"><header><h2>Oferta destacada</h2>{offers.length > 1 && <button type="button" onClick={() => go({ offer: true })}>Ver ofertas</button>}</header><TopOffer product={offers[0]} onOpen={() => open(offers[0].id)} /></section>}
        <Promoted ads={paid.slice(1)} onDrop={drop} say={say} />
        {row('Más ofertas', offers.slice(1), { offer: true })}
        {shelves.slice(0, 1).map(shelf)}
        {row('Lo más vendido', best, undefined, true)}
        {row('Recién llegados', fresh, { sort: 'new' })}
        {shelves.slice(1, 2).map(shelf)}
        {stores.length > 0 && <section className="shop-row store-row"><header><h2>Tiendas para conocer</h2></header><div>{stores.map((store) => <button type="button" className="store-card" key={store.id} onClick={() => router.push(`/social/tienda/t/${store.id}`)}><span className={`store-photos is-${Math.min(3, store.photos.length)}`}>{store.photos.map((photo, index) => <img key={index} src={stableUrl(photo)} alt="" loading="lazy" draggable={false} />)}</span><span className="store-line"><StoreFace store={store} size={38} /><span><strong translate="no">{store.name}<Verified person={store.person} /></strong><small>{store.stars ? <Stars value={store.stars} count={store.reviews} /> : store.products === 1 ? '1 producto' : t`${store.products} productos`}</small></span></span></button>)}</div></section>}
        {row('Vistos hace poco', recent.data ?? [])}
        {similar.length > 1 && row('Parecido a lo que viste', similar.slice(0, 10), liked && { category: liked })}
        {shelves.slice(2).map(shelf)}
        <Assurances payments={account.data?.payments} /></>}
      <header className="shop-heading"><h2>{title}{!plain && catalog.data && <small>{total === 1 ? '1 producto' : catalog.more ? t`Más de ${total} productos` : t`${total} productos`}</small>}</h2>{!plain && <button type="button" onClick={() => go({})}>Quitar</button>}</header>
      {!catalog.data ? catalog.error ? <LoadError text={catalog.error} onRetry={() => void catalog.refresh()} /> : <ShopSkeleton />
        : catalog.data.length ? <div className="shop-grid">{catalog.data.flatMap((product, index) => {
          const card = <ProductCard key={product.id} product={product} onOpen={() => open(product.id)} onMessage={say} />;
          // En resultados, un anuncio cada ocho productos. En la portada ya tienen su sección.
          const ad = !plain && index % 8 === 1 ? paid[(index - 1) / 8] : undefined;
          return ad ? [card, <AdSlot key={ad.serve} ad={ad} compact onDrop={() => drop(ad.id)} onMessage={say} />] : [card];
        })}</div>
          : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={bagHandleOutline} /></span><h2>{plain ? 'Muy pronto habrá productos' : 'No encontramos nada así'}</h2><p>{plain ? 'Las primeras tiendas están preparando su catálogo.' : 'Prueba con otras palabras o quita filtros.'}</p>{!plain && <button type="button" className="pill-button is-primary" onClick={() => go({})}>Ver todo</button>}</section>}
      {!plain && catalog.data && total < 4 && best.length > 0 && row('Lo más vendido', best)}
      <More on={catalog.more} onNext={() => void catalog.next()} /></>}
    </main></IonContent>
    <Sheet open={sheet === 'filters'} onClose={() => setSheet(null)}><Filters value={filter} onApply={(next) => { change(next); setSheet(null); }} onClose={() => setSheet(null)} /></Sheet>
    <Sheet open={sheet === 'address' || sheet === 'new-address'} onClose={() => setSheet(null)}>{sheet === 'address' && account.data ? <SheetFrame title="¿A dónde lo mandamos?" onClose={() => setSheet(null)}><AddressPicker list={account.data.addresses} value={address?.id ?? null} onAdd={() => setSheet('new-address')} onPick={(item) => { setSheet(null); if (!item.main) void shopApi.saveAddress({ ...item, main: true }).then((addresses) => account.update((now) => ({ ...now, addresses })), (reason: unknown) => say(errorText(reason))); }} /></SheetFrame>
      : sheet === 'new-address' && <AddressForm current={null} first={!account.data?.addresses.length} onClose={() => setSheet(null)} onSaved={(addresses) => { setSheet(null); account.update((now) => ({ ...now, addresses })); }} />}</Sheet>{toast}</IonPage>;
}

function Filters({ value, onApply, onClose }: { value: ShopFilter; onApply(filter: ShopFilter): void; onClose(): void }) {
  const [draft, setDraft] = useState(value);
  const [min, setMin] = useState(value.min ? String(value.min / 100) : '');
  const [max, setMax] = useState(value.max ? String(value.max / 100) : '');
  const flip = (key: 'free' | 'pickup' | 'offer' | 'saved') => (on: boolean) => setDraft((current) => ({ ...current, [key]: on || undefined }));
  const apply = () => { const [low, high] = [parsePesos(min), parsePesos(max)]; const swap = low && high && low > high; onApply({ ...draft, min: (swap ? high : low) || undefined, max: (swap ? low : high) || undefined }); };
  return <SheetFrame title="Filtros" onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); apply(); }}>
    <h3>Ordenar</h3><div className="meet-chips">{(Object.keys(SORTS) as ShopSort[]).map((sort) => <button type="button" key={sort} aria-pressed={(draft.sort ?? 'best') === sort} onClick={() => setDraft({ ...draft, sort: sort === 'best' ? undefined : sort })}>{SORTS[sort]}</button>)}</div>
    <h3>Precio</h3><div className="form-grid"><label className="field"><span>Desde</span><input inputMode="decimal" placeholder="$0" value={min} onChange={(event) => setMin(event.target.value)} /></label><label className="field"><span>Hasta</span><input inputMode="decimal" placeholder="Sin límite" value={max} onChange={(event) => setMax(event.target.value)} /></label></div>
    <h3>Condición</h3><div className="meet-chips">{(Object.keys(SHOP_CONDITION_NAMES) as ShopCondition[]).map((item) => <button type="button" key={item} aria-pressed={draft.condition === item} onClick={() => setDraft({ ...draft, condition: draft.condition === item ? undefined : item })}>{SHOP_CONDITION_NAMES[item]}</button>)}</div>
    <div className="settings-group"><Switch label="Envío gratis" on={Boolean(draft.free)} onChange={flip('free')} /><Switch label="Se puede recoger" on={Boolean(draft.pickup)} onChange={flip('pickup')} /><Switch label="En oferta" on={Boolean(draft.offer)} onChange={flip('offer')} /><Switch label="Mis guardados" on={Boolean(draft.saved)} onChange={flip('saved')} /></div>
    <button type="submit" className="pill-button is-primary is-wide">Ver productos</button><button type="button" className="text-button" onClick={() => onApply({})}>Quitar filtros</button></form></SheetFrame>;
}

export function ProductPage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const user = social.userId ?? '';
  const [say, toast] = useToast();
  const { data: product, error, refresh, update } = useRemote<ShopProduct>(`product:${user}:${id}`, () => user ? shopApi.product(id) : waiting());
  const similar = useRemote<ShopCard[]>(`shop-like:${user}:${product?.category ?? ''}`, async () => product ? shopApi.find({ category: product.category }) : []);
  const { data: reels } = useRemote<ProductReel[]>(`product-reels:${user}:${id}`, () => user ? shopApi.productReels(id) : waiting());
  const [chosen, setChosen] = useState('');
  const [count, setCount] = useState(1);
  const [slide, setSlide] = useState(0);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState<{ type: 'product' | 'question'; id: string } | null>(null);
  const [added, setAdded] = useState(false);
  useIonViewDidEnter(() => { void refresh(); });
  useEffect(() => { setChosen(''); setCount(1); setSlide(0); setAdded(false); }, [id]);
  const seen = product && !product.mine ? product.id : '';
  useEffect(() => { if (seen) noteSeen(user, seen); }, [seen, user]);
  const single = product?.options.length === 1 && !product.options[0].name;
  const option: ShopOption | undefined = single ? product?.options[0] : product?.options.find((item) => item.id === chosen);
  const need = useRef<HTMLDivElement>(null);
  const take = (go: boolean) => {
    if (!product) return;
    if (!option) { need.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); say('Elige una opción.'); return; }
    if (!addToCart(user, product, option, count)) { say('Tu carrito está lleno.'); return; }
    workoutHaptics.done();
    if (go) router.push('/social/tienda/carrito'); else { setAdded(true); window.setTimeout(() => setAdded(false), 1_600); }
  };
  const fromStore = useRemote<ShopCard[]>(`shop-more:${user}:${product?.seller.id ?? ''}`, () => user && product ? shopApi.find({ seller: product.seller.id }) : waiting());
  const more = (fromStore.data ?? []).filter((item) => item.id !== id).slice(0, 10);
  const others = (similar.data ?? []).filter((item) => item.id !== id && !more.some((known) => known.id === item.id)).slice(0, 10);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page shop-page product-page"><NavBar title="Producto" back="/social/tienda">{product && <button type="button" aria-label="Compartir producto" onClick={() => void shareProduct(id).then((copied) => { if (copied) say('Enlace copiado.'); }, (reason: unknown) => say(errorText(reason)))}><IonIcon icon={shareOutline} /></button>}{product && !product.mine && <button type="button" aria-label="Opciones del producto" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>}<CartButton user={user} /></NavBar>
    {!product ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton tall rows={2} /> : <>
      <div className="product-gallery"><div onScroll={(event) => setSlide(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>{product.photos.map((photo, index) => <img key={index} src={stableUrl(photo)} alt={t`Foto ${index + 1} de ${product.title}`} draggable={false} loading={index ? 'lazy' : undefined} />)}</div>
        {product.photos.length > 1 && <em aria-hidden="true">{`${slide + 1}/${product.photos.length}`}</em>}{product.photos.length > 1 && <span aria-hidden="true">{product.photos.map((_, index) => <i key={index} className={index === slide ? 'is-on' : ''} />)}</span>}{!product.mine && <SaveButton product={product} onMessage={say} onChange={(saved) => update((current) => ({ ...current, saved }))} />}</div>
      <section className="product-head"><small>{SHOP_CONDITION_NAMES[product.condition]}{product.sold > 0 && <> · <span>{product.sold === 1 ? '1 vendido' : t`${product.sold} vendidos`}</span></>}</small><h1 translate="no">{product.title}</h1><Stars value={product.stars} count={product.reviews} /><Price price={product.price} before={product.before} large /></section>
      {!single && <div className="product-options" ref={need}><h2>Elige una opción</h2><div className="meet-chips">{product.options.map((item) => <button type="button" key={item.id} translate="no" aria-pressed={chosen === item.id} disabled={!item.stock} onClick={() => { workoutHaptics.tap(); setChosen(item.id); setCount(1); }}>{item.name}</button>)}</div></div>}
      {!product.mine && product.stock > 0 && <div className="product-count"><span>Piezas{option && option.stock <= 5 && <small>{option.stock === 1 ? 'Queda 1' : t`Quedan ${option.stock}`}</small>}</span><Stepper value={count} max={Math.min(50, option?.stock ?? 1)} onChange={setCount} /></div>}
      <ul className="product-facts"><li><IonIcon icon={cubeOutline} /><span><strong>{shippingText(product.shipping)}</strong><small>{product.days === 1 ? 'Sale en 1 día' : t`Sale en ${product.days} días o menos`}{product.shipping !== null && product.pickup && <> · <span>También se puede recoger</span></>}</small></span></li>
        <li><IonIcon icon={shieldCheckmarkOutline} /><span><strong>{product.seller.card ? 'Compra protegida con tarjeta' : 'Pago directo con la tienda'}</strong><small>{product.seller.card ? 'Guardamos tu pago y la tienda lo recibe cuando confirmas que te llegó.' : 'VITAMATE no recibe este pago ni puede devolverlo. Acuerda cómo pagar y revisa el producto antes.'}</small></span></li></ul>
      <button type="button" className="product-store" onClick={() => router.push(`/social/tienda/t/${product.seller.id}`)}><StoreFace store={product.seller} /><span><strong translate="no">{product.seller.name}</strong><small>{product.seller.place ? <span translate="no">{product.seller.place}</span> : <span translate="no">{`@${product.seller.person.username}`}</span>}</small></span><b>Ver tienda</b></button>
      {product.body && <section className="product-body"><h2>Descripción</h2><p translate="no">{product.body}</p></section>}
      {product.category === 'supplements' && <p className="shop-legal">Este producto no es un medicamento. El consumo de suplementos es responsabilidad de quien los recomienda y de quien los usa. Consulta a un profesional de la salud.</p>}
      {Boolean(reels?.length) && <section className="shop-row product-reels"><h2>Míralo en reels</h2><div>{reels!.map((reel) => <button type="button" key={reel.id} aria-label={t`Reel de ${reel.author.name}`} onClick={() => router.push(`/social/reels/${reel.id}`)}>{reel.photo && <img src={stableUrl(reel.photo)} alt="" loading="lazy" draggable={false} />}<span translate="no">{`@${reel.author.username}`}</span></button>)}</div></section>}
      <Questions product={product} onMessage={say} onChanged={() => void refresh()} onReport={(question) => setReporting({ type: 'question', id: question })} />
      {product.latest.length > 0 && <section className="product-body"><h2>Opiniones</h2>{product.latest.map((review) => <article className="shop-review" key={review.id + review.person?.id}><header>{review.person && <Avatar person={review.person} size={32} />}<strong translate="no">{review.person?.name}</strong><Stars value={review.stars} count={1} /></header>{review.body && <p translate="no">{review.body}</p>}</article>)}</section>}
      {more.length > 0 && <section className="shop-row"><header><h2>Más de esta tienda</h2><button type="button" onClick={() => router.push(`/social/tienda/t/${product.seller.id}`)}>Ver todo</button></header><div>{more.map((item) => <ProductCard key={item.id} product={item} onOpen={() => router.push(`/social/tienda/p/${item.id}`)} onMessage={say} />)}</div></section>}
      {others.length > 0 && <section className="shop-row"><h2>También te puede interesar</h2><div>{others.map((item) => <ProductCard key={item.id} product={item} onOpen={() => router.push(`/social/tienda/p/${item.id}`)} onMessage={say} />)}</div></section>}
    </>}</main></IonContent>
    {product && <footer className="shop-bar">{product.mine ? <><button type="button" className="pill-button" onClick={() => router.push(`/social/tienda/vender?editar=${product.id}`)}>Editar</button><button type="button" className="pill-button is-primary" onClick={() => router.push(`/social/reels?producto=${product.id}`)}>Crear reel</button></>
      : product.stock ? <><button type="button" className="pill-button" onClick={() => take(false)}>{added ? 'Agregado' : 'Agregar al carrito'}</button><button type="button" className="pill-button is-primary" onClick={() => take(true)}>Comprar</button></> : <button type="button" className="pill-button" disabled>Agotado</button>}</footer>}
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[{ text: 'Reportar producto', role: 'destructive', handler: () => setReporting({ type: 'product', id }) }, { text: 'Cancelar', role: 'cancel' }]} />
    <ShopReport type={reporting?.type ?? 'product'} id={reporting?.id ?? null} onClose={() => setReporting(null)} onDone={() => { const gone = reporting?.type === 'product'; setReporting(null); say('Gracias por avisarnos. Ya no verás esto.'); if (gone) router.push('/social/tienda', 'back', 'pop'); else void refresh(); }} />{toast}</IonPage>;
}

function Questions({ product, onMessage, onChanged, onReport }: { product: ShopProduct; onMessage(text: string): void; onChanged(): void; onReport(id: string): void }) {
  const [text, setText] = useState('');
  const [answering, setAnswering] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const { busy, error, submit } = useSubmit();
  if (product.mine && !product.questions.length) return null;
  return <section className="product-body"><h2>Preguntas</h2>
    {!product.mine && <form className="shop-ask" onSubmit={(event) => { event.preventDefault(); void submit(async () => { await shopApi.ask(product.id, crypto.randomUUID(), text.trim()); setText(''); onMessage('Mandamos tu pregunta. Te avisamos cuando responda.'); onChanged(); }); }}><input value={text} maxLength={300} placeholder="Pregunta algo sobre el producto" aria-label="Tu pregunta" onChange={(event) => setText(event.target.value)} /><button type="submit" className="pill-button is-primary" disabled={busy || text.trim().length < 2}>{busy ? <IonSpinner /> : 'Preguntar'}</button></form>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {product.questions.map((question) => <article className="shop-question" key={question.id}><p translate="no">{question.body}</p>{question.answer ? <p className="is-answer" translate="no">{question.answer}</p> : product.mine ? answering === question.id
      ? <form className="shop-ask" onSubmit={(event) => { event.preventDefault(); void submit(async () => { await shopApi.answer(question.id, reply.trim()); setAnswering(null); setReply(''); onChanged(); }); }}><input autoFocus value={reply} maxLength={500} aria-label="Tu respuesta" onChange={(event) => setReply(event.target.value)} /><button type="submit" className="pill-button is-primary" disabled={busy || !reply.trim()}>Responder</button></form>
      : <button type="button" className="text-button" onClick={() => { setReply(''); setAnswering(question.id); }}>Responder</button> : <small>Todavía sin respuesta. Sólo la ves tú y la tienda.</small>}
      {!question.mine && <button type="button" className="shop-flag" onClick={() => onReport(question.id)}>Reportar</button>}<small>{timeAgo(question.createdAt, uiLocale() === 'en-US')}</small></article>)}
    {!product.questions.length && !product.mine && <p className="social-note">Nadie ha preguntado todavía.</p>}</section>;
}

export function StorePage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const user = social.userId ?? '';
  const [say, toast] = useToast();
  const store = useRemote<ShopStore>(`store:${user}:${id}`, () => user ? shopApi.store(id) : waiting());
  const catalog = useCatalog(user, useMemo(() => ({ seller: id }), [id]));
  const data = store.data;
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page shop-page"><NavBar title="Tienda" back="/social/tienda"><CartButton user={user} /></NavBar>
    {!data ? store.error ? <LoadError text={store.error} onRetry={() => void store.refresh()} /> : <Skeleton rows={2} /> : <section className="store-head"><StoreFace store={data} size={72} /><div><h1 translate="no">{data.name}</h1><button type="button" onClick={() => router.push(`/social/persona/${data.id}`)}><span translate="no">{`@${data.person.username}`}</span><Verified person={data.person} /></button>{data.place && <small translate="no">{data.place}</small>}</div>
      {data.about && <p translate="no">{data.about}</p>}<dl><div><dt>Ventas</dt><dd>{data.sold}</dd></div><div><dt>Productos</dt><dd>{data.products}</dd></div><div><dt>Opiniones</dt><dd>{data.reviews ? Number(data.stars).toFixed(1) : '–'}</dd></div></dl></section>}
    {catalog.data ? catalog.data.length ? <div className="shop-grid">{catalog.data.map((product) => <ProductCard key={product.id} product={product} onOpen={() => router.push(`/social/tienda/p/${product.id}`)} onMessage={say} />)}</div> : <p className="social-note">Esta tienda no tiene productos por ahora.</p> : <ShopSkeleton />}
    <More on={catalog.more} onNext={() => void catalog.next()} /></main></IonContent>{toast}</IonPage>;
}
