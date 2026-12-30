import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDays, calendarTotals, coachWeekMessage, intimacyAdvice, intimacyKcal, isAdult, isPastDay, monthGrid, photoPairs, reviewWeekKey, SPORTS, sportKcal, weekStats, type EngagementHistory } from '@vitamate/domain';

const at = (day: number, hour = 13) => new Date(2026, 11, day, hour).toISOString();
const history = {
  profile: { preferredName: 'Ana', dateOfBirth: '1996-03-10', weeklyTrainingDays: 3, mealsPerDay: 3, coachStyle: 'direct', safetyFlags: [], primaryGoal: 'fat_loss', weightKg: 70 },
  nutritionTarget: { status: 'calculated', calories: 2000, proteinG: 120, carbohydratesG: 200, fatG: 60 },
  meals: [21, 22, 23].map((day) => ({ id: `m${day}`, name: 'Día', mealType: 'lunch', occurredAt: at(day), calories: 2000, proteinG: 120, carbohydratesG: 200, fatG: 60, source: 'manual', confirmed: true, createdAt: at(day) })),
  workoutSessions: [22, 24].map((day) => ({ id: `w${day}`, workoutDayId: 'manual', workoutTitle: 'Tenis', completedAt: at(day), durationMinutes: 60, perceivedEffort: 6, source: 'manual', activityType: 'sport' })),
  sleepEntries: [], weightEntries: [], hydrationEntries: [], intimacy: [{ id: 'i', at: at(26) }],
} as unknown as EngagementHistory;

test('el calendario distingue ejercicio, plan y los dos, sin que lo íntimo cuente como ejercicio', () => {
  const days = calendarDays(history);
  assert.deepEqual(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-26'].map((key) => days.get(key)?.mark), ['food', 'both', 'workout', 'none']);
  assert.equal(days.get('2026-12-26')?.intimacy, 1);
  assert.deepEqual(calendarTotals(days, '2026-12'), { both: 1, workout: 2, food: 3, intimacy: 1 });
  assert.deepEqual(calendarTotals(days, '2027'), { both: 0, workout: 0, food: 0, intimacy: 0 });
});
test('el mes empieza en lunes y no se marcan días futuros', () => {
  const grid = monthGrid(2026, 11);
  assert.deepEqual(grid.slice(0, 3), [null, '2026-12-01', '2026-12-02']);
  assert.equal(grid.length, 32);
  assert.equal(isPastDay('2026-12-30', new Date(2026, 11, 30, 9)), true);
  assert.equal(isPastDay('2026-12-31', new Date(2026, 11, 30, 9)), false);
});
test('el resumen sale el domingo a las seis y se recibe hasta el miércoles', () => {
  assert.equal(reviewWeekKey(new Date(2026, 11, 27, 17, 59)), null);
  assert.equal(reviewWeekKey(new Date(2026, 11, 27, 18, 0)), '2026-12-21');
  assert.equal(reviewWeekKey(new Date(2026, 11, 30, 23, 0)), '2026-12-21');
  assert.equal(reviewWeekKey(new Date(2026, 11, 31, 9, 0)), null);
});
test('el mensaje semanal usa sólo datos registrados y nunca menciona lo íntimo', () => {
  const stats = weekStats(history, '2026-12-21');
  assert.deepEqual([stats.sessions, stats.minutes, stats.foodDays, stats.loggedDays], [2, 120, 3, 3]);
  assert.deepEqual(stats.days, ['food', 'both', 'food', 'workout', 'none', 'none', 'none']);
  const text = coachWeekMessage(history, stats);
  assert.match(text, /2 de 3 sesiones/);
  assert.doesNotMatch(text, /íntim|sexual/i);
  assert.doesNotMatch(JSON.stringify(stats), /intimacy/);
});
test('con antecedentes alimentarios o menores de edad no se habla de peso', () => {
  const weighed = { ...history, weightEntries: [{ id: 'a', weightKg: 69, recordedAt: at(23) }, { id: 'b', weightKg: 70, recordedAt: at(10) }] } as unknown as EngagementHistory;
  const say = (profile: object) => { const next = { ...weighed, profile: { ...weighed.profile, ...profile } } as EngagementHistory; return coachWeekMessage(next, weekStats(next, '2026-12-21')); };
  assert.match(say({}), /Peso/);
  assert.doesNotMatch(say({ safetyFlags: ['eating_disorder'] }), /Peso|foto/i);
  assert.doesNotMatch(say({ dateOfBirth: '2012-01-01' }), /Peso|foto/i);
});
test('las calorías crecen con peso, tiempo e intensidad en todos los deportes', () => {
  for (const key of Object.keys(SPORTS)) {
    assert.ok(sportKcal(key, 1, 70, 60) > 0 && sportKcal(key, 1, 70, 60) <= sportKcal(key, 2, 70, 60) && sportKcal(key, 2, 70, 60) <= sportKcal(key, 3, 70, 60), key);
    assert.ok(sportKcal(key, 2, 90, 60) > sportKcal(key, 2, 60, 60) && sportKcal(key, 2, 70, 90) > sportKcal(key, 2, 70, 30), key);
  }
  assert.deepEqual([intimacyKcal(1, 70, 30), intimacyKcal(2, 70, 30), intimacyKcal(3, 70, 30)], [29, 74, 176]);
});
test('la mayoría de edad se cumple el día exacto', () => {
  assert.equal(isAdult({ dateOfBirth: '2008-12-30' }, new Date(2026, 11, 30, 9)), true);
  assert.equal(isAdult({ dateOfBirth: '2008-12-31' }, new Date(2026, 11, 30, 9)), false);
  assert.equal(isAdult(null), false);
});
test('la información de emergencia respeta el límite de cinco días y lo que la persona busca', () => {
  const now = new Date(2026, 11, 30, 12);
  const say = (day: number, change: object = {}) => intimacyAdvice({ at: at(day), protected: false, methods: [], finish: 'inside', next: null, comfort: null, ...change } as Parameters<typeof intimacyAdvice>[0], now).join(' ');
  assert.match(say(29), /hasta 5 días después/);
  assert.match(say(20, { next: 'emergency_planned' }), /Ya pasaron más de 5 días/);
  assert.doesNotMatch(say(20), /emergencia/);
  assert.doesNotMatch(say(29, { next: 'pregnancy' }), /emergencia/);
  assert.match(say(29, { comfort: 'pain' }), /dolor/);
});
test('la comparación de fotos junta la primera y la última de cada postura', () => {
  const photo = (id: string, day: string, pose = 'front') => ({ id, day, pose, url: id }) as Parameters<typeof photoPairs>[0][number];
  const pairs = photoPairs([photo('c', '2026-12-30'), photo('a', '2026-10-01'), photo('b', '2026-11-01'), photo('s', '2026-11-01', 'side')]);
  assert.deepEqual(pairs.map(({ pose, first, last }) => [pose, first.id, last.id]), [['front', 'a', 'c']]);
});
