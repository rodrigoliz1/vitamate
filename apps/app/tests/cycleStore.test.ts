import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import type { CycleRecord } from '@vitamate/domain';
import type { CycleDisk, CycleRemote, CycleStore as Store } from '../src/cycle/store.ts';
import { appModules } from './helpers/modules.ts';

const modules = await appModules();
after(() => modules.close());
const { CycleStore } = await modules.load<typeof import('../src/cycle/store.ts')>('/src/cycle/store.ts');

/** Servidor de mentira con las mismas reglas que la migración 0041. */
function server() {
  let epoch: string | null = null; let revision = 0; let made = 0;
  const rows = new Map<string, { record: CycleRecord; revision: number }>();
  const state = { online: true, available: true, consents: [] as unknown[], rows };
  const check = () => { if (!state.online) throw new Error('sin red'); if (!state.available) throw Object.assign(new Error('no'), { code: 'CYCLE_UNAVAILABLE' }); };
  const remote: CycleRemote = {
    pull: async (since) => { check(); const page = [...rows.values()].filter((row) => row.revision > since).sort((a, b) => a.revision - b.revision).slice(0, 3); const last = page.at(-1)?.revision ?? revision; return { epoch, revision: last, more: last < revision, records: page.map(({ record }) => record) }; },
    push: async (from, records) => {
      check();
      if (epoch === null) epoch = `e${made += 1}`; else if (epoch !== from) throw Object.assign(new Error('x'), { code: 'CYCLE_ERASED' });
      let kept = 0;
      for (const record of records) { revision += 1; const id = `${record.kind}:${record.key}`; const old = rows.get(id); if (old && old.record.at > record.at) { old.revision = revision; kept += 1; } else rows.set(id, { record, revision }); }
      return { epoch, revision, kept };
    },
    erase: async () => { check(); rows.clear(); revision = 0; epoch = `e${made += 1}`; return { epoch }; },
    consent: async (...consent) => { check(); state.consents.push(consent); },
  };
  return { state, remote };
}
const memory = (): CycleDisk & { text: string | null; broken: boolean } => ({ text: null, broken: false, async read() { if (this.broken) throw new Error('bloqueado'); return this.text; }, async write(text) { this.text = text; }, async clear() { this.text = null; } });
const day = (key: string, note: string) => ({ kind: 'day' as const, key, value: { day: key, marks: {}, scales: {}, note } });
const note = (store: Store, key: string) => store.getState().records.days.get(key)?.note;
async function device(remote: CycleRemote, clock: () => number, disk = memory()) { const store = new CycleStore(disk, remote, clock); await store.load(); return { store, disk }; }

test('sin conexión guarda en el teléfono y sube al volver', async () => {
  let now = 1_000_000; const { state, remote } = server(); state.online = false;
  const { store, disk } = await device(remote, () => now);
  await store.put([day('2026-12-01', 'a')]); await store.sync();
  assert.equal(store.getState().sync, 'offline'); assert.equal(store.getState().pending, 1);
  const again = await device(remote, () => now, disk);
  assert.equal(note(again.store, '2026-12-01'), 'a');
  state.online = true; now += 1; await again.store.sync();
  assert.equal(again.store.getState().sync, 'saved'); assert.equal(state.rows.size, 1);
});
test('dos dispositivos: gana lo más reciente y los dos terminan iguales', async () => {
  let now = 1_000_000; const { remote } = server();
  const one = await device(remote, () => now); const two = await device(remote, () => now);
  await one.store.put([day('2026-12-01', 'uno'), day('2026-12-02', 'x'), day('2026-12-03', 'x'), day('2026-12-04', 'x'), day('2026-12-05', 'x')]); await one.store.sync(); await two.store.sync();
  assert.equal(two.store.getState().records.days.size, 5, 'lee todas las páginas');
  now += 10; await two.store.put([day('2026-12-01', 'dos')]);
  now += 10; await one.store.put([day('2026-12-01', 'tres'), { kind: 'day', key: '2026-12-02', value: null }]); await one.store.sync();
  await two.store.sync(); await one.store.sync();
  for (const { store } of [one, two]) { assert.equal(note(store, '2026-12-01'), 'tres'); assert.equal(store.getState().records.days.has('2026-12-02'), false); assert.equal(store.getState().pending, 0); }
});
test('borrar todo llega a los demás dispositivos y no revive', async () => {
  let now = 1_000_000; const { state, remote } = server();
  const one = await device(remote, () => now); const two = await device(remote, () => now);
  await one.store.put([day('2026-12-01', 'uno')]); await one.store.sync(); await two.store.sync();
  now += 5; await two.store.put([day('2026-12-02', 'sin subir')]);
  await one.store.erase(); assert.equal(state.rows.size, 0);
  await two.store.sync();
  assert.equal(two.store.getState().records.days.size, 0); assert.equal(state.rows.size, 0);
  assert.doesNotMatch(two.disk.text!, /uno|sin subir/);
  now += 5; await two.store.put([day('2026-12-03', 'nuevo')]); await two.store.sync(); await one.store.sync();
  assert.equal(note(one.store, '2026-12-03'), 'nuevo');
});
test('borrar sin conexión vacía el teléfono y lo termina después', async () => {
  const { state, remote } = server(); const { store, disk } = await device(remote, () => 1_000_000);
  await store.put([day('2026-12-01', 'uno')]); await store.sync();
  state.online = false; await store.erase();
  assert.doesNotMatch(disk.text!, /uno/); assert.equal(store.erasePending, true); assert.equal(state.rows.size, 1);
  state.online = true; await (await device(remote, () => 1_000_001, disk)).store.sync();
  assert.equal(state.rows.size, 0);
});
test('con el iPhone bloqueado no confunde «no se pudo leer» con «está vacío»', async () => {
  const { remote } = server(); const { store, disk } = await device(remote, () => 1_000_000);
  await store.put([day('2026-12-01', 'uno')]);
  disk.broken = true; const locked = new CycleStore(disk, remote); await locked.load();
  assert.equal(locked.getState().unreadable, true); assert.equal(locked.getState().loaded, false);
  await locked.put([day('2026-12-02', 'no')]); assert.match(disk.text!, /uno/);
  disk.broken = false; await locked.load(); assert.equal(note(locked, '2026-12-01'), 'uno');
});
test('si el servidor no ofrece copia, se queda en el dispositivo; al salir sólo se quita lo ya subido', async () => {
  const { state, remote } = server(); state.available = false;
  const { store, disk } = await device(remote, () => 1_000_000);
  await store.put([day('2026-12-01', 'uno')]); await store.sync();
  assert.equal(store.getState().sync, 'local'); await store.forget(); assert.match(disk.text!, /uno/);
  state.available = true; const next = await device(remote, () => 1_000_001, disk); await next.store.sync(); await next.store.forget();
  assert.equal(disk.text, null); assert.equal(state.rows.size, 1);
});
test('un reloj atrasado no pierde el último cambio y lo inválido no entra', async () => {
  let now = 1_000_000; const { remote } = server(); const { store } = await device(remote, () => now);
  await store.put([day('2026-12-01', 'antes')]); now -= 500_000; await store.put([day('2026-12-01', 'después')]); await store.sync();
  assert.equal(note(store, '2026-12-01'), 'después');
  await store.put([{ kind: 'day', key: 'ayer', value: { note: 'x' } }]); assert.equal(store.getState().records.days.size, 1);
});
test('las autorizaciones quedan anotadas, con y sin conexión', async () => {
  const { state, remote } = server(); state.online = false; const { store } = await device(remote, () => 1);
  store.consent('storage', true); await store.sync(); store.consent('coach_mood', false); state.online = true; await store.sync();
  assert.deepEqual(state.consents, [['storage', true, 1], ['coach_mood', false, 1]]);
});
test('borrar todo mientras se está subiendo algo también lo borra de la cuenta', async () => {
  for (const step of ['push', 'pull'] as const) {
    let now = 9_000_000; const { state, remote } = server();
    let hold: Promise<void> | null = null; let entered = () => {};
    const slow: CycleRemote = { ...remote, [step]: async (...input: never[]) => { const result = await (remote[step] as (...args: never[]) => Promise<unknown>)(...input); if (hold) { entered(); await hold; } return result; } };
    const { store } = await device(slow, () => now);
    await store.put([day('2026-12-01', 'uno')]); await store.sync(); assert.equal(state.rows.size, 1);
    now += 10; await store.put([day('2026-12-02', 'dos')]);
    let release = () => {}; const inside = new Promise<void>((done) => { entered = done; }); hold = new Promise((done) => { release = done; });
    const syncing = store.sync(); await inside;
    const erasing = store.erase(); await new Promise((done) => setTimeout(done, 5)); hold = null; release();
    await syncing; await erasing;
    assert.equal(state.rows.size, 0, step); assert.equal(store.erasePending, false, step); assert.equal(store.getState().records.days.size, 0, step);
  }
});
