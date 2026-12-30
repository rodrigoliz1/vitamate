import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCode, newIdentity, openBackup, openFile, openMessage, safetyCode, sealBackup, sealFile, sealMessage, showCode, type Place } from '../src/seal/crypto.ts';
import type { Sealed } from '@vitamate/domain';

const [ana, beto, otro] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
const place: Place = { id: 'm1', from: 'ana', to: 'beto' };
const content = { body: 'Hola 💚 ñ' };
/** Lo que entrega el servidor: el sobre con la llave pública de quien lo mandó. */
const send = async (at = place): Promise<Sealed> => ({ ...await sealMessage(content, at, ana, [ana, beto]), p: ana.public });

test('lo abren quien lo manda y quien lo recibe, nadie más', async () => {
  const sealed = await send();
  assert.deepEqual(await openMessage(sealed, place, [beto]), content);
  assert.deepEqual(await openMessage(sealed, place, [ana]), content);
  await assert.rejects(openMessage(sealed, place, [otro]), { code: 'locked' });
  assert.ok(!JSON.stringify(sealed).includes('Hola'));
  await assert.rejects(openMessage({ ...sealed, w: { [otro.id]: sealed.w[beto.id] } }, place, [otro]));
});

test('un sobre movido, cambiado o atribuido a otra persona no abre', async () => {
  const sealed = await send();
  for (const change of [{ id: 'm2' }, { from: 'otro' }, { to: 'grupo' }, { temporary: true }, { once: true }]) await assert.rejects(openMessage(sealed, { ...place, ...change }, [beto]));
  await assert.rejects(openMessage({ ...sealed, p: otro.public }, place, [beto]));
  await assert.rejects(openMessage({ ...sealed, p: otro.public, s: otro.id }, place, [beto]));
  await assert.rejects(openMessage({ ...sealed, c: (await send()).c }, place, [beto]));
});

test('no se cierra para una llave cuyo nombre no coincide', async () => {
  await assert.rejects(sealMessage(content, place, ana, [ana, { id: beto.id, public: otro.public }]));
});

test('el tamaño no delata mensajes cortos', async () => {
  const [yes, no] = await Promise.all([sealMessage({ body: 'sí' }, place, ana, [ana]), sealMessage({ body: 'mejor mañana temprano' }, place, ana, [ana])]);
  assert.equal(yes.c.length, no.c.length);
});

test('el código recupera la llave y uno equivocado no', async () => {
  const backup = await sealBackup('ana', ana);
  assert.ok(isCode(ana.code) && isCode(showCode(ana.code)));
  assert.deepEqual(await openBackup('ana', ana, backup, showCode(ana.code).toLowerCase()), ana);
  assert.equal(await openBackup('ana', ana, backup, otro.code), null);
  assert.equal(await openBackup('beto', ana, backup, ana.code), null);
  assert.equal(await openBackup('ana', { id: ana.id, public: otro.public }, backup, ana.code), null);
  assert.ok(!JSON.stringify(backup).includes(ana.private.slice(0, 40)));
});

test('los archivos van cerrados y un cambio se nota', async () => {
  const bytes = crypto.getRandomValues(new Uint8Array(60_000));
  const { data, key, iv } = await sealFile(bytes.buffer);
  assert.deepEqual(new Uint8Array(await openFile(data, key, iv)), bytes);
  new Uint8Array(data)[9] ^= 1;
  await assert.rejects(openFile(data, key, iv));
});

test('los dos teléfonos ven los mismos números', async () => {
  const [a, b, c] = [{ user: 'ana', ...ana }, { user: 'beto', ...beto }, { user: 'beto', ...otro }];
  assert.deepEqual(await safetyCode(a, b), await safetyCode(b, a));
  assert.notDeepEqual(await safetyCode(a, b), await safetyCode(a, c));
  assert.match((await safetyCode(a, b)).join(' '), /^(\d{5} ){11}\d{5}$/);
});
