import { useEffect, useMemo, useRef, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { alertCircleOutline, cardOutline, cartOutline, chatbubblesOutline, checkmarkCircle, closeCircle, cubeOutline, imagesOutline, locationOutline, receiptOutline, storefrontOutline, trashOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { orderNumber, SHOP_CARRIERS, t, trackingUrl, timeAgo, uiLocale, type ShopAccount, type ShopAddress, type ShopDelivery, type ShopOrder, type ShopOrderDetail, type ShopPay, type ShopStore } from '@vitamate/domain';
import { openPayment, orderPaid, shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { openLink } from '../services/openLink';
import { PhotoFlow } from '../media/PhotoFlow';
import { networkApi } from '../services/network';
import { stableUrl, useRemote, waiting } from '../social/data';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText, Sheet } from '../social/Sheets';
import { Avatar, Segments, SheetFrame, useSubmit } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { AddressFields, AddressPicker, addressProblem } from './Address';
import { addToCart, clearSeller, refreshLine, EMPTY_ADDRESS, savedAddress, setCount, useCart, type CartLine } from './cart';
import { money, ProductPhoto, shippingText, STATE_NAMES, StarPicker, Stepper, Submit } from './parts';
import './shop.css';

/** Un pedido lleva un solo envío: el más caro de sus productos. Igual que en la base. */
export const shippingOf = (lines: CartLine[], delivery: ShopDelivery): number => delivery === 'pickup' ? 0 : Math.max(0, ...lines.map(({ shipping }) => shipping ?? 0));

export function CartPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const user = social.userId ?? '';
  const [say, toast] = useToast();
  const lines = useCart(user);
  const [buying, setBuying] = useState<string | null>(null);
  const groups = useMemo(() => [...new Set(lines.map(({ seller }) => seller))].map((seller) => ({ seller, name: lines.find((line) => line.seller === seller)!.storeName, lines: lines.filter((line) => line.seller === seller) })), [lines]);
  // Al abrir se confirma precio y existencia: el pedido se hace con lo que de verdad cuesta hoy.
  useIonViewDidEnter(() => {
    for (const id of new Set(lines.map(({ product }) => product))) void shopApi.product(id).then((product) => refreshLine(id, (line) => {
      const option = product.options.find((item) => item.id === line.option);
      if (!option?.stock) { say(t`${line.title} se agotó y lo quitamos.`); return null; }
      if (product.price !== line.price) say(t`Cambió el precio de ${line.title}.`);
      return { ...line, title: product.title, photo: product.photo, price: product.price, shipping: product.shipping, pickup: product.pickup, optionName: option.name, storeName: product.store.name, count: Math.min(line.count, option.stock) };
    }), (reason: unknown) => { if ((reason as { code?: string }).code === 'PRODUCT_NOT_FOUND') refreshLine(id, () => null); });
  });
  const group = groups.find(({ seller }) => seller === buying);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page shop-page"><NavBar title="Carrito" back="/social/tienda" />
    {!lines.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={cartOutline} /></span><h2>Tu carrito está vacío</h2><p>Lo que agregues se queda aquí hasta que lo compres.</p><button type="button" className="pill-button is-primary" onClick={() => router.push('/social/tienda', 'back', 'pop')}>Ver productos</button></section>
      : groups.map((item) => <section className="cart-group" key={item.seller}><header><button type="button" onClick={() => router.push(`/social/tienda/t/${item.seller}`)}><IonIcon icon={storefrontOutline} /><strong translate="no">{item.name}</strong></button></header>
        {item.lines.map((line) => <article className="cart-line" key={line.product + line.option}><button type="button" onClick={() => router.push(`/social/tienda/p/${line.product}`)}><ProductPhoto url={line.photo} title={line.title} /></button><div><strong translate="no">{line.title}</strong>{line.optionName && <small translate="no">{line.optionName}</small>}<b>{money(line.price)}</b><small>{shippingText(line.shipping)}</small></div>
          <div className="cart-line-end"><button type="button" className="icon-button" aria-label={t`Quitar ${line.title}`} onClick={() => setCount(line.product, line.option, 0)}><IonIcon icon={trashOutline} /></button><Stepper value={line.count} max={50} onChange={(count) => setCount(line.product, line.option, count)} /></div></article>)}
        <footer><span><small>Productos</small><strong>{money(item.lines.reduce((sum, line) => sum + line.price * line.count, 0))}</strong></span><button type="button" className="pill-button is-primary" onClick={() => setBuying(item.seller)}>Continuar</button></footer></section>)}
    {groups.length > 1 && <p className="social-note">Cada tienda se paga por separado.</p>}</main></IonContent>
    <Sheet open={Boolean(group)} onClose={() => setBuying(null)}>{group && <Checkout user={user} seller={group.seller} name={group.name} lines={group.lines} onClose={() => setBuying(null)} onMade={(id) => { setBuying(null); router.push(`/social/tienda/pedidos/${id}`, 'forward', 'replace'); }} />}</Sheet>{toast}</IonPage>;
}

function Checkout({ user, seller, name, lines, onClose, onMade }: { user: string; seller: string; name: string; lines: CartLine[]; onClose(): void; onMade(id: string): void }) {
  const { data: store, error: storeError, refresh } = useRemote<ShopStore>(`store:${user}:${seller}`, () => shopApi.store(seller));
  const canShip = lines.every(({ shipping }) => shipping !== null);
  const canPickup = lines.every(({ pickup }) => pickup);
  const [delivery, setDelivery] = useState<ShopDelivery>(canShip ? 'shipping' : 'pickup');
  const [pay, setPay] = useState<ShopPay | null>(null);
  const { data: account, error: accountError, refresh: again, update } = useRemote<ShopAccount>(`shop-account:${user}`, () => shopApi.account());
  const [chosen, setChosen] = useState<string | null>(null);
  // La que antes sólo vivía en este teléfono sirve para no volver a escribirla.
  const [typed, setTyped] = useState(() => savedAddress(user));
  const [adding, setAdding] = useState(false);
  const saved = account?.addresses ?? [];
  const pick = saved.find(({ id: key }) => key === chosen) ?? saved[0];
  const typing = adding || !saved.length;
  const [note, setNote] = useState('');
  const { busy, error, submit } = useSubmit();
  // El mismo número en un reintento: dos toques no hacen dos pedidos.
  const id = useRef(crypto.randomUUID());
  const way = pay ?? (store?.card ? 'card' : 'direct');
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.count, 0);
  const shipping = shippingOf(lines, delivery);
  const send = () => submit(async () => {
    let address: ShopAddress | null = null;
    if (delivery === 'shipping' && typing) {
      const problem = addressProblem(typed);
      if (problem) throw new Error(problem);
      address = typed;
      // Guardarla para la próxima no debe frenar la compra.
      const key = crypto.randomUUID();
      if (saved.length < 10) await shopApi.saveAddress({ ...typed, id: key, label: saved.length ? '' : 'Casa', main: !saved.length }).then((addresses) => { update((now) => ({ ...now, addresses })); setChosen(key); setAdding(false); }, () => undefined);
    } else if (delivery === 'shipping' && pick) { const { id: _id, label: _label, main: _main, ...rest } = pick; address = rest; }
    const { url } = await shopApi.order({ id: id.current, seller, pay: way, delivery, note: note.trim(), address, items: lines.map(({ product, option, count, price }) => ({ product, option, count, price })) });
    workoutHaptics.done();
    // El pedido ya existe: el carrito se vacía antes de salir a pagar. Si no paga, sigue desde el pedido.
    clearSeller(seller);
    if (url) await openPayment(url, orderPaid(id.current)).catch(() => undefined);
    onMade(id.current);
  });
  return <SheetFrame title="Tu pedido" onClose={onClose}>{!store ? storeError ? <LoadError text={storeError} onRetry={() => void refresh()} /> : <Skeleton rows={3} /> : <form className="shop-form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
    {!canShip && !canPickup && <p className="form-error" role="alert">Unos productos sólo se envían y otros sólo se recogen. Haz un pedido por cada tipo.</p>}
    {canShip && canPickup && <Segments<ShopDelivery> label="Entrega" value={delivery} onChange={setDelivery} options={[{ value: 'shipping', label: 'Envío' }, { value: 'pickup', label: 'Recoger' }]} />}
    {delivery === 'shipping' ? <><h3>¿A dónde lo mandamos?</h3>{!account && !accountError ? <Skeleton rows={1} /> : typing ? <><AddressFields value={typed} onChange={setTyped} />{saved.length > 0 && <button type="button" className="text-button" onClick={() => setAdding(false)}>Usar una guardada</button>}</> : <AddressPicker list={saved} value={pick?.id ?? null} onPick={(item) => setChosen(item.id)} onAdd={() => { setTyped(EMPTY_ADDRESS); setAdding(true); }} />}{accountError && <button type="button" className="text-button" onClick={() => void again()}>Ver mis direcciones guardadas</button>}</>
      : <p className="shop-tip"><IonIcon icon={locationOutline} /><span>Acuerda el lugar y la hora por el chat del pedido. Elige un lugar público.</span></p>}
    <h3>¿Cómo quieres pagar?</h3><div className="pay-ways" role="radiogroup" aria-label="Forma de pago">
      <button type="button" role="radio" aria-checked={way === 'card'} disabled={!store.card} onClick={() => setPay('card')}><IonIcon icon={cardOutline} /><span><strong>Tarjeta o Apple Pay</strong><small>{store.card ? 'Guardamos tu pago y la tienda lo recibe cuando confirmas que te llegó.' : 'Esta tienda todavía no recibe pagos con tarjeta.'}</small></span></button>
      <button type="button" role="radio" aria-checked={way === 'direct'} onClick={() => setPay('direct')}><IonIcon icon={chatbubblesOutline} /><span><strong>Acordar con la tienda</strong><small>Pagas directamente, por ejemplo al recibir. VITAMATE no protege este pago.</small></span></button></div>
    <label className="field"><span>Nota para la tienda (opcional)</span><textarea rows={2} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} /></label>
    <dl className="shop-totals"><div><dt>Productos</dt><dd>{money(subtotal)}</dd></div><div><dt>Envío</dt><dd>{shipping ? money(shipping) : 'Gratis'}</dd></div><div><dt>Total</dt><dd>{money(subtotal + shipping)}</dd></div></dl>
    {error && <p className="form-error" role="alert">{error}</p>}
    <Submit busy={busy} disabled={!canShip && !canPickup}>{way === 'card' ? t`Pagar ${money(subtotal + shipping)}` : 'Enviar pedido'}</Submit><p className="social-note">Compras a <span translate="no">{name}</span>, no a VITAMATE.</p></form>}</SheetFrame>;
}

export function OrdersPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [selling, setSelling] = useState(() => new URLSearchParams(window.location.search).get('ventas') === '1');
  const { data, error, refresh } = useRemote<ShopOrder[]>(`shop-orders:${social.userId}:${selling}`, () => social.userId ? shopApi.orders(selling) : waiting());
  useIonViewDidEnter(() => { void refresh(); });
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page shop-page"><NavBar title="Pedidos" back="/social/tienda" /><Segments<'buy' | 'sell'> label="Pedidos" value={selling ? 'sell' : 'buy'} onChange={(value) => setSelling(value === 'sell')} options={[{ value: 'buy', label: 'Compras' }, { value: 'sell', label: 'Ventas' }]} />
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : !data.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={receiptOutline} /></span><h2>{selling ? 'Todavía no tienes ventas' : 'Todavía no compras nada'}</h2><p>{selling ? 'Aquí verás cada pedido y lo que sigue.' : 'Aquí podrás seguir tus pedidos.'}</p></section>
        : <div className="order-list">{data.map((order) => <button type="button" key={order.id} onClick={() => router.push(`/social/tienda/pedidos/${order.id}`)}><ProductPhoto url={order.items[0]?.photo ?? null} title="" /><span><strong translate="no">{order.items[0]?.title}</strong><small>{order.items.length > 1 && <><span>{t`y ${order.items.length - 1} más`}</span> · </>}<span translate="no">{selling ? order.person?.name ?? '' : order.storeName}</span></small><i className={`order-state is-${order.state}`}>{STATE_NAMES[order.state]}</i></span><b>{money(order.total)}</b></button>)}</div>}</main></IonContent></IonPage>;
}

const NEXT: Record<string, [string, string]> = {
  unpaid: ['Falta tu pago', 'Apartamos tus productos por una hora.'], requested: ['Esperando a la tienda', 'Te avisamos cuando acepte tu pedido.'], accepted: ['La tienda aceptó tu pedido', 'Acuerden el pago y la entrega por el chat de abajo.'], paid: ['Tu pago entró', 'La tienda está preparando tu pedido.'],
  shipped: ['Tu pedido va en camino', 'Cuando lo recibas y esté bien, confírmalo.'], delivered: ['Pedido entregado', 'Gracias por comprar en VITASHOP.'], cancelled: ['Pedido cancelado', 'No se hizo ningún cobro.'], refunded: ['Dinero devuelto', 'Tu banco puede tardar de 5 a 10 días en mostrarlo.'], problem: ['Hay un problema por resolver', 'Tu dinero sigue retenido. Hablen por el chat de abajo.'],
};
const NEXT_SELL: Record<string, [string, string]> = {
  unpaid: ['Falta el pago', 'Todavía no envíes nada.'], requested: ['Tienes un pedido nuevo', 'Acéptalo si puedes entregarlo.'], accepted: ['Prepara el pedido', 'Acuerden el pago y la entrega por el chat de abajo.'], paid: ['Pagado: prepara el envío', 'Recibes tu dinero cuando confirmen la entrega, o 10 días después de enviarlo.'],
  shipped: ['Enviado', 'Esperamos a que confirmen la entrega.'], delivered: ['Venta terminada', 'El pedido se entregó.'], cancelled: ['Pedido cancelado', 'Los productos volvieron a tu inventario.'], refunded: ['Dinero devuelto', 'Le devolvimos el pago completo a quien compró.'], problem: ['Reportaron un problema', 'Resuélvanlo por el chat de abajo o devuelve el dinero.'],
};
type Ask = 'cancel' | 'refund' | 'receive' | 'accept' | null;

export function OrderPage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const [say, toast] = useToast();
  const { data: order, error, refresh } = useRemote<ShopOrderDetail>(`shop-order:${social.userId}:${id}`, () => social.userId ? shopApi.orderDetail(id) : waiting());
  const [ask, setAsk] = useState<Ask>(null);
  const [sheet, setSheet] = useState<'ship' | 'problem' | null>(null);
  const [rating, setRating] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useIonViewDidEnter(() => { setVisible(true); void refresh(); });
  useEffect(() => { if (!visible) return undefined; const timer = window.setInterval(() => { if (!document.hidden && window.location.pathname.endsWith(id)) void refresh(); }, 15_000); return () => window.clearInterval(timer); }, [visible, id, refresh]);
  const act = async (action: () => Promise<unknown>) => { if (busy) return; setBusy(true); try { await action(); workoutHaptics.done(); } catch (reason) { say(errorText(reason)); } finally { setBusy(false); await refresh(); } };
  if (!order) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page shop-page"><NavBar title="Pedido" back="/social/tienda/pedidos" />{error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} />}</main></IonContent></IonPage>;
  const { selling, state, pay } = order;
  const card = pay === 'card';
  const [title, hint] = (selling ? NEXT_SELL : NEXT)[state];
  const direct = state === 'problem' && !card ? 'Hablen por el chat de abajo para resolverlo.' : hint;
  const steps = card ? ['paid', 'shipped', 'delivered'] : ['requested', 'accepted', 'shipped', 'delivered'];
  const at = steps.indexOf(state === 'problem' ? 'shipped' : state);
  const open = !['delivered', 'cancelled', 'refunded'].includes(state);
  const track = order.tracking && trackingUrl(order.tracking.carrier, order.tracking.number);
  /** Con el precio y la existencia de hoy; lo que ya no se vende se queda fuera. */
  const again = async () => {
    let added = 0;
    for (const item of order.items) {
      const product = await shopApi.product(item.product).catch(() => null);
      const option = product?.options.find((one) => one.id === item.option);
      if (product && !product.paused && option?.stock && addToCart(social.userId ?? '', product, option, Math.min(item.count, option.stock))) added += 1;
    }
    if (!added) throw new Error('Estos productos ya no están a la venta.');
    router.push('/social/tienda/carrito');
  };
  const send = () => { const body = text.trim(); if (!body) return; void act(async () => { await shopApi.say(id, crypto.randomUUID(), body); setText(''); window.setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 300); }); };
  const ASK: Record<Exclude<Ask, null>, [string, string, string]> = {
    cancel: ['¿Cancelar el pedido?', 'Los productos vuelven a la tienda.', 'Cancelar pedido'], refund: [selling ? '¿Devolver el dinero?' : '¿Pedir la devolución?', t`Se devuelven ${money(order.total)} a la tarjeta con la que se pagó. No se puede deshacer.`, selling ? 'Devolver' : 'Pedir devolución'],
    receive: ['¿Ya lo recibiste?', card ? 'La tienda recibirá su dinero y ya no podrás pedir la devolución aquí.' : 'El pedido quedará terminado.', 'Sí, lo recibí'], accept: ['¿Aceptar el pedido?', 'Te comprometes a entregarlo.', 'Aceptar'] };
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page shop-page order-page"><NavBar title={orderNumber(order)} back="/social/tienda/pedidos" />
      {order.test && <p className="shop-tip is-warning"><IonIcon icon={alertCircleOutline} /><span>Pedido de prueba: no se cobró dinero de verdad.</span></p>}
      <section className="order-now"><IonIcon icon={state === 'delivered' ? checkmarkCircle : state === 'problem' ? alertCircleOutline : cubeOutline} /><div><h2>{title}</h2><p>{direct}</p></div>
        {at >= 0 && <ol aria-hidden="true">{steps.map((step, index) => <li key={step} className={index <= at ? 'is-done' : ''} />)}</ol>}
        {order.tracking && <div className="order-track"><p><span>Guía</span> <strong translate="no">{`${order.tracking.carrier} ${order.tracking.number}`}</strong></p><p className="order-links"><button type="button" className="text-button" onClick={() => void navigator.clipboard.writeText(order.tracking!.number).then(() => say('Copiado.'), () => say('No pudimos copiarlo.'))}>Copiar guía</button>{track && <button type="button" className="text-button" onClick={() => openLink(track)}>Rastrear</button>}</p></div>}
        {state === 'problem' && order.reason && order.reason !== 'refund' && <p className="order-track" translate="no">{order.reason}</p>}
        {state === 'problem' && Boolean(order.photos?.length) && <div className="order-track problem-photos">{order.photos!.map((url, index) => <button type="button" key={url} onClick={() => openLink(url)}><img src={stableUrl(url)} alt={t`Foto ${index + 1}`} /></button>)}</div>}
        {state === 'problem' && card && order.reason !== 'refund' && <p className="order-track social-note">Si no llegan a un acuerdo, el equipo de VITAMATE lee este chat y decide a quién le toca el dinero.</p>}
        <div className="order-actions">{busy ? <IonSpinner /> : <>
          {state === 'unpaid' && !selling && <button type="button" className="pill-button is-primary" onClick={() => void act(async () => openPayment(await shopApi.payOrder(id), orderPaid(id)))}>Pagar ahora</button>}
          {selling && state === 'requested' && <button type="button" className="pill-button is-primary" onClick={() => setAsk('accept')}>Aceptar</button>}
          {selling && (state === 'accepted' || state === 'paid') && <button type="button" className="pill-button is-primary" onClick={() => order.delivery === 'pickup' ? void act(() => shopApi.step(id, 'ship')) : setSheet('ship')}>{order.delivery === 'pickup' ? 'Está listo para recoger' : 'Ya lo envié'}</button>}
          {!selling && (state === 'shipped' || (state === 'problem' && order.reason !== 'refund')) && <button type="button" className="pill-button is-primary" onClick={() => setAsk('receive')}>{state === 'problem' ? 'Ya se resolvió' : 'Ya lo recibí'}</button>}
          {!selling && state === 'shipped' && <button type="button" className="pill-button" onClick={() => setSheet('problem')}>Tengo un problema</button>}
          {((state === 'requested' || state === 'accepted') || (state === 'unpaid' && !selling)) && <button type="button" className="pill-button" onClick={() => setAsk('cancel')}>Cancelar</button>}
          {card && ((!selling && state === 'paid') || (selling && ['paid', 'shipped', 'problem'].includes(state)) || (state === 'problem' && order.reason === 'refund')) && <button type="button" className="pill-button" onClick={() => setAsk('refund')}>{selling ? 'Devolver el dinero' : 'Cancelar y recuperar mi dinero'}</button>}
          {!selling && ['delivered', 'cancelled', 'refunded'].includes(state) && <button type="button" className="pill-button" onClick={() => void act(again)}>Comprar de nuevo</button>}</>}</div></section>
      <section className="order-items">{order.items.map((item) => <div key={item.product + item.option}><button type="button" onClick={() => router.push(`/social/tienda/p/${item.product}`)}><ProductPhoto url={item.photo} title={item.title} /><span><strong translate="no">{item.title}</strong><small>{item.optionName && <><span translate="no">{item.optionName}</span> · </>}{`${item.count} × ${money(item.price)}`}</small></span></button>
        {!selling && !order.test && state === 'delivered' && !order.reviewed.includes(item.product) && <button type="button" className="text-button" onClick={() => setRating(item.product)}>Calificar</button>}</div>)}
        <dl className="shop-totals"><div><dt>Envío</dt><dd>{order.shipping ? money(order.shipping) : order.delivery === 'pickup' ? 'Se recoge' : 'Gratis'}</dd></div><div><dt>Total</dt><dd>{money(order.total)}</dd></div>{selling && card && <><div><dt>Comisión de VITAMATE</dt><dd>{`-${money(order.fee ?? 0)}`}</dd></div><div><dt>Recibes</dt><dd>{money(order.total - (order.fee ?? 0))}</dd></div></>}</dl>
        {selling && card && state === 'delivered' && <p className="social-note">{order.sent ? 'Ya mandamos el dinero a tu cuenta.' : 'Tu dinero sale hacia tu cuenta en unos momentos.'}</p>}</section>
      {order.address && <section className="order-box"><h2>Entregar en</h2><p translate="no">{order.address.name}<br />{order.address.line}{order.address.area && `, ${order.address.area}`}<br />{`${order.address.zip} ${order.address.city}, ${order.address.state}`}<br />{order.address.phone}{order.address.hint && <><br />{order.address.hint}</>}</p></section>}
      {order.note && <section className="order-box"><h2>Nota</h2><p translate="no">{order.note}</p></section>}
      {order.person && <section className="order-box order-talk"><h2>Chat del pedido</h2><header><Avatar person={order.person} size={36} /><span><strong translate="no">{selling ? order.person.name : order.storeName}</strong><small translate="no">{`@${order.person.username}`}</small></span></header>
        {!order.messages.length && <p className="social-note">Aquí pueden ponerse de acuerdo. No compartas claves ni números de tarjeta.</p>}
        {order.messages.map((message) => <div key={message.id} className={`order-message${message.mine ? ' is-mine' : ''}`}><p translate="no">{message.body}</p><small>{timeAgo(message.createdAt, uiLocale() === 'en-US')}</small></div>)}<div ref={end} />
        <form className="shop-ask" onSubmit={(event) => { event.preventDefault(); send(); }}><input value={text} maxLength={1000} placeholder="Escribe un mensaje" aria-label="Mensaje" onChange={(event) => setText(event.target.value)} /><button type="submit" className="pill-button is-primary" disabled={busy || !text.trim()}>Enviar</button></form></section>}
      {open && !selling && !card && <p className="shop-legal">Este pago se acuerda con la tienda. VITAMATE no lo recibe ni puede devolverlo.</p>}
    </main></IonContent>
    <IonAlert isOpen={Boolean(ask)} onDidDismiss={() => setAsk(null)} header={ask ? ASK[ask][0] : ''} message={ask ? ASK[ask][1] : ''} buttons={ask ? [{ text: 'Regresar', role: 'cancel' }, { text: ASK[ask][2], role: ask === 'cancel' || ask === 'refund' ? 'destructive' : undefined, handler: () => { const step = ask; void act(() => shopApi.step(id, step)); } }] : []} />
    <Sheet open={sheet === 'ship'} onClose={() => setSheet(null)}><ShipSheet onClose={() => setSheet(null)} onSend={async (tracking) => { await shopApi.step(id, 'ship', { tracking }); setSheet(null); await refresh(); }} /></Sheet>
    <Sheet open={sheet === 'problem'} onClose={() => setSheet(null)}><ProblemSheet card={card} onClose={() => setSheet(null)} onSend={async (reason, photos) => { await shopApi.step(id, 'problem', { reason, photos }); setSheet(null); await refresh(); }} /></Sheet>
    <Sheet open={Boolean(rating)} onClose={() => setRating(null)}>{rating && <RateSheet title={order.items.find((item) => item.product === rating)?.title ?? ''} onClose={() => setRating(null)} onSend={async (stars, body) => { await shopApi.review(id, rating, stars, body); setRating(null); say('Gracias por tu opinión.'); await refresh(); }} />}</Sheet>{toast}</IonPage>;
}

function ShipSheet({ onClose, onSend }: { onClose(): void; onSend(tracking: { carrier: string; number: string } | null): Promise<void> }) {
  const [carrier, setCarrier] = useState('');
  const [number, setNumber] = useState('');
  const { busy, error, submit } = useSubmit();
  const whole = Boolean(carrier.trim()) === Boolean(number.trim());
  return <SheetFrame title="Envío" onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void submit(() => onSend(carrier.trim() && number.trim() ? { carrier: carrier.trim(), number: number.trim() } : null)); }}><p>La guía ayuda si hay un problema con la entrega.</p>
    <div className="meet-chips">{SHOP_CARRIERS.map((name) => <button type="button" key={name} translate="no" aria-pressed={carrier === name} onClick={() => setCarrier(name)}>{name}</button>)}</div>
    <label className="field"><span>Paquetería</span><input value={carrier} maxLength={40} onChange={(event) => setCarrier(event.target.value)} /></label><label className="field"><span>Número de guía</span><input value={number} maxLength={60} autoCapitalize="characters" autoCorrect="off" onChange={(event) => setNumber(event.target.value)} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={!whole}>{carrier.trim() || number.trim() ? 'Marcar como enviado' : 'Enviar sin guía'}</Submit></form></SheetFrame>;
}
function ProblemSheet({ card, onClose, onSend }: { card: boolean; onClose(): void; onSend(reason: string, photos: string[]): Promise<void> }) {
  const [reason, setReason] = useState('');
  const [shots, setShots] = useState<Array<{ url: string; path?: string }>>([]);
  const [picking, setPicking] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const send = () => submit(async () => {
    const photos: string[] = [];
    for (const shot of shots) { shot.path ??= await networkApi.uploadPhoto(shot.url); photos.push(shot.path); }
    await onSend(reason.trim(), photos);
  });
  return <SheetFrame title="¿Qué pasó?" onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void send(); }}><p>{card ? 'La tienda no recibirá tu dinero mientras no se resuelva. Si no te contesta en 7 días, te lo devolvemos.' : 'La tienda recibirá tu mensaje para resolverlo.'}</p>
    <label className="field"><span>Cuéntale a la tienda</span><textarea rows={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    <h3>Fotos (opcional)</h3><div className="product-shots">{shots.map((shot, index) => <figure key={shot.url}><img src={shot.url} alt={t`Foto ${index + 1}`} /><button type="button" aria-label={t`Quitar foto ${index + 1}`} onClick={() => setShots((now) => now.filter((item) => item !== shot))}><IonIcon icon={closeCircle} /></button></figure>)}{shots.length < 4 && <button type="button" onClick={() => setPicking(true)}><IonIcon icon={imagesOutline} /><span>Agregar fotos</span></button>}</div>{error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={reason.trim().length < 4}>Reportar problema</Submit></form>
    <PhotoFlow open={picking} onClose={() => setPicking(false)} mode="free" limit={4 - shots.length} onError={setError} onDone={({ photos }) => { setError(''); setShots((now) => [...now, ...photos.map((url) => ({ url }))].slice(0, 4)); }} /></SheetFrame>;
}
function RateSheet({ title, onClose, onSend }: { title: string; onClose(): void; onSend(stars: number, body: string): Promise<void> }) {
  const [stars, setStars] = useState(0);
  const [body, setBody] = useState('');
  const { busy, error, submit } = useSubmit();
  return <SheetFrame title="Tu opinión" onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void submit(() => onSend(stars, body.trim())); }}><p translate="no">{title}</p><StarPicker value={stars} onChange={setStars} />
    <label className="field"><span>¿Qué te pareció? (opcional)</span><textarea rows={3} maxLength={500} value={body} onChange={(event) => setBody(event.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={!stars}>Publicar opinión</Submit></form></SheetFrame>;
}
