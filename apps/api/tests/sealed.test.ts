import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { keySchema, messageSchema, sealedSchema } from '../src/routes/network.js';

const user = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const file = (owner: string, kind = 'bin') => `${owner}/11111111-1111-4111-8111-111111111111.${kind}`;
const b = (size: number) => randomBytes(size).toString('base64');
const name = (value: Buffer) => createHash('sha256').update(value).digest('hex').slice(0, 32);
const sealed = { v: 1, s: 'a'.repeat(32), n: b(32), i: b(12), c: b(200), w: { ['b'.repeat(32)]: { i: b(12), k: b(48) } } };
const message = { id: user, sealed, files: [file(user)] };

test('un mensaje sólo entra cerrado, con archivos cerrados y propios', () => {
  assert.ok(messageSchema(user).safeParse(message).success);
  assert.ok(!messageSchema(user).safeParse({ id: user }).success);
  assert.ok(!messageSchema(user).safeParse({ ...message, files: [file(other)] }).success);
  assert.ok(!messageSchema(user).safeParse({ ...message, files: [file(user, 'jpg')] }).success);
  assert.ok(!sealedSchema.safeParse({ ...sealed, body: 'texto legible' }).success);
  assert.ok(!sealedSchema.safeParse({ ...sealed, w: {} }).success);
  assert.ok(!sealedSchema.safeParse({ ...sealed, c: 'esto no va cerrado' }).success);
});

test('una llave se anuncia con su propia huella y debe ser un punto válido', () => {
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'jwk' });
  const open = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]);
  const key = { id: name(open), public: open.toString('base64'), backup: { v: 1, n: b(32), i: b(12), c: b(150) } };
  assert.ok(keySchema.safeParse(key).success);
  assert.ok(!keySchema.safeParse({ ...key, id: 'c'.repeat(32) }).success);
  const fake = Buffer.concat([Buffer.from([4]), randomBytes(64)]);
  assert.ok(!keySchema.safeParse({ ...key, id: name(fake), public: fake.toString('base64') }).success);
  assert.ok(!keySchema.safeParse({ ...key, private: 'x' }).success || !('private' in keySchema.parse({ ...key, private: 'x' })));
});

test('nada en la API manda contenido de las personas a un clasificador', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.ts'));
  for (const path of files) assert.ok(!/omni-moderation|\/v1\/moderations|checkContent/.test(readFileSync(`src/${path}`, 'utf8')), path);
});
