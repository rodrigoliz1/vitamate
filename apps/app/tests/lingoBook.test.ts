import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import type { LingoEvent, LingoProfile } from '@vitamate/domain/lingo';
import { appModules } from './helpers/modules.ts';

const modules = await appModules();
after(() => modules.close());
const { LingoBook, oldKey, faceKey } = await modules.load<typeof import('../src/vitalingo/book.ts')>('/src/vitalingo/book.ts');
const { phoneDisk, memoryDisk } = await modules.load<typeof import('../src/vitalingo/disk.ts')>('/src/vitalingo/disk.ts');
const { lingoProgress, lingoOrder, DEFAULT_LINGO_PROFILE } = await modules.load<typeof import('../../../packages/domain/src/lingo/index.ts')>('/../../packages/domain/src/lingo/index.ts');
const { lingoHistory } = await modules.load<typeof import('../../../packages/domain/tests/lingo-history.ts')>('/../../packages/domain/tests/lingo-history.ts');

const fresh = (): LingoProfile => ({ ...DEFAULT_LINGO_PROFILE });
const shelf = (limit = Infinity) => { const rows = new Map<string, string>(); return { rows, limit, getItem: (key: string) => rows.get(key) ?? null, setItem(key: string, value: string) { let size = value.length; for (const [other, text] of rows) if (other !== key) size += text.length; if (size > this.limit) throw new Error('QuotaExceededError'); rows.set(key, value); }, removeItem: (key: string) => { rows.delete(key); } }; };
/** La cuenta: reparte de 40 en 40 y numera en el orden en que llegan. */
function account() {
  const rows: LingoEvent[] = []; let profile: LingoProfile | null = null;
  const state = { online: true, pushes: 0, rows, get profile() { return profile; } };
  const check = async () => { await new Promise((done) => setTimeout(done, 0)); if (!state.online) throw new Error('sin red'); };
  return { state, remote: {
    pull: async (since: number) => { await check(); const events = rows.slice(since, since + 40); return { events, cursor: since + events.length, more: events.length === 40, profile }; },
    push: async (events: LingoEvent[]) => { await check(); state.pushes += 1; for (const event of events) if (!rows.some(({ id }) => id === event.id)) rows.push(event); return { accepted: events.map(({ id }) => id), rejected: [] }; },
    profile: async (next: LingoProfile) => { await check(); profile = next; }, erase: async () => { await check(); rows.length = 0; profile = null; },
  } };
}
const day = '2027-06-01', now = Date.parse('2027-06-01T12:00:00Z');
const same = (book: InstanceType<typeof LingoBook>, events: LingoEvent[], label = '') => assert.deepEqual(book.view(day, now), lingoProgress(events, day, now), label);
const settle = async (book: InstanceType<typeof LingoBook>) => { await book.sync(); await book.idle(); };

test('el traslado conserva todo, lo pendiente incluido, y la copia anterior se queda', async () => {
  const events = lingoHistory(1, 1_300), store = shelf(), { state, remote } = account();
  state.rows.push(...events.slice(0, 1_200));
  const old = JSON.stringify({ events, pending: events.slice(1_200).map(({ id }) => id), cursor: 1_200, profile: { ...fresh(), course: 'es-ja', onboarded: true, updatedAt: '2027-05-01T00:00:00.000Z' }, profilePending: true });
  store.rows.set(oldKey('ana'), old);
  const book = new LingoBook(phoneDisk, remote, store, fresh, 5); book.open('ana');
  same(book, events, 'se ve completo desde el primer instante'); assert.equal(book.profile.course, 'es-ja');
  await book.idle(); same(book, events); assert.equal(await phoneDisk.total('ana'), 1_300); assert.equal((await phoneDisk.meta('ana')).moved, true); assert.equal(store.rows.get(oldKey('ana')), old);
  await settle(book); assert.equal(state.rows.length, 1_300); assert.equal(state.profile?.course, 'es-ja'); assert.equal((await phoneDisk.waiting('ana', 50)).length, 0);
  book.flush();
  // Abrir otra vez: portada inmediata, sin volver a trasladar.
  const again = new LingoBook(phoneDisk, remote, store, fresh, 5); again.open('ana'); same(again, events); await settle(again); same(again, events); assert.equal(await phoneDisk.total('ana'), 1_300);
});

test('un traslado interrumpido a la mitad se retoma sin perder ni duplicar', async () => {
  const events = lingoHistory(2, 400), store = shelf(), { remote, state } = account(); state.online = false;
  store.rows.set(oldKey('beto'), JSON.stringify({ events, pending: events.slice(390).map(({ id }) => id), cursor: 390, profile: fresh(), profilePending: false }));
  let calls = 0; const weak = { ...phoneDisk, add: async (...call: Parameters<typeof phoneDisk.add>) => { calls += 1; if (calls === 2) throw new Error('la app se cerró'); return phoneDisk.add(...call); } };
  const first = new LingoBook(weak, remote, store, fresh, 5); first.open('beto'); await first.idle(); same(first, events, 'en pantalla sigue completo'); assert.ok(!(await phoneDisk.meta('beto')).moved);
  const second = new LingoBook(phoneDisk, remote, store, fresh, 5); second.open('beto'); await second.idle(); same(second, events); assert.equal(await phoneDisk.total('beto'), 400); assert.equal((await phoneDisk.waiting('beto', 50)).length, 10); assert.equal((await phoneDisk.meta('beto')).cursor, 390);
});

test('dos teléfonos sin conexión terminan iguales', async () => {
  const events = lingoHistory(3, 700), { state, remote } = account(); state.online = false;
  const one = new LingoBook(memoryDisk(), remote, shelf(), fresh, 1), two = new LingoBook(memoryDisk(), remote, shelf(), fresh, 1);
  one.open('caro'); two.open('caro');
  const ordered = [...events].sort(lingoOrder);
  ordered.forEach((event, index) => (index % 3 ? one : two).record(event));
  same(one, ordered.filter((_, index) => index % 3)); await one.idle(); await two.idle(); same(two, ordered.filter((_, index) => !(index % 3)));
  state.online = true; await settle(one); await settle(two); await settle(one);
  assert.equal(state.rows.length, 700); same(one, events); same(two, events);
});

test('lo registrado mientras se sincroniza también sale', async () => {
  const events = lingoHistory(4, 60).sort(lingoOrder), { state, remote } = account(), book = new LingoBook(memoryDisk(), remote, shelf(), fresh, 1); book.open('dina');
  for (const event of events) { book.record(event); await new Promise((done) => setTimeout(done, 0)); }
  await settle(book); await settle(book); assert.equal(state.rows.length, 60); same(book, events);
});

test('cambiar de persona no mezcla nada y borrar no deja rastro', async () => {
  const a = lingoHistory(5, 50), b = lingoHistory(6, 30), { remote } = account(), other = account(), store = shelf();
  const book = new LingoBook(phoneDisk, { ...remote, push: async (events) => (book.user === 'eva' ? remote : other.remote).push(events), pull: async (since) => (book.user === 'eva' ? remote : other.remote).pull(since) }, store, fresh, 5);
  book.open('eva'); a.forEach((event) => book.record(event)); book.open('fer'); b.forEach((event) => book.record(event)); same(book, b); await settle(book); same(book, b);
  book.open('eva'); await settle(book); same(book, a); assert.equal(await phoneDisk.total('fer'), 30);
  await book.erase(); await book.idle(); same(book, []); assert.equal(await phoneDisk.total('eva'), 0); assert.equal(await phoneDisk.total('fer'), 30);
  const again = new LingoBook(phoneDisk, remote, store, fresh, 5); again.open('eva'); await again.idle(); same(again, []); assert.equal(store.rows.get(oldKey('eva')), undefined);
});

test('sin espacio en la memoria rápida se libera la copia ya trasladada', async () => {
  const events = lingoHistory(7, 600), old = JSON.stringify({ events, pending: [], cursor: 600, profile: fresh(), profilePending: false }), store = shelf(old.length + 500), { remote, state } = account(); state.online = false;
  store.rows.set(oldKey('gina'), old);
  const book = new LingoBook(phoneDisk, remote, store, fresh, 5); book.open('gina'); await book.idle(); book.change({ goal: 30 }); book.flush();
  assert.equal(store.rows.get(oldKey('gina')), undefined); assert.ok(store.rows.get(faceKey('gina')));
  const again = new LingoBook(phoneDisk, remote, store, fresh, 5); again.open('gina'); same(again, events); assert.equal(again.profile.goal, 30); await again.idle(); same(again, events);
});

test('si el teléfono no deja guardar, se estudia igual y la cuenta lo recibe', async () => {
  const broken = { ...memoryDisk(), meta: async () => { throw new Error('bloqueado'); } }, { state, remote } = account(), events = lingoHistory(8, 20);
  const book = new LingoBook(broken, remote, shelf(), fresh, 1); book.open('hugo'); events.forEach((event) => book.record(event)); await settle(book); await settle(book); assert.equal(state.rows.length, 20); same(book, events);
});
