import assert from 'node:assert/strict';
import test from 'node:test';
import { callKey, callKeyOwner, messageKey, messageKeyOwner } from '../src/services/callKey.js';

const owner = '4b6b1f0e-3a53-4a6c-9f5d-0c1d2e3f4a5b';
const call = '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f';
test('la llave de una llamada sólo sirve para esa llamada y esa persona', () => {
  const key = callKey('secreto', owner, call);
  assert.equal(callKeyOwner('secreto', key, call), owner);
  assert.equal(callKeyOwner('secreto', key, owner), null);
  assert.equal(callKeyOwner('otro', key, call), null);
  // La de un mensaje no contesta llamadas, ni al revés.
  assert.equal(messageKeyOwner('secreto', messageKey('secreto', owner, call), call), owner);
  assert.equal(callKeyOwner('secreto', messageKey('secreto', owner, call), call), null);
  assert.equal(messageKeyOwner('secreto', key, call), null);
  assert.equal(callKeyOwner('secreto', key.replace(owner, call), call), null);
  for (const bad of [undefined, '', owner, `${key}x`, [key]]) assert.equal(callKeyOwner('secreto', bad, call), null);
});
