import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmsDraft } from '../src/services/confirmsDraft.ts';

test('distingue confirmar una tarjeta de escribir otra cosa', () => {
  for (const message of ['Sí', 'dale', 'Regístralo pues', 'sí, confírmalo', 'ok, guárdalo por favor', 'yes, save it']) assert.equal(confirmsDraft(message), true, message);
  for (const message of ['no', 'sí pero fueron 3', 'mejor 2 tacos', 'registra mi peso', '¿ya?? no', '']) assert.equal(confirmsDraft(message), false, message);
});
