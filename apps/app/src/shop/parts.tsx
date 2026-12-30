import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { addOutline, bookmark, bookmarkOutline, removeOutline, star, starOutline, storefront } from 'ionicons/icons';
import { discount, pesos, t, uiLocale, type ShopCard, type ShopState, type ShopStore } from '@vitamate/domain';
import { shopApi, type ShopReportReason } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl } from '../social/data';
import { errorText } from '../social/Sheets';
import { SheetFrame, useSubmit } from '../social/ui';

export const money = (cents: number) => pesos(cents, uiLocale() === 'en-US');

export function Price({ price, before, large }: { price: number; before: number | null; large?: boolean }) {
  const off = discount(price, before);
  return <span className={`shop-price${large ? ' is-large' : ''}`}><strong>{money(price)}</strong>{off > 0 && <><s>{money(before!)}</s><b>{`${off}%`}</b></>}</span>;
}
export function Stars({ value, count }: { value: number | null; count: number }) {
  if (!value || !count) return null;
  return <span className="shop-stars" aria-label={t`${value} de 5, ${count} opiniones`}><IonIcon icon={star} aria-hidden="true" /><b>{Number(value).toFixed(1)}</b><small>({count})</small></span>;
}
export const shippingText = (shipping: number | null) => shipping === null ? 'Se recoge en persona' : shipping === 0 ? 'Envío gratis' : t`Envío ${money(shipping)}`;

export function ProductPhoto({ url, title, eager }: { url: string | null; title: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  return <span className="shop-photo">{url && !broken ? <img src={stableUrl(url)} alt={title} loading={eager ? undefined : 'lazy'} draggable={false} onError={() => setBroken(true)} /> : <IonIcon icon={storefront} aria-hidden="true" />}</span>;
}

/** Guardar responde al tocar; si falla, regresa. */
export function SaveButton({ product, onMessage, onChange }: { product: Pick<ShopCard, 'id' | 'saved'>; onMessage(text: string): void; onChange?(saved: boolean): void }) {
  const [on, setOn] = useState(product.saved);
  useEffect(() => setOn(product.saved), [product.id, product.saved]);
  const flip = async () => { const next = !on; setOn(next); workoutHaptics.tap(); try { await shopApi.save(product.id, next); onChange?.(next); } catch (reason) { setOn(!next); onMessage(errorText(reason)); } };
  return <button type="button" className={`shop-save${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={on ? 'Quitar de guardados' : 'Guardar producto'} onClick={(event) => { event.stopPropagation(); void flip(); }}><IonIcon icon={on ? bookmark : bookmarkOutline} /></button>;
}

export function ProductCard({ product, onOpen, onMessage, badge }: { product: ShopCard; onOpen(): void; onMessage(text: string): void; badge?: ReactNode }) {
  return <article className={`shop-card${product.stock ? '' : ' is-out'}`}><button type="button" className="shop-card-open" onClick={onOpen}><ProductPhoto url={product.photo} title={product.title} />
    <span className="shop-card-text">{badge}<span className="shop-card-title" translate="no">{product.title}</span><Price price={product.price} before={product.before} /><small className={product.shipping === 0 ? 'is-free' : ''}>{product.stock ? shippingText(product.shipping) : 'Agotado'}</small><Stars value={product.stars} count={product.reviews} /></span></button>
    {!product.mine && <SaveButton product={product} onMessage={onMessage} />}</article>;
}
export const ShopSkeleton = () => <div className="shop-grid" role="status" aria-label="Cargando">{Array.from({ length: 6 }, (_, index) => <div className="shop-card is-loading" key={index}><i /><b /><b /></div>)}</div>;

export function StoreFace({ store, size = 44 }: { store: Pick<ShopStore, 'name' | 'photo'>; size?: number }) {
  return <span className="store-face" style={{ width: size, height: size }} aria-hidden="true">{store.photo ? <img src={stableUrl(store.photo)} alt="" draggable={false} /> : <IonIcon icon={storefront} />}</span>;
}
export function Stepper({ value, max, onChange, zero }: { value: number; max: number; onChange(value: number): void; zero?: boolean }) {
  return <span className="shop-stepper"><button type="button" aria-label="Quitar uno" disabled={value <= (zero ? 0 : 1)} onClick={() => { workoutHaptics.tap(); onChange(value - 1); }}><IonIcon icon={removeOutline} /></button><b aria-live="polite">{value}</b><button type="button" aria-label="Agregar uno" disabled={value >= max} onClick={() => { workoutHaptics.tap(); onChange(value + 1); }}><IonIcon icon={addOutline} /></button></span>;
}
export function StarPicker({ value, onChange }: { value: number; onChange(value: number): void }) {
  return <div className="star-picker" role="radiogroup" aria-label="Calificación">{[1, 2, 3, 4, 5].map((number) => <button type="button" key={number} role="radio" aria-checked={value === number} aria-label={t`${number} de 5`} onClick={() => { workoutHaptics.tap(); onChange(number); }}><IonIcon icon={number <= value ? star : starOutline} /></button>)}</div>;
}
export function Switch({ label, hint, on, disabled, onChange }: { label: string; hint?: string; on: boolean; disabled?: boolean; onChange(on: boolean): void }) {
  return <div className="settings-row"><span className="social-setting"><strong>{label}</strong>{hint && <small>{hint}</small>}</span><button type="button" role="switch" className="switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}><i /></button></div>;
}
export function Submit({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return <button type="submit" className="pill-button is-primary is-wide" disabled={busy || disabled}>{busy ? <IonSpinner /> : children}</button>;
}

const REASONS: Record<ShopReportReason, string> = { prohibited: 'No debería venderse', scam: 'Parece un engaño', spam: 'Es spam o está repetido', sexual: 'Contenido sexual', violence: 'Violencia', other: 'Otra cosa' };
export function ShopReport({ type, id, onClose, onDone }: { type: 'product' | 'question' | 'ad'; id: string | null; onClose(): void; onDone(): void }) {
  const { busy, error, submit } = useSubmit();
  return <IonModal isOpen={Boolean(id)} onDidDismiss={onClose}>{id && <SheetFrame title="¿Qué está mal?" onClose={onClose}><p>No le diremos a esa persona que fuiste tú.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <div className="social-options">{(Object.keys(REASONS) as ShopReportReason[]).map((reason) => <button type="button" key={reason} disabled={busy} onClick={() => void submit(async () => { await shopApi.report(type, id, reason); onDone(); })}>{REASONS[reason]}</button>)}</div></SheetFrame>}</IonModal>;
}

export const STATE_NAMES: Record<ShopState, string> = { unpaid: 'Falta pagar', requested: 'Esperando respuesta', accepted: 'Aceptado', paid: 'Pagado', shipped: 'En camino', delivered: 'Entregado', cancelled: 'Cancelado', refunded: 'Devuelto', problem: 'Con un problema' };
/** Llama una vez cuando al menos la mitad se ve durante un segundo. */
export function useSeen(onSeen: () => void) {
  const element = useRef<HTMLElement>(null);
  const latest = useRef(onSeen);
  latest.current = onSeen;
  useEffect(() => {
    if (!element.current) return undefined;
    let timer = 0;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (entry.intersectionRatio >= .5 && !document.hidden) timer = window.setTimeout(() => { if (document.hidden) return; observer.disconnect(); latest.current(); }, 1_000);
    }, { threshold: [0, .5, 1] });
    observer.observe(element.current);
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, []);
  return element;
}

const PRODUCT = /^\/social\/tienda\/p\/([0-9a-f-]{36})\/?$/;
/** Un enlace a un producto propio se abre dentro de la app, sin aviso de salida. */
export const productIn = (url: URL): string | null => url.protocol === 'https:' && url.hostname === 'app.vitamate.mx' ? PRODUCT.exec(url.pathname)?.[1] ?? null : null;
const known = new Map<string, ShopCard | null>();
export function ProductLink({ id }: { id: string }) {
  const router = useIonRouter();
  const [product, setProduct] = useState(known.get(id));
  useEffect(() => { if (known.has(id)) return undefined; let active = true; shopApi.product(id).then((next) => next, () => null).then((next) => { known.set(id, next); if (active) setProduct(next); }); return () => { active = false; }; }, [id]);
  return <button type="button" className="product-link" onClick={(event) => { event.stopPropagation(); router.push(`/social/tienda/p/${id}`); }}><ProductPhoto url={product?.photo ?? null} title="" /><span>{product ? <><strong translate="no">{product.title}</strong><Price price={product.price} before={product.before} /></> : <strong>{product === null ? 'Este producto ya no está disponible' : 'Producto en VITASHOP'}</strong>}</span></button>;
}
