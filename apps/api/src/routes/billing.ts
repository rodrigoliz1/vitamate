import type { FastifyInstance, FastifyRequest } from 'fastify';
import Stripe from 'stripe';
import { z } from 'zod';
import { checkoutOrigins, config, isLocalDevelopmentOrigin } from '../config.js';
import { claimBillingEvent, claimPromotionalTrial, customerIdForUser, getEntitlement, grantLicense, isPremium, revokeLicense, finishBillingEvent, releaseBillingEvent, saveCustomer, upsertSubscription, upsertAppleSubscription, userIdForCustomer, userIdForAppleOriginalTransaction, type BillingStatus } from '../repositories/billingRepository.js';
import { appleInterval, verifyAppleNotification, verifyAppleRenewalInfo, verifyAppleTransaction } from '../services/appleStore.js';
import { requireUser } from '../services/auth.js';
import { requireSupabase } from '../services/supabase.js';
import { getVoiceCreditBalance, grantVoiceCredit, revokeVoiceCredit, VOICE_CREDIT_PACKAGES, voicePackage, voicePackageForAppleProduct } from '../repositories/voiceCreditsRepository.js';
import { stripeCustomerFor } from '../services/stripeCustomer.js';
import { LICENSES, licensePlan } from '../services/premiumPlans.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { paymentsAreLive, paymentsFor, refundedOutside, settleSession } from '../services/shopMoney.js';
import { promotionalTrialOffer } from '../services/promotionalTrial.js';

const stripe = config.STRIPE_SECRET_KEY ? new Stripe(config.STRIPE_SECRET_KEY) : null;
let offersCache: {
  expiresAt: number;
  offers: Array<{
    interval: 'month' | 'year';
    amount: number;
    currency: string;
  }>;
} | null = null;

function requireStripe(): Stripe {
  if (!stripe || !config.STRIPE_PRICE_MONTHLY || !config.STRIPE_PRICE_ANNUAL) {
    throw Object.assign(new Error('Los pagos todavía no están configurados.'), {
      statusCode: 503,
      code: 'BILLING_NOT_CONFIGURED',
    });
  }
  return stripe;
}

const subscriptionsConfigured = Boolean(stripe && config.STRIPE_PRICE_MONTHLY && config.STRIPE_PRICE_ANNUAL);

/** Sin los precios de Stripe se conservan los últimos: el acceso de la persona no depende de ellos. */
async function subscriptionOffers(onError: (error: unknown) => void) {
  if (!subscriptionsConfigured) return [];
  if (offersCache && offersCache.expiresAt > Date.now()) return offersCache.offers;
  const prices = await Promise.all([config.STRIPE_PRICE_MONTHLY!, config.STRIPE_PRICE_ANNUAL!].map((price) => stripe!.prices.retrieve(price))).catch((error: unknown) => { onError(error); return null; });
  if (!prices) return offersCache?.offers ?? [];
  const offers = prices.map((price, index) => ({ interval: index ? 'year' as const : 'month' as const, amount: price.unit_amount ?? 0, currency: price.currency }));
  offersCache = { offers, expiresAt: Date.now() + 15 * 60_000 };
  return offers;
}

/** Con claves de prueba, una tarjeta de prueba daría Premium gratis a cualquiera. */
function requireSales(userId: string): Stripe {
  const client = requireStripe();
  if (paymentsFor(userId) === 'off') throw Object.assign(new Error('Los pagos en la web abren muy pronto. Todavía no se hizo ningún cargo.'), { statusCode: 503, code: 'PAYMENTS_NOT_OPEN', exposeMessage: true });
  return client;
}

/** Se paga desde la app web o desde vitamate.mx, y se vuelve a la misma página. */
const returning = z.object({ returnUrl: z.string().url().optional(), page: z.enum(['cuenta', 'comprar']).default('cuenta') });

const paymentId = (value: string | { id: string } | null) => typeof value === 'string' ? value : value?.id ?? null;
async function grantStripeLicense(session: Stripe.Checkout.Session): Promise<void> {
  const plan = licensePlan(session.metadata?.plan);
  const userId = session.client_reference_id ?? session.metadata?.vitamate_user_id;
  if (!plan || !userId) return;
  // Los meses son los que se vendieron, aunque el catálogo cambie entre el pago y el aviso.
  await grantLicense({ userId, plan: plan.id, months: Number(session.metadata?.months) || plan.months, amount: session.amount_total ?? plan.amount, currency: session.currency ?? plan.currency, session: session.id, payment: paymentId(session.payment_intent) });
}

function isoFromUnix(value: number | null | undefined): string | null {
  return typeof value === 'number' ? new Date(value * 1000).toISOString() : null;
}

function customerId(value: string | Stripe.Customer | Stripe.DeletedCustomer | null): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

async function projectSubscription(incoming: Stripe.Subscription): Promise<void> {
  const customer = customerId(incoming.customer);
  if (!customer) return;
  // El fin de una suscripción vieja no apaga la que la reemplazó.
  const subscription = ACTIVE.includes(incoming.status) ? incoming : await stripeSubscriptionForCustomer(customer) ?? incoming;
  const userId = subscription.metadata.vitamate_user_id || (await userIdForCustomer(customer));
  if (!userId) return;
  await saveCustomer(userId, customer);
  const item = subscription.items.data[0];
  const interval = item?.price.recurring?.interval;
  await upsertSubscription({
    userId,
    status: subscription.status as BillingStatus,
    stripeCustomerId: customer,
    subscriptionId: subscription.id,
    priceId: item?.price.id ?? null,
    billingInterval: interval === 'month' || interval === 'year' ? interval : null,
    currentPeriodEnd: isoFromUnix(item?.current_period_end),
    trialEnd: isoFromUnix(subscription.trial_end),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  });
}

const stripeCustomer = (userId: string) => stripeCustomerFor(requireStripe(), userId);

const ACTIVE = ['trialing', 'active'];
/** Con el cobro atorado la suscripción sigue viva: otra igual cobraría dos veces. */
const UNPAID = ['past_due', 'unpaid', 'paused'];

async function stripeSubscriptionForCustomer(customer: string, statuses = ACTIVE): Promise<Stripe.Subscription | null> {
  const subscriptions = await requireStripe().subscriptions.list({
    customer,
    status: 'all',
    limit: 20,
  });
  return subscriptions.data.filter((subscription) => statuses.includes(subscription.status)).sort((a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status) || b.created - a.created)[0] ?? null;
}

async function grantStripeVoice(session: Stripe.Checkout.Session): Promise<void> {
  const selected = voicePackage(session.metadata?.package_id ?? '');
  const userId = session.client_reference_id ?? session.metadata?.vitamate_user_id;
  if (!selected || !userId) return;
  await grantVoiceCredit({ userId, provider: 'stripe', reference: session.id, packageId: selected.id, seconds: selected.seconds, amount: selected.amount, currency: selected.currency });
}

async function projectAppleTransaction(transaction: Awaited<ReturnType<typeof verifyAppleTransaction>>, expectedUserId?: string, renewal?: Awaited<ReturnType<typeof verifyAppleRenewalInfo>>): Promise<string> {
  const interval = appleInterval(transaction.productId);
  if (!interval || !transaction.originalTransactionId || !transaction.transactionId || !transaction.expiresDate) {
    throw Object.assign(new Error('La transacción no corresponde a un producto VITAMATE Premium.'), { statusCode: 400, code: 'INVALID_APPLE_PRODUCT' });
  }
  const mappedUserId = await userIdForAppleOriginalTransaction(transaction.originalTransactionId);
  const userId = expectedUserId ?? mappedUserId ?? transaction.appAccountToken;
  if (!userId) {
    throw Object.assign(new Error('La compra no corresponde a esta cuenta VITAMATE.'), { statusCode: 403, code: 'APPLE_ACCOUNT_MISMATCH' });
  }
  if (expectedUserId && transaction.appAccountToken && transaction.appAccountToken !== expectedUserId) {
    // Al borrar una cuenta Apple no cancela automáticamente su suscripción.
    // Permitimos restaurarla en una cuenta nueva sólo si el UUID original ya
    // no existe; una cuenta activa conserva la exclusividad de la compra.
    const { data: originalAccount } = await requireSupabase().auth.admin.getUserById(transaction.appAccountToken);
    if (originalAccount.user) {
      throw Object.assign(new Error('La compra no corresponde a esta cuenta VITAMATE.'), { statusCode: 403, code: 'APPLE_ACCOUNT_MISMATCH' });
    }
  }
  if (mappedUserId && mappedUserId !== userId) {
    throw Object.assign(new Error('Esta compra ya está vinculada a otra cuenta VITAMATE.'), { statusCode: 409, code: 'APPLE_PURCHASE_ALREADY_LINKED' });
  }
  const accessEnd = Math.max(transaction.expiresDate, renewal?.gracePeriodExpiresDate ?? 0);
  const active = !transaction.revocationDate && !transaction.isUpgraded && accessEnd > Date.now();
  await upsertAppleSubscription({
    userId,
    originalTransactionId: transaction.originalTransactionId,
    transactionId: transaction.transactionId,
    productId: transaction.productId!,
    environment: String(transaction.environment ?? 'Unknown'),
    billingInterval: interval,
    currentPeriodEnd: new Date(accessEnd).toISOString(),
    active,
    trialUsed: transaction.offerType === 1 || renewal?.offerType === 1,
    cancelAtPeriodEnd: renewal?.autoRenewStatus === 0,
  });
  return userId;
}

export function checkoutReturnUrl(value: string | undefined): string {
  const fallback = new URL(config.PUBLIC_APP_URL);
  if (!value) return fallback.origin;
  let candidate: URL;
  try {
    candidate = new URL(value);
  } catch {
    throw Object.assign(new Error('La dirección de regreso no es válida.'), {
      statusCode: 400,
      code: 'INVALID_RETURN_URL',
    });
  }
  const allowed = checkoutOrigins.has(candidate.origin) || (process.env.NODE_ENV !== 'production' && isLocalDevelopmentOrigin(candidate.origin));
  if (!allowed || (candidate.protocol !== 'http:' && candidate.protocol !== 'https:')) {
    throw Object.assign(new Error('La dirección de regreso no está autorizada.'), { statusCode: 400, code: 'RETURN_URL_NOT_ALLOWED' });
  }
  return candidate.origin;
}

export async function billingRoutes(app: FastifyInstance) {
  /** Catálogo público de vitamate.mx. `open` dice si ya se cobra de verdad. */
  app.get('/v1/billing/plans', async (request, reply) => {
    const offers = await subscriptionOffers((error) => request.log.warn({ err: error }, 'No fue posible leer los precios de Stripe'));
    void reply.header('cache-control', 'public, max-age=60, s-maxage=300');
    return { open: paymentsAreLive && subscriptionsConfigured, offers, licenses: LICENSES, giftDays: config.PROMO_TRIAL_ENABLED ? 5 : 0 };
  });

  app.post('/v1/billing/license/checkout', async (request) => {
    const { userId } = await requireUser(request);
    const { plan: id, returnUrl, page } = returning.extend({ plan: z.enum(['license_3', 'license_6', 'license_12']) }).parse(request.body);
    const client = requireSales(userId);
    if (!await allowPersistentRequest(`checkout:${userId}`, 10, 10 * 60_000)) throw Object.assign(new Error('Espera unos minutos antes de intentar otro pago.'), { statusCode: 429, code: 'RATE_LIMITED', exposeMessage: true });
    const plan = licensePlan(id)!;
    const current = await getEntitlement(userId);
    const renews = await isPremium(userId) && !current.cancelAtPeriodEnd && (current.source === 'stripe' || current.source === 'apple');
    if (renews) throw Object.assign(new Error('Tu suscripción se renueva sola. Cancela la renovación primero para no pagar dos veces; la licencia empezará cuando termine tu periodo.'), { statusCode: 409, code: 'SUBSCRIPTION_RENEWS', exposeMessage: true });
    const customer = await stripeCustomer(userId);
    if (await stripeSubscriptionForCustomer(customer, UNPAID)) throw Object.assign(new Error('Tu suscripción tiene un pago pendiente. Actualiza tu forma de pago o cancélala antes de comprar una licencia.'), { statusCode: 409, code: 'SUBSCRIPTION_PAYMENT_DUE', exposeMessage: true });
    const back = `${checkoutReturnUrl(returnUrl)}/${page}`;
    const metadata = { vitamate_kind: 'premium_license', vitamate_user_id: userId, plan: plan.id, months: String(plan.months) };
    const session = await client.checkout.sessions.create({
      mode: 'payment',
      customer,
      client_reference_id: userId,
      line_items: [{ quantity: 1, price_data: { currency: plan.currency, unit_amount: plan.amount, product_data: { name: `VITAMATE Premium, ${plan.months} meses`, description: 'Un solo pago. No se renueva.' } } }],
      success_url: `${back}?licencia=lista&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${back}?licencia=cancelada`,
      metadata,
      payment_intent_data: { metadata },
    });
    if (!session.url) throw new Error('Stripe no devolvió una dirección de pago.');
    return { url: session.url };
  });

  app.post('/v1/billing/license/reconcile', async (request) => {
    const { userId } = await requireUser(request);
    const { sessionId } = z.object({ sessionId: z.string().regex(/^cs_(?:test_|live_)/) }).parse(request.body);
    const session = await requireStripe().checkout.sessions.retrieve(sessionId);
    if (session.metadata?.vitamate_kind !== 'premium_license' || (session.client_reference_id ?? session.metadata.vitamate_user_id) !== userId) {
      throw Object.assign(new Error('Esta compra no corresponde a tu cuenta.'), { statusCode: 403, code: 'CHECKOUT_OWNERSHIP_MISMATCH', exposeMessage: true });
    }
    const paid = session.status === 'complete' && session.payment_status === 'paid';
    if (paid) await grantStripeLicense(session);
    return { entitlement: await getEntitlement(userId), reconciled: paid, pending: !paid };
  });

  app.get('/v1/billing/status', async (request) => {
    const { userId } = await requireUser(request);
    const configured = subscriptionsConfigured;
    let entitlement = await getEntitlement(userId);
    // El webhook es la fuente principal para renovaciones, pero una vuelta de
    // Checkout, una entrega retrasada o un registro anterior a la columna
    // source no deben dejar el acceso o el proveedor desactualizados.
    const periodActive = !entitlement.currentPeriodEnd || Date.parse(entitlement.currentPeriodEnd) > Date.now();
    const premiumActive = entitlement.plan === 'premium' && ['trialing', 'active'].includes(entitlement.status) && periodActive;
    // Entitlements created before the App Store migration have source=none.
    // Re-project them from Stripe even when access is already active so iOS
    // knows where the plan must be managed and never sends a web purchase to
    // the App Store screen by mistake.
    const needsStripeProjection = entitlement.source !== 'apple' && entitlement.source !== 'license' && (!premiumActive || entitlement.source !== 'stripe');
    if (configured && needsStripeProjection) {
      try {
        const customer = await customerIdForUser(userId);
        if (customer) {
          const subscription = await stripeSubscriptionForCustomer(customer);
          if (subscription) {
            await projectSubscription(subscription);
            entitlement = await getEntitlement(userId);
          }
        }
      } catch (error) {
        request.log.warn({ err: error, userId }, 'No fue posible reconciliar el estado de Stripe al consultar facturación');
      }
    }
    const offers = await subscriptionOffers((error) => request.log.warn({ err: error }, 'No fue posible leer los precios de Stripe'));
    return {
      entitlement,
      promoTrial: promotionalTrialOffer(entitlement, config.PROMO_TRIAL_ENABLED),
      configured,
      offers,
      voiceBalance: await getVoiceCreditBalance(userId),
      voiceOffers: VOICE_CREDIT_PACKAGES,
    };
  });

  app.post('/v1/billing/promo-trial/claim', async (request) => {
    const { userId } = await requireUser(request);
    if (!config.PROMO_TRIAL_ENABLED) {
      throw Object.assign(new Error('Esta promoción ya no está disponible.'), {
        statusCode: 410,
        code: 'PROMO_TRIAL_DISABLED',
      });
    }
    if (await isPremium(userId)) throw Object.assign(new Error('Ya tienes Premium. Tu regalo te espera para después.'), { statusCode: 409, code: 'PROMO_TRIAL_NOT_ELIGIBLE' });
    const entitlement = await claimPromotionalTrial(userId, 5);
    return {
      entitlement,
      promoTrial: promotionalTrialOffer(entitlement, config.PROMO_TRIAL_ENABLED),
    };
  });

  app.post('/v1/billing/voice/checkout', async (request) => {
    const { userId } = await requireUser(request);
    if (!(await isPremium(userId))) throw Object.assign(new Error('Los paquetes de llamada requieren VITAMATE Premium.'), { statusCode: 402, code: 'PREMIUM_REQUIRED' });
    const { packageId, returnUrl } = z
      .object({
        packageId: z.enum(['voice_5', 'voice_10', 'voice_30', 'voice_60']),
        returnUrl: z.string().url().optional(),
      })
      .parse(request.body);
    const selected = voicePackage(packageId)!;
    const appUrl = checkoutReturnUrl(returnUrl);
    const session = await requireSales(userId).checkout.sessions.create({
      mode: 'payment',
      customer: await stripeCustomer(userId),
      client_reference_id: userId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: selected.currency,
            unit_amount: selected.amount,
            product_data: {
              name: `${selected.minutes} minutos extra con VITACOACH`,
              description: 'Minutos de llamada que no caducan.',
            },
          },
        },
      ],
      success_url: `${appUrl}/cuenta?voice_topup=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/cuenta?voice_topup=cancelled`,
      metadata: {
        vitamate_kind: 'voice_credit',
        vitamate_user_id: userId,
        package_id: selected.id,
        seconds: String(selected.seconds),
      },
    });
    if (!session.url) throw new Error('Stripe no devolvió una dirección de pago.');
    return { url: session.url };
  });

  app.post('/v1/billing/voice/reconcile-checkout', async (request) => {
    const { userId } = await requireUser(request);
    const { sessionId } = z.object({ sessionId: z.string().regex(/^cs_(?:test_|live_)/) }).parse(request.body);
    const session = await requireStripe().checkout.sessions.retrieve(sessionId);
    const selected = voicePackage(session.metadata?.package_id ?? '');
    const owner = session.client_reference_id ?? session.metadata?.vitamate_user_id;
    if (session.mode !== 'payment' || session.metadata?.vitamate_kind !== 'voice_credit' || owner !== userId || !selected) {
      throw Object.assign(new Error('La compra de minutos no corresponde a tu cuenta.'), { statusCode: 403, code: 'CHECKOUT_OWNERSHIP_MISMATCH' });
    }
    if (session.status !== 'complete' || session.payment_status !== 'paid')
      return {
        reconciled: false,
        pending: true,
        voiceBalance: await getVoiceCreditBalance(userId),
      };
    await grantVoiceCredit({
      userId,
      provider: 'stripe',
      reference: session.id,
      packageId: selected.id,
      seconds: selected.seconds,
      amount: selected.amount,
      currency: selected.currency,
    });
    return {
      reconciled: true,
      pending: false,
      voiceBalance: await getVoiceCreditBalance(userId),
    };
  });

  app.post('/v1/billing/checkout', async (request) => {
    const { userId } = await requireUser(request);
    const { interval, returnUrl, page } = returning.extend({ interval: z.enum(['month', 'year']) }).parse(request.body);
    const stripeClient = requireSales(userId);
    if (await isPremium(userId)) {
      const { source, licenseUntil } = await getEntitlement(userId);
      if (source === 'license') throw Object.assign(new Error(`Tu licencia Premium llega hasta el ${new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' }).format(new Date(licenseUntil!))}. Suscríbete cuando termine y no pagarás dos veces.`), { statusCode: 409, code: 'LICENSE_ACTIVE', exposeMessage: true });
      throw Object.assign(new Error('Ya tienes Premium. Administra tu plan desde el portal.'), { statusCode: 409, code: 'SUBSCRIPTION_ALREADY_ACTIVE' });
    }
    const customer = await stripeCustomer(userId);
    const existingSubscription = await stripeSubscriptionForCustomer(customer, [...ACTIVE, ...UNPAID]);
    if (existingSubscription) {
      await projectSubscription(existingSubscription);
      if (UNPAID.includes(existingSubscription.status)) {
        throw Object.assign(new Error('Tu suscripción tiene un pago pendiente. Actualiza tu forma de pago; no se creó otro cobro.'), { statusCode: 409, code: 'SUBSCRIPTION_PAYMENT_DUE' });
      }
      throw Object.assign(new Error('Ya tienes una suscripción Premium vigente. Actualizamos tu acceso; no se creó otro cobro.'), { statusCode: 409, code: 'SUBSCRIPTION_ALREADY_ACTIVE' });
    }
    // La prueba sólo se marca como utilizada cuando Stripe crea realmente una
    // suscripción con trial_end. Abandonar Checkout no debe consumirla.
    const grantTrial = !config.PROMO_TRIAL_ENABLED && !(await getEntitlement(userId)).trialUsed;
    const appUrl = checkoutReturnUrl(returnUrl);
    const session = await stripeClient.checkout.sessions.create({
      mode: 'subscription',
      customer,
      line_items: [
        {
          price: interval === 'month' ? config.STRIPE_PRICE_MONTHLY! : config.STRIPE_PRICE_ANNUAL!,
          quantity: 1,
        },
      ],
      success_url: `${appUrl}/${page}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/${page}?checkout=cancelled`,
      allow_promotion_codes: true,
      client_reference_id: userId,
      subscription_data: {
        metadata: { vitamate_user_id: userId },
        ...(grantTrial
          ? {
              trial_period_days: 7,
              trial_settings: {
                end_behavior: { missing_payment_method: 'cancel' },
              },
            }
          : {}),
      },
      metadata: { vitamate_user_id: userId, trial_granted: String(grantTrial) },
    });
    if (!session.url) throw new Error('Stripe no devolvió una dirección de pago.');
    return { url: session.url, trialGranted: grantTrial };
  });

  app.post('/v1/billing/reconcile-checkout', async (request) => {
    const { userId } = await requireUser(request);
    const { sessionId } = z.object({ sessionId: z.string().regex(/^cs_(?:test_|live_)/) }).parse(request.body);
    const session = await requireStripe().checkout.sessions.retrieve(sessionId);
    const sessionUserId = session.client_reference_id ?? session.metadata?.vitamate_user_id;
    if (session.mode !== 'subscription' || sessionUserId !== userId) {
      throw Object.assign(new Error('La confirmación de pago no corresponde a tu cuenta.'), { statusCode: 403, code: 'CHECKOUT_OWNERSHIP_MISMATCH' });
    }
    const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
    if (session.status !== 'complete' || !subscriptionId) {
      return {
        entitlement: await getEntitlement(userId),
        reconciled: false,
        pending: true,
      };
    }
    await projectSubscription(await requireStripe().subscriptions.retrieve(subscriptionId));
    return {
      entitlement: await getEntitlement(userId),
      reconciled: true,
      pending: false,
    };
  });

  app.post('/v1/billing/portal', async (request) => {
    const { userId } = await requireUser(request);
    const { returnUrl, page } = returning.parse(request.body);
    const customer = await customerIdForUser(userId);
    if (!customer) throw Object.assign(new Error('Aún no tienes una cuenta de facturación.'), { statusCode: 404 });
    const session = await requireStripe().billingPortal.sessions.create({
      customer,
      return_url: `${checkoutReturnUrl(returnUrl)}/${page}`,
    });
    return { url: session.url };
  });

  app.post('/v1/billing/apple/verify', async (request) => {
    const { userId } = await requireUser(request);
    const input = z
      .object({
        transactionId: z.string().min(8).max(100),
        jwsRepresentation: z.string().min(100).max(100_000),
      })
      .parse(request.body);
    const transaction = await verifyAppleTransaction(input.jwsRepresentation);
    if (transaction.transactionId !== input.transactionId) {
      throw Object.assign(new Error('El identificador de compra no coincide con la transacción firmada.'), { statusCode: 400, code: 'APPLE_TRANSACTION_MISMATCH' });
    }
    await projectAppleTransaction(transaction, userId);
    return { entitlement: await getEntitlement(userId) };
  });

  app.post('/v1/billing/voice/apple/verify', async (request) => {
    // Apple ya cobró: los minutos se abonan aunque Premium haya vencido entretanto.
    const { userId } = await requireUser(request);
    const input = z
      .object({
        transactionId: z.string().min(8).max(100),
        jwsRepresentation: z.string().min(100).max(100_000),
      })
      .parse(request.body);
    const transaction = await verifyAppleTransaction(input.jwsRepresentation);
    const selected = voicePackageForAppleProduct(transaction.productId ?? '');
    if (!selected || transaction.transactionId !== input.transactionId || transaction.revocationDate) {
      throw Object.assign(new Error('La transacción no corresponde a un paquete de llamadas válido.'), { statusCode: 400, code: 'INVALID_APPLE_PRODUCT' });
    }
    if (transaction.appAccountToken !== userId) {
      throw Object.assign(new Error('La compra no corresponde a esta cuenta VITAMATE.'), { statusCode: 403, code: 'APPLE_ACCOUNT_MISMATCH' });
    }
    await grantVoiceCredit({
      userId,
      provider: 'apple',
      reference: transaction.transactionId!,
      packageId: selected.id,
      seconds: selected.seconds,
      amount: selected.amount,
      currency: selected.currency,
    });
    return { voiceBalance: await getVoiceCreditBalance(userId) };
  });

  app.post('/v1/billing/apple/notifications', async (request, reply) => {
    const { signedPayload } = z.object({ signedPayload: z.string().min(100).max(200_000) }).parse(request.body);
    const notification = await verifyAppleNotification(signedPayload);
    if (!notification.notificationUUID) return reply.code(400).send({ code: 'APPLE_NOTIFICATION_MISSING_ID' });
    const claim = await claimBillingEvent('apple', notification.notificationUUID, String(notification.notificationType ?? 'UNKNOWN'));
    if (claim === 'done') return { received: true, duplicate: true };
    if (claim === 'busy') return reply.code(503).send({ code: 'EVENT_IN_PROGRESS' });
    try {
      if (notification.data?.signedTransactionInfo) {
        const transaction = await verifyAppleTransaction(notification.data.signedTransactionInfo);
        const voice = voicePackageForAppleProduct(transaction.productId ?? '');
        if (voice) {
          // Red de seguridad: si el teléfono no alcanzó a confirmar la compra, Apple nos avisa igual.
          if (transaction.appAccountToken && transaction.transactionId && !transaction.revocationDate) await grantVoiceCredit({ userId: transaction.appAccountToken, provider: 'apple', reference: transaction.transactionId, packageId: voice.id, seconds: voice.seconds, amount: voice.amount, currency: voice.currency });
          if (transaction.transactionId && transaction.revocationDate) await revokeVoiceCredit('apple', transaction.transactionId);
          await finishBillingEvent('apple', notification.notificationUUID);
          return { received: true };
        }
        const renewal = notification.data.signedRenewalInfo ? await verifyAppleRenewalInfo(notification.data.signedRenewalInfo) : undefined;
        const owner = transaction.originalTransactionId ? await userIdForAppleOriginalTransaction(transaction.originalTransactionId) : null;
        if (owner || transaction.appAccountToken) await projectAppleTransaction(transaction, owner ?? transaction.appAccountToken, renewal);
      }
      await finishBillingEvent('apple', notification.notificationUUID);
    } catch (error) {
      await releaseBillingEvent('apple', notification.notificationUUID);
      throw error;
    }
    return { received: true };
  });

  app.post('/v1/billing/webhook', { config: { rawBody: true } }, async (request: FastifyRequest, reply) => {
    if (!stripe || !config.STRIPE_WEBHOOK_SECRET) return reply.code(503).send({ code: 'WEBHOOK_NOT_CONFIGURED' });
    const signature = request.headers['stripe-signature'];
    const rawBody = (request as FastifyRequest & { rawBody?: Buffer }).rawBody;
    if (typeof signature !== 'string' || !rawBody) return reply.code(400).send({ code: 'INVALID_WEBHOOK' });
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, config.STRIPE_WEBHOOK_SECRET);
    } catch {
      return reply.code(400).send({ code: 'INVALID_SIGNATURE' });
    }
    const claim = await claimBillingEvent('stripe', event.id, event.type);
    if (claim === 'done') return { received: true, duplicate: true };
    if (claim === 'busy') return reply.code(503).send({ code: 'EVENT_IN_PROGRESS' });
    try {
      if (event.type.startsWith('customer.subscription.')) {
        await projectSubscription(event.data.object as Stripe.Subscription);
      } else if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === 'payment') {
          if (session.metadata?.vitamate_kind === 'shop_order' || session.metadata?.vitamate_kind === 'ad_budget') await settleSession(session);
          else if (session.metadata?.vitamate_kind === 'premium_license' && session.payment_status === 'paid') await grantStripeLicense(session);
          else if (session.metadata?.vitamate_kind === 'voice_credit' && session.payment_status === 'paid') await grantStripeVoice(session);
        } else {
          const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
          if (subscriptionId) await projectSubscription(await stripe.subscriptions.retrieve(subscriptionId));
        }
      } else if (event.type === 'charge.refunded') {
        const charge = event.data.object as Stripe.Charge;
        await refundedOutside(charge);
        const payment = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
        if (payment && charge.refunded && !await revokeLicense(payment)) for (const session of (await stripe.checkout.sessions.list({ payment_intent: payment, limit: 1 })).data) if (session.metadata?.vitamate_kind === 'voice_credit') await revokeVoiceCredit('stripe', session.id);
      } else if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
        const invoice = event.data.object as Stripe.Invoice;
        const parentSubscription = invoice.parent?.subscription_details?.subscription;
        const subscriptionId = typeof parentSubscription === 'string' ? parentSubscription : parentSubscription?.id;
        if (subscriptionId) await projectSubscription(await stripe.subscriptions.retrieve(subscriptionId));
      }
      await finishBillingEvent('stripe', event.id);
    } catch (error) {
      // Si la proyección falla, liberamos el evento para que Stripe pueda
      // reintentarlo; de otro modo quedaría marcado como atendido sin acceso.
      await releaseBillingEvent('stripe', event.id);
      throw error;
    }
    return { received: true };
  });
}
