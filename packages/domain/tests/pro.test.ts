import assert from 'node:assert/strict';
import test from 'node:test';
import { trainingWeek } from '../src/index.js';
import { cleanDiet, cleanTraining, copyDay, dietAdherence, dietDayIndex, dietDayTotals, dietWarnings, emptyDiet, formDue, freeSlots, instantAt, itemTotals, moveMeal, nextWeek, planCovers, proDayId, proSlotId, repeatWeek, resize, sameEnergy, scopesFor, trainingAdherence, trainingWarnings, trainingWeekOf, withProPlans, type DietItem, type DietPlan, type PatientPlan, type TrainingPlan } from '../src/pro/index.js';

let count = 0; const newId = () => `n${++count}`;
const rice: DietItem = { id: 'arroz', name: 'Arroz cocido', quantity: 150, unit: 'g', grams: 150, state: 'cooked', per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }, source: 'professional' };
const nuts: DietItem = { id: 'nuez', name: 'Nuez', quantity: 30, unit: 'g', grams: 30, state: null, per100: { kcal: 654, protein: 15, carbs: 14, fat: 65 }, source: 'professional' };
const meal = (id: string, time: string, ...items: DietItem[]) => ({ id, label: id, time, mealType: 'lunch' as const, note: '', options: [{ id: `${id}-1`, name: `${id} uno`, items, steps: [], note: '' }, { id: `${id}-2`, name: `${id} dos`, items: [nuts], steps: [], note: '' }] });
const diet = (): DietPlan => ({ ...emptyDiet(7), days: Array.from({ length: 7 }, (_, index) => ({ meals: [meal(`c${index}`, '14:00', rice)] })) });
const wrap = <T,>(kind: 'nutrition' | 'training', value: T, more = {}): PatientPlan<T> => ({ id: `${kind === 'nutrition' ? 'aaaaaaaa' : 'bbbbbbbb'}-0000-4000-8000-000000000000`, link: 'l', kind, state: 'active', version: 1, title: 'Plan', starts: '2027-01-04', ends: null, reviewOn: null, publishedAt: '2027-01-01T00:00:00Z', author: 'p', value, ...more });
const move = (id: string, loadKg: number | null = 40) => ({ id, slug: 'sentadilla', name: 'Sentadilla', sets: 3, repsMin: 8, repsMax: 10, seconds: null, loadKg, rpe: null, rir: 2, tempo: '', restSeconds: 90, note: '', alternatives: [] });
const training = (): TrainingPlan => ({ goal: 'Fuerza', notes: '', weeks: [{ label: '', days: [{ id: 'd1', name: 'Pierna', weekday: 0, minutes: 60, warmup: '', cooldown: '', exercises: [move('e1')] }] }] });

test('los nutrientes salen de los gramos y lo desconocido no cuenta como cero', () => {
  assert.equal(itemTotals(rice).kcal, 195);
  const day = { meals: [meal('a', '08:00', rice, { ...rice, grams: null, unit: 'pieza' as const })] };
  assert.equal(dietDayTotals(day).kcal, 195); assert.equal(dietDayTotals(day).unknown, 1);
  assert.equal(resize(rice, 75).grams, 75); assert.equal(resize({ ...rice, unit: 'taza', quantity: 1, grams: 160 }, 2).grams, 320);
  assert.ok(Math.abs(itemTotals(sameEnergy(rice, nuts)).kcal - 195) < 4);
});
test('lo que no cabe en un plan se descarta', () => {
  assert.equal(cleanDiet(null), null); assert.equal(cleanDiet({ days: [] }), null); assert.equal(cleanDiet({ days: Array(29).fill({ meals: [] }) }), null);
  const clean = cleanDiet({ days: [{ meals: [{ id: 'x', label: 'Cena', time: '20:00', options: [] }, { id: 'y', label: 'Desayuno', time: '08:00', options: [] }, { label: '' }] }], target: { calories: -5, proteinG: 120 }, extra: '<script>' })!;
  assert.deepEqual(clean.days[0].meals.map(({ label }) => label), ['Desayuno', 'Cena']); assert.equal(clean.target.proteinG, 120); assert.ok(!('extra' in clean));
  assert.deepEqual(cleanDiet(clean), clean);
  assert.equal(cleanTraining({ weeks: [] }), null); const t = cleanTraining(training())!; assert.deepEqual(cleanTraining(t), t);
});
test('copiar, mover y repetir no comparten identificadores', () => {
  const plan = diet(), ids = (one: DietPlan) => one.days.flatMap(({ meals }) => meals.map(({ id }) => id));
  const copied = copyDay(plan, 0, 1, newId); assert.equal(new Set(ids(copied)).size, 7); assert.deepEqual(ids(plan), ids(diet()));
  const moved = moveMeal(plan, 'c0', 2, false, newId); assert.deepEqual(moved.days.map(({ meals }) => meals.length), [0, 1, 2, 1, 1, 1, 1]);
  const month = repeatWeek(repeatWeek(repeatWeek(plan, newId), newId), newId); assert.equal(month.days.length, 28); assert.equal(new Set(ids(month)).size, 28); assert.equal(repeatWeek(month, newId), month);
});
test('una alergia o una energía muy baja piden confirmación', () => {
  const codes = (plan: DietPlan, person = {}) => new Set(dietWarnings(plan, person).filter(({ level }) => level === 'stop').map(({ code }) => code));
  assert.ok(codes(diet()).has('low_energy')); assert.ok(!codes(diet()).has('allergy'));
  // También revisa las alternativas, no sólo la primera opción.
  assert.ok(codes(diet(), { allergies: ['nuez'] }).has('allergy'));
});
test('cada día de la dieta cae donde toca y respeta su vigencia', () => {
  const plan = { ...diet(), days: [...diet().days, ...diet().days] };
  assert.deepEqual(['2027-01-04', '2027-01-10', '2027-01-11', '2027-01-18'].map((day) => dietDayIndex(plan, '2027-01-04', day)), [0, 6, 7, 0]);
  assert.ok(!planCovers({ starts: '2027-01-04', ends: '2027-01-10' }, '2027-01-11')); assert.ok(planCovers({ starts: '2027-01-04', ends: null }, '2028-01-01'));
});
test('el plan profesional se pone encima sin tocar el propio', () => {
  const own = { mealPlans: [], nutritionTarget: null, workoutPlan: null, profile: null }, now = new Date('2027-01-05T12:00:00');
  const mine = { plans: [wrap('nutrition', diet()), wrap('training', training())] };
  const seen = withProPlans(own, mine as never, now), slots = seen.mealPlans.flatMap(({ days }) => days).flatMap(({ plan }) => plan.meals);
  assert.ok(slots.some(({ id }) => id === proSlotId(mine.plans[0].id, '2027-01-05', 'c1'))); assert.ok(seen.workoutPlan); assert.deepEqual(own.mealPlans, []);
  // Ofrecido o en pausa no cambia nada.
  const waiting = withProPlans(own, { plans: [wrap('nutrition', diet(), { state: 'offered' }), wrap('training', training(), { state: 'paused' })] } as never, now);
  assert.equal(waiting.workoutPlan, null); assert.equal(waiting.mealPlans.length, 0);
});
test('cumplir se cuenta sólo con lo registrado', () => {
  const food = wrap('nutrition', diet()), gym = wrap('training', training());
  assert.deepEqual(dietAdherence(food, [], '2027-01-04', '2027-01-05'), { planned: 2, done: 0, percent: 0 });
  assert.equal(dietAdherence(food, [], '2026-12-01', '2026-12-02').percent, null);
  const session = { id: 's', workoutDayId: proDayId(gym.id, 'd1'), completedAt: '2027-01-04T18:00:00.000Z' };
  assert.deepEqual(trainingAdherence(gym, [], '2027-01-04', '2027-01-10'), { planned: 1, done: 0, percent: 0 });
  // Una sesión de otra rutina no da por hecho lo asignado.
  const week = withProPlans({ mealPlans: [], nutritionTarget: null, workoutPlan: null, profile: null }, { plans: [gym] } as never, new Date('2027-01-05T12:00:00')).workoutPlan!, other = { ...session, workoutDayId: 'gym-lower-a', source: 'guided', durationMinutes: 40, exercises: [], exerciseLogs: [] };
  assert.equal(trainingWeek(week.days, [other] as never, new Date('2027-01-05T12:00:00')).complete, false); assert.equal(trainingWeek(week.days, [{ ...other, workoutDayId: session.workoutDayId }] as never, new Date('2027-01-05T12:00:00')).complete, true);
  assert.equal(trainingAdherence(gym, [session] as never, '2027-01-04', '2027-01-10').done, 1);
});
test('la progresión sube poco a poco y avisa un salto', () => {
  const plan = nextWeek(training(), 5, newId); assert.equal(plan.weeks[1].days[0].exercises[0].loadKg, 42); assert.notEqual(plan.weeks[1].days[0].id, 'd1');
  assert.equal(trainingWeekOf(plan, '2027-01-04', '2027-01-12'), plan.weeks[1]); assert.equal(trainingWeekOf(plan, '2027-01-04', '2027-03-12'), plan.weeks[1]);
  assert.ok(trainingWarnings(nextWeek(training(), 40, newId)).some(({ code }) => code === 'load_jump')); assert.ok(!trainingWarnings(plan).some(({ code }) => code === 'load_jump'));
});
test('los horarios libres respetan la zona del profesional y lo ocupado', () => {
  assert.equal(new Date(instantAt('2027-01-04', '09:00', 'America/Mexico_City')).toISOString(), '2027-01-04T15:00:00.000Z');
  assert.equal(new Date(instantAt('2027-07-05', '09:00', 'America/New_York')).toISOString(), '2027-07-05T13:00:00.000Z');
  const hours = { days: [0], from: '09:00', to: '12:00', minutes: 60, timezone: 'America/Mexico_City' }, now = Date.parse('2027-01-01T00:00:00Z');
  assert.deepEqual(freeSlots(hours, [{ starts: '2027-01-04T16:30:00Z', ends: '2027-01-04T16:45:00Z' }], '2027-01-04', now), ['2027-01-04T15:00:00.000Z', '2027-01-04T17:00:00.000Z']);
  assert.deepEqual(freeSlots(hours, [], '2027-01-05', now), []); assert.deepEqual(freeSlots(hours, [], '2027-01-04', Date.parse('2027-01-05T00:00:00Z')), []);
});
test('un cuestionario toca según su frecuencia y una sola vez', () => {
  assert.ok(formDue({ every: 'once', starts: '2027-01-01', last: null }, '2027-01-02')); assert.ok(!formDue({ every: 'once', starts: '2027-01-01', last: '2027-01-01' }, '2027-02-02'));
  assert.ok(!formDue({ every: 'weekly', starts: '2027-01-01', last: '2027-01-02' }, '2027-01-05')); assert.ok(formDue({ every: 'weekly', starts: '2027-01-01', last: '2027-01-02' }, '2027-01-12')); assert.ok(!formDue({ every: 'daily', starts: '2027-02-01', last: null }, '2027-01-02'));
});
test('cada especialidad pide sólo lo suyo', () => {
  const ids = (kind: 'nutrition' | 'training') => scopesFor([kind]).map(({ id }) => id);
  assert.ok(ids('nutrition').includes('meals')); assert.ok(!ids('training').includes('meals')); assert.ok(!ids('training').includes('diet'));
});
