import Stripe from 'stripe';
import type { SavedCard, ShopPayments, ShopReadiness } from '@vitamate/domain';
import { config } from '../config.js';
import { customerIdForUser } from '../repositories/billingRepository.js';
import { callSocial } from '../repositories/socialRepository.js';
import { stripeCustomerFor } from './stripeCustomer.js';
import { pushPending } from './socialNotices.js';

/** Dinero de la tienda y de los anuncios. La plataforma cobra, espera a que
 * llegue el pedido y entonces le manda a la tienda su parte. */
const stripe = config.STRIPE_SECRET_KEY ? new Stripe(config.STRIPE_SECRET_KEY) : null;
const live = Boolean(config.STRIPE_SECRET_KEY && /^(?:sk|rk)_live_/.test(config.STRIPE_SECRET_KEY));
const testers = new Set((config.SHOP_TEST_USERS ?? '').split(',').map((item) => item.trim()).filter(Boolean));

/** Con claves de prueba no se cobra de verdad: nadie debe mandar un producto por un pago así.
 * En producción sólo lo ven las cuentas nombradas en SHOP_TEST_USERS. */
export function paymentsFor(user: string): ShopPayments {
  if (!stripe) return 'off';
  if (live) return 'live';
  return process.env.NODE_ENV !== 'production' || testers.has(user) ? 'test' : 'off';
}
export function requireShopStripe(user: string): Stripe {
  if (!stripe || paymentsFor(user) === 'off') throw Object.assign(new Error('Los pagos con tarjeta todavía no están disponibles.'), { statusCode: 503, code: 'SHOP_PAYMENTS_OFF', exposeMessage: true });
  return stripe;
}

interface Money { id: string; created_at: string; state: string; stripe_session: string | null; stripe_payment: string | null; stripe_refund: string | null; total: number; fee: number; account: string | null; live: boolean; seller: string | null; buyer: string | null; items: Array<{ title: string; optionName: string; price: number; count: number }>; shipping: number; store_name: string }
export const orderMoney = (user: string | null, id: string) => callSocial<Money>('shop_order_money', { p_user: user, p_id: id });
const idOf = (value: string | { id: string } | null | undefined): string | null => !value ? null : typeof value === 'string' ? value : value.id;

async function openSession(client: Stripe, params: Stripe.Checkout.SessionCreateParams, customer: string | null, key: string): Promise<Stripe.Checkout.Session> {
  if (customer) {
    try { return await client.checkout.sessions.create({ ...params, customer, saved_payment_method_options: { payment_method_save: 'enabled', allow_redisplay_filters: ['always', 'limited', 'unspecified'] } }, { idempotencyKey: `${key}-c` }); } catch (error) {
      if ((error as { code?: string }).code !== 'resource_missing') throw error;
    }
  }
  return client.checkout.sessions.create(params, { idempotencyKey: key });
}

/** Tarjetas guardadas. VITAMATE sólo ve la marca, los últimos cuatro números y la vigencia. */
export async function savedCards(user: string): Promise<SavedCard[]> {
  if (!stripe || paymentsFor(user) === 'off') return [];
  const customer = await customerIdForUser(user);
  if (!customer) return [];
  try {
    const { data } = await stripe.customers.listPaymentMethods(customer, { type: 'card', limit: 20 });
    return data.flatMap(({ id, card }) => card ? [{ id, brand: card.brand, last4: card.last4, month: card.exp_month, year: card.exp_year }] : []);
  } catch (error) { if ((error as { code?: string }).code === 'resource_missing') return []; throw error; }
}
/** El número se escribe en la página de Stripe, nunca en VITAMATE. */
export async function cardSetup(user: string, back: (result: 'listo' | 'cancelado') => string): Promise<string> {
  const client = requireShopStripe(user);
  const session = await client.checkout.sessions.create({ mode: 'setup', currency: 'mxn', customer: await stripeCustomerFor(client, user), payment_method_types: ['card'], client_reference_id: user, metadata: { vitamate_kind: 'shop_card' }, success_url: back('listo'), cancel_url: back('cancelado') });
  if (!session.url) throw new Error('Stripe no devolvió una dirección.');
  return session.url;
}
export async function removeCard(user: string, id: string): Promise<void> {
  const client = requireShopStripe(user);
  const customer = await customerIdForUser(user);
  const method = await client.paymentMethods.retrieve(id).catch(() => null);
  if (!customer || !method || idOf(method.customer) !== customer) throw Object.assign(new Error('Esa tarjeta ya no está guardada.'), { statusCode: 404, code: 'CARD_NOT_FOUND' });
  // Con ella se paga la suscripción: se cambia primero en la cuenta.
  const plans = await client.subscriptions.list({ customer, status: 'all', limit: 20 });
  const owner = await client.customers.retrieve(customer);
  const main = 'deleted' in owner && owner.deleted ? null : idOf((owner as Stripe.Customer).invoice_settings?.default_payment_method);
  if (plans.data.some((plan) => ['active', 'trialing', 'past_due'].includes(plan.status) && (idOf(plan.default_payment_method) ?? main) === id)) throw Object.assign(new Error('Con esta tarjeta se paga tu suscripción. Cámbiala primero en Cuenta.'), { statusCode: 409, code: 'CARD_IN_USE' });
  await client.paymentMethods.detach(id);
}

/** Página de pago de Stripe: tarjeta y Apple Pay. El apartado dura lo mismo que la página. */
export async function orderCheckout(user: string, id: string, back: (result: 'listo' | 'cancelado') => string): Promise<string> {
  const client = requireShopStripe(user);
  const order = await orderMoney(user, id);
  if (order.buyer !== user || order.state !== 'unpaid') throw Object.assign(new Error('Ese pedido ya no se puede pagar.'), { statusCode: 409, code: 'ORDER_STEP' });
  if (order.stripe_session) {
    const known = await client.checkout.sessions.retrieve(order.stripe_session);
    if (known.status === 'open' && known.url) return known.url;
    throw Object.assign(new Error('El tiempo para pagar terminó. Haz el pedido de nuevo.'), { statusCode: 409, code: 'ORDER_EXPIRED' });
  }
  // Con su ficha de Stripe aparecen las tarjetas que guardó y puede guardar otra. Si la ficha falla, se paga sin ella.
  const customer = await stripeCustomerFor(client, user).catch(() => null);
  const session = await openSession(client, {
    mode: 'payment', client_reference_id: user, payment_method_types: ['card'],
    line_items: [
      ...order.items.map(({ title, optionName, price, count }) => ({ quantity: count, price_data: { currency: 'mxn', unit_amount: price, product_data: { name: optionName ? `${title} · ${optionName}` : title } } })),
      ...(order.shipping ? [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: order.shipping, product_data: { name: 'Envío' } } }] : []),
    ],
    // 65 minutos desde el pedido: menos que los 70 del apartado, para que nadie pague algo que ya regresó a la venta.
    expires_at: Math.floor(Date.parse(order.created_at) / 1_000) + 3_900,
    payment_intent_data: { transfer_group: `order_${id}`, description: `VITASHOP · ${order.store_name}`, metadata: { vitamate_kind: 'shop_order', order_id: id } },
    metadata: { vitamate_kind: 'shop_order', order_id: id }, success_url: back('listo'), cancel_url: back('cancelado'),
  }, customer, `shop-order-${id}`);
  // Si se canceló mientras se creaba la página, se cierra antes de que alguien la pague.
  if (!await callSocial<boolean>('shop_order_session', { p_id: id, p_session: session.id })) { await closeCheckout(session.id); throw Object.assign(new Error('Ese pedido ya no se puede pagar.'), { statusCode: 409, code: 'ORDER_STEP' }); }
  if (!session.url) throw new Error('Stripe no devolvió una dirección de pago.');
  return session.url;
}

export async function adCheckout(user: string, payment: string, amount: number, headline: string, back: (result: 'listo' | 'cancelado') => string): Promise<string> {
  const session = await requireShopStripe(user).checkout.sessions.create({
    mode: 'payment', client_reference_id: user, payment_method_types: ['card'],
    line_items: [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: amount, product_data: { name: 'Presupuesto de anuncio en VITAMATE', description: headline } } }],
    payment_intent_data: { metadata: { vitamate_kind: 'ad_budget', payment_id: payment } },
    metadata: { vitamate_kind: 'ad_budget', payment_id: payment }, success_url: back('listo'), cancel_url: back('cancelado'),
  }, { idempotencyKey: `ad-pay-${payment}` });
  await callSocial('ad_pay_session', { p_id: payment, p_session: session.id });
  if (!session.url) throw new Error('Stripe no devolvió una dirección de pago.');
  return session.url;
}

/** Registra un pago confirmado por Stripe. Llega por el webhook y también al volver; sólo cuenta una vez. */
export async function settleSession(session: Stripe.Checkout.Session): Promise<boolean> {
  if (!stripe || session.payment_status !== 'paid' || session.currency !== 'mxn') return false;
  const payment = idOf(session.payment_intent);
  if (session.metadata?.vitamate_kind === 'ad_budget') {
    const done = await callSocial<boolean>('ad_paid', { p_session: session.id, p_id: session.metadata.payment_id, p_payment: payment, p_amount: session.amount_total });
    await refundAds();
    return done;
  }
  if (session.metadata?.vitamate_kind !== 'shop_order' || !payment) return false;
  const intent = await stripe.paymentIntents.retrieve(payment);
  const result = await callSocial<{ id: string; seller?: string; refund?: boolean; done?: boolean } | null>('shop_order_paid', { p_session: session.id, p_id: session.metadata.order_id, p_payment: payment, p_charge: idOf(intent.latest_charge), p_amount: session.amount_total });
  if (!result) return false;
  if (result.refund) await refundsDue();
  else if (result.seller && !result.done) await pushPending([result.seller]);
  return true;
}
export async function syncOrder(user: string, id: string): Promise<void> {
  const order = await orderMoney(user, id);
  if (!stripe || !order.stripe_session || (order.state !== 'unpaid' && order.state !== 'cancelled')) return;
  await settleSession(await stripe.checkout.sessions.retrieve(order.stripe_session));
}
export async function syncAdPayment(user: string, sessionId: string): Promise<boolean> {
  const session = await requireShopStripe(user).checkout.sessions.retrieve(sessionId);
  if (session.client_reference_id !== user || session.metadata?.vitamate_kind !== 'ad_budget') throw Object.assign(new Error('Ese pago no corresponde a tu cuenta.'), { statusCode: 403, code: 'CHECKOUT_OWNERSHIP_MISMATCH' });
  return settleSession(session);
}
/** Antes de soltar un apartado se cierra su página de pago. */
export async function closeCheckout(session: string | null): Promise<boolean> {
  if (!stripe || !session) return true;
  try { await stripe.checkout.sessions.expire(session); return true; } catch { return (await stripe.checkout.sessions.retrieve(session)).status === 'expired'; }
}

/** Stripe repite una respuesta guardada para la misma clave, aun si fue un error: la clave cambia cada hora y antes se busca si ya se hizo. */
const hourly = (key: string) => ({ idempotencyKey: `${key}-${Math.floor(Date.now() / 3_600_000)}` });
const codeOf = (error: unknown) => (error as { code?: string }).code;
async function refundOnce(payment: string, tag: 'order_id' | 'ad_refund', id: string, amount?: number): Promise<string> {
  const { data } = await stripe!.refunds.list({ payment_intent: payment, limit: 100 });
  const known = data.find((item) => item.metadata?.[tag] === id && item.status !== 'failed' && item.status !== 'canceled');
  if (known) return known.id;
  try { return (await stripe!.refunds.create({ payment_intent: payment, ...(amount ? { amount } : {}), metadata: { [tag]: id } }, hourly(`refund-${id}`))).id; } catch (error) {
    // Alguien ya lo devolvió completo desde el panel de Stripe.
    if (codeOf(error) === 'charge_already_refunded') return 'external';
    throw error;
  }
}
async function sendRefund(id: string, user: string | null, payment: string): Promise<string | null> {
  return callSocial<string | null>('shop_refunded', { p_user: user, p_id: id, p_refund: await refundOnce(payment, 'order_id', id) });
}
export async function refundOrder(user: string, id: string): Promise<void> {
  if (!stripe) throw Object.assign(new Error('No pudimos hacer la devolución. Inténtalo más tarde.'), { statusCode: 503, code: 'SHOP_PAYMENTS_OFF', exposeMessage: true });
  await callSocial('shop_refund_check', { p_user: user, p_id: id });
  const order = await orderMoney(user, id);
  const other = await sendRefund(id, user, order.stripe_payment!);
  if (other) await pushPending([other]);
}
async function refundsDue(): Promise<void> {
  for (const { id, payment } of await callSocial<Array<{ id: string; payment: string }>>('shop_refunds_due', { p_live: live })) {
    try { await sendRefund(id, null, payment); } catch (error) { console.error('shop refund failed', id, codeOf(error) ?? (error as Error).name); }
  }
}
export async function refundAds(): Promise<void> {
  if (!stripe) return;
  for (const { id, payment, amount } of await callSocial<Array<{ id: string; payment: string; amount: number }>>('ad_refunds_due', { p_live: live })) {
    try { await callSocial('ad_refunded', { p_id: id, p_refund: await refundOnce(payment, 'ad_refund', id, amount) }); } catch (error) { console.error('ad refund failed', id, codeOf(error) ?? (error as Error).name); }
  }
}

/** Mueve el dinero pendiente de cualquier tienda: devoluciones y pagos de pedidos entregados. Corre cada vez que alguien usa la tienda y una vez al día. */
export async function settleMoney(): Promise<void> {
  if (!stripe) return;
  await refundsDue();
  await refundAds();
  for (const { id, amount, charge, account } of await callSocial<Array<{ id: string; amount: number; charge: string; account: string }>>('shop_payouts', { p_live: live })) {
    try {
      const paid = await stripe.charges.retrieve(charge);
      // Un cargo devuelto o en disputa no se le manda a la tienda.
      if (paid.refunded) { await callSocial('shop_refunded', { p_user: null, p_id: id, p_refund: 'external' }); continue; }
      if (paid.amount_refunded) continue;
      if (paid.disputed) {
        const { data } = await stripe.disputes.list({ charge, limit: 10 });
        if (data.some(({ status }) => status === 'lost')) { await callSocial('shop_refunded', { p_user: null, p_id: id, p_refund: 'dispute' }); continue; }
        if (!data.length || data.some(({ status }) => status !== 'won' && status !== 'warning_closed')) continue;
      }
      const { data: sent } = await stripe.transfers.list({ transfer_group: `order_${id}`, limit: 5 });
      const transfer = sent[0] ?? await stripe.transfers.create({ amount, currency: 'mxn', destination: account, source_transaction: charge, transfer_group: `order_${id}`, metadata: { order_id: id } }, hourly(`payout-${id}`));
      await callSocial('shop_paid_out', { p_id: id, p_transfer: transfer.id });
    } catch (error) { console.error('shop payout failed', id, codeOf(error) ?? (error as Error).name); }
  }
}

/** Alta de la tienda en Stripe: la identidad y la cuenta bancaria las recibe Stripe, nunca VITAMATE. */
export async function sellerLink(user: string, back: string): Promise<string> {
  const client = requireShopStripe(user);
  let account = await callSocial<string | null>('shop_stripe', { p_user: user, p_account: null, p_ready: null, p_live: live });
  if (!account) {
    const created = await client.accounts.create({ type: 'express', country: 'MX', capabilities: { card_payments: { requested: true }, transfers: { requested: true } }, metadata: { vitamate_user_id: user } }, { idempotencyKey: `shop-seller-${user}` });
    account = await callSocial<string>('shop_stripe', { p_user: user, p_account: created.id, p_ready: false, p_live: live });
  }
  return (await client.accountLinks.create({ account: account!, type: 'account_onboarding', refresh_url: back, return_url: back })).url;
}
export async function sellerStatus(user: string): Promise<boolean> {
  if (!stripe) return false;
  const account = await callSocial<string | null>('shop_stripe', { p_user: user, p_account: null, p_ready: null, p_live: live });
  if (!account) return false;
  const { capabilities } = await stripe.accounts.retrieve(account);
  const ready = capabilities?.transfers === 'active';
  await callSocial('shop_stripe', { p_user: user, p_account: null, p_ready: ready, p_live: live });
  return ready;
}
export async function sellerDashboard(user: string): Promise<string> {
  const account = await callSocial<string | null>('shop_stripe', { p_user: user, p_account: null, p_ready: null, p_live: live });
  if (!account) throw Object.assign(new Error('Primero conecta tu cuenta para recibir pagos.'), { statusCode: 409, code: 'SHOP_NO_CARD' });
  return (await requireShopStripe(user).accounts.createLoginLink(account)).url;
}
/** La devolución se hizo desde el panel de Stripe: la tienda ya no debe enviar el pedido. */
export async function refundedOutside(charge: Stripe.Charge): Promise<void> {
  const id = charge.metadata?.order_id;
  if (charge.metadata?.vitamate_kind !== 'shop_order' || !id || !charge.refunded) return;
  const order = await orderMoney(null, id);
  if (order.stripe_refund || !['paid', 'shipped', 'problem'].includes(order.state)) return;
  await callSocial('shop_refunded', { p_user: null, p_id: id, p_refund: 'external' });
  await pushPending([order.seller, order.buyer].filter((person): person is string => Boolean(person)));
}

const EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed'];
/** Lo que falta para cobrar de verdad. Sólo dice si está o no: nunca devuelve una clave. */
export async function shopReadiness(): Promise<ShopReadiness> {
  if (!stripe) return { key: false, account: null, connect: null, webhook: null, plans: null };
  const ask = <T>(action: Promise<T>, read: (value: T) => boolean | null) => action.then(read, () => null);
  const plans = [config.STRIPE_PRICE_MONTHLY, config.STRIPE_PRICE_ANNUAL];
  const [account, connect, webhook, prices] = await Promise.all([
    ask(stripe.accounts.retrieveCurrent(), (own) => Boolean(own.charges_enabled && own.payouts_enabled)),
    ask(stripe.accounts.list({ limit: 1 }), ({ data }) => data.length ? true : null),
    ask(stripe.webhookEndpoints.list({ limit: 100 }), ({ data }) => Boolean(config.STRIPE_WEBHOOK_SECRET) && data.some(({ url, status, enabled_events: on }) => url === `${config.PUBLIC_API_URL}/v1/billing/webhook` && status === 'enabled' && (on.includes('*') || EVENTS.every((name) => on.includes(name as typeof on[number]))))),
    plans.every(Boolean) ? Promise.all(plans.map((price) => stripe!.prices.retrieve(price!))).then((list) => list.every(({ active, livemode }) => active && livemode === live), () => false) : Promise.resolve(false),
  ]);
  return { key: live, account, connect, webhook, plans: prices };
}
export const paymentsAreLive = live;
