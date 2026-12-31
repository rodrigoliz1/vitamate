import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IonActionSheet, IonIcon, useIonRouter } from '@ionic/react';
import { arrowUpOutline, cardOutline, chevronForward, closeOutline, ellipsisHorizontal, gridOutline, optionsOutline, personOutline, searchOutline, storefrontOutline, timeOutline } from 'ionicons/icons';
import { discount, pesos, SHOP_CATEGORIES, SHOP_CATEGORY_NAMES, t, uiLocale, type Ad, type ShopCard, type ShopCategory, type ShopFilter, type ShopHints, type ShopPayments } from '@vitamate/domain';
import { shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl } from '../social/data';
import { AdSlot } from './AdSlot';
import { CategoryArt, Scene } from './art';
import { askedProducts, forgetAsked } from './cart';
import { Price, ProductPhoto, shippingText, StoreFace, useSeen } from './parts';

const money = (cents: number) => pesos(cents, uiLocale() === 'en-US');
interface Banner { id: string; title: string; text: string; tone: string; scene: ShopCategory[]; go: ShopFilter }
export const BANNERS: Banner[] = [
  { id: 'train', title: 'Equípate para entrenar', text: 'Pesas, bandas y más', tone: 'lime', scene: ['equipment', 'shoes'], go: { category: 'equipment' } },
  { id: 'offers', title: 'Ofertas de las tiendas', text: 'Precios que bajaron', tone: 'coral', scene: ['apparel', 'accessories'], go: { offer: true } },
  { id: 'hand', title: 'Hecho a mano', text: 'Directo de quien lo crea', tone: 'sky', scene: ['other', 'wellness'], go: { condition: 'handmade' } },
  { id: 'free', title: 'Envío gratis', text: 'El precio que ves es el que pagas', tone: 'violet', scene: ['supplements', 'food'], go: { free: true } },
];
/** Espacio pagado en el carrusel: siempre dice «Publicidad». */
function AdBanner({ ad, onDrop, say }: { ad: Ad; onDrop(): void; say(text: string): void }) {
  const router = useIonRouter();
  const [menu, setMenu] = useState(false);
  const element = useSeen(() => { void shopApi.seen(ad.serve).catch(() => undefined); });
  const product = ad.product as ShopCard;
  return <section ref={element} className="is-ad" aria-label="Publicidad"><button type="button" onClick={() => { void shopApi.seen(ad.serve, true).catch(() => undefined); router.push(`/social/tienda/p/${product.id}`); }}><span><em>Publicidad</em><strong translate="no">{ad.headline}</strong><Price price={product.price} before={product.before} /><b>Ver producto</b></span>{product.photo && <img src={stableUrl(product.photo)} alt="" draggable={false} />}</button>
    <button type="button" className="ad-more" aria-label="Opciones del anuncio" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[{ text: 'No me interesa', handler: () => { void shopApi.hideAd(ad.id).catch(() => undefined); onDrop(); say('No volverás a ver ese anuncio.'); } }, { text: 'Cancelar', role: 'cancel' }]} /></section>;
}
export function Banners({ list, ad, onDrop, onGo, say }: { list: Banner[]; ad?: Ad; onDrop(id: string): void; onGo(filter: ShopFilter): void; say(text: string): void }) {
  const track = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  const touched = useRef(false);
  const total = list.length + (ad ? 1 : 0);
  // Avanza solo hasta que la persona lo toca; con movimiento reducido se queda quieto.
  useEffect(() => { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined; const timer = window.setInterval(() => { const element = track.current; if (!element || touched.current || document.hidden || !element.offsetParent) return; const next = (Math.round(element.scrollLeft / element.clientWidth) + 1) % total; element.scrollTo({ left: next * element.clientWidth, behavior: 'smooth' }); }, 6_000); return () => window.clearInterval(timer); }, [total]);
  const slides: ReactNode[] = list.map((item) => <button type="button" key={item.id} className={`is-${item.tone}`} onClick={() => onGo(item.go)}><span><strong>{item.title}</strong><small>{item.text}</small><b>Ver</b></span><Scene items={item.scene} /></button>);
  if (ad) slides.splice(1, 0, <AdBanner key={ad.serve} ad={ad} onDrop={() => onDrop(ad.id)} say={say} />);
  return <section className="shop-banners" aria-label="Destacado"><div ref={track} onPointerDown={() => { touched.current = true; }} onScroll={(event) => setSlide(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>{slides}</div><span aria-hidden="true">{slides.map((_, index) => <i key={index} className={index === slide ? 'is-on' : ''} />)}</span></section>;
}

const QUICK: Array<{ label: string; on(filter: ShopFilter): boolean; flip(filter: ShopFilter): ShopFilter }> = [
  { label: 'Ofertas', on: ({ offer }) => Boolean(offer), flip: (filter) => ({ ...filter, offer: filter.offer ? undefined : true }) },
  { label: 'Envío gratis', on: ({ free }) => Boolean(free), flip: (filter) => ({ ...filter, free: filter.free ? undefined : true }) },
  { label: 'Más nuevos', on: ({ sort }) => sort === 'new', flip: (filter) => ({ ...filter, sort: filter.sort === 'new' ? undefined : 'new' }) },
  { label: 'Menor precio', on: ({ sort }) => sort === 'cheap', flip: (filter) => ({ ...filter, sort: filter.sort === 'cheap' ? undefined : 'cheap' }) },
  { label: 'Para recoger', on: ({ pickup }) => Boolean(pickup), flip: (filter) => ({ ...filter, pickup: filter.pickup ? undefined : true }) },
  { label: 'Hecho a mano', on: ({ condition }) => condition === 'handmade', flip: (filter) => ({ ...filter, condition: filter.condition === 'handmade' ? undefined : 'handmade' }) },
];
/** Atajos: los mismos en la portada y en los resultados. */
export function QuickFilters({ value, extra, onChange, onMore }: { value: ShopFilter; extra: number; onChange(filter: ShopFilter): void; onMore(): void }) {
  return <div className="shop-quick" role="group" aria-label="Filtros rápidos"><button type="button" className="is-more" aria-label={extra ? t`Filtros: ${extra}` : 'Filtros'} onClick={onMore}><IonIcon icon={optionsOutline} />{extra > 0 && <b>{extra}</b>}</button>{QUICK.map((item) => <button type="button" key={item.label} aria-pressed={item.on(value)} onClick={() => { workoutHaptics.tap(); onChange(item.flip(value)); }}>{item.label}{item.on(value) && <IonIcon icon={closeOutline} aria-hidden="true" />}</button>)}</div>;
}
export function Categories({ value, onPick }: { value?: ShopCategory; onPick(category: ShopCategory): void }) {
  return <nav className="shop-cats" aria-label="Categorías">{SHOP_CATEGORIES.map((item) => <button type="button" key={item} aria-pressed={value === item} onClick={() => { workoutHaptics.tap(); onPick(item); }}><CategoryArt category={item} />{SHOP_CATEGORY_NAMES[item]}</button>)}</nav>;
}

/** La rebaja más grande de hoy, en grande. */
export function TopOffer({ product, onOpen }: { product: ShopCard; onOpen(): void }) {
  return <button type="button" className="shop-top-offer" onClick={onOpen}><ProductPhoto url={product.photo} title="" /><span><em>{t`${discount(product.price, product.before)}% menos`}</em><strong translate="no">{product.title}</strong><Price price={product.price} before={product.before} large /><small className={product.shipping === 0 ? 'is-free' : ''}>{shippingText(product.shipping)}</small><small translate="no">{product.store.name}</small></span></button>;
}
/** Vitrina de una categoría: cuatro productos en un panel. */
export function Shelf({ category, title, products, onOpen, onAll }: { category: ShopCategory; title?: string; products: ShopCard[]; onOpen(id: string): void; onAll(): void }) {
  return <section className={`shop-shelf is-${category}`}><header><CategoryArt category={category} /><h2>{title ?? SHOP_CATEGORY_NAMES[category]}</h2><button type="button" aria-label={t`Ver todo en ${SHOP_CATEGORY_NAMES[category]}`} onClick={onAll}><IonIcon icon={chevronForward} /></button></header>
    <div>{products.slice(0, 4).map((product) => <button type="button" key={product.id} onClick={() => onOpen(product.id)}><ProductPhoto url={product.photo} title={product.title} /><span translate="no">{product.title}</span><strong>{money(product.price)}{product.before && <em>{`-${discount(product.price, product.before)}%`}</em>}</strong></button>)}</div></section>;
}
export function Promoted({ ads, onDrop, say }: { ads: Ad[]; onDrop(id: string): void; say(text: string): void }) {
  const list = ads.filter(({ product }) => product);
  return list.length ? <section className="shop-row promoted-row"><header><h2>Promocionados</h2></header><div>{list.map((ad) => <AdSlot key={ad.serve} ad={ad} compact onDrop={() => onDrop(ad.id)} onMessage={say} />)}</div></section> : null;
}
/** Sólo lo que de verdad pasa: la compra protegida aparece cuando los pagos con tarjeta están activos. */
export function Assurances({ payments }: { payments?: ShopPayments }) {
  return <ul className="shop-assure"><li><IonIcon icon={storefrontOutline} /><span>Tiendas con registro</span></li>{payments && payments !== 'off' && <li><IonIcon icon={cardOutline} /><span>Pago protegido con tarjeta</span></li>}<li><IonIcon icon={personOutline} /><span>Preguntas directo a quien vende</span></li></ul>;
}

/** Mientras se busca: recientes, categorías y sugerencias al escribir. */
export function SearchPanel({ user, text, onAsk, onFill, onCategory }: { user: string; text: string; onAsk(text: string): void; onFill(text: string): void; onCategory(category: ShopCategory): void }) {
  const router = useIonRouter();
  const q = text.trim();
  const [asked, setAsked] = useState(() => askedProducts(user));
  const [found, setFound] = useState<{ q: string; hints: ShopHints } | null>(null);
  useEffect(() => {
    if (q.length < 2) return undefined;
    let active = true;
    const timer = window.setTimeout(() => { shopApi.suggest(q).then((hints) => { if (active) setFound({ q, hints }); }, () => undefined); }, 160);
    return () => { active = false; window.clearTimeout(timer); };
  }, [q]);
  const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const categories = q.length > 1 ? SHOP_CATEGORIES.filter((item) => plain(SHOP_CATEGORY_NAMES[item]).startsWith(plain(q))) : [];
  const hints = q.length > 1 ? found?.hints : undefined;
  return <div className="shop-panel">{q.length > 1 ? <>
    <div className="shop-hints"><button type="button" onClick={() => onAsk(q)}><IonIcon icon={searchOutline} /><span>{t`Buscar «${q}»`}</span></button>
      {hints?.titles.filter((title) => plain(title) !== plain(q)).map((title) => <div key={title}><button type="button" onClick={() => onAsk(title)}><IonIcon icon={searchOutline} /><span translate="no">{title}</span></button><button type="button" aria-label={t`Completar con ${title}`} onClick={() => onFill(`${title} `)}><IonIcon icon={arrowUpOutline} /></button></div>)}
      {categories.map((item) => <button type="button" key={item} onClick={() => onCategory(item)}><IonIcon icon={gridOutline} /><span>{t`Ver todo en ${SHOP_CATEGORY_NAMES[item]}`}</span></button>)}
      {hints?.stores.map((store) => <button type="button" key={store.id} onClick={() => router.push(`/social/tienda/t/${store.id}`)}><StoreFace store={store} size={30} /><span><b translate="no">{store.name}</b><small>Tienda</small></span></button>)}</div></> : <>
    {asked.length > 0 && <><header className="shop-heading"><h2>Búsquedas recientes</h2><button type="button" onClick={() => { forgetAsked(user); setAsked([]); }}>Borrar</button></header><div className="shop-hints">{asked.map((item) => <button type="button" key={item} onClick={() => onAsk(item)}><IonIcon icon={timeOutline} /><span translate="no">{item}</span></button>)}</div></>}
    <header className="shop-heading"><h2>Categorías</h2></header><div className="shop-panel-cats">{SHOP_CATEGORIES.map((item) => <button type="button" key={item} onClick={() => onCategory(item)}><CategoryArt category={item} />{SHOP_CATEGORY_NAMES[item]}</button>)}</div></>}</div>;
}
