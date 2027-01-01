import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { cyclePushSchema } from '../src/routes/cycle.js';
import { openRecord, recordId, sealRecord, vaultKeys } from '../src/services/healthVault.js';

const ana = '00000000-0000-4000-8000-000000000001', bea = '00000000-0000-4000-8000-000000000002';
const secret = randomBytes(32).toString('base64');
const keys = vaultKeys(secret)!;
const record = { kind: 'day', key: '2026-12-30', at: '2026-12-30T12:00:00.000Z', value: { day: '2026-12-30', flow: 'heavy', marks: {}, scales: {}, note: 'privado' } };

test('VITACYCLE exige sesión en todas sus rutas', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [['GET', '/v1/cycle'], ['POST', '/v1/cycle'], ['DELETE', '/v1/cycle'], ['POST', '/v1/cycle/consents']] as const) {
    const response = await app.inject({ method, url, ...(method === 'POST' ? { payload: {} } : {}) });
    assert.equal(response.statusCode, 401, `${method} ${url}`);
    assert.equal(response.headers['cache-control'], 'no-store');
  }
  await app.close();
});
test('lo guardado no se puede leer sin la llave ni desde otra cuenta', () => {
  const sealed = sealRecord(keys, ana, record);
  assert.doesNotMatch(JSON.stringify({ ...sealed, payload: Buffer.from(sealed.payload.slice(3), 'base64').toString('latin1') }), /2026-12-30"|heavy|privado|flow/);
  assert.deepEqual(openRecord(keys, ana, sealed.id, sealed.payload), record);
  assert.throws(() => openRecord(keys, bea, sealed.id, sealed.payload));
  assert.throws(() => openRecord(vaultKeys(randomBytes(32).toString('base64'))!, ana, sealed.id, sealed.payload));
  assert.throws(() => openRecord(keys, ana, sealed.id, `${sealed.payload.slice(0, -6)}AAAAAA`));
  assert.notEqual(sealed.payload, sealRecord(keys, ana, record).payload);
});
test('el identificador es estable por persona y no se repite entre cuentas', () => {
  assert.equal(recordId(keys, ana, 'day', '2026-12-30'), recordId(keys, ana, 'day', '2026-12-30'));
  assert.notEqual(recordId(keys, ana, 'day', '2026-12-30'), recordId(keys, bea, 'day', '2026-12-30'));
  assert.match(recordId(keys, ana, 'day', '2026-12-30'), /^[\w-]{43}$/);
  assert.equal(vaultKeys('corta'), null);
});
test('sólo entran registros reconocidos', () => {
  const push = (records: unknown[]) => cyclePushSchema.safeParse({ epoch: ana, records });
  assert.ok(push([record]).success);
  assert.ok(push([{ ...record, value: null }]).success);
  const parsed = push([{ ...record, value: { ...record.value, intruso: 'x', marks: { cramps: 2, nada: 1 } } }]);
  assert.ok(parsed.success && !JSON.stringify(parsed.data).includes('intruso') && !JSON.stringify(parsed.data).includes('nada'));
  for (const bad of [{ ...record, kind: 'otro' }, { ...record, key: 'ayer' }, { ...record, at: 'hoy' }, { ...record, extra: 1 }, { ...record, value: 'texto' }]) assert.equal(push([bad]).success, false, JSON.stringify(bad));
  assert.equal(push([]).success, false);
  assert.equal(push(Array(201).fill(record)).success, false);
});

test('al cambiar la llave, lo guardado se vuelve a cifrar y sólo abre con la nueva', async () => {
  const { resealRecord } = await import('../src/services/healthVault.js');
  const before = vaultKeys(Buffer.alloc(32, 3).toString('base64'))!, after = vaultKeys(Buffer.alloc(32, 4).toString('base64'))!;
  const record = { kind: 'day', key: '2027-01-01', at: '2027-01-01T10:00:00.000Z', value: { flow: 'light' } };
  const old = sealRecord(before, 'ana', record);
  const moved = resealRecord(before, after, 'ana', old)!;
  assert.equal(moved.old, old.id);
  assert.notEqual(moved.id, old.id);
  assert.deepEqual(openRecord(after, 'ana', moved.id, moved.payload), record);
  assert.throws(() => openRecord(before, 'ana', moved.id, moved.payload));
  assert.equal(resealRecord(before, after, 'ana', moved), null, 'lo ya cambiado no se toca');
  assert.notEqual(before.mark, after.mark);
});
