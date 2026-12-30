import assert from 'node:assert/strict';
import test from 'node:test';
import { setUiLanguage, t, translate } from '../src/i18n.js';

const words = {
  Desayuno: 'Breakfast', Grasa: 'Fat', días: 'days',
  '¿Ya hiciste tu {0}?': 'Have you had your {0}?',
  'Completaste el rango de {0}. Vuelve a {1} repeticiones.': 'You completed {0}. Go back to {1} reps.',
  'Una serie quedó': 'One set was',
  'La sentiste fácil.': 'It felt easy.',
  '{0} abajo del objetivo.': '{0} below target.',
};

test('en español nada cambia', () => {
  setUiLanguage('es', words);
  assert.equal(translate('Desayuno'), 'Desayuno');
  assert.equal(t`¿Ya hiciste tu ${'desayuno'}?`, '¿Ya hiciste tu desayuno?');
});

test('en inglés traduce textos, variables y frases ya armadas', () => {
  setUiLanguage('en', words);
  assert.equal(translate(' Grasa '), ' Fat ');
  assert.equal(translate('DESAYUNO'), 'BREAKFAST');
  assert.equal(t`¿Ya hiciste tu ${'desayuno'}?`, 'Have you had your breakfast?');
  assert.equal(translate('Completaste el rango de 12. Vuelve a 8 repeticiones.'), 'You completed 12. Go back to 8 reps.');
  assert.equal(translate('La sentiste fácil. Una serie quedó abajo del objetivo.'), 'It felt easy. One set was below target.');
});

test('lo que escribe la persona se conserva', () => {
  setUiLanguage('en', words);
  assert.equal(translate('Mole de mi abuela'), 'Mole de mi abuela');
  assert.equal(translate('La sentiste fácil. Pero me dolió la rodilla.'), 'La sentiste fácil. Pero me dolió la rodilla.');
  setUiLanguage('es');
});
