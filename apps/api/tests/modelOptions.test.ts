import assert from 'node:assert/strict';
import test from 'node:test';
import { outputOptions } from '../src/ai/modelOptions.js';
import { compactCoachContext } from '../src/providers/coachContext.js';
import { claimsUnsavedRecord, type CoachContext } from '../src/providers/openaiCoach.js';

test('sólo los modelos que razonan reciben esfuerzo y margen de salida', () => {
  assert.deepEqual(outputOptions('gpt-4o-mini', 'low', 650), { max_output_tokens: 650 });
  assert.deepEqual(outputOptions('gpt-6-luna', 'low', 650), { reasoning: { effort: 'low' }, max_output_tokens: 2_150 });
  assert.deepEqual(outputOptions('gpt-6-luna', 'none', 650), { reasoning: { effort: 'none' }, max_output_tokens: 650 });
});

test('las alergias llegan a la IA en cualquier tipo de pregunta', () => {
  const context = { profile: { allergies: ['nuez'] }, recentWorkouts: [], availableWorkouts: [], healthDocuments: [] } as unknown as CoachContext;
  for (const task of ['general', 'training', 'nutrition', 'health', 'progress'] as const) {
    assert.deepEqual((compactCoachContext(context, task).user as { allergies: string[] }).allergies, ['nuez'], task);
  }
});

test('distingue un registro inventado de un adjetivo', () => {
  for (const text of ['Registré tu cena.', 'Listo, he agregado la comida.', 'Tu comida quedó registrada.', 'I logged your dinner.']) assert.equal(claimsUnsavedRecord(text), true, text);
  for (const text of ['Yogur sin azúcar añadida.', 'Sin sal agregada, mejor.', 'Dime y lo registro.', 'You can log it later.']) assert.equal(claimsUnsavedRecord(text), false, text);
});
