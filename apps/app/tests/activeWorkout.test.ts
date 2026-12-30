import assert from 'node:assert/strict';
import test from 'node:test';
import { createActiveWorkout, elapsedSecondsAt, exerciseSecondsAt, formatClock, migrateLegacyWorkout, pauseWorkout, restRemainingAt, resumeWorkout, settleStaleWorkout, STALE_AFTER_MS } from '../src/data/activeWorkoutRepository.ts';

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
