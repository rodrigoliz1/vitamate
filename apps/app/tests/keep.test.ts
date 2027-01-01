import assert from 'node:assert/strict';
import test from 'node:test';
import { keepLocal } from '../src/services/keep.ts';

test('un teléfono sin espacio no interrumpe lo que la persona hacía', () => {
  const kept = new Map<string, string>();
  let full = false;
  Object.assign(globalThis, { window: { localStorage: { setItem: (key: string, value: string) => { if (full) throw new Error('QuotaExceededError'); kept.set(key, value); } } } });
  assert.equal(keepLocal('a', '1'), true);
  full = true;
  assert.equal(keepLocal('a', '2'), false);
  assert.equal(kept.get('a'), '1');
});
