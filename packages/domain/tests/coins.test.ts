import assert from 'node:assert/strict';
import test from 'node:test';
import { COINS, COIN_NAMES, COIN_WAYS, coinsFor, type CoinFacts } from '../src/index';

const facts: CoinFacts = { meals: 0, workouts: 0, sleep: false, weight: false, puzzles: [], lessons: [], activeDays: 0, visits: 0 };
test('el regalo Premium llega una vez al día y sólo con suscripción', () => {
  assert.equal(coinsFor(facts, '2027-01-02').some(({ reason }) => reason === 'premium'), false);
  assert.deepEqual(coinsFor(facts, '2027-01-02', true).filter(({ reason }) => reason === 'premium'), [{ reason: 'premium', ref: '2027-01-02', amount: COINS.premium }]);
  for (const { reason } of COIN_WAYS) assert.ok(COIN_NAMES[reason] && COINS[reason] > 0);
});
