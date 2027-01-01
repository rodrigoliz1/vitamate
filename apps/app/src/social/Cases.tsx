import { useState } from 'react';
import { IonAlert, IonIcon, IonSpinner } from '@ionic/react';
import { cardOutline, checkmarkCircle, checkmarkCircleOutline, chevronForward, ellipseOutline, helpCircleOutline } from 'ionicons/icons';
import { orderNumber, pesos, t, uiLocale, type ShopCase, type ShopReadiness } from '@vitamate/domain';
import { moderationApi } from '../services/network';
import { stableUrl, useRemote, waiting } from './data';
import { LoadError, Skeleton } from './page';
import { errorText, Sheet } from './Sheets';
import { SheetFrame } from './ui';

const day = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' }) : '–';
const money = (cents: number) => pesos(cents, uiLocale() === 'en-US');

/** Pedidos pagados con un problema abierto: el dinero espera a que alguien decida. */
export function Cases({ owner, me, onMessage, onChanged }: { owner: boolean; me?: string; onMessage(text: string): void; onChanged(): void }) {
  const { data, error, refresh, update } = useRemote<ShopCase[]>(`shop-cases:${me ?? 'none'}`, () => me ? moderationApi.orders() : waiting());
  const [deciding, setDeciding] = useState<{ item: ShopCase; refund: boolean } | null>(null);
  const [busy, setBusy] = useState('');
  const [ready, setReady] = useState(false);
  const decide = async (item: ShopCase, refund: boolean) => {
    setBusy(item.id);
    try { await moderationApi.resolveOrder(item.id, refund); update((items) => items.filter(({ id }) => id !== item.id)); onMessage(refund ? 'El dinero regresa a quien compró.' : 'El dinero es para la tienda.'); onChanged(); } catch (reason) { onMessage(errorText(reason)); void refresh(); } finally { setBusy(''); }
  };
  return <>{owner && <div className="settings-group case-pay"><button type="button" className="settings-row sell-link" onClick={() => setReady(true)}><IonIcon icon={cardOutline} /><span className="social-setting"><strong>Cobros con tarjeta</strong><small>Qué falta para activarlos</small></span><IonIcon icon={chevronForward} /></button></div>}
    {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={3} /> : !data.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={checkmarkCircleOutline} /></span><h2>Ningún pedido en disputa</h2><p>Aquí llegan los pedidos pagados con tarjeta que tuvieron un problema.</p></section>
      : <div className="mod-list">{data.map((item) => <article key={item.id} className="mod-item">
        <header><strong translate="no">{`${orderNumber(item)} · ${money(item.total)}`}</strong><time>{day(item.at)}</time></header>
        <p className="mod-tags"><span>{item.delivery === 'pickup' ? 'Se recoge' : 'Envío'}</span>{item.test && <span>Prueba</span>}<span>{t`Pagado ${day(item.paidAt)}`}</span><span>{t`Enviado ${day(item.shippedAt)}`}</span>{item.tracking && <span translate="no">{`${item.tracking.carrier} ${item.tracking.number}`}</span>}</p>
        <p className="mod-body"><span>Compra</span> <strong translate="no">{item.buyer ? `@${item.buyer.username}` : '–'}</strong> · <span>Vende</span> <strong translate="no">{item.storeName}</strong></p>
        <p className="mod-body" translate="no">{item.items.map(({ count, title }) => `${count} × ${title}`).join(', ')}</p>
        {item.reason && <p className="mod-body case-reason" translate="no">{item.reason}</p>}
        {item.photos.length > 0 && <div className="mod-media">{item.photos.map((url) => <img key={url} src={stableUrl(url)} alt="Foto del problema" />)}</div>}
        {item.messages.length > 0 ? <details className="case-talk"><summary>{item.messages.length === 1 ? '1 mensaje del pedido' : t`${item.messages.length} mensajes del pedido`}</summary>{item.messages.map((message) => <p key={message.id}><strong>{message.from === 'buyer' ? 'Compra' : 'Vende'}</strong> <span translate="no">{message.body}</span></p>)}</details> : <p className="social-note">Nadie ha escrito en el chat del pedido.</p>}
        <footer>{busy === item.id ? <IonSpinner /> : <><button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => setDeciding({ item, refund: true })}>Devolver a quien compró</button><button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => setDeciding({ item, refund: false })}>Pagar a la tienda</button></>}</footer></article>)}</div>}
    <IonAlert isOpen={Boolean(deciding)} onDidDismiss={() => setDeciding(null)} header={deciding?.refund ? '¿Devolver el dinero?' : '¿Pagar a la tienda?'} message={deciding ? deciding.refund ? t`${money(deciding.item.total)} regresan a la tarjeta de quien compró. No se puede deshacer.` : t`La tienda recibe su parte de ${money(deciding.item.total)}. No se puede deshacer.` : ''}
      buttons={[{ text: 'Regresar', role: 'cancel' }, { text: deciding?.refund ? 'Devolver' : 'Pagar', role: 'destructive', handler: () => { if (deciding) void decide(deciding.item, deciding.refund); } }]} />
    <Sheet open={ready} onClose={() => setReady(false)}><Ready onClose={() => setReady(false)} /></Sheet></>;
}

const STEPS: Array<[keyof ShopReadiness, string, string]> = [
  ['account', 'Cuenta de Stripe activada', 'En dashboard.stripe.com completa los datos de la empresa y la cuenta de banco.'],
  ['connect', 'Connect para pagar a las tiendas', 'En Stripe, activa Connect para plataformas con cuentas Express en México. Se confirma cuando la primera tienda conecta su banco.'],
  ['key', 'Clave real en el servidor', 'En Vercel, proyecto vitamate-api, cambia STRIPE_SECRET_KEY por la que empieza con sk_live.'],
  ['webhook', 'Aviso de pagos', 'En Stripe crea un webhook hacia api.vitamate.mx/v1/billing/webhook y guarda su secreto en STRIPE_WEBHOOK_SECRET.'],
  ['plans', 'Precios de la suscripción', 'Crea los precios mensual y anual en modo real y guárdalos en STRIPE_PRICE_MONTHLY y STRIPE_PRICE_ANNUAL.'],
];
function Ready({ onClose }: { onClose(): void }) {
  const { data, error, refresh } = useRemote<ShopReadiness>('shop-ready', () => moderationApi.payments());
  return <SheetFrame title="Cobros con tarjeta" onClose={onClose}>{!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : <>
    <p>{data.key ? 'Las tiendas ya pueden conectar su banco y cobrar.' : 'Mientras falte la clave real, la tienda funciona con pago acordado.'}</p>
    <ol className="ready-list">{STEPS.map(([key, title, how]) => <li key={key} className={data[key] ? 'is-done' : ''}><IonIcon icon={data[key] ? checkmarkCircle : data[key] === null ? helpCircleOutline : ellipseOutline} /><div><strong>{title}</strong>{!data[key] && <small>{how}</small>}</div></li>)}</ol>
    <p className="social-note">Las claves se escriben sólo en Stripe y Vercel, nunca en VITAMATE.</p>
    <button type="button" className="pill-button is-wide" onClick={() => void refresh()}>Volver a revisar</button></>}</SheetFrame>;
}
