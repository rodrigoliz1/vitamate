import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { isStaleApplePeriod, type Entitlement } from '../src/repositories/billingRepository.js';

const id = '00000000-0000-4000-8000-000000000001';
test('un periodo viejo de Apple no apaga la suscripción vigente', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const existing = { source: 'apple', plan: 'premium', currentPeriodEnd: '2027-01-20T00:00:00Z', appleTransactionId: 'nueva' } as Entitlement;
  const old = { active: false, transactionId: 'vieja', currentPeriodEnd: '2026-11-20T00:00:00Z' };
  assert.equal(isStaleApplePeriod(existing, old, now), true);
  // Una devolución de la compra vigente sí la termina.
  assert.equal(isStaleApplePeriod(existing, { ...old, transactionId: 'nueva' }, now), false);
  assert.equal(isStaleApplePeriod(existing, { ...old, active: true }, now), false);
  assert.equal(isStaleApplePeriod({ ...existing, currentPeriodEnd: '2026-12-01T00:00:00Z' }, old, now), false);
});
