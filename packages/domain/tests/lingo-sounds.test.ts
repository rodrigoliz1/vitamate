import assert from 'node:assert/strict';
import test from 'node:test';
import { courseLangs, lingoSound, lingoTokens, lingoUnits, LINGO_COURSES } from '../src/lingo/index.js';

test('cada palabra de cada curso tiene su pronunciación', () => {
  for (const id of LINGO_COURSES.filter((course) => course.startsWith('es-') || course === 'en-es')) {
    const { to } = courseLangs(id);
    const missing = lingoUnits(id).flatMap((unit) => [...unit.words, ...unit.phrases]).flatMap((item) => item.cut?.to ?? lingoTokens(item.to[0]!)).filter((token) => !lingoSound(to, token, 'es'));
    assert.deepEqual([...new Set(missing)], [], id);
  }
});

test('se escribe como la leería quien habla español o inglés', () => {
  assert.equal(lingoSound('en', 'Thank you', 'es'), 'thank yu');
  assert.equal(lingoSound('fr', 'bonjour', 'es'), 'bonllúr');
  assert.equal(lingoSound('fr', 'parlent', 'es'), 'parl');
  assert.equal(lingoSound('it', 'gnocchi', 'es'), 'ñóki');
  assert.equal(lingoSound('pt', 'coração', 'es'), 'korasáun');
  assert.equal(lingoSound('de', 'verstehen', 'es'), 'fershtéen');
  assert.equal(lingoSound('es', 'español', 'en'), 'ehs-pah-NYOHL');
  assert.equal(lingoSound('en', 'zzxq', 'es'), undefined);
});
