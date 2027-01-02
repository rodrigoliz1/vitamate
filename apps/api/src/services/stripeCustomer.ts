import type Stripe from 'stripe';
import { customerIdForUser, saveCustomer } from '../repositories/billingRepository.js';
import { requireSupabase } from './supabase.js';

/** Una sola ficha en Stripe por persona, para su suscripción y para sus tarjetas de compra. */
export async function stripeCustomerFor(stripe: Stripe, userId: string): Promise<string> {
  const current = await customerIdForUser(userId);
  if (current) {
    // Al pasar de claves de prueba a reales, las fichas viejas no existen del otro lado: se hace una nueva.
    const known = await stripe.customers.retrieve(current).catch((reason: { code?: string }) => { if (reason.code === 'resource_missing') return null; throw reason; });
    if (known && !known.deleted) return current;
  }
  const { data, error } = await requireSupabase().auth.admin.getUserById(userId);
  if (error || !data.user) throw Object.assign(new Error('No encontramos tu cuenta.'), { statusCode: 404 });
  const customer = await stripe.customers.create({
    email: data.user.email,
    name: typeof data.user.user_metadata?.full_name === 'string' ? data.user.user_metadata.full_name : undefined,
    metadata: { vitamate_user_id: userId },
  });
  await saveCustomer(userId, customer.id);
  return customer.id;
}
