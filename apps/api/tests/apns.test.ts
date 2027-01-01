import assert from 'node:assert/strict';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { pemOf } from '../src/services/apns.js';

test('la llave de Apple sirve tal cual, en una línea o en base64', () => {
  const pem = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  for (const value of [pem, pem.replace(/\n/g, '\\n'), Buffer.from(pem).toString('base64'), `"${pem.trim()}"`]) assert.equal(createPrivateKey(pemOf(value)).asymmetricKeyType, 'ec');
});
