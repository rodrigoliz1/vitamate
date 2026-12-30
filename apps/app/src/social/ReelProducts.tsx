import { useEffect, useState } from 'react';
import { IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { bagHandle, checkmarkCircle, chevronForward, ellipseOutline, searchOutline } from 'ionicons/icons';
import { REEL_PRODUCTS, t, type ShopCard, type SocialPost } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { Price, ProductPhoto, Switch } from '../shop/parts';
import '../shop/shop.css';
import { useRemote } from './data';
import { Sheet } from './Sheets';
import { SheetFrame } from './ui';

/** Por qué aparece el producto: siempre se dice si le pagan o si es suyo. */
export const promoText = (post: SocialPost): string | null => !post.products?.length ? null : post.paidPromo ? 'Colaboración pagada' : post.products.some(({ store }) => store.id === post.author.id) ? 'Vende este producto' : null;

/** El producto sobre el video. Un toque lleva a su página en VITASHOP. */
export function ReelProducts({ post, plain }: { post: SocialPost; plain?: boolean }) {
  const router = useIonRouter();
  const [list, setList] = useState(false);
  const products = post.products ?? [];
  if (!products.length) return null;
  const open = (product: ShopCard, wait = 0) => {
    workoutHaptics.tap();
    void networkApi.openProduct(post.id, product.id).catch(() => undefined);
    setList(false);
    window.setTimeout(() => router.push(`/social/tienda/p/${product.id}`), wait);
  };
  const [first] = products;
  return <><button type="button" className={`reel-product${plain ? ' is-plain' : ''}`} aria-label={products.length > 1 ? t`Ver ${products.length} productos` : t`Ver ${first.title} en VITASHOP`} onClick={() => products.length > 1 ? setList(true) : open(first)}><ProductPhoto url={first.photo} title="" />
    <span>{products.length > 1 ? <strong>{t`${products.length} productos`}</strong> : <strong translate="no">{first.title}</strong>}{products.length > 1 ? <small>De VITASHOP</small> : first.stock ? <Price price={first.price} before={first.before} /> : <small>Agotado</small>}</span><IonIcon icon={products.length > 1 ? bagHandle : chevronForward} aria-hidden="true" /></button>
    <Sheet open={list} onClose={() => setList(false)}><SheetFrame title="Productos" onClose={() => setList(false)}><div className="order-list">{products.map((product) => <button type="button" key={product.id} onClick={() => open(product, 260)}><ProductPhoto url={product.photo} title="" /><span><strong translate="no">{product.title}</strong><small translate="no">{product.store.name}</small></span><Price price={product.price} before={product.before} /></button>)}</div></SheetFrame></Sheet></>;
}

/** Elegir qué enseña el video: lo propio primero, o cualquier producto de la tienda. */
export function ProductPicker({ user, value, paid, onChange, onPaid, onClose }: { user: string; value: ShopCard[]; paid: boolean; onChange(products: ShopCard[]): void; onPaid(paid: boolean): void; onClose(): void }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setQuery(text.trim()), 260); return () => window.clearTimeout(timer); }, [text]);
  const { data: panel, error } = useRemote(`shop-panel:${user}`, shopApi.panel);
  const { data: found } = useRemote<ShopCard[]>(`reel-find:${user}:${query}`, () => query.length > 1 ? shopApi.find({ q: query }) : Promise.resolve([]));
  const own = (panel?.products ?? []).filter((product) => !product.paused && !product.hidden && (!query || product.title.toLowerCase().includes(query.toLowerCase())));
  const flip = (product: ShopCard) => {
    workoutHaptics.tap();
    onChange(value.some(({ id }) => id === product.id) ? value.filter(({ id }) => id !== product.id) : [...value, product].slice(0, REEL_PRODUCTS));
  };
  const rows = (items: ShopCard[]) => <div className="order-list">{items.map((product) => { const on = value.some(({ id }) => id === product.id); return <button type="button" key={product.id} aria-pressed={on} disabled={!on && value.length >= REEL_PRODUCTS} onClick={() => flip(product)}><ProductPhoto url={product.photo} title="" /><span><strong translate="no">{product.title}</strong><Price price={product.price} before={product.before} /></span><IonIcon className={`reel-check${on ? ' is-on' : ''}`} icon={on ? checkmarkCircle : ellipseOutline} aria-hidden="true" /></button>; })}</div>;
  const others = (found ?? []).filter(({ mine }) => !mine);
  return <SheetFrame title="Productos del video" onClose={onClose}>
    <p>{t`Elige hasta ${REEL_PRODUCTS}. Quien vea el video podrá abrirlos en VITASHOP.`}</p>
    <label className="reel-search"><IonIcon icon={searchOutline} aria-hidden="true" /><input type="search" enterKeyHint="search" autoCorrect="off" placeholder="Buscar en VITASHOP" aria-label="Buscar en VITASHOP" value={text} maxLength={60} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
    {value.length > 0 && <><h3>Elegidos</h3>{rows(value)}</>}
    {!panel ? error ? <p className="form-error" role="alert">{error}</p> : <p className="music-wait"><IonSpinner /></p> : own.some(({ id }) => !value.some((item) => item.id === id)) ? <><h3>Mi tienda</h3>{rows(own.filter(({ id }) => !value.some((item) => item.id === id)))}</> : !query && !own.length && <p className="social-note">Aún no tienes productos a la venta. Busca uno que quieras recomendar.</p>}
    {query.length > 1 && found && (others.length ? <><h3>En VITASHOP</h3>{rows(others.filter(({ id }) => !value.some((item) => item.id === id)))}</> : !own.length && <p className="social-note">No encontramos productos con ese nombre.</p>)}
    {value.some(({ mine }) => !mine) && <div className="settings-group"><Switch label="Es una colaboración pagada" hint="Actívalo si recibes dinero, producto o descuento por enseñarlo. Se verá en el video." on={paid} onChange={onPaid} /></div>}
    <button type="button" className="pill-button is-primary is-wide" onClick={onClose}>Listo</button></SheetFrame>;
}
