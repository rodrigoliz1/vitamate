import assert from 'node:assert/strict';
import test from 'node:test';
import { lingo2Confirm, lingo2Due, lingo2Unit, lingoApply, lingoCatchUp, lingoCore, lingoDayShift, lingoFreeze, LINGO_STEP, lingoOrder, lingoProgress, lingoRandom, lingoRemember, lingoShuffle, lingoThaw, lingoView, readLingoMark, type LingoEvent, type LingoPoint, type LingoSource } from '../src/lingo/index.js';
import { lingoHistory } from './lingo-history.js';

const moment = (events: LingoEvent[]) => { const last = [...events].sort(lingoOrder).at(-1)!; return [last.day, Date.parse(last.at) + 5 * 3_600_000] as const; };
/** Un almacén de mentiras: lo que ya llegó, en orden. */
function shelf() {
  const rows = new Map<string, LingoEvent>();
  let reads = 0;
  const source: LingoSource = {
    total: async () => rows.size,
    read: async (after, limit) => { const list = [...rows.values()].sort(lingoOrder).filter((event) => !after || lingoOrder(event, after) > 0).slice(0, limit); reads += list.length; return list; },
  };
  return { rows, source, get reads() { return reads; } };
}

test('congelar y retomar a la mitad da lo mismo que calcular todo', () => {
  for (let seed = 1; seed <= 150; seed += 1) {
    const events = lingoHistory(seed, 20 + seed).sort(lingoOrder), cut = Math.floor(lingoRandom(seed)() * events.length), core = lingoCore();
    events.slice(0, cut).forEach((event) => lingoApply(core, event));
    const again = lingoThaw(JSON.parse(JSON.stringify(lingoFreeze(core))) as LingoPoint);
    events.slice(cut).forEach((event) => lingoApply(again, event));
    assert.deepEqual(lingoView(again, ...moment(events)), lingoProgress(events, ...moment(events)), `semilla ${seed}`);
  }
});

test('partidos, repetidos y en desorden entre dos teléfonos: siempre el mismo avance', async () => {
  for (let seed = 1; seed <= 120; seed += 1) {
    const random = lingoRandom(seed * 7), events = lingoHistory(seed + 1_000, 60 + seed * 12, { perDay: 12 }), store = shelf();
    // Cada teléfono manda lo suyo en orden, pero uno puede tardar días en conectarse.
    const late = new Set(events.filter(() => random() < .25).map(({ id }) => id));
    const arrivals = random() < .2 ? lingoShuffle(events, random) : [...events.filter(({ id }) => !late.has(id)), ...events.filter(({ id }) => late.has(id))];
    let points: LingoPoint[] = [], core = lingoCore();
    for (let at = 0; at < arrivals.length;) {
      const batch = arrivals.slice(Math.max(0, at - Math.floor(random() * 3)), at + 1 + Math.floor(random() * 200)); at += Math.max(1, batch.length - 3);
      const fresh = batch.filter((event) => !store.rows.has(event.id)); fresh.forEach((event) => store.rows.set(event.id, event));
      const result = await lingoCatchUp(JSON.parse(JSON.stringify(points)) as LingoPoint[], fresh.length ? fresh.reduce((a, b) => lingoOrder(a, b) < 0 ? a : b) : null, store.source, 97);
      ({ core, points } = result); assert.ok(points.length <= 4);
    }
    arrivals.forEach((event) => store.rows.set(event.id, event));
    ({ core } = await lingoCatchUp(points, arrivals.reduce((a, b) => lingoOrder(a, b) < 0 ? a : b), store.source));
    assert.deepEqual(lingoView(core, ...moment(events)), lingoProgress(events, ...moment(events)), `semilla ${seed}`);
  }
});

test('si un resumen se quedó sin un suceso, se nota y se recalcula', async () => {
  const events = lingoHistory(5, 900).sort(lingoOrder), store = shelf();
  events.filter((_, index) => index !== 300).forEach((event) => store.rows.set(event.id, event));
  const { points } = await lingoCatchUp([], null, store.source);
  // Otro envío simultáneo metió este suceso sin avisar.
  store.rows.set(events[300]!.id, events[300]!);
  assert.deepEqual(lingoView((await lingoCatchUp(points, null, store.source)).core, ...moment(events)), lingoProgress(events, ...moment(events)));
  // De otra versión de las reglas: no se usa.
  assert.equal((await lingoCatchUp(points.map((point) => ({ ...point, v: 0, core: {} })), null, store.source)).core.count, 900);
});

test('cinco años de estudio: lo nuevo se suma leyendo sólo lo nuevo', async () => {
  const events = lingoHistory(9, 14_608, { perDay: 7 }).sort(lingoOrder), store = shelf(), newest = events.pop()!;
  events.forEach((event) => store.rows.set(event.id, event));
  const { points } = await lingoCatchUp([], null, store.source), before = store.reads;
  store.rows.set(newest.id, newest);
  const { core } = await lingoCatchUp(points, newest, store.source);
  assert.equal(store.reads - before, 1); assert.equal(core.count, 14_608);
  const size = JSON.stringify(points.at(-1)).length;
  assert.ok(size < 250_000, `el resumen pesa ${size}`);
  const from = performance.now(); for (let index = 0; index < 20; index += 1) lingoView(core, newest.day);
  const each = (performance.now() - from) / 20; assert.ok(each < 25, `ver el avance tarda ${each} ms`);
  assert.ok(points.slice(0, -1).every((point) => point.n % LINGO_STEP === 0));
});

test('ver el avance no cambia el cálculo', () => {
  const events = lingoHistory(3, 200).sort(lingoOrder), core = lingoCore(); events.forEach((event) => lingoApply(core, event));
  const saved = JSON.stringify(lingoFreeze(core)), [day, now] = moment(events), view = lingoView(core, day, now);
  lingoView(core, lingoDayShift(day, 40), now + 40 * 86_400_000); view.days.clear(); view.courses.clear();
  assert.equal(JSON.stringify(lingoFreeze(core)), saved);
});

const two = (day: string, extra: Partial<LingoEvent>): LingoEvent => ({ id: `${day}${JSON.stringify(extra)}`, at: `${day}T12:00:00.000Z`, day, course: 'es-en', edition: 2, kind: 'lesson', unit: 'en2.u001', node: 0, done: true, correct: 17, mistakes: 3, strong: [], weak: [], seconds: 60, ...extra });
test('edición 2: la misión pide 85 %, se confirma a los 7 días y no toca el curso anterior', () => {
  const day = '2027-01-04', at = Date.parse('2027-01-04T13:00:00Z');
  let state = lingoProgress([two(day, { node: 8, correct: 16, mistakes: 4 })], day, at);
  assert.equal(state.second.get('es-en')!.missions.size, 0); assert.equal(state.hearts, 5, 'la misión no cuesta vidas');
  const passed = two(day, { node: 8 });
  state = lingoProgress([passed], day, at);
  assert.equal(state.units, 1); assert.equal(state.courses.size, 0);
  assert.deepEqual(lingo2Confirm('es-en', state, lingoDayShift(day, 6)), []); assert.deepEqual(lingo2Confirm('es-en', state, lingoDayShift(day, 7)), [1]);
  const week = lingoDayShift(day, 7);
  const failed = two(week, { kind: 'practice', node: undefined, correct: 10, mistakes: 10 });
  assert.deepEqual(lingo2Confirm('es-en', lingoProgress([passed, failed], week), week), [1], 'fallar no cierra la unidad ni la confirma');
  assert.deepEqual(lingo2Confirm('es-en', lingoProgress([passed, { ...failed, correct: 19, mistakes: 1 }], week), week), []);
  assert.equal(lingoProgress([two(day, { kind: 'jump', unit: 'en2.u024', through: true })], day).second.get('es-en')!.missions.size, 24);
  assert.equal(lingo2Unit('es-en', 'fr2.u001'), null); assert.equal(lingo2Unit('es-en', 'en2.u241'), null);
  // Estudiar el mismo idioma en las dos ediciones cuenta como uno.
  const both = [...Array.from({ length: 6 }, (_, node) => two(day, { node })), ...Array.from({ length: 5 }, (_, node) => ({ ...two(day, { node }), id: `x${node}`, edition: undefined, unit: 'saludos' }))];
  assert.equal(lingoProgress(both, day).languages, 1);
});

test('la memoria crece a meses y años, y olvidar la acorta', () => {
  let memory = lingoRemember(undefined, 3, '2027-01-04'), waits: number[] = [];
  for (let turn = 0; turn < 7; turn += 1) { waits.push((Date.parse(memory.due) - Date.parse(memory.last)) / 86_400_000); memory = lingoRemember(memory, 3, memory.due); }
  assert.ok(waits.every((wait, index) => !index || wait > waits[index - 1]!), waits.join()); assert.ok(waits.at(-1)! > 365);
  const same = lingoRemember(memory, 4, memory.last); assert.equal(same.due, memory.due, 'dos veces el mismo día no cuenta doble');
  const lost = lingoRemember(memory, 1, memory.due, 'h'); assert.equal(lost.lapses, 1); assert.equal(lost.weak, 'h'); assert.equal(lost.due, lingoDayShift(memory.due, 1));
  assert.equal(lingoRemember(lost, 3, lost.due).weak, 'h'); assert.equal(lingoRemember(lost, 3, lost.due, 'h').weak, undefined);
  assert.deepEqual(readLingoMark('en2.w00187:p3h'), { id: 'en2.w00187', skill: 'p', grade: 3, via: 'h' }); assert.equal(readLingoMark('en2.w187:p3'), null);
  const state = lingoProgress([two('2027-01-04', { marks: ['en2.w00001:r3', 'en2.w00002:p1v'] })], '2027-01-05');
  assert.deepEqual(lingo2Due('es-en', state, '2027-01-05'), [{ id: 'en2.w00002', skill: 'p', weak: 'v' }]);
});
