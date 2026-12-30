import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyCoachTask } from '../src/providers/coachContext.js';

test('clasifica una descripción consumida como registro de comida', () => {
  assert.equal(classifyCoachTask('Mi desayuno fue 2 huevos, machaca, tortillas y frijoles'), 'meal_log');
});

test('resuelve “regístralo” contra la última comida descrita por el usuario', () => {
  assert.equal(classifyCoachTask('¡Regístralo!', {}, [
    { role: 'user', content: 'Mi desayuno fue 2 huevos, 100 g de machaca, tortillas y frijoles' },
    { role: 'assistant', content: 'Puedo estimarlo en aproximadamente 700 kcal.' },
  ]), 'meal_log');
});

test('clasifica una fotografía como registro visual antes de asumir comida o ejercicio', () => {
  assert.equal(classifyCoachTask('Analiza esta imagen', { imageDataUrl: 'data:image/jpeg;base64,AA==' }), 'photo_log');
});

test('reconoce en inglés los mismos registros y consultas', () => {
  const cases = [
    ['I had 2 eggs and toast for breakfast', 'meal_log'], ['Log a chicken salad', 'meal_log'], ['My lunch was tacos', 'meal_log'],
    ['I ran for 30 minutes', 'workout_log'], ['Log a 45 minute strength workout', 'workout_log'], ['I slept 7 hours', 'sleep_log'],
    ['How much protein should I eat?', 'nutrition'], ['My knee hurts when I squat', 'health'], ['Swap my dinner for something lighter', 'plan_change'], ['How is my progress?', 'progress'],
  ] as const;
  for (const [message, expected] of cases) assert.equal(classifyCoachTask(message), expected, message);
  assert.equal(classifyCoachTask('Yes, log it', {}, [{ role: 'user', content: 'My dinner was salmon with rice' }]), 'meal_log');
});

test('el español no se confunde con las reglas en inglés', () => {
  const cases = [
    ['Comí ate con queso', 'meal_log'], ['Hice 30 minutos de pilates', 'workout_log'], ['Dormí 7 horas', 'sleep_log'],
    ['Cambia la cena de mi plan', 'plan_change'], ['¿Cuánta proteína necesito?', 'nutrition'], ['Me duele, tengo dolor de rodilla', 'health'],
  ] as const;
  for (const [message, expected] of cases) assert.equal(classifyCoachTask(message), expected, message);
});
