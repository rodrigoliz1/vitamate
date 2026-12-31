import assert from 'node:assert/strict';
import { test } from 'node:test';
import { potShares, type MatchSeat } from '../src/index.js';

const table = (...status: Array<'joined' | 'left' | 'bot'>) => status.map((item, seat) => ({ seat, person: item === 'bot' ? null : { id: String(seat) } as MatchSeat['person'], status: item === 'bot' ? 'joined' as const : item }));
const total = (shares: Record<number, number>) => Object.values(shares).reduce((sum, share) => sum + share, 0);

test('el bote se lo lleva quien gana', () => assert.deepEqual(potShares(100, table('joined', 'joined'), { winners: [1], reason: 'mate' }), { 1: 200 }));
test('un empate regresa lo apostado', () => assert.deepEqual(potShares(50, table('joined', 'joined'), { winners: [], reason: 'stalemate' }), { 0: 50, 1: 50 }));
test('quien se fue deja su parte en el bote', () => assert.deepEqual(potShares(100, table('joined', 'left', 'joined'), { winners: [2], reason: 'empty' }), { 2: 300 }));
test('si gana el lugar de quien se fue, se reparte entre quienes siguen sin perder fichas', () => {
  const shares = potShares(50, table('left', 'joined', 'joined', 'joined'), { winners: [0], reason: 'empty' });
  assert.deepEqual(shares, { 1: 67, 2: 67, 3: 66 });
  assert.equal(total(shares), 200);
});
