import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeeklyWorkoutBalance, isTrainingSession, mergeHealthWorkouts, mergeRuns, movementAllowance, sessionsThisWeek, type HealthWorkout, type RunForHistory, type NutritionTarget, type UserProfile, type WorkoutSession } from '../src/index';

const NOW = new Date(2026, 11, 30, 20, 0);
const at = (hour: number, minute = 0) => new Date(2026, 11, 30, Math.trunc(hour), minute + (hour % 1) * 60).toISOString();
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

const run = (id: string, hour: number, extra: Partial<RunForHistory> = {}): RunForHistory => ({ id, at: at(hour), title: 'Carrera de la tarde', sport: 'run', seconds: 1_800, elapsed: 1_900, kcal: 300, ...extra });
const none = new Set<string>();
test('una salida de VITARUN entra una vez al historial y se actualiza sin repetirse', () => {
  const once = mergeRuns([], [run('r1', 17)], none, none);
  assert.equal(once.length, 1); assert.equal(once[0].durationMinutes, 30); assert.equal(once[0].caloriesBurned, 300);
  assert.equal(mergeRuns(once, [run('r1', 17)], none, none), once);
  const edited = mergeRuns(once, [run('r1', 17, { title: 'Fácil', effort: 3 })], none, none);
  assert.equal(edited.length, 1); assert.equal(edited[0].workoutTitle, 'Fácil'); assert.equal(edited[0].perceivedEffort, 3);
});
test('la misma salida vista por Salud no se cuenta dos veces, llegue antes o después', () => {
  const health = mergeHealthWorkouts([], [workout('h1', 17, 17.5)]);
  const joined = mergeRuns(health, [run('r1', 17)], none, none);
  assert.equal(joined.length, 1); assert.equal(joined[0].id, 'r1'); assert.equal(joined[0].caloriesBurned, 500);
  assert.equal(mergeHealthWorkouts(joined, [workout('h1', 17, 17.5)]).length, 1);
  assert.equal(mergeHealthWorkouts(mergeRuns([], [run('r1', 17)], none, none), [workout('h1', 17, 17.5)]).length, 1);
});
test('lo eliminado, lo oculto y lo de menos de un minuto no queda en el historial', () => {
  const once = mergeRuns([guided], [run('r1', 7)], none, none);
  assert.equal(once.length, 2);
  assert.deepEqual(mergeRuns(once, [], new Set(['r1']), none).map(({ id }) => id), ['guided']);
  assert.equal(mergeRuns([], [run('r1', 7)], none, new Set(['r1'])).length, 0);
  assert.equal(mergeRuns([], [run('r1', 7, { seconds: 40 })], none, none).length, 0);
});
