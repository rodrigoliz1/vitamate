import assert from 'node:assert/strict';
import test from 'node:test';
import { errorText } from '../src/services/errorText.ts';

test('a program failure never reaches the screen as is', () => {
  assert.equal(errorText(new Error('Ese nombre ya está en uso.')), 'Ese nombre ya está en uso.');
  assert.equal(errorText(new TypeError("Cannot read properties of undefined (reading 'map')"), 'No pudimos cargar esto.'), 'No pudimos cargar esto.');
  assert.equal(errorText(new SyntaxError('Unexpected token <')), 'No se pudo. Inténtalo de nuevo.');
  assert.equal(errorText(new Error('')), 'No se pudo. Inténtalo de nuevo.');
  assert.equal(errorText('x', 'Otra vez.'), 'Otra vez.');
});
