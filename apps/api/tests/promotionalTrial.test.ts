import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entitlement } from '../src/repositories/billingRepository.js';
import { promotionalTrialOffer } from '../src/services/promotionalTrial.js';

function entitlement(changes: Partial<Entitlement> = {}): Entitlement {
  return {
    userId: '00000000-0000-4000-8000-000000000001',
    plan: 'free',
    status: 'free',
    billingInterval: null,
    currentPeriodEnd: null,
    trialEnd: null,
    trialUsed: false,
    cancelAtPeriodEnd: false,
    stripeCustomerId: null,
    source: 'none',
    licenseUntil: null,
    appleProductId: null,
    appleTransactionId: null,
    promoTrialStatus: 'unclaimed',
    promoTrialClaimedAt: null,
    promoTrialEndsAt: null,
    ...changes,
  };
}

test('ofrece el regalo a una cuenta gratis elegible', () => {
  assert.equal(promotionalTrialOffer(entitlement(), true).state, 'available');
});

test('un regalo activo se conserva aunque la campaña se desactive', () => {
  const offer = promotionalTrialOffer(entitlement({
    plan: 'premium',
    status: 'trialing',
    trialUsed: true,
    promoTrialStatus: 'active',
    promoTrialEndsAt: '2026-07-21T12:00:00.000Z',
  }), false, Date.parse('2026-07-18T12:00:00.000Z'));
  assert.equal(offer.state, 'active');
});

test('no ofrece la promoción cuando el interruptor está apagado', () => {
  assert.equal(promotionalTrialOffer(entitlement(), false).state, 'unavailable');
});

test('el fin de un cobro no apaga el acceso que otro proveedor mantiene', async () => {
  const { endsAnotherAccess } = await import('../src/repositories/billingRepository.js');
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const apple = entitlement({ plan: 'premium', status: 'active', source: 'apple', currentPeriodEnd: later });
  assert.equal(endsAnotherAccess(apple, { source: 'stripe', active: false }), true);
  assert.equal(endsAnotherAccess(apple, { source: 'stripe', active: true }), false);
  assert.equal(endsAnotherAccess(apple, { source: 'apple', active: false }), false);
  assert.equal(endsAnotherAccess(entitlement({ plan: 'premium', status: 'trialing', promoTrialStatus: 'active', currentPeriodEnd: later }), { source: 'stripe', active: false }), true);
  assert.equal(endsAnotherAccess(entitlement({ plan: 'premium', status: 'active', source: 'apple', currentPeriodEnd: '2026-01-01T00:00:00.000Z' }), { source: 'stripe', active: false }), false);
});
