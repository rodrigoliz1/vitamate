import { useState } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { addOutline, bookmarkOutline, cardOutline, cartOutline, chevronForward, ellipsisHorizontal, idCardOutline, locationOutline, receiptOutline, storefrontOutline } from 'ionicons/icons';
import { t, type SavedAddress, type SavedCard, type ShopAccount, type ShopCard, type SocialPerson } from '@vitamate/domain';
import { openPayment, shopApi } from '../services/shop';
import { useRemote, waiting } from '../social/data';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText, Sheet } from '../social/Sheets';
import { Avatar, Verified } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { AddressForm, AddressText } from './Address';
import { useCart } from './cart';
import { ProductCard, ShopSkeleton, StoreFace } from './parts';
import './shop.css';

const BRANDS: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', carnet: 'Carnet' };

/** La cuenta de compra: pedidos, direcciones, tarjetas y, al final, la puerta para vender. */
export function ShopAccountPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const user = social.userId ?? '';
  const [say, toast] = useToast();
  const { data, error, refresh, update } = useRemote<ShopAccount>(`shop-account:${user}`, () => user ? shopApi.account() : waiting());
  const cards = useRemote<SavedCard[]>(`shop-cards:${user}`, () => user ? shopApi.paymentMethods() : waiting());
  const [editing, setEditing] = useState<SavedAddress | 'new' | null>(null);
  const [address, setAddress] = useState<SavedAddress | null>(null);
  const [card, setCard] = useState<SavedCard | null>(null);
  const [linking, setLinking] = useState(false);
  const cart = useCart(user).reduce((sum, line) => sum + line.count, 0);
  const again = () => Promise.all([refresh(), cards.refresh()]);
  useIonViewDidEnter(() => { void again(); });
  const me = social.overview?.me as SocialPerson | undefined;
  const addCard = async () => { if (linking) return; setLinking(true); try { await openPayment(await shopApi.addCard()); await cards.refresh(); } catch (reason) { say(errorText(reason)); } finally { setLinking(false); } };
  const act = (work: () => Promise<void>) => void work().catch((reason: unknown) => say(errorText(reason)));
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={(event) => void again().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page shop-page shop-account"><NavBar title="Mi cuenta" back="/social/tienda" />
      {me && <header className="account-head"><Avatar person={me} size={64} /><div><h1 translate="no">{me.name}<Verified person={me} /></h1><small translate="no">{`@${me.username}`}</small></div></header>}
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : <>
        <nav className="account-tiles" aria-label="Accesos"><button type="button" onClick={() => router.push('/social/tienda/pedidos')}><IonIcon icon={receiptOutline} /><strong>Compras</strong><small>{data.orders ? data.orders === 1 ? '1 en camino' : t`${data.orders} en camino` : 'Ver historial'}</small></button>
          <button type="button" onClick={() => router.push('/social/tienda/guardados')}><IonIcon icon={bookmarkOutline} /><strong>Favoritos</strong><small>{data.saved ? data.saved === 1 ? '1 producto' : t`${data.saved} productos` : 'Todavía ninguno'}</small></button>
          <button type="button" onClick={() => router.push('/social/tienda/carrito')}><IonIcon icon={cartOutline} /><strong>Carrito</strong><small>{cart ? cart === 1 ? '1 producto' : t`${cart} productos` : 'Vacío'}</small></button></nav>
        <section className="account-block"><header><h2>Direcciones de envío</h2>{data.addresses.length > 0 && data.addresses.length < 10 && <button type="button" aria-label="Agregar dirección" onClick={() => setEditing('new')}><IonIcon icon={addOutline} /></button>}</header>
          {data.addresses.map((item) => <button type="button" className="account-row" key={item.id} onClick={() => setAddress(item)}><IonIcon icon={locationOutline} /><span><strong>{item.label || 'Dirección'}{item.main && <i>Principal</i>}</strong><small><AddressText address={item} /></small></span><IonIcon icon={ellipsisHorizontal} /></button>)}
          {!data.addresses.length && <button type="button" className="account-row" onClick={() => setEditing('new')}><IonIcon icon={locationOutline} /><span><strong>Agregar dirección</strong><small>Para no escribirla en cada compra.</small></span><IonIcon icon={addOutline} /></button>}</section>
        <section className="account-block"><header><h2>Métodos de pago</h2>{data.payments !== 'off' && Boolean(cards.data?.length) && <button type="button" aria-label="Agregar tarjeta" disabled={linking} onClick={() => void addCard()}>{linking ? <IonSpinner /> : <IonIcon icon={addOutline} />}</button>}</header>
          {data.payments === 'off' ? <div className="account-row"><IonIcon icon={cardOutline} /><span><strong>Tarjetas: muy pronto</strong><small>Por ahora acuerdas el pago con cada tienda.</small></span></div> : !cards.data ? cards.error ? <LoadError text={cards.error} onRetry={() => void cards.refresh()} /> : <Skeleton rows={1} />
            : <>{cards.data.map((item) => <button type="button" className="account-row" key={item.id} onClick={() => setCard(item)}><span className={`card-face is-${item.brand}`} translate="no">{BRANDS[item.brand] ?? item.brand}</span><span><strong translate="no">{`•••• ${item.last4}`}</strong><small>{t`Vence ${String(item.month).padStart(2, '0')}/${String(item.year).slice(-2)}`}</small></span><IonIcon icon={ellipsisHorizontal} /></button>)}
              {!cards.data.length && <button type="button" className="account-row" disabled={linking} onClick={() => void addCard()}><IonIcon icon={cardOutline} /><span><strong>Agregar tarjeta</strong><small>El número se guarda en Stripe. VITAMATE nunca lo ve.</small></span>{linking ? <IonSpinner /> : <IonIcon icon={addOutline} />}</button>}</>}</section>
        {data.store ? <button type="button" className="account-sell is-open" onClick={() => router.push('/social/tienda/vender')}><StoreFace store={data.store} size={52} /><span><strong translate="no">{data.store.name}</strong><small>{!data.registered ? 'Completa tu registro de vendedor' : data.todo ? data.todo === 1 ? '1 pedido espera tu respuesta' : t`${data.todo} pedidos esperan tu respuesta` : 'Administrar mi tienda'}</small></span><IonIcon icon={chevronForward} /></button>
          : <button type="button" className="account-sell" onClick={() => router.push('/social/tienda/vender')}><IonIcon icon={storefrontOutline} /><span><strong>Vender en VITASHOP</strong><small>Regístrate, abre tu tienda y muestra tus productos en reels y en vivo.</small></span><IonIcon icon={chevronForward} /></button>}
        {data.store && data.registered && <button type="button" className="account-row is-alone" onClick={() => router.push('/social/tienda/vender?registro=1')}><IonIcon icon={idCardOutline} /><span><strong>Datos de vendedor</strong><small>Sólo los ves tú.</small></span><IonIcon icon={chevronForward} /></button>}</>}
    </main></IonContent>
    <Sheet open={Boolean(editing)} onClose={() => setEditing(null)}>{editing && <AddressForm current={editing === 'new' ? null : editing} first={!data?.addresses.length || (data.addresses.length === 1 && editing !== 'new')} onClose={() => setEditing(null)} onSaved={(addresses) => { setEditing(null); update((now) => ({ ...now, addresses })); say('Guardamos tu dirección.'); }} />}</Sheet>
    <IonActionSheet isOpen={Boolean(address)} header={address?.line} onDidDismiss={() => setAddress(null)} buttons={[{ text: 'Editar', handler: () => { const item = address; window.setTimeout(() => setEditing(item), 250); } }, ...(address && !address.main ? [{ text: 'Usar como principal', handler: () => { const item = address; act(async () => { const addresses = await shopApi.saveAddress({ ...item, main: true }); update((now) => ({ ...now, addresses })); }); } }] : []), { text: 'Quitar dirección', role: 'destructive', handler: () => { const item = address; if (item) act(async () => { const addresses = await shopApi.removeAddress(item.id); update((now) => ({ ...now, addresses })); say('Quitamos la dirección.'); }); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={Boolean(card)} header={card ? `${BRANDS[card.brand] ?? card.brand} •••• ${card.last4}` : ''} onDidDismiss={() => setCard(null)} buttons={[{ text: 'Quitar tarjeta', role: 'destructive', handler: () => { const item = card; if (item) act(async () => { await shopApi.removeCard(item.id); await cards.refresh(); say('Quitamos la tarjeta.'); }); } }, { text: 'Cancelar', role: 'cancel' }]} />{toast}</IonPage>;
}

export function SavedProductsPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const user = social.userId ?? '';
  const [say, toast] = useToast();
  const { data, error, refresh } = useRemote<ShopCard[]>(`shop-saved:${user}`, () => user ? shopApi.find({ saved: true }) : waiting());
  useIonViewDidEnter(() => { void refresh(); });
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page shop-page"><NavBar title="Favoritos" back="/social/tienda/cuenta" />
    {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <ShopSkeleton /> : data.length ? <div className="shop-grid">{data.map((product) => <ProductCard key={product.id} product={product} onOpen={() => router.push(`/social/tienda/p/${product.id}`)} onMessage={say} />)}</div>
      : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={bookmarkOutline} /></span><h2>Aún no guardas productos</h2><p>Toca el separador de un producto para encontrarlo aquí.</p><button type="button" className="pill-button is-primary" onClick={() => router.push('/social/tienda', 'back', 'pop')}>Ver la tienda</button></section>}</main></IonContent>{toast}</IonPage>;
}
