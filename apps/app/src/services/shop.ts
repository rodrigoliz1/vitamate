import { Browser } from '@capacitor/browser';
import type { SavedAddress, SavedCard, SellerRecord, ShopAccount, ShopFront, ShopHints, ProductReel, Ad, AdCampaign, AdPlace, ShopAddress, ShopCard, ShopDelivery, ShopDraft, ShopFilter, ShopOrder, ShopOrderDetail, ShopPanel, ShopPay, ShopPayments, ShopProduct, ShopStore } from '@vitamate/domain';
import { request } from './api';
import { isNativeIos } from './nativePlatform';

const send = <T>(method: string, path: string, body?: unknown) => request<T>(`/v1${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const get = <T>(path: string) => request<T>(`/v1${path}`);

export interface NewOrder { id: string; seller: string; pay: ShopPay; delivery: ShopDelivery; note: string; address: ShopAddress | null; items: Array<{ product: string; option: string; count: number; price: number }> }
export interface StoreDraft { name: string; about: string; place: string; photo: string | null; keepPhoto: boolean; paused: boolean }
export interface AdDraft { id: string; product: string | null; post: string | null; headline: string; body: string; places: AdPlace[]; fresh: boolean; daily: number; paused: boolean }
export type ShopReportReason = 'prohibited' | 'scam' | 'spam' | 'sexual' | 'violence' | 'other';

export const shopApi = {
  find: async (filter: ShopFilter, offset = 0) => (await send<{ products: ShopCard[] }>('POST', '/shop/find', { ...filter, offset })).products,
  product: (id: string) => get<ShopProduct>(`/shop/products/${id}`),
  productReels: async (id: string) => (await get<{ reels: ProductReel[] }>(`/shop/products/${id}/reels`)).reels,
  store: (id: string) => get<ShopStore>(`/shop/stores/${id}`),
  save: (id: string, on: boolean) => send('PUT', `/shop/saved/${id}`, { on }),
  ask: (product: string, id: string, body: string) => send('POST', `/shop/products/${product}/questions`, { id, body }),
  answer: (id: string, body: string) => send('POST', `/shop/questions/${id}/answer`, { body }),
  report: (type: 'product' | 'question' | 'ad', id: string, reason: ShopReportReason) => send('POST', '/shop/reports', { type, id, reason }),
  suggest: (text: string) => get<ShopHints>(`/shop/suggest?${new URLSearchParams({ q: text })}`),
  home: () => get<ShopFront>('/shop/home'),
  cards: async (ids: string[]) => ids.length ? (await send<{ products: ShopCard[] }>('POST', '/shop/cards', { ids })).products : [],
  account: () => get<ShopAccount>('/shop/account'),
  saveAddress: async ({ id, ...address }: SavedAddress) => (await send<{ addresses: SavedAddress[] }>('PUT', `/shop/addresses/${id}`, address)).addresses,
  removeAddress: async (id: string) => (await send<{ addresses: SavedAddress[] }>('DELETE', `/shop/addresses/${id}`)).addresses,
  paymentMethods: async () => (await get<{ cards: SavedCard[] }>('/shop/payment-methods')).cards,
  addCard: async () => (await send<{ url: string }>('POST', '/shop/payment-methods', {})).url,
  removeCard: (id: string) => send('DELETE', `/shop/payment-methods/${id}`),
  seller: async () => (await get<{ seller: SellerRecord | null }>('/shop/seller')).seller,
  saveSeller: async (seller: SellerRecord) => (await send<{ seller: SellerRecord }>('PUT', '/shop/seller', { ...seller, terms: true })).seller,
  order: (order: NewOrder) => send<{ order: ShopOrder; url: string | null }>('POST', '/shop/orders', order),
  orders: async (selling: boolean) => (await get<{ orders: ShopOrder[] }>(`/shop/orders?selling=${selling ? 1 : 0}`)).orders,
  orderDetail: (id: string) => get<ShopOrderDetail>(`/shop/orders/${id}`),
  payOrder: async (id: string) => (await send<{ url: string }>('POST', `/shop/orders/${id}/pay`, {})).url,
  step: (id: string, step: 'accept' | 'receive' | 'cancel' | 'refund' | 'ship' | 'problem', data: Record<string, unknown> = {}) => send('POST', `/shop/orders/${id}/step`, { step, ...data }),
  say: (id: string, message: string, body: string) => send('POST', `/shop/orders/${id}/messages`, { id: message, body }),
  review: (order: string, product: string, stars: number, body: string) => send('PUT', `/shop/orders/${order}/reviews/${product}`, { stars, body }),
  panel: () => get<ShopPanel>('/shop/panel'),
  saveStore: (store: StoreDraft) => send<ShopStore>('PUT', '/shop/store', { ...store, terms: true }),
  saveProduct: (product: ShopDraft) => send<{ id: string }>('PUT', '/shop/products', product),
  removeProduct: (id: string) => send('DELETE', `/shop/products/${id}`),
  sellerLink: async () => (await send<{ url: string }>('POST', '/shop/seller/link', {})).url,
  sellerDashboard: async () => (await send<{ url: string }>('POST', '/shop/seller/dashboard', {})).url,
  ads: () => get<{ ads: AdCampaign[]; payments: ShopPayments }>('/ads'),
  saveAd: (ad: AdDraft) => send<AdCampaign>('PUT', '/ads', ad),
  payAd: async (id: string, payment: string, amount: number) => (await send<{ url: string }>('POST', `/ads/${id}/pay`, { payment, amount })).url,
  syncAd: async (session: string) => (await send<{ paid: boolean }>('POST', '/ads/sync', { session })).paid,
  closeAd: async (id: string) => (await send<{ refunded: number }>('DELETE', `/ads/${id}`)).refunded,
  showAds: async (place: AdPlace, count: number) => (await get<{ ads: Ad[] }>(`/ads/show?place=${place}&count=${count}`)).ads,
  seen: (serve: string, opened = false) => send('POST', '/ads/seen', { serve, opened }),
  hideAd: (id: string) => send('POST', `/ads/${id}/hide`, {}),
};

/** Abre la página de Stripe. En iPhone espera a que se cierre, y se cierra sola cuando `paid` confirma; en la web, la misma pestaña va y regresa. */
export async function openPayment(url: string, paid?: () => Promise<boolean>): Promise<void> {
  if (!isNativeIos) { window.location.assign(url); await new Promise(() => undefined); }
  let done = () => undefined as void;
  const closed = new Promise<void>((resolve) => { done = resolve; });
  const listener = await Browser.addListener('browserFinished', () => done());
  const timer = paid && window.setInterval(() => { void paid().then((yes) => { if (yes) { window.clearInterval(timer); void Browser.close().catch(() => undefined); done(); } }, () => undefined); }, 4_000);
  try { await Browser.open({ url }); await closed; } finally { window.clearInterval(timer); void listener.remove(); }
}
export const orderPaid = (id: string) => async (): Promise<boolean> => (await shopApi.orderDetail(id)).state !== 'unpaid';
