import { requireSupabase } from '../services/supabase.js';

export type BillingStatus = 'free' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete' | 'incomplete_expired' | 'paused';
export interface Entitlement {
  userId: string;
  plan: 'free' | 'premium';
  status: BillingStatus;
  billingInterval: 'month' | 'year' | null;
  currentPeriodEnd: string | null;
  trialEnd: string | null;
  trialUsed: boolean;
  cancelAtPeriodEnd: boolean;
  stripeCustomerId: string | null;
  source: 'none' | 'stripe' | 'apple';
  appleProductId: string | null;
  appleTransactionId: string | null;
  promoTrialStatus: 'unclaimed' | 'active' | 'expired';
  promoTrialClaimedAt: string | null;
  promoTrialEndsAt: string | null;
}

const selectFields = 'user_id, plan, status, billing_interval, current_period_end, trial_end, trial_used, cancel_at_period_end, stripe_customer_id, source, apple_product_id, apple_transaction_id, promo_trial_status, promo_trial_claimed_at, promo_trial_ends_at';

function map(row: Record<string, unknown>): Entitlement {
  return {
    userId: String(row.user_id),
    plan: row.plan === 'premium' ? 'premium' : 'free',
    status: row.status as BillingStatus,
    billingInterval: row.billing_interval === 'month' || row.billing_interval === 'year' ? row.billing_interval : null,
    currentPeriodEnd: typeof row.current_period_end === 'string' ? row.current_period_end : null,
    trialEnd: typeof row.trial_end === 'string' ? row.trial_end : null,
    trialUsed: row.trial_used === true,
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    stripeCustomerId: typeof row.stripe_customer_id === 'string' ? row.stripe_customer_id : null,
    source: row.source === 'stripe' || row.source === 'apple' ? row.source : 'none',
    appleProductId: typeof row.apple_product_id === 'string' ? row.apple_product_id : null,
    appleTransactionId: typeof row.apple_transaction_id === 'string' ? row.apple_transaction_id : null,
    promoTrialStatus: row.promo_trial_status === 'active' || row.promo_trial_status === 'expired' ? row.promo_trial_status : 'unclaimed',
    promoTrialClaimedAt: typeof row.promo_trial_claimed_at === 'string' ? row.promo_trial_claimed_at : null,
    promoTrialEndsAt: typeof row.promo_trial_ends_at === 'string' ? row.promo_trial_ends_at : null,
  };
}

export async function getEntitlement(userId: string): Promise<Entitlement> {
  const db = requireSupabase();
  const { error: expirationError } = await db.rpc('expire_promotional_trial', { p_user_id: userId });
  if (expirationError) throw expirationError;
  const { data, error } = await db.from('subscription_entitlements').select(selectFields).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (data) return map(data);
  const { data: created, error: createError } = await db.from('subscription_entitlements').insert({ user_id: userId }).select(selectFields).single();
  if (createError) throw createError;
  return map(created);
}

export async function claimPromotionalTrial(userId: string, days = 5): Promise<Entitlement> {
  const { data, error } = await requireSupabase().rpc('claim_promotional_trial', {
    p_user_id: userId,
    p_days: days,
  });
  if (error) throw error;
  if (data !== true) {
    throw Object.assign(new Error('Esta cuenta ya utilizó su regalo Premium o no es elegible.'), {
      statusCode: 409,
      code: 'PROMO_TRIAL_NOT_ELIGIBLE',
    });
  }
  return getEntitlement(userId);
}

export async function isPremium(userId: string): Promise<boolean> {
  const entitlement = await getEntitlement(userId);
  if (entitlement.plan !== 'premium' || !['trialing', 'active'].includes(entitlement.status)) return false;
  return !entitlement.currentPeriodEnd || Date.parse(entitlement.currentPeriodEnd) > Date.now();
}

export async function requirePremium(userId: string): Promise<void> {
  if (!await isPremium(userId)) {
    throw Object.assign(new Error('Esta función requiere VITAMATE Premium.'), { statusCode: 402, code: 'PREMIUM_REQUIRED' });
  }
}

export async function customerIdForUser(userId: string): Promise<string | null> {
  const { data, error } = await requireSupabase().from('billing_customers').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.stripe_customer_id ?? null;
}

export async function saveCustomer(userId: string, stripeCustomerId: string): Promise<void> {
  const now = new Date().toISOString();
  const db = requireSupabase();
  const { error } = await db.from('billing_customers').upsert({ user_id: userId, stripe_customer_id: stripeCustomerId, updated_at: now });
  if (error) throw error;
  const { error: entitlementError } = await db.from('subscription_entitlements').upsert({ user_id: userId, stripe_customer_id: stripeCustomerId, updated_at: now }, { onConflict: 'user_id' });
  if (entitlementError) throw entitlementError;
}

export async function userIdForCustomer(stripeCustomerId: string): Promise<string | null> {
  const { data, error } = await requireSupabase().from('billing_customers').select('user_id').eq('stripe_customer_id', stripeCustomerId).maybeSingle();
  if (error) throw error;
  return data?.user_id ?? null;
}

/** ¿Este aviso de un cobro terminado apagaría un acceso que otro proveedor (o el regalo) mantiene vigente? */
export function endsAnotherAccess(existing: Entitlement, incoming: { source: 'stripe' | 'apple'; active: boolean }, now = Date.now()): boolean {
  const current = existing.plan === 'premium' && ['trialing', 'active'].includes(existing.status) && (!existing.currentPeriodEnd || Date.parse(existing.currentPeriodEnd) > now);
  return !incoming.active && current && existing.source !== incoming.source;
}

/** Al restaurar, Apple entrega también periodos viejos: uno vencido no apaga el que está vigente. */
export function isStaleApplePeriod(existing: Entitlement, incoming: { active: boolean; transactionId: string; currentPeriodEnd: string }, now = Date.now()): boolean {
  if (incoming.active || existing.source !== 'apple' || existing.plan !== 'premium' || !existing.currentPeriodEnd) return false;
  return Date.parse(existing.currentPeriodEnd) > now && existing.appleTransactionId !== incoming.transactionId && Date.parse(incoming.currentPeriodEnd) < Date.parse(existing.currentPeriodEnd);
}

export async function upsertSubscription(input: {
  userId: string; status: BillingStatus; stripeCustomerId: string; subscriptionId: string;
  priceId: string | null; billingInterval: 'month' | 'year' | null;
  currentPeriodEnd: string | null; trialEnd: string | null; cancelAtPeriodEnd: boolean;
}): Promise<void> {
  const premium = ['trialing', 'active'].includes(input.status)
    && (!input.currentPeriodEnd || Date.parse(input.currentPeriodEnd) > Date.now());
  if (!premium && endsAnotherAccess(await getEntitlement(input.userId), { source: 'stripe', active: false })) return;
  const payload: Record<string, unknown> = {
    user_id: input.userId,
    plan: premium ? 'premium' : 'free',
    status: input.status,
    billing_interval: input.billingInterval,
    stripe_customer_id: input.stripeCustomerId,
    stripe_subscription_id: input.subscriptionId,
    stripe_price_id: input.priceId,
    current_period_end: input.currentPeriodEnd,
    trial_end: input.trialEnd,
    cancel_at_period_end: input.cancelAtPeriodEnd,
    source: 'stripe',
    updated_at: new Date().toISOString(),
  };
  // Nunca se revierte trial_used: una prueba utilizada sigue consumida aunque
  // la suscripción posterior ya no tenga trial_end.
  if (input.trialEnd !== null) payload.trial_used = true;
  const { error } = await requireSupabase().from('subscription_entitlements').upsert(payload, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function upsertAppleSubscription(input: {
  userId: string;
  originalTransactionId: string;
  transactionId: string;
  productId: string;
  environment: string;
  billingInterval: 'month' | 'year';
  currentPeriodEnd: string;
  active: boolean;
  trialUsed: boolean;
  cancelAtPeriodEnd?: boolean;
}): Promise<void> {
  const db = requireSupabase();
  const existingEntitlement = await getEntitlement(input.userId);
  const { data: owner, error: ownerError } = await db.from('apple_purchase_accounts').select('user_id').eq('original_transaction_id', input.originalTransactionId).maybeSingle();
  if (ownerError) throw ownerError;
  if (owner && owner.user_id !== input.userId) {
    throw Object.assign(new Error('Esta compra de App Store ya está vinculada a otra cuenta VITAMATE.'), { statusCode: 409, code: 'APPLE_PURCHASE_ALREADY_LINKED' });
  }
  const now = new Date().toISOString();
  const { error: mappingError } = await db.from('apple_purchase_accounts').upsert({
    original_transaction_id: input.originalTransactionId,
    user_id: input.userId,
    product_id: input.productId,
    environment: input.environment,
    updated_at: now,
  }, { onConflict: 'original_transaction_id' });
  if (mappingError) throw mappingError;
  if (endsAnotherAccess(existingEntitlement, { source: 'apple', active: input.active })) return;
  if (isStaleApplePeriod(existingEntitlement, input)) return;
  const { error } = await db.from('subscription_entitlements').upsert({
    user_id: input.userId,
    plan: input.active ? 'premium' : 'free',
    status: input.active ? 'active' : 'canceled',
    billing_interval: input.billingInterval,
    current_period_end: input.currentPeriodEnd,
    trial_used: existingEntitlement.trialUsed || input.trialUsed,
    cancel_at_period_end: input.cancelAtPeriodEnd ?? false,
    source: 'apple',
    apple_original_transaction_id: input.originalTransactionId,
    apple_transaction_id: input.transactionId,
    apple_product_id: input.productId,
    apple_environment: input.environment,
    updated_at: now,
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function userIdForAppleOriginalTransaction(originalTransactionId: string): Promise<string | null> {
  const { data, error } = await requireSupabase().from('apple_purchase_accounts').select('user_id').eq('original_transaction_id', originalTransactionId).maybeSingle();
  if (error) throw error;
  return data?.user_id ?? null;
}

/** Un aviso se toma por dos minutos: si el proceso murió a la mitad, el siguiente intento lo retoma. */
const CLAIM_MS = 2 * 60_000;
type EventClaim = 'mine' | 'done' | 'busy';
const EVENTS = { stripe: { table: 'stripe_webhook_events', id: 'event_id', type: 'event_type' }, apple: { table: 'apple_webhook_events', id: 'notification_uuid', type: 'notification_type' } } as const;
export async function claimBillingEvent(provider: keyof typeof EVENTS, id: string, type: string): Promise<EventClaim> {
  const { table, id: key, type: kind } = EVENTS[provider];
  const db = requireSupabase();
  const now = new Date();
  const { error } = await db.from(table).insert({ [key]: id, [kind]: type, processed_at: now.toISOString() });
  if (!error) return 'mine';
  if (error.code !== '23505') throw error;
  const { data, error: failed } = await db.from(table).update({ processed_at: now.toISOString() }).eq(key, id).is('done_at', null).lt('processed_at', new Date(now.getTime() - CLAIM_MS).toISOString()).select(key);
  if (failed) throw failed;
  if (data.length) return 'mine';
  const { data: known, error: unread } = await db.from(table).select('done_at').eq(key, id).maybeSingle();
  if (unread) throw unread;
  return (known as { done_at: string | null } | null)?.done_at ? 'done' : 'busy';
}
export async function finishBillingEvent(provider: keyof typeof EVENTS, id: string): Promise<void> {
  const { table, id: key } = EVENTS[provider];
  const { error } = await requireSupabase().from(table).update({ done_at: new Date().toISOString() }).eq(key, id);
  if (error) throw error;
}
export async function releaseBillingEvent(provider: keyof typeof EVENTS, id: string): Promise<void> {
  const { table, id: key } = EVENTS[provider];
  const { error } = await requireSupabase().from(table).delete().eq(key, id);
  if (error) throw error;
}
