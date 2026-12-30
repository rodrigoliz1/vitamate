import assert from 'node:assert/strict';
import test from 'node:test';
import { ageOn, canEdit, coarse, voicePeaks, type ChatMessage } from '../src/index.ts';

const at = Date.parse('2026-12-30T12:00:00Z');
const message = (changes: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'a', mine: true, body: 'Hola', photo: null, ref: null, createdAt: '2026-12-30T12:00:00Z', deleted: false, reactions: [], replyTo: null, ...changes });

test('sólo se edita el texto propio durante quince minutos', () => {
  assert.equal(canEdit(message(), at + 14 * 60_000), true);
  assert.equal(canEdit(message(), at + 15 * 60_000), false);
  assert.equal(canEdit(message({ mine: false }), at), false);
  assert.equal(canEdit(message({ deleted: true }), at), false);
  assert.equal(canEdit(message({ body: '' }), at), false);
});

test('las barras de una nota de voz siempre son cuarenta y visibles', () => {
  for (const levels of [[], [.1], Array.from({ length: 900 }, (_, index) => index / 900)]) {
    const peaks = voicePeaks(levels);
    assert.equal(peaks.length, 40);
    assert.ok(peaks.every((peak) => Number.isInteger(peak) && peak >= 8 && peak <= 100));
  }
  assert.equal(Math.max(...voicePeaks([.1, .4, .2])), 100);
});

test('la zona sale redondeada y la edad cambia el día del cumpleaños', () => {
  assert.deepEqual(coarse(29.07293, -110.95592), { lat: 29.1, lng: -111 });
  assert.equal(ageOn('2008-12-30', new Date(2026, 11, 29)), 17);
  assert.equal(ageOn('2008-12-30', new Date(2026, 11, 30)), 18);
});
