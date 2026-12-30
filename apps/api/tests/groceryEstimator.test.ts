import assert from 'node:assert/strict';
import test from 'node:test';
import type { GroceryEstimateRequest } from '@vitamate/domain';
import type { MarketObservationRow, MarketPriceRepository } from '../src/repositories/marketPriceRepository.js';
import { GroceryEstimator } from '../src/services/groceryEstimator.js';

const today = new Date().toISOString().slice(0, 10);
const row = (priceMxn: number, packageQuantity = 1000): MarketObservationRow => ({ priceMxn, packageQuantity, observedAt: today, city: 'Guadalajara', state: 'Jalisco', establishment: 'Súper', productName: 'Producto', presentation: `${packageQuantity} g`, packageUnit: 'g', matchConfidence: 0.95 });
const estimator = (rows: Record<string, MarketObservationRow[]>, saved: unknown[] = []) => new GroceryEstimator({
  findIngredient: async (name: string) => (rows[name] ? { id: name, canonicalName: name, category: 'Proteínas', baseUnit: 'g' } : null),
  observations: async (id: string) => rows[id] ?? [], referenceObservations: async () => ({ observations: [], categoryMatched: false }),
  inpcFactor: async () => null, getCached: async () => null, setCached: async (...values: unknown[]) => { saved.push(values); },
} as unknown as MarketPriceRepository);
const request = (items: GroceryEstimateRequest['items'], more: Partial<GroceryEstimateRequest> = {}): GroceryEstimateRequest => ({ city: 'Guadalajara', state: 'Jalisco', periodDays: 7, people: 1, items, ...more });
const chicken = { id: 'chicken', name: 'Pechuga de pollo', quantity: 900, unit: 'g' as const };

test('usa el precio oficial y descarta los que son de otra presentación', async () => {
  const { items: [item] } = await estimator({ 'Pechuga de pollo': [row(150), row(155), row(160), row(9), row(2400)] }).estimate(request([chicken]));
  assert.equal(item.source, 'PROFECO QQP');
  assert.equal(item.sampleSize, 3);
  assert.equal(item.medianCostMxn, 155);
});

test('sin precio oficial usa la referencia del producto, no un promedio de su categoría', async () => {
  const saved: unknown[] = [];
  const estimate = await estimator({ 'Pechuga de pollo': [row(2)] }, saved).estimate(request([chicken, { id: 'oats', name: 'Avena', quantity: 300, unit: 'g' }, { id: 'otra', name: 'verdura rara', quantity: 100, unit: 'g' }]));
  assert.deepEqual(estimate.items.map(({ source }) => source), ['Referencia VITAMATE', 'Referencia VITAMATE', null]);
  assert.equal(estimate.unpricedItems, 1);
  assert.ok(estimate.weekTotalMxn! > 0 && estimate.weekTotalMxn! <= estimate.medianTotalMxn!);
  assert.equal(saved.length, 1);
});

test('más personas y más días aumentan la compra', async () => {
  const one = await estimator({}).estimate(request([chicken]));
  const family = await estimator({}).estimate(request([chicken], { people: 3, periodDays: 14 }));
  assert.ok(family.weekTotalMxn! > one.weekTotalMxn! * 5);
});
