import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AD_MIN_BUDGET, AD_MIN_DAILY, AD_PLACES, SHOP_CATEGORIES, SHOP_CONDITIONS, SHOP_SORTS, shopRefusal, cleanRfc, rfcProblem, type SavedAddress, type SellerRecord, type ShopAccount, type ShopFront, type ShopHints, type ProductReel, type Ad, type AdCampaign, type ShopCard, type ShopOrder, type ShopOrderDetail, type ShopPanel, type ShopProduct, type ShopStore } from '@vitamate/domain';
import { z } from 'zod';
import { config } from '../config.js';
import { callSocial } from '../repositories/socialRepository.js';
import { escapeHtml } from '../services/html.js';
import { adCheckout, cardSetup, closeCheckout, removeCard, savedCards, orderCheckout, orderMoney, paymentsAreLive, paymentsFor, refundAds, refundOrder, sellerDashboard, sellerLink, sellerStatus, settleMoney, syncAdPayment, syncOrder } from '../services/shopMoney.js';
import { removePhotos, withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { checkoutReturnUrl } from './billing.js';
import { id, socialMember } from './social.js';

const line = (min: number, max: number) => z.string().trim().min(min).max(max);
const own = (user: string) => z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/).refine((path) => path.startsWith(`${user}/`));
const cents = (min: number, max: number) => z.number().int().min(min).max(max);

export const productSchema = (user: string) => z.object({
  id, title: line(3, 80), body: line(0, 2_000).default(''), category: z.enum(SHOP_CATEGORIES), condition: z.enum(SHOP_CONDITIONS), price: cents(1_000, 10_000_000), before: cents(1_000, 20_000_000).nullable().default(null),
  photos: z.array(own(user)).min(1).max(8), options: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), name: line(0, 40), stock: z.number().int().min(0).max(100_000), was: z.number().int().min(0).max(100_000).optional() })).min(1).max(30),
  shipping: cents(0, 1_000_000).nullable(), pickup: z.boolean(), days: z.number().int().min(1).max(30), paused: z.boolean().default(false),
}).refine(({ shipping, pickup }) => shipping !== null || pickup).refine(({ before, price }) => before === null || before > price)
  .refine(({ options }) => new Set(options.map((option) => option.id)).size === options.length && (options.length === 1 || options.every(({ name }) => name)));

export const addressSchema = z.object({ name: line(3, 80), phone: z.string().trim().regex(/^\+?[\d\s()-]{10,18}$/), line: line(4, 120), area: line(0, 80).default(''), city: line(2, 80), state: line(2, 60), zip: z.string().regex(/^\d{5}$/), hint: line(0, 160).default('') });
export const sellerSchema = z.object({
  kind: z.enum(['person', 'business']), legalName: line(3, 120), rfc: z.string().transform(cleanRfc), phone: z.string().trim().regex(/^\+?[\d\s()-]{10,18}$/), email: z.string().trim().max(120).email(),
  address: addressSchema, categories: z.array(z.enum(SHOP_CATEGORIES)).min(1).max(9).refine((items) => new Set(items).size === items.length), terms: z.literal(true),
}).refine(({ rfc, kind }) => !rfcProblem(rfc, kind), { path: ['rfc'] });

export const orderSchema = z.object({
  id, seller: id, pay: z.enum(['card', 'direct']), delivery: z.enum(['shipping', 'pickup']), note: line(0, 300).default(''),
  address: addressSchema.nullable(),
  items: z.array(z.object({ product: id, option: z.string().regex(/^[a-z0-9-]{1,40}$/), count: z.number().int().min(1).max(50), price: cents(1_000, 10_000_000) })).min(1).max(20),
}).refine(({ delivery, address }) => delivery === 'pickup' || address !== null);

export const adSchema = z.object({
  id, product: id.nullable().default(null), post: id.nullable().default(null), headline: line(3, 40), body: line(0, 125).default(''),
  places: z.array(z.enum(AD_PLACES)).min(1).max(2).refine((places) => new Set(places).size === places.length), fresh: z.boolean(), daily: cents(AD_MIN_DAILY, 1_000_000), paused: z.boolean().default(false),
}).refine(({ product, post }) => Boolean(product) !== Boolean(post));

/** Lo prohibido y las promesas de curación, también en un video que promociona. */
export function assertSellable(text: string): void {
  const reason = shopRefusal(text);
  if (reason) throw Object.assign(new Error(reason === 'claim' ? 'No se permite prometer que un producto cura enfermedades. Cambia el texto e inténtalo de nuevo.' : 'Ese producto no se puede vender ni anunciar en VITASHOP. Consulta las reglas de la tienda.'), { statusCode: 422, code: reason === 'claim' ? 'SHOP_CLAIM' : 'SHOP_PROHIBITED' });
}
async function allowed(text: string): Promise<void> {
  assertSellable(text);
}

/** Página que ve quien paga desde la app: el navegador interno se cierra y la app sigue. */
export function paymentReturnPage(ready: boolean, english: boolean): string {
  const [title, text] = ready ? english ? ['All set', 'Close this window to go back to VITAMATE.'] : ['Todo listo', 'Cierra esta ventana para volver a VITAMATE.'] : english ? ['Nothing was charged', 'Close this window to go back to VITAMATE.'] : ['No se hizo ningún cobro', 'Cierra esta ventana para volver a VITAMATE.'];
  return `<!doctype html><html lang="${english ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>VITAMATE</title><style>body{display:grid;place-items:center;min-height:100svh;margin:0;padding:24px;box-sizing:border-box;color:#fff;background:#101214;font:17px/1.45 system-ui,sans-serif;text-align:center}h1{margin:0 0 8px;font-size:1.8rem}p{margin:0;color:#c3c8c5}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></main></body></html>`;
}

export async function shopRoutes(app: FastifyInstance) {
  /** Sólo se cobra con tarjeta a tiendas dadas de alta con las mismas claves (reales o de prueba). */
  const cardFor = <T extends ShopStore>(user: string, store: T): T => { const { cardLive, ...rest } = store as T & { cardLive?: boolean }; return { ...rest, card: store.card && cardLive === paymentsAreLive && paymentsFor(user) !== 'off' } as unknown as T; };
  const settle = (request: FastifyRequest) => settleMoney().catch((error: unknown) => request.log.warn({ err: error }, 'shop money sweep failed'));
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);
  const native = (request: FastifyRequest) => request.headers.origin === config.NATIVE_APP_ORIGIN;
  /** Desde la app se vuelve a una página que pide cerrar; desde la web, a la misma pantalla. */
  const back = (request: FastifyRequest, path: string) => (result: 'listo' | 'cancelado') => native(request) ? `${config.PUBLIC_API_URL}/tienda/${result}` : `${checkoutReturnUrl(request.headers.origin)}${path}${path.includes('?') ? '&' : '?'}pago=${result}`;

  app.get('/tienda/:result', async (request, reply) => reply.type('text/html; charset=utf-8').header('vary', 'Accept-Language').send(paymentReturnPage((request.params as { result: string }).result === 'listo', /^en\b/i.test(request.headers['accept-language'] ?? ''))));

  // ---------- Comprar ----------
  app.post('/v1/shop/find', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    const { offset, ...filter } = z.object({ q: line(0, 60).transform((text) => text || undefined).optional(), category: z.enum(SHOP_CATEGORIES).optional(), condition: z.enum(SHOP_CONDITIONS).optional(), min: cents(0, 10_000_000).optional(), max: cents(0, 10_000_000).optional(), free: z.boolean().optional(), pickup: z.boolean().optional(), offer: z.boolean().optional(), saved: z.boolean().optional(), seller: id.optional(), sort: z.enum(SHOP_SORTS).optional(), offset: z.number().int().min(0).max(2_000).default(0) }).parse(request.body ?? {});
    return { products: await withPhotos(await callSocial<ShopCard[]>('shop_find', { p_user: user, p_filter: filter, p_offset: offset })) };
  });
  app.get('/v1/shop/products/:id/reels', async (request) => ({ reels: await withPhotos(await callSocial<ProductReel[]>('shop_product_reels', { p_user: await socialMember(request, 'shop-read', 120), p_id: param(request) })) }));
  app.get('/v1/shop/products/:id', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    const product = await callSocial<ShopProduct>('shop_product', { p_user: user, p_id: param(request) });
    const signed = await withPhotos(product);
    return { ...signed, seller: cardFor(user, signed.seller), ...(product.mine ? { files: product.photos } : {}) };
  });
  app.get('/v1/shop/stores/:id', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    const store = await callSocial<ShopStore | null>('shop_store_json', { p_user: user, p_seller: param(request) });
    if (!store || await callSocial<boolean>('social_blocked', { p_a: user, p_b: store.id })) throw Object.assign(new Error('Esa tienda ya no está disponible.'), { statusCode: 404, code: 'STORE_NOT_FOUND' });
    return withPhotos(cardFor(user, store));
  });
  app.put('/v1/shop/saved/:id', async (request) => {
    const user = await socialMember(request, 'shop-save', 60);
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await callSocial('shop_save', { p_user: user, p_id: param(request), p_on: on });
    return { saved: on };
  });
  app.post('/v1/shop/products/:id/questions', async (request) => {
    const user = await socialMember(request, 'shop-ask', 10);
    const question = z.object({ id, body: line(2, 300) }).parse(request.body);
    await pushPending([await callSocial<string>('shop_ask', { p_user: user, p_product: param(request), p_id: question.id, p_body: question.body })]);
    return { asked: true };
  });
  app.post('/v1/shop/questions/:id/answer', async (request) => {
    const user = await socialMember(request, 'shop-ask', 30);
    const { body } = z.object({ body: line(1, 500) }).parse(request.body);
    await pushPending([await callSocial<string>('shop_answer', { p_user: user, p_id: param(request), p_body: body })]);
    return { answered: true };
  });
  app.post('/v1/shop/reports', async (request) => {
    const user = await socialMember(request, 'report', 10);
    const report = z.object({ type: z.enum(['product', 'question', 'ad']), id, reason: z.enum(['prohibited', 'scam', 'spam', 'sexual', 'violence', 'other']) }).parse(request.body);
    await callSocial('shop_report', { p_user: user, p_type: report.type, p_id: report.id, p_reason: report.reason });
    return { reported: true };
  });

  // ---------- Portada y mi cuenta ----------
  app.get('/v1/shop/home', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    const front = await callSocial<ShopFront>('shop_home', { p_user: user });
    return withPhotos({ ...front, stores: front.stores.map((store) => cardFor(user, store)) });
  });
  app.get('/v1/shop/suggest', async (request) => {
    const user = await socialMember(request, 'shop-suggest', 120);
    const q = line(0, 60).parse((request.query as { q?: string }).q ?? '');
    if (q.length < 2) return { titles: [], stores: [] };
    const hints = await callSocial<ShopHints>('shop_suggest', { p_user: user, p_query: q });
    return withPhotos({ ...hints, stores: hints.stores.map((store) => cardFor(user, store)) });
  });
  app.post('/v1/shop/cards', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    const { ids } = z.object({ ids: z.array(id).max(20) }).parse(request.body);
    return { products: await withPhotos(await callSocial<ShopCard[]>('shop_cards', { p_user: user, p_ids: ids })) };
  });
  app.get('/v1/shop/account', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    const account = await callSocial<Omit<ShopAccount, 'payments'>>('shop_account', { p_user: user });
    if (account.store) account.store = cardFor(user, account.store);
    return withPhotos({ ...account, payments: paymentsFor(user) });
  });
  app.put('/v1/shop/addresses/:id', async (request) => {
    const user = await socialMember(request, 'shop-address', 30);
    const { label, main, ...address } = addressSchema.extend({ label: line(0, 24).default(''), main: z.boolean().default(false) }).parse(request.body);
    return { addresses: await callSocial<SavedAddress[]>('shop_address_save', { p_user: user, p_id: param(request), p_label: label, p_address: address, p_main: main }) };
  });
  app.delete('/v1/shop/addresses/:id', async (request) => ({ addresses: await callSocial<SavedAddress[]>('shop_address_remove', { p_user: await socialMember(request, 'shop-address', 30), p_id: param(request) }) }));
  app.get('/v1/shop/payment-methods', async (request) => ({ cards: await savedCards(await socialMember(request, 'shop-read', 120)) }));
  app.post('/v1/shop/payment-methods', async (request) => ({ url: await cardSetup(await socialMember(request, 'shop-link', 6), back(request, '/social/tienda/cuenta')) }));
  app.delete('/v1/shop/payment-methods/:id', async (request) => {
    const user = await socialMember(request, 'shop-link', 6);
    await removeCard(user, z.string().regex(/^pm_[A-Za-z0-9]{8,60}$/).parse((request.params as { id: string }).id));
    return { removed: true };
  });
  app.get('/v1/shop/seller', async (request) => ({ seller: await callSocial<SellerRecord | null>('shop_seller_get', { p_user: await socialMember(request, 'shop-read', 120) }) }));
  app.put('/v1/shop/seller', async (request) => {
    const user = await socialMember(request, 'shop-edit', 20);
    const { terms: _terms, ...seller } = sellerSchema.parse(request.body);
    return { seller: await callSocial<SellerRecord>('shop_seller_save', { p_user: user, p_seller: seller }) };
  });

  /** Una vez al día: vence apartados, recuerda pendientes, devuelve y paga. Sólo adelanta lo que ya tocaba, así que repetirla no hace nada. */
  app.get('/v1/shop/tick', async (request, reply) => {
    if (config.CRON_SECRET ? request.headers.authorization !== `Bearer ${config.CRON_SECRET}` : !await allowPersistentRequest('shop-tick', 6, 3_600_000)) return reply.code(429).send({ code: 'RATE_LIMITED' });
    const people = await callSocial<string[]>('shop_tick', {});
    for (let round = 0; round < 6; round += 1) await settle(request);
    await pushPending([...new Set([...people, ...await callSocial<string[]>('shop_waiting', { p_entity: null })])]);
    return { done: true };
  });

  // ---------- Pedidos ----------
  app.post('/v1/shop/orders', async (request) => {
    const user = await socialMember(request, 'shop-order', 12);
    const order = orderSchema.parse(request.body);
    const payments = paymentsFor(user);
    if (order.pay === 'card' && payments === 'off') throw Object.assign(new Error('Los pagos con tarjeta todavía no están disponibles.'), { statusCode: 503, code: 'SHOP_PAYMENTS_OFF', exposeMessage: true });
    // Stripe pudo suspender a la tienda después del alta: se comprueba antes de cobrar.
    if (order.pay === 'card' && order.seller !== user && !await sellerStatus(order.seller)) throw Object.assign(new Error('Esta tienda todavía no recibe pagos con tarjeta.'), { statusCode: 409, code: 'SHOP_NO_CARD' });
    const created = await callSocial<ShopOrder>('shop_order_create', { p_user: user, p_order: order, p_fee_percent: config.SHOP_FEE_PERCENT, p_live: order.pay === 'direct' || paymentsAreLive });
    if (order.pay === 'direct') { await pushPending([order.seller]); return { order: await withPhotos(created), url: null }; }
    return { order: await withPhotos(created), url: await orderCheckout(user, created.id, back(request, `/social/tienda/pedidos/${created.id}`)) };
  });
  app.get('/v1/shop/orders', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    await settle(request);
    const { selling } = z.object({ selling: z.enum(['0', '1']).default('0') }).parse(request.query);
    return { orders: await withPhotos(await callSocial<ShopOrder[]>('shop_orders_list', { p_user: user, p_selling: selling === '1' })) };
  });
  app.get('/v1/shop/orders/:id', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    await syncOrder(user, param(request)).catch((error: unknown) => request.log.warn({ err: error }, 'shop order sync failed'));
    await settle(request);
    const order = await callSocial<ShopOrderDetail>('shop_order', { p_user: user, p_id: param(request) });
    return withPhotos(order);
  });
  app.post('/v1/shop/orders/:id/pay', async (request) => ({ url: await orderCheckout(await socialMember(request, 'shop-order', 12), param(request), back(request, `/social/tienda/pedidos/${param(request)}`)) }));
  app.post('/v1/shop/orders/:id/step', async (request) => {
    const user = await socialMember(request, 'shop-step', 30);
    const body = z.discriminatedUnion('step', [
      z.object({ step: z.literal('accept') }), z.object({ step: z.literal('receive') }), z.object({ step: z.literal('cancel') }), z.object({ step: z.literal('refund') }),
      z.object({ step: z.literal('ship'), tracking: z.object({ carrier: line(1, 40), number: line(1, 60) }).nullable().default(null) }), z.object({ step: z.literal('problem'), reason: line(4, 300), photos: z.array(own(user)).max(4).default([]) }),
    ]).parse(request.body);
    const order = param(request);
    if (body.step === 'refund') { await refundOrder(user, order); return { done: true }; }
    if (body.step === 'cancel') {
      const money = await orderMoney(user, order);
      // Si alcanzó a pagar, no se cancela: se registra el pago y se pide la devolución.
      if (money.state === 'unpaid' && money.buyer === user && !await closeCheckout(money.stripe_session)) { await syncOrder(user, order); throw Object.assign(new Error('Tu pago ya había entrado. Revisa el pedido: puedes pedir la devolución.'), { statusCode: 409, code: 'ORDER_PAID' }); }
    }
    const { other } = await callSocial<{ other: string | null }>('shop_order_step', { p_user: user, p_id: order, p_step: body.step, p_data: body });
    if (body.step === 'receive') await settle(request);
    if (other) await pushPending([other]);
    return { done: true };
  });
  app.post('/v1/shop/orders/:id/messages', async (request) => {
    const user = await socialMember(request, 'shop-message', 30);
    const message = z.object({ id, body: line(1, 1_000) }).parse(request.body);
    await pushPending([await callSocial<string>('shop_order_say', { p_user: user, p_id: param(request), p_message: message.id, p_body: message.body })]);
    return { sent: true };
  });
  app.put('/v1/shop/orders/:id/reviews/:product', async (request) => {
    const user = await socialMember(request, 'shop-ask', 10);
    const review = z.object({ stars: z.number().int().min(1).max(5), body: line(0, 500).default('') }).parse(request.body);
    await pushPending([await callSocial<string>('shop_review', { p_user: user, p_order: param(request), p_product: id.parse((request.params as { product: string }).product), p_stars: review.stars, p_body: review.body })]);
    return { reviewed: true };
  });

  // ---------- Vender ----------
  app.get('/v1/shop/panel', async (request) => {
    const user = await socialMember(request, 'shop-read', 120);
    await settle(request);
    const panel = await callSocial<Omit<ShopPanel, 'payments' | 'fee' | 'seller'>>('shop_panel', { p_user: user });
    const seller = await callSocial<SellerRecord | null>('shop_seller_get', { p_user: user });
    if (panel.linked && panel.store && !panel.store.card && await sellerStatus(user).catch(() => false)) Object.assign(panel.store, { card: true, cardLive: paymentsAreLive });
    if (panel.store) panel.store = cardFor(user, panel.store);
    return withPhotos({ ...panel, seller, payments: paymentsFor(user), fee: config.SHOP_FEE_PERCENT });
  });
  app.put('/v1/shop/store', async (request) => {
    const user = await socialMember(request, 'shop-edit', 20);
    const store = z.object({ name: line(2, 40), about: line(0, 300).default(''), place: line(0, 60).default(''), photo: own(user).nullable().default(null), keepPhoto: z.boolean().default(false), paused: z.boolean().default(false), terms: z.literal(true) }).parse(request.body);
    await allowed(`${store.name}\n${store.about}`);
    const before = await callSocial<ShopStore | null>('shop_store_json', { p_user: user, p_seller: user });
    const photo = store.keepPhoto ? before?.photo ?? null : store.photo;
    const saved = await callSocial<ShopStore>('shop_store_save', { p_user: user, p_store: { ...store, photo } });
    if (before?.photo && before.photo !== photo) await removePhotos([before.photo]);
    return withPhotos(cardFor(user, saved));
  });
  app.put('/v1/shop/products', async (request) => {
    const user = await socialMember(request, 'shop-edit', 20);
    const product = productSchema(user).parse(request.body);
    await allowed(`${product.title}\n${product.body}\n${product.options.map(({ name }) => name).join(' ')}`);
    await removePhotos(await callSocial<string[]>('shop_product_save', { p_user: user, p_product: product }));
    // A quien lo guardó se le avisa si volvió a haber o bajó de precio.
    await callSocial<string[]>('shop_waiting', { p_entity: product.id }).then(pushPending).catch((error: unknown) => request.log.warn({ err: error }, 'shop saved alerts failed'));
    return { id: product.id };
  });
  app.delete('/v1/shop/products/:id', async (request) => {
    await removePhotos(await callSocial<string[]>('shop_product_remove', { p_user: await socialMember(request, 'shop-edit', 20), p_id: param(request) }));
    return { removed: true };
  });
  app.post('/v1/shop/seller/link', async (request) => ({ url: await sellerLink(await socialMember(request, 'shop-link', 6), back(request, '/social/tienda/vender')('listo')) }));
  app.post('/v1/shop/seller/dashboard', async (request) => ({ url: await sellerDashboard(await socialMember(request, 'shop-link', 6)) }));

  // ---------- Anuncios ----------
  app.get('/v1/ads', async (request) => {
    const user = await socialMember(request, 'ads-read', 60);
    return withPhotos({ ads: await callSocial<AdCampaign[]>('ad_list', { p_user: user }), payments: paymentsFor(user) });
  });
  app.put('/v1/ads', async (request) => {
    const user = await socialMember(request, 'ads-edit', 20);
    const ad = adSchema.parse(request.body);
    await allowed(`${ad.headline}\n${ad.body}`);
    return withPhotos(await callSocial<AdCampaign>('ad_save', { p_user: user, p_ad: ad }));
  });
  // Regla de Apple: el presupuesto de anuncios no se vende dentro de la app de iPhone. Sólo en la web.
  app.post('/v1/ads/:id/pay', async (request) => {
    const user = await socialMember(request, 'ads-pay', 8);
    if (native(request)) throw Object.assign(new Error('Esta acción no está disponible en la app.'), { statusCode: 403, code: 'AD_WEB_ONLY' });
    const { payment, amount } = z.object({ payment: id, amount: cents(AD_MIN_BUDGET, 5_000_000) }).parse(request.body);
    if (paymentsFor(user) === 'off') throw Object.assign(new Error('Los pagos con tarjeta todavía no están disponibles.'), { statusCode: 503, code: 'SHOP_PAYMENTS_OFF', exposeMessage: true });
    const headline = (await callSocial<AdCampaign[]>('ad_list', { p_user: user })).find((ad) => ad.id === param(request))?.headline ?? '';
    await callSocial('ad_pay_start', { p_user: user, p_campaign: param(request), p_id: payment, p_amount: amount, p_live: paymentsAreLive });
    // Stripe cambia {CHECKOUT_SESSION_ID} por el número real de la sesión.
    return { url: await adCheckout(user, payment, amount, headline, back(request, `/social/tienda/anuncios?sesion={CHECKOUT_SESSION_ID}`)) };
  });
  app.post('/v1/ads/sync', async (request) => {
    const user = await socialMember(request, 'ads-pay', 20);
    const { session } = z.object({ session: z.string().regex(/^cs_(?:test_|live_)?[A-Za-z0-9_]+$/).max(200) }).parse(request.body);
    return { paid: await syncAdPayment(user, session) };
  });
  app.delete('/v1/ads/:id', async (request) => {
    const user = await socialMember(request, 'ads-edit', 20);
    const refunded = await callSocial<number>('ad_close', { p_user: user, p_id: param(request) });
    // Si Stripe falla ahora, queda anotada y se reintenta sola.
    await settle(request);
    return { refunded };
  });
  app.get('/v1/ads/show', async (request) => {
    const user = await socialMember(request, 'ads-show', 60);
    const { place, count } = z.object({ place: z.enum(AD_PLACES), count: z.coerce.number().int().min(1).max(5).default(3) }).parse(request.query);
    return { ads: await withPhotos(await callSocial<Ad[]>('ad_pick', { p_user: user, p_place: place, p_count: count, p_live: paymentsAreLive })) };
  });
  app.post('/v1/ads/seen', async (request) => {
    const user = await socialMember(request, 'ads-seen', 120);
    const { serve, opened } = z.object({ serve: id, opened: z.boolean() }).parse(request.body);
    await callSocial('ad_seen', { p_user: user, p_serve: serve, p_opened: opened });
    return { seen: true };
  });
  app.post('/v1/ads/:id/hide', async (request) => {
    await callSocial('ad_hide', { p_user: await socialMember(request, 'report', 20), p_id: param(request) });
    return { hidden: true };
  });
}
