import assert from 'node:assert/strict';
import test from 'node:test';
import type { VitamateSnapshot } from '../src/data/localRepository.ts';
import { appModules } from './helpers/modules.ts';

const app = await appModules();
test.after(() => app.close());
const { browserLocalRepository } = await app.load<typeof import('../src/data/localRepository.ts')>('/src/data/localRepository.ts');
const { fingerprint, mergeSnapshots, snapshotBase } = await app.load<typeof import('../src/data/mergeSnapshot.ts')>('/src/data/mergeSnapshot.ts');

const meal = (id: string, name = id) => ({ id, name, createdAt: `2026-12-30T0${id.length}:00:00.000Z` }) as unknown as VitamateSnapshot['meals'][number];
const copy = (at: string, meals: VitamateSnapshot['meals'], extra: Partial<VitamateSnapshot> = {}): VitamateSnapshot => ({ ...browserLocalRepository.empty(), cloudUpdatedAt: at, meals, ...extra });
const names = (snapshot: VitamateSnapshot) => snapshot.meals.map(({ name }) => name).sort();
const base = snapshotBase('yo', copy('2026-12-30T00:00:00.000Z', [meal('a'), meal('b')]));

test('lo agregado en dos teléfonos se conserva', () => {
  const merged = mergeSnapshots(base, copy('2026-12-30T01:00:00.000Z', [meal('a'), meal('b'), meal('aquí')]), copy('2026-12-30T02:00:00.000Z', [meal('a'), meal('b'), meal('allá')]));
  assert.deepEqual(names(merged), ['a', 'allá', 'aquí', 'b']);
});
test('lo borrado en uno no revive por el otro', () => {
  const merged = mergeSnapshots(base, copy('2026-12-30T01:00:00.000Z', [meal('b')]), copy('2026-12-30T02:00:00.000Z', [meal('a'), meal('b'), meal('allá')]));
  assert.deepEqual(names(merged), ['allá', 'b']);
});
test('gana quien editó, no quien sincronizó después', () => {
  const merged = mergeSnapshots(base, copy('2026-12-30T01:00:00.000Z', [meal('a', 'editado'), meal('b')]), copy('2026-12-30T02:00:00.000Z', [meal('a'), meal('b')]));
  assert.deepEqual(names(merged), ['b', 'editado']);
});
test('editar en un lado vence a borrar en el otro', () => {
  const merged = mergeSnapshots(base, copy('2026-12-30T01:00:00.000Z', [meal('a', 'editado'), meal('b')]), copy('2026-12-30T02:00:00.000Z', [meal('b')]));
  assert.deepEqual(names(merged), ['b', 'editado']);
});
test('los trofeos se suman y conservan su primera fecha', () => {
  const at = (trophies: Record<string, string>) => ({ engagement: { trophies, goals: [], level: 2 } });
  const merged = mergeSnapshots(base, copy('2026-12-30T01:00:00.000Z', [], at({ x: '2026-01-01', y: '2026-02-01' })), copy('2026-12-30T02:00:00.000Z', [], at({ x: '2026-03-01', z: '2026-03-01' })));
  assert.deepEqual(merged.engagement.trophies, { x: '2026-01-01', y: '2026-02-01', z: '2026-03-01' });
});
test('la huella no depende del orden de las llaves ni de campos vacíos', () => {
  assert.equal(fingerprint({ a: 1, b: { c: 2, d: undefined } }), fingerprint({ b: { c: 2 }, a: 1 }));
  assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: 2 }));
});

test('los hábitos y registros de dos teléfonos se juntan y un día no se duplica', () => {
  const log = (day: string, size: string, id = `h:${day}`) => ({ id, habitId: 'h', day, size, at: `${day}T20:00:00.000Z` }) as unknown as VitamateSnapshot['habitLogs'][number];
  const slip = (id: string) => ({ id, quitId: 'q', type: 'slip', at: '2026-12-29T20:00:00.000Z' }) as unknown as VitamateSnapshot['quitEvents'][number];
  const from = snapshotBase('yo', copy('2026-12-30T00:00:00.000Z', [], { habitLogs: [log('2026-12-28', 'full')] }));
  const merged = mergeSnapshots(from, copy('2026-12-30T01:00:00.000Z', [], { habitLogs: [log('2026-12-28', 'full'), log('2026-12-29', 'tiny')], quitEvents: [slip('a')] }), copy('2026-12-30T02:00:00.000Z', [], { habitLogs: [log('2026-12-28', 'full'), log('2026-12-29', 'full')], quitEvents: [slip('b')] }));
  assert.deepEqual(merged.habitLogs.map(({ day }) => day).sort(), ['2026-12-28', '2026-12-29']);
  assert.deepEqual(merged.quitEvents.map(({ id }) => id).sort(), ['a', 'b']);
});
test('lo íntimo de dos teléfonos se conserva y lo borrado no revive', () => {
  const entry = (id: string) => ({ id, at: '2026-12-29T12:00:00.000Z', createdAt: '2026-12-29T12:00:00.000Z' }) as unknown as VitamateSnapshot['intimacy'][number];
  const start = snapshotBase('yo', copy('2026-12-30T00:00:00.000Z', [], { intimacy: [entry('a')] }));
  const merged = mergeSnapshots(start, copy('2026-12-30T01:00:00.000Z', [], { intimacy: [entry('aquí')] }), copy('2026-12-30T02:00:00.000Z', [], { intimacy: [entry('a'), entry('allá')] }));
  assert.deepEqual(merged.intimacy.map(({ id }) => id).sort(), ['allá', 'aquí']);
});
test('el agua sumada en el reloj y en el teléfono se junta', () => {
  const glass = (id: string) => ({ id, at: `2026-12-30T0${id}:00:00.000Z`, ml: 250 });
  const start = snapshotBase('yo', copy('2026-12-30T00:00:00.000Z', [], { waterLogs: [glass('1')] }));
  const merged = mergeSnapshots(start, copy('2026-12-30T03:00:00.000Z', [], { waterLogs: [glass('2'), glass('1')] }), copy('2026-12-30T04:00:00.000Z', [], { waterLogs: [glass('3'), glass('1')] }));
  assert.deepEqual(merged.waterLogs.map(({ id }) => id), ['3', '2', '1']);
});
