import assert from 'node:assert/strict';
import test from 'node:test';
import { createActiveWorkout, elapsedSecondsAt, emptyExerciseDraft, rateLastExercise, readyToFinish, recordSets, exerciseSecondsAt, formatClock, migrateLegacyWorkout, pauseWorkout, restRemainingAt, resumeWorkout, settleStaleWorkout, STALE_AFTER_MS } from '../src/data/activeWorkoutRepository.ts';

const START = Date.parse('2026-12-29T18:00:00.000Z');
const at = (seconds: number) => START + seconds * 1000;
const day = { id: 'd1', name: 'Torso A', exercises: [{ id: 'press' }, { id: 'plancha' }] } as never;
const fresh = () => createActiveWorkout(day, '2026-10-01T00:00:00.000Z', START);

test('el tiempo sigue corriendo aunque la app no se ejecute', () => {
  assert.equal(elapsedSecondsAt(fresh(), at(1500)), 1500);
});

test('la pausa congela el tiempo y al reanudar no suma el hueco', () => {
  const paused = pauseWorkout(fresh(), at(60));
  assert.equal(elapsedSecondsAt(paused, at(600)), 60);
  assert.equal(elapsedSecondsAt(resumeWorkout(paused, at(600)), at(630)), 90);
});

test('guardar y releer varias veces no infla el tiempo', () => {
  let state = fresh();
  for (let i = 0; i < 20; i += 1) state = JSON.parse(JSON.stringify(settleStaleWorkout(state, at(i * 10))));
  assert.equal(elapsedSecondsAt(state, at(200)), 200);
});

test('una sesión olvidada se detiene en su última actividad', () => {
  const state = { ...fresh(), updatedAt: new Date(at(900)).toISOString() };
  const settled = settleStaleWorkout(state, at(900) + STALE_AFTER_MS + 60_000);
  assert.equal(settled.autoPaused, true);
  assert.equal(elapsedSecondsAt(settled, at(900_000)), 900);
});

test('el descanso cuenta hacia atrás y nunca baja de cero', () => {
  const state = { ...fresh(), restEndsAt: new Date(at(120)).toISOString(), restSeconds: 120 };
  assert.equal(restRemainingAt(state, at(15)), 105);
  assert.equal(restRemainingAt(state, at(500)), 0);
});

test('un ejercicio por tiempo conserva sus segundos al pausar', () => {
  const state = { ...fresh(), exerciseRunningSince: new Date(at(10)).toISOString() };
  assert.equal(exerciseSecondsAt(pauseWorkout(state, at(45)), 'press', at(400)), 35);
});

test('la versión anterior conserva las series y descarta su reloj roto', () => {
  const legacy = { day, profileCompletedAt: 'x', queue: ['press'], elapsedSeconds: 5_482_000, results: [], drafts: { press: { reps: 0, completedSets: [{ reps: 8 }], loadInput: '', repTimestamps: [], timedSeconds: 0 } } };
  const migrated = migrateLegacyWorkout(JSON.stringify(legacy));
  assert.ok(migrated);
  assert.equal(elapsedSecondsAt(migrated), 0);
  assert.equal(migrated.drafts.press?.completedSets.length, 1);
});

test('formato del reloj', () => {
  assert.equal(formatClock(75), '01:15');
  assert.equal(formatClock(3_725), '1:02:05');
});

const gym = { id: 'd2', title: 'Pierna', exercises: [
  { id: 'a', slug: 'squat', name: 'Sentadilla', sets: 3, targetReps: 10, targetSeconds: null, restSeconds: 90 },
  { id: 'b', slug: 'press', name: 'Press', sets: 2, targetReps: 8, targetSeconds: null, restSeconds: 60 },
] } as never;
const session = () => createActiveWorkout(gym, 'p', START, { a: { reps: 10, loadKg: 40 }, b: { reps: 8, loadKg: null } });

test('una serie usa la meta y el peso sugerido, y arranca el descanso', () => {
  const next = recordSets(session(), { now: at(30) });
  assert.deepEqual(next.drafts.a.completedSets, [{ setNumber: 1, targetReps: 10, completedReps: 10, loadKg: 40 }]);
  assert.equal(restRemainingAt(next, at(30)), 90);
  assert.equal(next.queue[0], 'a');
});

test('marcar todas las series avanza al siguiente ejercicio sin preguntar', () => {
  const one = recordSets(session(), { reps: 7, now: at(30) });
  const next = recordSets(one, { count: 3, now: at(60) });
  assert.equal(next.queue[0], 'b');
  assert.equal(next.results[0].completedReps, 27);
  assert.equal(next.results[0].difficulty, 3);
  assert.equal(rateLastExercise(next, 4).results[0].difficulty, 4);
});

test('el último ejercicio espera confirmación y no acepta series de más', () => {
  const last = recordSets(recordSets(session(), { count: 3, now: at(1) }), { count: 9, now: at(2) });
  assert.equal(last.drafts.b.completedSets.length, 2);
  assert.ok(readyToFinish(last));
  assert.equal(recordSets(last, { now: at(3) }), last);
  assert.equal(last.restEndsAt, null);
});

test('el peso escrito en libras se guarda en kilos y las sesiones viejas siguen abriendo', () => {
  const typed = { ...session(), drafts: { a: { ...emptyExerciseDraft(), loadInput: '135', loadUnit: 'lb' as const, loadKg: 61.23 } } };
  assert.equal(recordSets(typed, { now: at(1) }).drafts.a.completedSets[0].loadKg, 61.23);
  const legacy = { ...session(), targets: undefined, drafts: { a: { ...emptyExerciseDraft(), loadInput: '42,5' } } };
  assert.equal(recordSets(legacy, { now: at(1) }).drafts.a.completedSets[0].loadKg, 42.5);
});
