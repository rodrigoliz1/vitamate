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
export interface ShopOrder { id: string; number: number; selling: boolean; pay: ShopPay; state: ShopState; items: ShopLine[]; subtotal: number; shipping: number; total: number; fee?: number; sent?: boolean; delivery: ShopDelivery; note: string; tracking: { carrier: string; number: string } | null; reason: string | null; test: boolean; storeName: string; createdAt: string; paidAt: string | null; shippedAt: string | null; closedAt: string | null; person: SocialPerson | null; address: ShopAddress | null }
export interface ShopOrderDetail extends ShopOrder { messages: Array<{ id: string; mine: boolean; body: string; createdAt: string }>; reviewed: string[] }
export type ShopPayments = 'live' | 'test' | 'off';
export interface ShopPanel { store: ShopStore | null; adult: boolean; linked: boolean; products: ShopCard[]; todo: number; month: { orders: number; sales: number }; held: number; sent: number; payments: ShopPayments; fee: number }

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
