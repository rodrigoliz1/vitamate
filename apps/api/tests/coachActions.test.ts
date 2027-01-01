import assert from 'node:assert/strict';
import test from 'node:test';
import { actionTypesFor, actionVariants, COACH_ACTION_TYPES, localNow, localToIso, toCoachAction } from '../src/providers/coachActions.js';
import { isPlainRecord } from '../src/services/coachOrchestrator.js';

const context = { currentDateTime: '2026-12-30T19:40:00.000Z', timezone: 'America/Mexico_City' };

test('convierte la hora local, también con horario de verano y zonas ajenas', () => {
  assert.equal(localToIso('2026-12-30T08:00', 'America/Mexico_City'), '2026-12-30T14:00:00.000Z');
  assert.equal(localToIso('2026-07-01T08:00', 'America/New_York'), '2026-07-01T12:00:00.000Z');
  assert.equal(localToIso('2026-12-01T08:00', 'America/New_York'), '2026-12-01T13:00:00.000Z');
  assert.equal(localToIso('2026-12-30T08:00:00Z', 'America/Mexico_City'), '2026-12-30T08:00:00.000Z');
  assert.equal(localToIso('ayer', 'America/Mexico_City'), null);
  assert.equal(localNow(context.currentDateTime, context.timezone), '2026-12-30T13:40 Wednesday');
});

test('registra el peso y nunca en el futuro', () => {
  assert.deepEqual(toCoachAction({ type: 'log_weight', weightKg: 84, recordedAt: '2026-12-30T07:30' }, context), { type: 'log_weight', weight: { weightKg: 84, recordedAt: '2026-12-30T13:30:00.000Z' } });
  assert.equal(toCoachAction({ type: 'log_weight', weightKg: 84, recordedAt: '2026-12-31T07:30' }, context)?.weight?.recordedAt, context.currentDateTime);
  assert.equal(toCoachAction({ type: 'log_weight', weightKg: 8400, recordedAt: '2026-12-30T07:30' }, context), null);
});

test('una app anterior sólo recibe las acciones que entiende', () => {
  assert.equal(toCoachAction({ type: 'log_weight', weightKg: 84, recordedAt: '2026-12-30T07:30' }, context, actionTypesFor(1)), null);
  assert.equal(actionTypesFor(1).length, 5);
  assert.deepEqual(actionTypesFor(2), COACH_ACTION_TYPES.filter((type) => type !== 'propose_plan_change'));
});

test('un plan profesional no se cambia desde VITACOACH, sólo se pide', () => {
  const swap = { type: 'replace_plan_meal', slotId: 'pro-1', optionId: 'x' }, ask = { type: 'propose_plan_change', kind: 'nutrition', title: 'Cambiar la cena', detail: 'No alcanzo a cocinar entre semana.' };
  for (const version of [2, 3]) for (const type of ['replace_plan_meal', 'replace_plan_ingredient'] as const) assert.ok(!actionTypesFor(version, ['nutrition']).includes(type));
  assert.equal(toCoachAction(swap, context, actionTypesFor(3, ['nutrition'])), null);
  assert.deepEqual(toCoachAction(ask, context, actionTypesFor(3, ['nutrition'])), { type: 'propose_plan_change', proposal: { kind: 'nutrition', title: 'Cambiar la cena', detail: 'No alcanzo a cocinar entre semana.' } });
  // Sin profesional, o en una app anterior, no existe; con sólo entrenador, la comida sigue siendo suya.
  assert.equal(toCoachAction(ask, context, actionTypesFor(3)), null); assert.ok(!actionTypesFor(2, ['nutrition']).includes('propose_plan_change'));
  assert.ok(actionTypesFor(3, ['training']).includes('replace_plan_meal')); assert.ok(actionTypesFor(3).includes('replace_plan_meal'));
});

test('descarta horas y cambios que no se pueden usar', () => {
  assert.deepEqual(toCoachAction({ type: 'set_reminder', id: null, kind: 'water', title: 'Agua', details: '', times: ['8:00', '25:00', '20:15'], weekdays: [] }, context)?.reminder, { id: undefined, kind: 'water', title: 'Agua', details: '', times: ['08:00', '20:15'], weekdays: [0, 1, 2, 3, 4, 5, 6] });
  const unchanged = Object.fromEntries(['primaryGoal', 'activityLevel', 'trainingDays', 'trainingTime', 'trainingMinutes', 'trainingPreference', 'dietaryPattern', 'mealsPerDay', 'weeklyFoodBudgetMxn', 'coachStyle', 'allergies', 'dislikedFoods', 'favoriteFoods'].map((key) => [key, null]));
  assert.equal(toCoachAction({ type: 'update_profile', ...unchanged }, context), null);
  assert.deepEqual(toCoachAction({ type: 'update_profile', ...unchanged, trainingDays: [5, 1, 1], allergies: ['nuez'] }, context)?.changes, { trainingDays: [1, 5], allergies: ['nuez'] });
});

test('el sueño conserva una duración coherente', () => {
  const sleep = toCoachAction({ type: 'log_sleep', startedAt: '2026-12-30T09:00', endedAt: '2026-12-30T06:00', durationMinutes: 360, quality: null, note: null }, context)?.sleep;
  assert.deepEqual([sleep?.startedAt, sleep?.endedAt], ['2026-12-30T06:00:00.000Z', '2026-12-30T12:00:00.000Z']);
});

test('todas las acciones cumplen el formato estricto del proveedor', () => {
  for (const variant of actionVariants(COACH_ACTION_TYPES) as Array<{ properties: Record<string, unknown>; required: string[]; additionalProperties: boolean }>) {
    assert.equal(variant.additionalProperties, false);
    assert.deepEqual([...variant.required].sort(), Object.keys(variant.properties).sort());
  }
  assert.doesNotMatch(JSON.stringify(actionVariants(COACH_ACTION_TYPES)), /"oneOf"|"\$ref"/);
});

test('sólo las frases simples se resuelven sin el modelo', () => {
  for (const message of ['Me comí dos platos de pozole', 'Corrí 30 minutos', 'Dormí 7 horas']) assert.equal(isPlainRecord(message), true, message);
  for (const message of ['Hoy pesé 84 kg', 'ayer cené dos quesadillas', 'no fueron 2 platos de pozole', 'recuérdame tomar agua', 'comí 3 tacos, ¿cómo voy?', 'desayuné a las 9 huevos']) assert.equal(isPlainRecord(message), false, message);
});
