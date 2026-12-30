import assert from 'node:assert/strict';
import test from 'node:test';
import { generateStarterWorkoutPlan, trainingWeek, type UserProfile, type WorkoutSession } from '../src/index.ts';

const profile = { safetyFlags: [], trainingMinutes: 50, weeklyTrainingDays: 4, trainingPreference: 'gym', primaryGoal: 'recomposition' } as unknown as UserProfile;
const { days } = generateStarterWorkoutPlan(profile);
const now = new Date('2026-12-31T18:00:00');
const session = (workoutDayId: string, day: string, more: Partial<WorkoutSession> = {}): WorkoutSession => ({ id: `${workoutDayId}-${day}`, workoutDayId, workoutTitle: workoutDayId, completedAt: new Date(`2026-12-${day}T10:00:00`).toISOString(), durationMinutes: 50, perceivedEffort: 7, source: 'guided', activityType: 'strength', ...more });

test('cada entrenamiento terminado sale de los pendientes, en gimnasio o en casa', () => {
  const week = trainingWeek(days, [session('gym-upper-a', '28'), session('home-lower-a', '30')], now);
  assert.deepEqual(week.pending.map(({ id }) => id), ['gym-upper-b', 'gym-lower-b']);
  assert.equal(week.done.length, 2);
  assert.equal(week.complete, false);
});

test('repetir un día no tacha otro; lo de Salud y lo manual no se adivina', () => {
  const week = trainingWeek(days, [session('gym-upper-a', '28'), session('gym-upper-a', '29'), session('apple_health', '30', { source: 'apple_health' }), session('manual', '30', { source: 'manual' })], now);
  assert.equal(week.pending.length, 3);
  assert.equal(trainingWeek(days, [session('gym-lower-b', '30', { source: 'manual' })], now).pending.length, 3);
});

test('al terminar todos queda completada y el lunes empieza de nuevo', () => {
  const all = days.map(({ id }, index) => session(id, String(28 + index)));
  const week = trainingWeek(days, all, now);
  assert.equal(week.complete, true);
  assert.equal(week.completedAt, all.at(-1)!.completedAt);
  assert.equal(week.totals.minutes, 200);
  assert.equal(trainingWeek(days, all.slice(1), now).complete, false);
  assert.equal(trainingWeek(days, all, new Date('2027-01-04T08:00:00')).pending.length, days.length);
});

test('cambiar los días a media semana conserva lo entrenado', () => {
  const three = generateStarterWorkoutPlan({ ...profile, weeklyTrainingDays: 3 }).days;
  assert.equal(trainingWeek(three, [session('gym-upper-a', '28'), session('gym-lower-a', '29')], now).pending.length, 1);
  assert.equal(trainingWeek([], [], now).complete, false);
});
