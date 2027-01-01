import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetry, ProStore, pruneChoices, type ProDisk, type ProRemote } from '../src/pro/store.ts';
import { readInvite } from '../src/pro/invite.ts';

const memory = () => { let text: string | null = null; const disk: ProDisk = { read: async () => text, write: async (next) => { text = next; }, clear: async () => { text = null; } }; return { disk, text: () => text }; };
const plan = { links: [], plans: [{ id: 'plan' }], forms: [], appointments: [], unseen: [] } as never;
const fail = (status?: number) => Object.assign(new Error('no'), { status });

test('sin conexión el mensaje se guarda y sale una sola vez al volver', async () => {
  const { disk, text } = memory(); let online = false; const sent: string[] = [];
  const remote: ProRemote = { mine: async () => { if (!online) throw fail(); return plan; }, send: async (_call, body) => { if (!online) throw fail(); sent.push(String(body.id)); } };
  const first = new ProStore(disk, remote, () => '2027-01-01'); await first.load(); await first.send('message', { id: 'a', text: 'hola' });
  assert.equal(first.getState().queue.length, 1); first.close();
  // La app se cerró y se abrió otra vez.
  const again = new ProStore(disk, remote, () => '2027-01-01'); await again.load(); assert.equal(again.getState().queue.length, 1);
  online = true; await again.sync(); await again.sync();
  assert.deepEqual(sent, ['a']); assert.equal(again.getState().queue.length, 0); assert.equal(again.getState().mine.plans.length, 1);
  assert.match(text()!, /"queue":\[\]/);
});
test('lo rechazado por el servidor no bloquea lo demás y se avisa', async () => {
  const { disk } = memory(), sent: string[] = [];
  const store = new ProStore(disk, { mine: async () => plan, send: async (_call, body) => { if (body.id === 'malo') throw fail(403); sent.push(String(body.id)); } }, () => '2027-01-01');
  await store.load(); await store.send('message', { id: 'malo' }); await store.send('message', { id: 'bueno' });
  assert.deepEqual(sent, ['bueno']); assert.equal(store.getState().rejected, 'no'); assert.equal(store.getState().queue.length, 0);
});
test('sin internet se sigue viendo el último plan; al salir no queda nada', async () => {
  const { disk, text } = memory(); let online = true;
  const remote: ProRemote = { mine: async () => { if (!online) throw fail(503); return plan; }, send: async () => undefined };
  const first = new ProStore(disk, remote, () => '2027-01-01'); await first.load(); await first.sync(); online = false;
  const again = new ProStore(disk, remote, () => '2027-01-01'); await again.load(); await again.sync(); assert.equal(again.getState().mine.plans.length, 1);
  await again.forget(); assert.equal(text(), null);
});
test('se reintenta lo pasajero, no lo prohibido', () => {
  assert.deepEqual([undefined, 401, 429, 500, 503].map((status) => canRetry(fail(status))), [true, true, true, true, true]);
  assert.deepEqual([400, 403, 404, 409].map((status) => canRetry(fail(status))), [false, false, false, false]);
});
test('las elecciones viejas se olvidan', () => {
  assert.deepEqual(Object.keys(pruneChoices({ 'pro-12345678-2026-12-31-x': 'a', 'pro-12345678-2026-12-01-x': 'b', otra: 'c' }, '2027-01-01')), ['pro-12345678-2026-12-31-x']);
});
test('sólo entra una llave con forma de invitación', () => {
  const read = (text: string) => readInvite(new URLSearchParams(text));
  assert.deepEqual(read('invitacion=abcdefghijklmnopqrstuvwx'), { token: 'abcdefghijklmnopqrstuvwx' }); assert.deepEqual(read('codigo=NORA2K9X'), { code: 'nora2k9x' });
  assert.equal(read('invitacion=<script>'), null); assert.equal(read('codigo=a b'), null); assert.equal(read(''), null);
});
