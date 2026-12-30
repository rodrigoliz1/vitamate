import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { bagHandleOutline, barbellOutline, bookOutline, cartOutline, closeCircle, cubeOutline, ellipsisHorizontal, footstepsOutline, leafOutline, medkitOutline, nutritionOutline, optionsOutline, receiptOutline, searchOutline, shareOutline, shieldCheckmarkOutline, shirtOutline, storefrontOutline, watchOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { parsePesos, SHOP_CATEGORIES, SHOP_CATEGORY_NAMES, SHOP_CONDITION_NAMES, t, timeAgo, uiLocale, type ProductReel, type ShopCard, type ShopCategory, type ShopCondition, type ShopFilter, type ShopOption, type ShopProduct, type ShopSort, type ShopStore } from '@vitamate/domain';
import { shareProduct } from '../services/share';
import { shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl, useRemote, waiting } from '../social/data';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText, Sheet } from '../social/Sheets';
import { Avatar, SheetFrame, useSubmit, Verified } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { AdSlot, useAds } from './AdSlot';
import { addToCart, useCart } from './cart';
import { Price, ProductCard, SaveButton, shippingText, ShopReport, ShopSkeleton, Stars, Stepper, StoreFace, Switch } from './parts';
import './shop.css';

const PAGE = 24;
const ICONS: Record<ShopCategory, string> = { apparel: shirtOutline, shoes: footstepsOutline, equipment: barbellOutline, accessories: watchOutline, supplements: medkitOutline, food: nutritionOutline, wellness: leafOutline, books: bookOutline, other: cubeOutline };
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
  const q = useDeferredValue(text.trim());
  const [waited, setWaited] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setWaited(q), 260); return () => window.clearTimeout(timer); }, [q]);
  const [filter, setFilter] = useState<ShopFilter>({});
  const [sheet, setSheet] = useState(false);
  const asked = useMemo<ShopFilter>(() => ({ ...filter, ...(waited ? { q: waited } : {}) }), [filter, waited]);
  const plain = !Object.values(asked).some(Boolean);
  const catalog = useCatalog(user, asked);
  const offers = useRemote<ShopCard[]>(`shop-offers:${user}`, () => user ? shopApi.find({ offer: true }) : waiting());
  const { ads, drop } = useAds('shop', 3, Boolean(user));
  const refreshAll = () => Promise.all([catalog.refresh(), offers.refresh()]);
  useIonViewDidEnter(() => { void refreshAll(); });
  const open = (id: string) => router.push(`/social/tienda/p/${id}`);
  const { category, sort, ...rest } = filter;
  const extra = Object.values(rest).filter(Boolean).length + (sort ? 1 : 0);
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refreshAll().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page shop-page"><NavBar title="VITASHOP"><button type="button" aria-label="Mis compras" onClick={() => router.push('/social/tienda/pedidos')}><IonIcon icon={receiptOutline} /></button><button type="button" aria-label="Vender" onClick={() => router.push('/social/tienda/vender')}><IonIcon icon={storefrontOutline} /></button><CartButton user={user} /></NavBar>
      <div className="shop-search"><label><IonIcon icon={searchOutline} aria-hidden="true" /><input type="search" enterKeyHint="search" autoCapitalize="none" placeholder="Buscar productos" aria-label="Buscar productos" value={text} maxLength={60} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />{text && <button type="button" aria-label="Borrar búsqueda" onClick={() => setText('')}><IonIcon icon={closeCircle} /></button>}</label>
        <button type="button" className="shop-filter" aria-label={extra ? t`Filtros: ${extra}` : 'Filtros'} onClick={() => setSheet(true)}><IonIcon icon={optionsOutline} />{extra > 0 && <i />}</button></div>
      <nav className="shop-cats" aria-label="Categorías">{SHOP_CATEGORIES.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => { workoutHaptics.tap(); setFilter(({ category: known, ...others }) => known === item ? others : { ...others, category: item }); }}><span><IonIcon icon={ICONS[item]} /></span>{SHOP_CATEGORY_NAMES[item]}</button>)}</nav>
      {plain && (offers.data?.length ?? 0) > 3 && <section className="shop-row"><h2>En oferta</h2><div>{offers.data!.slice(0, 10).map((product) => <ProductCard key={product.id} product={product} onOpen={() => open(product.id)} onMessage={say} />)}</div></section>}
      <h2 className="shop-heading">{waited ? t`Resultados de «${waited}»` : category ? SHOP_CATEGORY_NAMES[category] : sort ? SORTS[sort] : 'Para ti'}</h2>
      {!catalog.data ? catalog.error ? <LoadError text={catalog.error} onRetry={() => void catalog.refresh()} /> : <ShopSkeleton />
        : catalog.data.length ? <div className="shop-grid">{catalog.data.flatMap((product, index) => {
          const card = <ProductCard key={product.id} product={product} onOpen={() => open(product.id)} onMessage={say} />;
          // Un anuncio cada ocho productos; el primero después de los dos de arriba.
          const ad = index % 8 === 1 ? ads[(index - 1) / 8] : undefined;
          return ad?.product ? [card, <AdSlot key={ad.serve} ad={ad} compact onDrop={() => drop(ad.id)} onMessage={say} />] : [card];
        })}</div>
          : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={bagHandleOutline} /></span><h2>{plain ? 'La tienda va empezando' : 'No encontramos nada así'}</h2><p>{plain ? 'Sé de las primeras personas en vender aquí.' : 'Prueba con otras palabras o quita filtros.'}</p><button type="button" className="pill-button is-primary" onClick={() => { if (plain) router.push('/social/tienda/vender'); else { setFilter({}); setText(''); } }}>{plain ? 'Abrir mi tienda' : 'Ver todo'}</button></section>}
      <More on={catalog.more} onNext={() => void catalog.next()} />
    </main></IonContent>
    <Sheet open={sheet} onClose={() => setSheet(false)}><Filters value={filter} onApply={(next) => { setFilter(next); setSheet(false); }} onClose={() => setSheet(false)} /></Sheet>{toast}</IonPage>;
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
  const others = (similar.data ?? []).filter((item) => item.id !== id).slice(0, 10);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page shop-page product-page"><NavBar title="Producto" back="/social/tienda">{product && <button type="button" aria-label="Compartir producto" onClick={() => void shareProduct(id).then((copied) => { if (copied) say('Enlace copiado.'); }, (reason: unknown) => say(errorText(reason)))}><IonIcon icon={shareOutline} /></button>}{product && !product.mine && <button type="button" aria-label="Opciones del producto" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>}<CartButton user={user} /></NavBar>
    {!product ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton tall rows={2} /> : <>
      <div className="product-gallery"><div onScroll={(event) => setSlide(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>{product.photos.map((photo, index) => <img key={index} src={stableUrl(photo)} alt={t`Foto ${index + 1} de ${product.title}`} draggable={false} loading={index ? 'lazy' : undefined} />)}</div>
        {product.photos.length > 1 && <span aria-hidden="true">{product.photos.map((_, index) => <i key={index} className={index === slide ? 'is-on' : ''} />)}</span>}{!product.mine && <SaveButton product={product} onMessage={say} onChange={(saved) => update((current) => ({ ...current, saved }))} />}</div>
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
