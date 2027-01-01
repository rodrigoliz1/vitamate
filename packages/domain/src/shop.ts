import type { SocialPerson } from './social.js';

/** VITASHOP y anuncios. Los importes van en centavos de peso mexicano. */
export const SHOP_CATEGORIES = ['apparel', 'shoes', 'equipment', 'accessories', 'supplements', 'food', 'wellness', 'books', 'other'] as const;
export type ShopCategory = typeof SHOP_CATEGORIES[number];
export const SHOP_CATEGORY_NAMES: Record<ShopCategory, string> = { apparel: 'Ropa', shoes: 'Calzado', equipment: 'Gimnasio', accessories: 'Accesorios', supplements: 'Suplementos', food: 'Alimentos', wellness: 'Bienestar', books: 'Libros', other: 'Otros' };
export const SHOP_CONDITIONS = ['new', 'used', 'handmade'] as const;
export type ShopCondition = typeof SHOP_CONDITIONS[number];
export const SHOP_CONDITION_NAMES: Record<ShopCondition, string> = { new: 'Nuevo', used: 'Usado', handmade: 'Hecho a mano' };
export const SHOP_SORTS = ['best', 'new', 'cheap', 'dear'] as const;
export type ShopSort = typeof SHOP_SORTS[number];
export interface ShopFilter { q?: string; category?: ShopCategory; condition?: ShopCondition; min?: number; max?: number; free?: boolean; pickup?: boolean; offer?: boolean; saved?: boolean; seller?: string; sort?: ShopSort }

export interface ShopOption { id: string; name: string; stock: number }
export interface ShopCard { id: string; title: string; category: ShopCategory; condition: ShopCondition; price: number; before: number | null; photo: string | null; shipping: number | null; pickup: boolean; stock: number; sold: number; mine: boolean; store: { id: string; name: string; place: string; verified: boolean }; saved: boolean; stars: number | null; reviews: number; paused?: boolean; hidden?: boolean; waiting?: number }
export interface ShopStore { id: string; name: string; about: string; place: string; photo: string | null; paused: boolean; card: boolean; since: string; person: SocialPerson; mine: boolean; products: number; sold: number; stars: number | null; reviews: number }
export interface ShopReview { id: string; person: SocialPerson; stars: number; body: string; createdAt: string }
export interface ShopQuestion { id: string; mine: boolean; body: string; answer: string | null; createdAt: string }
export interface ShopProduct extends ShopCard { body: string; photos: string[]; options: ShopOption[]; days: number; createdAt: string; seller: ShopStore; latest: ShopReview[]; questions: ShopQuestion[]; /** Fotos como se guardan, sólo para quien vende. */ files?: string[] }
export interface ShopDraft { id: string; title: string; body: string; category: ShopCategory; condition: ShopCondition; price: number; before: number | null; photos: string[]; options: ShopOption[]; shipping: number | null; pickup: boolean; days: number; paused: boolean }

export type ShopPay = 'card' | 'direct';
export type ShopDelivery = 'shipping' | 'pickup';
export type ShopState = 'unpaid' | 'requested' | 'accepted' | 'paid' | 'shipped' | 'delivered' | 'cancelled' | 'refunded' | 'problem';
export interface ShopAddress { name: string; phone: string; line: string; area: string; city: string; state: string; zip: string; hint: string }
export interface ShopLine { product: string; option: string; optionName: string; title: string; photo: string | null; price: number; count: number }
export interface ShopOrder { id: string; number: number; selling: boolean; pay: ShopPay; state: ShopState; items: ShopLine[]; subtotal: number; shipping: number; total: number; fee?: number; sent?: boolean; delivery: ShopDelivery; note: string; tracking: { carrier: string; number: string } | null; reason: string | null; /** Fotos de quien reportó el problema. */ photos?: string[]; test: boolean; storeName: string; createdAt: string; paidAt: string | null; shippedAt: string | null; closedAt: string | null; person: SocialPerson | null; address: ShopAddress | null }
export interface ShopOrderDetail extends ShopOrder { messages: Array<{ id: string; mine: boolean; body: string; createdAt: string }>; reviewed: string[] }
/** Problema de un pedido pagado, para quien modera. */
export interface ShopCase { id: string; number: number; total: number; reason: string | null; at: string; paidAt: string | null; shippedAt: string | null; delivery: ShopDelivery; tracking: ShopOrder['tracking']; photos: string[]; test: boolean; items: ShopLine[]; storeName: string; buyer: SocialPerson | null; seller: SocialPerson | null; messages: Array<{ id: string; from: 'buyer' | 'seller'; body: string; createdAt: string }> }
/** Lo que falta para cobrar con tarjeta. «null»: Stripe no deja comprobarlo desde aquí. */
export interface ShopReadiness { key: boolean; account: boolean | null; connect: boolean | null; webhook: boolean | null; plans: boolean | null }

/** Paqueterías de siempre y la página donde cada una rastrea. */
export const SHOP_CARRIERS = ['Estafeta', 'DHL', 'FedEx', 'UPS', 'Correos de México', 'Paquetexpress', 'Redpack'] as const;
export function trackingUrl(carrier: string, number: string): string | null {
  const code = encodeURIComponent(number.replace(/\s/g, ''));
  const name = carrier.toLowerCase().replace(/[^a-z]/g, '');
  return name.startsWith('dhl') ? `https://www.dhl.com/mx-es/home/tracking.html?tracking-id=${code}` : name.startsWith('fedex') ? `https://www.fedex.com/fedextrack/?trknbr=${code}` : name.startsWith('ups') ? `https://www.ups.com/track?tracknum=${code}`
    : name.startsWith('estafeta') ? 'https://www.estafeta.com/' : name.startsWith('paquetexpress') ? 'https://www.paquetexpress.com.mx/' : name.startsWith('redpack') ? 'https://www.redpack.com.mx/' : name.startsWith('correos') ? 'https://www.correosdemexico.gob.mx/' : null;
}
export type ShopPayments = 'live' | 'test' | 'off';
export interface ShopPanel { /** Nulo mientras no complete su registro. */ seller: SellerRecord | null; store: ShopStore | null; adult: boolean; linked: boolean; products: ShopCard[]; todo: number; month: { orders: number; sales: number }; held: number; sent: number; payments: ShopPayments; fee: number }

export const AD_PLACES = ['feed', 'shop'] as const;
export type AdPlace = typeof AD_PLACES[number];
/** Centavos por cada vez que una persona ve el anuncio. Igual que en la base (`ad_price`). */
export const AD_VIEW_PRICE = 6;
export const AD_MIN_BUDGET = 5_000;
export const AD_MIN_DAILY = 2_000;
export interface AdDay { day: string; views: number; people: number; opens: number; spent: number; orders: number; sales: number }
export interface AdCampaign { id: string; headline: string; body: string; places: AdPlace[]; fresh: boolean; daily: number; paid: number; spent: number; paused: boolean; hidden: boolean; createdAt: string; product: ShopCard | null; post: { id: string; body: string; photo: string | null } | null; days: AdDay[]; totals: Omit<AdDay, 'day' | 'spent'> }
export interface Ad { serve: string; id: string; headline: string; body: string; owner: SocialPerson; product?: ShopCard; post?: { id: string; photo: string | null; body: string } }

export const pesos = (cents: number, english = false): string => `$${(cents / 100).toLocaleString(english ? 'en-US' : 'es-MX', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const discount = (price: number, before: number | null): number => before && before > price ? Math.round((1 - price / before) * 100) : 0;
/** Lo escrito en un campo de precio, en centavos. */
export function parsePesos(text: string): number | null {
  const clean = text.replace(/[$\s,]/g, '');
  return /^\d{1,7}(?:\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}
export type AdStatus = 'review' | 'gone' | 'unpaid' | 'done' | 'paused' | 'active';
export const adStatus = (ad: AdCampaign): AdStatus => ad.hidden ? 'review' : !ad.product && !ad.post ? 'gone' : ad.paid === 0 ? 'unpaid' : ad.paid - ad.spent < AD_VIEW_PRICE ? 'done' : ad.paused ? 'paused' : 'active';

/** Lo que nunca se vende aquí, aunque la descripción lo disfrace. Sólo palabras inequívocas: lo demás lo revisan las personas. */
const PROHIBITED = /\b(?:esteroides?|anabolic[oa]s?|steroids?|anabolics?|testosterona|testosterone|trembolona|trenbolone|oxandrolona|anavar|winstrol|estanozolol|stanozolol|dianabol|clembuterol|clenbuterol|hormona de crecimiento|growth hormone|hgh|sarms?|ostarina|ostarine|rad-?140|ligandrol|dnp|dinitrofenol|efedrina|ephedrine|sibutramina|sibutramine|semaglutida|semaglutide|ozempic|wegovy|mounjaro|tirzepatida|tirzepatide|saxenda|liraglutida|insulina|insulin|viagra|sildenafil|cialis|tadalafil|tramadol|clonazepam|cocaina|cocaine|metanfetamina|marihuana|marijuana|pistolas?|municion|ammunition|vapes?|vapeadores?)\b/i;
/** Promesas de curación: la ley mexicana no las permite en alimentos ni suplementos. */
const CLAIMS = /\b(?:cura|curan|curar|cures?|sana|elimina) (?:la |el |los |las |tu |your |the )?(?:diabetes|cancer|hipertension|hypertension|artritis|arthritis|depresion|depression|ansiedad|anxiety|covid|vih|hiv|colesterol|cholesterol|enfermedad(?:es)?|disease)\b/i;
export type ShopRefusal = 'prohibited' | 'claim';
export function shopRefusal(text: string): ShopRefusal | null {
  const plain = text.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return PROHIBITED.test(plain) ? 'prohibited' : CLAIMS.test(plain) ? 'claim' : null;
}

export const orderNumber = (order: Pick<ShopOrder, 'number'>): string => `VS-${String(order.number).padStart(5, '0')}`;
export const openOrder = (state: ShopState): boolean => !['delivered', 'cancelled', 'refunded'].includes(state);

// ---------- Mercado: cuenta de compra y alta de vendedores ----------
export interface SavedAddress extends ShopAddress { id: string; label: string; main: boolean }
export interface SavedCard { id: string; brand: string; last4: string; month: number; year: number }
export type SellerKind = 'person' | 'business';
/** Datos privados del alta. Nunca se enseñan en la tienda. */
export interface SellerRecord { kind: SellerKind; legalName: string; rfc: string; phone: string; email: string; address: ShopAddress; categories: ShopCategory[]; since?: string }
export interface ShopAccount { adult: boolean; addresses: SavedAddress[]; orders: number; saved: number; registered: boolean; store: ShopStore | null; todo: number; payments: ShopPayments }
export interface ShopFront { offers: ShopCard[]; best: ShopCard[]; fresh: ShopCard[]; shelves: Array<{ category: ShopCategory; products: ShopCard[] }>; stores: Array<ShopStore & { photos: string[] }>; categories: Partial<Record<ShopCategory, number>> }

export interface ShopHints { titles: string[]; stores: ShopStore[] }

/** Forma y fecha de un RFC. No consulta al SAT: sólo evita errores al escribirlo. */
export function rfcProblem(text: string, kind: SellerKind): 'length' | 'form' | 'generic' | null {
  const rfc = text.replace(/[\s-]/g, '').toUpperCase();
  if (rfc.length !== (kind === 'person' ? 13 : 12)) return 'length';
  const parts = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})[A-Z0-9]{3}$/.exec(rfc);
  if (!parts || parts[1].length !== (kind === 'person' ? 4 : 3)) return 'form';
  if (/^X[AE]XX010101000$/.test(rfc)) return 'generic';
  const [month, day] = [Number(parts[3]), Number(parts[4])];
  const days = [31, Number(parts[2]) % 4 ? 28 : 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month < 1 || month > 12 || day < 1 || day > days[month - 1] ? 'form' : null;
}
export const cleanRfc = (text: string): string => text.replace(/[\s-]/g, '').toUpperCase();
export const MEXICAN_STATES = ['Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua', 'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas'];
