import assert from 'node:assert/strict';
import test from 'node:test';
import { activeDayKeys, addDays, assessFollowUp, computeLevel, computeStreak, convertText, defaultRoutine, localDateKey, earnedTrophies, feetAndInches, feetToCm, formatFood, formatLoad, formatWeight, goalProgress, IMPERIAL_UNITS, loadFromKg, METRIC_UNITS, minimumGoalWeightKg, personalRecords, phraseOfDay, planNotices, quantityFromGrams, quantityToGrams, suggestedLoad, trophySeries, weightFromKg, weightToKg, type EngagementHistory } from '../src/index';

const NOW = new Date(2026, 11, 30, 10, 0); // miércoles
const iso = (offset: number, hour = 9) => { const date = addDays(NOW, offset); date.setHours(hour, 0, 0, 0); return date.toISOString(); };
const profile = { preferredName: 'Ro', mealsPerDay: 3, weeklyTrainingDays: 3, coachStyle: 'motivating', safetyFlags: [], completedAt: iso(-40), weightKg: 80, heightCm: 176 } as never as EngagementHistory['profile'];
const meal = (offset: number, extra = {}) => ({ id: `m${offset}${Math.random()}`, mealType: 'breakfast', occurredAt: iso(offset, 9), calories: 500, proteinG: 40, carbohydratesG: 40, fatG: 10, ...extra }) as never as EngagementHistory['meals'][number];
const session = (offset: number, load = 0) => ({ id: `s${offset}`, completedAt: iso(offset, 8), exerciseResults: load ? [{ exerciseSlug: 'press', exerciseName: 'Press', sets: [{ setNumber: 1, targetReps: 8, completedReps: 8, loadKg: load }] }] : [] }) as never as EngagementHistory['workoutSessions'][number];
const history = (patch: Partial<EngagementHistory> = {}): EngagementHistory => ({ profile, nutritionTarget: null, meals: [], workoutSessions: [], weightEntries: [], sleepEntries: [], ...patch });
const streakOf = (offsets: number[]) => computeStreak(activeDayKeys(history({ meals: offsets.map((offset) => meal(offset)) }), NOW), NOW);
const routine = defaultRoutine(profile);

test('las cargas en libras regresan intactas tras guardarse en kilos', () => {
  for (let pounds = 2.5; pounds <= 600; pounds += 2.5) assert.equal(loadFromKg(weightToKg(pounds, 'lb'), 'lb'), pounds);
  for (let pounds = 80; pounds <= 400; pounds += 0.1) assert.equal(weightFromKg(weightToKg(Number(pounds.toFixed(1)), 'lb'), 'lb'), Number(pounds.toFixed(1)));
  assert.equal(formatLoad(60, 'lb'), '132.3 lb');
  assert.equal(suggestedLoad(60, 'lb'), 132.5);
  assert.equal(formatWeight(78, 'kg'), '78 kg');
});

test('convierte alimentos, estatura y texto de recetas', () => {
  assert.equal(quantityToGrams(6, 'oz'), 170.1);
  assert.equal(quantityToGrams(1, 'cup'), 240);
  assert.equal(quantityFromGrams(170, 'oz'), 6);
  assert.equal(formatFood(170, 'oz'), '6 oz');
  assert.equal(formatFood(907, 'oz'), '2 lb');
  assert.deepEqual(feetAndInches(176), { feet: 5, inches: 9 });
  assert.deepEqual(feetAndInches(feetToCm(6, 11)), { feet: 6, inches: 11 });
  assert.equal(convertText('170 g de pollo y 220 ml de leche', IMPERIAL_UNITS), '6 oz de pollo y 7.4 fl oz de leche');
  assert.equal(convertText('170 g de pollo', METRIC_UNITS), '170 g de pollo');
  assert.equal(convertText('2 galletas y 3 limones', IMPERIAL_UNITS), '2 galletas y 3 limones');
});

test('la racha sigue viva hoy aunque aún no se registre nada', () => {
  assert.equal(streakOf([-3, -2, -1]).current, 3);
  assert.equal(streakOf([-3, -2, -1, 0]).current, 4);
  assert.equal(streakOf([-4, -3]).current, 0);
});

test('siete días dan un comodín que cubre un solo hueco', () => {
  const covered = streakOf([-9, -8, -7, -6, -5, -4, -3, -1]);
  assert.equal(covered.current, 8);
  assert.equal(covered.shields, 0);
  assert.equal(covered.protectedKeys.length, 1);
  assert.equal(streakOf([-10, -9, -8, -7, -6, -5, -4, -1]).current, 1);
});

test('volver tras una pausa y superar cargas se reconoce', () => {
  assert.equal(streakOf([-20, -2]).comebacks, 1);
  assert.equal(personalRecords([session(-1, 60), session(-3, 50), session(-5, 50)]).length, 1);
  const data = history({ workoutSessions: [session(-1, 60), session(-3, 50)], meals: [meal(-1)] });
  const ids = earnedTrophies(trophySeries(data, computeStreak(activeDayKeys(data, NOW), NOW))).map(({ id }) => id);
  assert.deepEqual(ids.filter((id) => ['workouts-1', 'meals-1', 'records-1'].includes(id)).length, 3);
  assert.ok(computeLevel(data).points === 110);
});

test('las metas de peso avanzan en ambos sentidos y tienen piso saludable', () => {
  const streak = computeStreak(new Set(), NOW);
  const data = history({ weightEntries: [{ id: 'w', weightKg: 78, recordedAt: iso(0) }] });
  assert.equal(goalProgress({ id: 'g', kind: 'weight', start: 80, target: 76, createdAt: iso(-9) }, data, streak).ratio, 0.5);
  assert.equal(goalProgress({ id: 'g', kind: 'weight', start: 74, target: 82, createdAt: iso(-9) }, data, streak).ratio, 0.5);
  assert.equal(minimumGoalWeightKg(176), 58);
});

test('los avisos omiten lo ya registrado y se apagan si nadie entra', () => {
  const notices = planNotices(history({ meals: [meal(0), meal(-1)], workoutSessions: [session(0)] }), routine, NOW);
  const today = notices.filter(({ at }) => at.getDate() === 30);
  assert.deepEqual(today.map(({ kind }) => kind), ['meal', 'meal', 'food']);
  assert.ok(notices.every(({ at }) => at > NOW));
  assert.equal(notices.filter(({ kind, at }) => kind === 'meal' && at.getTime() > addDays(NOW, 3).getTime()).length, 0);
  assert.equal(notices.filter(({ kind }) => kind === 'comeback').length, 7);
  assert.equal(new Set(notices.map(({ key }) => key)).size, notices.length);
});

test('respeta los interruptores y el límite de iOS', () => {
  const off = { ...routine, notices: { ...routine.notices, meals: false, training: false, motivation: false, followUp: false } };
  assert.equal(planNotices(history(), off, NOW).length, 0);
  const busy = { ...defaultRoutine({ mealsPerDay: 6, weeklyTrainingDays: 7 }) };
  assert.ok(planNotices(history(), busy, NOW).length <= 56);
  assert.equal(planNotices(history(), busy, NOW, 5).length, 5);
});

test('protege la racha solo si hoy falta registrar', () => {
  const pending = planNotices(history({ meals: [meal(-1), meal(-2)] }), routine, NOW);
  assert.ok(pending.some(({ title }) => title.includes('racha de 2 días')));
  const done = planNotices(history({ meals: [meal(-1), meal(0)] }), routine, NOW);
  assert.ok(!done.some(({ title }) => title.includes('racha')));
});

test('detecta ausencia, entrenamientos caídos y proteína baja sin regañar', () => {
  assert.equal(assessFollowUp(history({ meals: [meal(-6)] }), routine, NOW)?.reason, 'away');
  assert.equal(assessFollowUp(history({ meals: [meal(-1), meal(0)] }), routine, NOW)?.reason, 'training');
  assert.equal(assessFollowUp(history({ meals: [meal(-1), meal(0)], workoutSessions: [session(0)] }), routine, NOW), null, 'quien ya retomó no recibe el recordatorio');
  const steady = [-6, -4, -2].map((offset) => session(offset));
  const low = [-1, -2, -3, -4].flatMap((offset) => [meal(offset, { proteinG: 10 }), meal(offset, { proteinG: 10 })]);
  const target = { status: 'calculated', calories: 2000, proteinG: 140 } as never;
  assert.equal(assessFollowUp(history({ meals: low, workoutSessions: steady, nutritionTarget: target }), routine, NOW)?.reason, 'protein');
  const flagged = { ...profile, safetyFlags: ['eating_disorder'] } as never as EngagementHistory['profile'];
  assert.equal(assessFollowUp(history({ profile: flagged, meals: low, workoutSessions: steady, nutritionTarget: target }), routine, NOW), null);
  assert.equal(assessFollowUp(history({ profile: { ...profile, completedAt: iso(-1) } as never }), routine, NOW), null);
});

test('la frase cambia cada día', () => {
  for (const style of ['motivating', 'direct', 'calm', 'technical', 'brief'] as const) assert.notEqual(phraseOfDay(style, NOW), phraseOfDay(style, addDays(NOW, 1)));
});

test('el agua se recuerda sólo a quien la anota y hoy no lleva', () => {
  const routine = defaultRoutine(history().profile), water = (at: Date[]) => planNotices({ ...history(), waterLogs: at.map((day) => ({ at: day.toISOString() })) }, routine, NOW).filter(({ kind }) => kind === 'water').map(({ at: when }) => localDateKey(when));
  assert.equal(water([]).length, 0);
  assert.ok(!water([NOW]).includes(localDateKey(NOW))); assert.ok(water([addDays(NOW, -1)]).length >= 2);
});
