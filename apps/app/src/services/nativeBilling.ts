import { keepLocal } from './keep';
import { Capacitor } from '@capacitor/core';
import { NativePurchases, PURCHASE_TYPE, type Transaction } from '@capgo/native-purchases';
import { createBillingPortal, createCheckout, createVoiceCheckout, verifyApplePurchase, verifyAppleVoicePurchase, type BillingOffer, type VoiceCreditBalance, type VoiceCreditOffer } from './api';

export const nativeBilling = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
export const APPLE_PRODUCT_IDS = {
  month: 'mx.vitamate.premium.monthly',
  year: 'mx.vitamate.premium.annual',
} as const;
export const APPLE_VOICE_PRODUCT_IDS = { voice_5: 'mx.vitamate.voice.5', voice_10: 'mx.vitamate.voice.10', voice_30: 'mx.vitamate.voice.30', voice_60: 'mx.vitamate.voice.60' } as const;

/** La persona cerró la hoja de compra: no es un error que haya que mostrar. */
export const isCancelled = (reason: unknown) => (reason as { code?: string } | null)?.code === 'PURCHASE_CANCELLED';
function storeError(reason: unknown): Error {
  const message = reason instanceof Error ? reason.message : String((reason as { message?: string } | null)?.message ?? '');
  if (/cancel/i.test(message)) return Object.assign(new Error('Compra cancelada.'), { code: 'PURCHASE_CANCELLED' });
  if (/pending/i.test(message)) return new Error('Tu compra espera aprobación. En cuanto Apple la confirme se activará sola.');
  if (/cannot find product/i.test(message)) return new Error('Este producto todavía no está disponible en App Store.');
  return new Error('App Store no pudo completar la compra. Inténtalo de nuevo; no se hizo ningún cargo si no recibiste confirmación.');
}

/** Compras de minutos que Apple ya cobró y el servidor todavía no confirma. */
const PENDING_KEY = 'vitamate.voice.pending.v1';
interface PendingPurchase { userId: string; transactionId: string; jwsRepresentation: string }
function pendingPurchases(): PendingPurchase[] { try { return JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? '[]') as PendingPurchase[]; } catch { return []; } }
const keepPending = (list: PendingPurchase[]) => keepLocal(PENDING_KEY, JSON.stringify(list));

async function settleVoice(purchase: PendingPurchase): Promise<VoiceCreditBalance> {
  // Primero se anota: si la app se cierra o falla la red, se confirma al volver.
  keepPending([...pendingPurchases().filter(({ transactionId }) => transactionId !== purchase.transactionId), purchase]);
  const forget = () => keepPending(pendingPurchases().filter(({ transactionId }) => transactionId !== purchase.transactionId));
  try {
    const { voiceBalance } = await verifyAppleVoicePurchase({ transactionId: purchase.transactionId, jwsRepresentation: purchase.jwsRepresentation });
    await NativePurchases.acknowledgePurchase({ purchaseToken: purchase.transactionId }).catch(() => undefined);
    forget();
    return voiceBalance;
  } catch (reason) {
    if (['INVALID_APPLE_PRODUCT', 'APPLE_ACCOUNT_MISMATCH', 'INVALID_APPLE_TRANSACTION'].includes((reason as { code?: string }).code ?? '')) { forget(); throw reason; }
    throw new Error('Apple recibió tu compra, pero no pudimos confirmarla. Tus minutos se abonarán solos en cuanto haya conexión.');
  }
}

/** Confirma lo que quedó a medias y escucha compras aprobadas fuera de la app. */
export function watchPurchases(userId: string, on: { voice(balance: VoiceCreditBalance): void; subscription(): void }): () => void {
  if (!nativeBilling) return () => undefined;
  let live = true;
  const flush = async () => {
    for (const purchase of pendingPurchases().filter((item) => item.userId === userId)) {
      try { const balance = await settleVoice(purchase); if (live) on.voice(balance); } catch { /* Se intenta de nuevo al volver. */ }
    }
  };
  void flush();
  const listener = NativePurchases.addListener('transactionUpdated', (transaction) => {
    if (!live || !transaction.jwsRepresentation) return;
    if ((Object.values(APPLE_VOICE_PRODUCT_IDS) as string[]).includes(transaction.productIdentifier)) void settleVoice({ userId, transactionId: transaction.transactionId, jwsRepresentation: transaction.jwsRepresentation }).then((balance) => { if (live) on.voice(balance); }, () => undefined);
    else void verify(transaction).then(() => { if (live) on.subscription(); }, () => undefined);
  });
  const resume = () => void flush();
  window.addEventListener('vitamate:native-resume', resume);
  window.addEventListener('online', resume);
  return () => { live = false; void listener.then((handle) => handle.remove()); window.removeEventListener('vitamate:native-resume', resume); window.removeEventListener('online', resume); };
}

async function verify(transaction: Transaction) {
  if (!transaction.jwsRepresentation) throw new Error('Apple no devolvió una compra verificable. Intenta restaurar tus compras.');
  return verifyApplePurchase({ transactionId: transaction.transactionId, jwsRepresentation: transaction.jwsRepresentation });
}

export async function loadBillingOffers(webOffers: BillingOffer[]): Promise<BillingOffer[]> {
  if (!nativeBilling) return webOffers;
  try {
    const { products } = await NativePurchases.getProducts({ productIdentifiers: Object.values(APPLE_PRODUCT_IDS), productType: PURCHASE_TYPE.SUBS });
    const nativeOffers = (['month', 'year'] as const).flatMap((interval) => {
      const product = products.find((item) => item.identifier === APPLE_PRODUCT_IDS[interval]);
      return product ? [{ interval, amount: Math.round(product.price * 100), currency: product.currencyCode, displayPrice: product.priceString, trialAvailable: Boolean(product.introductoryPrice) }] : [];
    });
    return nativeOffers;
  } catch {
    return [];
  }
}

export async function loadVoiceOffers(webOffers: VoiceCreditOffer[]): Promise<VoiceCreditOffer[]> {
  if (!nativeBilling) return webOffers;
  try {
    const { products } = await NativePurchases.getProducts({ productIdentifiers: Object.values(APPLE_VOICE_PRODUCT_IDS), productType: PURCHASE_TYPE.INAPP });
    return webOffers.flatMap((offer) => {
      const product = products.find((item) => item.identifier === offer.appleProductId);
      return product ? [{ ...offer, amount: Math.round(product.price * 100), currency: product.currencyCode, displayPrice: product.priceString }] : [];
    });
  } catch { return []; }
}

export async function purchaseVoiceTime(offer: VoiceCreditOffer, userId: string): Promise<{ native: boolean; voiceBalance?: VoiceCreditBalance }> {
  if (!nativeBilling) {
    window.location.assign((await createVoiceCheckout(offer.id, window.location.origin)).url);
    return { native: false };
  }
  const transaction = await NativePurchases.purchaseProduct({ productIdentifier: offer.appleProductId, productType: PURCHASE_TYPE.INAPP, appAccountToken: userId, isConsumable: true, autoAcknowledgePurchases: false }).catch((reason: unknown) => { throw storeError(reason); });
  if (!transaction.jwsRepresentation) throw new Error('Apple no devolvió una compra verificable. Inténtalo nuevamente.');
  return { native: true, voiceBalance: await settleVoice({ userId, transactionId: transaction.transactionId, jwsRepresentation: transaction.jwsRepresentation }) };
}

export async function startSubscription(interval: 'month' | 'year', userId: string): Promise<{ native: boolean; entitlement?: Awaited<ReturnType<typeof verify>>['entitlement'] }> {
  if (!nativeBilling) {
    const { url } = await createCheckout(interval, window.location.origin).catch((reason: unknown) => {
      // Ya hay una suscripción con el pago atorado: se arregla en el portal, no con otra compra.
      if ((reason as { code?: string }).code === 'SUBSCRIPTION_PAYMENT_DUE') return createBillingPortal(window.location.origin);
      throw reason;
    });
    window.location.assign(url);
    return { native: false };
  }
  const transaction = await NativePurchases.purchaseProduct({ productIdentifier: APPLE_PRODUCT_IDS[interval], productType: PURCHASE_TYPE.SUBS, appAccountToken: userId }).catch((reason: unknown) => { throw storeError(reason); });
  const result = await verify(transaction);
  return { native: true, entitlement: result.entitlement };
}

export async function restoreSubscriptions(userId: string) {
  if (!nativeBilling) throw new Error('La restauración de App Store sólo está disponible en iPhone.');
  await NativePurchases.restorePurchases();
  const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.SUBS, appAccountToken: userId, onlyCurrentEntitlements: true });
  const relevant = purchases.filter((purchase) => Object.values(APPLE_PRODUCT_IDS).includes(purchase.productIdentifier as (typeof APPLE_PRODUCT_IDS)[keyof typeof APPLE_PRODUCT_IDS]));
  if (!relevant.length) throw new Error('No encontramos una suscripción vigente para esta cuenta de Apple.');
  let result;
  for (const purchase of relevant) result = await verify(purchase);
  return result!;
}

export async function manageSubscription(): Promise<void> {
  if (nativeBilling) return NativePurchases.manageSubscriptions();
  window.location.assign((await createBillingPortal(window.location.origin)).url);
}
