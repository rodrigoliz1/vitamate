import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeeklyWorkoutBalance, isTrainingSession, mergeHealthWorkouts, movementAllowance, sessionsThisWeek, type HealthWorkout, type NutritionTarget, type UserProfile, type WorkoutSession } from '../src/index';

const NOW = new Date(2026, 11, 30, 20, 0);
const at = (hour: number, minute = 0) => new Date(2026, 11, 30, hour, minute).toISOString();
const workout = (id: string, from: number, to: number, extra: Partial<HealthWorkout> = {}): HealthWorkout => ({ id, title: 'Carrera', activityType: 'cardio', startedAt: at(from), endedAt: at(to), durationMinutes: (to - from) * 60, caloriesBurned: 500, ...extra });
const guided: WorkoutSession = { id: 'guided', workoutDayId: 'a', workoutTitle: 'Pierna', startedAt: at(18), completedAt: at(19), durationMinutes: 60, perceivedEffort: 7, source: 'guided', caloriesBurned: 350 };
const profile = { biologicalSexForCalculation: 'male', weightKg: 80, heightCm: 176, dateOfBirth: '1996-03-10', activityLevel: 'moderate', weeklyTrainingDays: 4, trainingMinutes: 60, safetyFlags: [] } as never as UserProfile;
const target = { status: 'calculated', calories: 2600 } as NutritionTarget;

test('importa una actividad del reloj una sola vez', () => {
  const once = mergeHealthWorkouts([], [workout('w1', 7, 8)]);
  assert.equal(once.length, 1);
  assert.equal(once[0].source, 'apple_health');
  assert.equal(mergeHealthWorkouts(once, [workout('w1', 7, 8)]), once);
});

test('si coincide con la sesión guiada solo aporta las calorías medidas', () => {
  const merged = mergeHealthWorkouts([guided], [workout('w2', 18, 19, { caloriesBurned: 412 })]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].caloriesBurned, 412);
  assert.equal(merged[0].workoutTitle, 'Pierna');
  assert.equal(mergeHealthWorkouts(merged, [workout('w2', 18, 19, { caloriesBurned: 412 })]), merged);
});

test('dos apps que reportan la misma carrera cuentan como una', () => {
  const merged = mergeHealthWorkouts([], [workout('strava', 7, 8, { caloriesBurned: undefined }), workout('watch', 7, 8)]);
  assert.deepEqual(merged.map(({ id }) => id), ['watch']);
  assert.equal(mergeHealthWorkouts(merged, [workout('strava', 7, 8, { caloriesBurned: undefined }), workout('watch', 7, 8)]), merged);
});

test('la caminata suma minutos y calorías, pero no una sesión', () => {
  const sessions = mergeHealthWorkouts([guided], [workout('walk', 9, 10, { title: 'Caminata', activityType: 'other', caloriesBurned: 200 })]);
  assert.equal(sessions.filter(isTrainingSession).length, 1);
  assert.equal(sessionsThisWeek(sessions, NOW).length, 1);
  const balance = buildWeeklyWorkoutBalance(profile, sessions, NOW);
  assert.deepEqual([balance.sessions, balance.minutes, balance.caloriesBurned], [1, 120, 550]);
});

test('solo da margen de comida por el movimiento que el plan no contemplaba', () => {
  assert.equal(movementAllowance(profile, target, undefined), 0);
  assert.equal(movementAllowance(profile, target, 600), 0);
  const extra = movementAllowance(profile, target, 1200);
  assert.ok(extra >= 200 && extra <= 300, String(extra));
  assert.equal(movementAllowance(profile, target, 5000), 500);
  assert.equal(movementAllowance({ ...profile, safetyFlags: ['eating_disorder'] } as never, target, 1200), 0);
});
