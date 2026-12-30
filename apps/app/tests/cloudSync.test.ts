import assert from 'node:assert/strict';
import test from 'node:test';
import type { VitamateSnapshot } from '../src/data/localRepository.ts';
import { appModules } from './helpers/modules.ts';

type Row = Record<string, unknown> & { id: string };
/** Lo justo de Supabase: tablas en memoria, filtros encadenados y fallos a pedido. */
const cloud = { tables: {} as Record<string, Row[]>, fail: false, beforeUpdate: null as (() => void) | null };
const table = (name: string) => (cloud.tables[name] ??= []);
function query(name: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let act = () => table(name).filter((row) => filters.every((filter) => filter(row)));
  const run = () => (cloud.fail ? { data: null, error: new Error('sin red') } : { data: structuredClone(act()), error: null });
  const api = {
    select: () => api,
    eq: (key: string, value: unknown) => { filters.push((row) => row[key] === value); return api; },
    in: (key: string, values: unknown[]) => { filters.push((row) => values.includes(row[key])); return api; },
    not: (key: string, _: string, list: string) => { filters.push((row) => !list.slice(1, -1).split(',').includes(String(row[key]))); return api; },
    insert: (rows: Row | Row[]) => { act = () => { const list = [rows].flat(); table(name).push(...list); return list; }; return api; },
    upsert: (rows: Row | Row[]) => { act = () => { const list = [rows].flat(); cloud.tables[name] = [...table(name).filter((row) => !list.some(({ id }) => id === row.id)), ...list]; return list; }; return api; },
    update: (values: object) => { const find = act; act = () => { cloud.beforeUpdate?.(); cloud.beforeUpdate = null; const found = find(); found.forEach((row) => Object.assign(row, structuredClone(values))); return found; }; return api; },
    delete: () => { const find = act; act = () => { const found = find(); cloud.tables[name] = table(name).filter((row) => !found.includes(row)); return found; }; return api; },
    maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
    then: (done: (value: unknown) => unknown, fail?: (reason: unknown) => unknown) => Promise.resolve().then(run).then(done, fail),
  };
  return api;
}
(globalThis as Record<string, unknown>).__supabase = { from: query };
/** Cada teléfono tiene su propio almacenamiento. */
const phones: Record<string, Map<string, string>> = { a: new Map(), b: new Map() };
let phone = 'a';
(globalThis as Record<string, unknown>).window = { localStorage: { getItem: (key: string) => phones[phone].get(key) ?? null, setItem: (key: string, value: string) => void phones[phone].set(key, value), removeItem: (key: string) => void phones[phone].delete(key) } };

const app = await appModules({ '/src/services/supabase.ts': 'export const supabase = globalThis.__supabase;' });
test.after(() => app.close());
const { browserLocalRepository } = await app.load<typeof import('../src/data/localRepository.ts')>('/src/data/localRepository.ts');
type Cloud = typeof import('../src/services/cloudRepository.ts');
// Cada teléfono (o pestaña) corre su propia copia del módulo.
const other = await appModules({ '/src/services/supabase.ts': 'export const supabase = globalThis.__supabase;' });
test.after(() => other.close());
const modules: Record<string, Cloud> = { a: await app.load<Cloud>('/src/services/cloudRepository.ts'), b: await other.load<Cloud>('/src/services/cloudRepository.ts') };
const hasPendingChanges: Cloud['hasPendingChanges'] = (...input) => modules[phone].hasPendingChanges(...input);
const reconcileCloudSnapshot: Cloud['reconcileCloudSnapshot'] = async (user, snapshot) => { const cloudOf = modules[phone]; const result = await cloudOf.reconcileCloudSnapshot(user, snapshot); cloudOf.keepBase(user, result.snapshot); await cloudOf.syncHistory(user, result.snapshot).catch(() => undefined); return result; };
const fetchCloudSnapshot: Cloud['fetchCloudSnapshot'] = async (user) => { const cloudOf = modules[phone]; const snapshot = await cloudOf.fetchCloudSnapshot(user); if (snapshot) cloudOf.keepBase(user, snapshot); return snapshot; };

const me = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => `00000000-0000-4000-9000-00000000000${n}`;
let clock = Date.parse('2026-12-30T10:00:00.000Z');
const touch = (snapshot: VitamateSnapshot, change: Partial<VitamateSnapshot>): VitamateSnapshot => ({ ...snapshot, ...change, cloudUpdatedAt: new Date((clock += 1_000)).toISOString() });
const meal = (n: number) => ({ id: id(n), name: `comida ${n}`, source: 'manual', mealType: 'lunch', occurredAt: '2026-12-30T10:00:00.000Z', createdAt: `2026-12-30T10:0${n}:00.000Z`, calories: 1, proteinG: 1, carbohydratesG: 1, fatG: 1, confirmed: true }) as VitamateSnapshot['meals'][number];
const profile = { preferredName: 'R', locale: 'es-MX', timezone: 'America/Mexico_City', units: 'metric', completedAt: '2026-12-01T00:00:00.000Z', weightKg: 78, heightCm: 176, dateOfBirth: '1996-03-10', biologicalSexForCalculation: 'male', primaryGoal: 'recomposition', activityLevel: 'moderate', weeklyTrainingDays: 4, trainingMinutes: 55, equipment: 'gym', dietaryPattern: 'omnivore', cookingLevel: 'basic', trainingPreference: 'gym', trainingExperience: 'beginner', injuries: [], medicalConditions: [], limitations: [], safetyFlags: [], consents: { terms: true, privacy: true, ai: true }, preferredCuisines: ['mexicana'], coachStyle: 'direct', mealsPerDay: 3, favoriteFoods: [], dislikedFoods: [], allergies: [] } as unknown as VitamateSnapshot['profile'];
const ids = (snapshot: VitamateSnapshot) => snapshot.meals.map((item) => item.id).sort();
const on = async (name: string, snapshot: VitamateSnapshot) => { phone = name; return (await reconcileCloudSnapshot(me, snapshot)).snapshot; };

test('dos teléfonos se mantienen al día sin pisarse', async () => {
  let a = await on('a', touch(browserLocalRepository.empty(), { profile, meals: [meal(1)] }));
  phone = 'b';
  let b = (await fetchCloudSnapshot(me))!;
  assert.deepEqual(ids(b), [id(1)]);
  assert.equal(hasPendingChanges(me, b), false);

  a = touch(a, { meals: [...a.meals, meal(2)] });
  b = touch(b, { meals: [meal(3)] });
  a = await on('a', a);
  b = await on('b', b);
  assert.deepEqual(ids(b), [id(2), id(3)], 'se borró 1 en B, se agregó 2 en A y 3 en B');
  a = await on('a', a);
  assert.deepEqual(ids(a), [id(2), id(3)]);
  assert.deepEqual(table('meal_entries').map((row) => row.id).sort(), [id(2), id(3)], 'el historial también pierde lo borrado');
  const again = await reconcileCloudSnapshot(me, a);
  assert.equal(again.direction, 'same');
});

test('si otro teléfono escribe a la mitad, se vuelve a leer', async () => {
  phone = 'a';
  let a = (await fetchCloudSnapshot(me))!;
  phone = 'b';
  const b = (await fetchCloudSnapshot(me))!;
  a = touch(a, { meals: [...a.meals, meal(4)] });
  cloud.beforeUpdate = () => {
    const row = table('profiles')[0];
    const at = new Date((clock += 1_000)).toISOString();
    Object.assign(row, { updated_at: at, profile_data: { appSnapshot: { ...b, meals: [...b.meals, meal(5)] }, snapshotUpdatedAt: at } });
  };
  assert.deepEqual(ids(await on('a', a)), [id(2), id(3), id(4), id(5)]);
});

test('un fallo de red no se confunde con una cuenta vacía', async () => {
  cloud.fail = true;
  await assert.rejects(fetchCloudSnapshot(me));
  cloud.fail = false;
  assert.equal(await fetchCloudSnapshot('00000000-0000-4000-8000-000000000009'), null);
});

test('dos pestañas comparten almacenamiento y ninguna pisa lo que subió la otra', async () => {
  cloud.tables = {};
  const shared = new Map<string, string>();
  phones.a = shared; phones.b = shared;
  phone = 'a';
  const start = await on('a', touch({ ...browserLocalRepository.empty(), profile }, { meals: [meal(1)] }));
  phone = 'b';
  const second = (await fetchCloudSnapshot(me))!;
  await new Promise((done) => { setTimeout(done, 5); });
  await on('b', touch(second, { meals: [meal(1), meal(2)] }));
  const merged = await on('a', touch(start, { meals: [meal(1), meal(3)] }));
  assert.deepEqual(ids(merged), [id(1), id(2), id(3)]);
});
