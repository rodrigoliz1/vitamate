import assert from 'node:assert/strict';
import test from 'node:test';
import { LIVE_DIRECT_LIMIT, liveQuality, rfcProblem } from '../src/index.js';

test('entre más personas ven, más ligero va cada video', () => {
  assert.deepEqual(liveQuality(0), { bitrate: 1_500_000, shrink: 1 });
  let last = Infinity;
  for (let viewers = 1; viewers <= LIVE_DIRECT_LIMIT; viewers += 1) { const { bitrate } = liveQuality(viewers); assert.ok(bitrate <= last && bitrate >= 350_000); last = bitrate; }
});
test('el RFC se revisa por forma y fecha', () => {
  assert.equal(rfcProblem('LOAA900101AB1', 'person'), null);
  assert.equal(rfcProblem('LOA900101AB1', 'business'), null);
  assert.equal(rfcProblem('LOAA900231AB1', 'person'), 'form');
  assert.equal(rfcProblem('LOAA000229AB1', 'person'), null);
  assert.equal(rfcProblem('LOAA900101AB1', 'business'), 'length');
  assert.equal(rfcProblem('XAXX010101000', 'person'), 'generic');
});
