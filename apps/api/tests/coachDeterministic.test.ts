import assert from 'node:assert/strict';
import test from 'node:test';
import { tryDeterministicCoachBatch, tryDeterministicCoachReply } from '../src/services/coachDeterministic.js';

const now = '2026-07-16T07:00:00.000Z';

test('registra una sesión de tenis terminada sin depender del modelo', async () => {
  const reply = await tryDeterministicCoachReply(
    'Jugué una sesión de tennis de 2 horas, regístralo',
    now,
    'America/Mexico_City',
    'es-MX',
  );

  assert.equal(reply?.model, 'none');
  assert.equal(reply?.task, 'workout_log');
  assert.deepEqual(reply?.action, {
    type: 'log_workout',
    workout: {
      title: 'Tenis',
      activityType: 'sport',
      occurredAt: now,
      durationMinutes: 120,
      caloriesBurned: 926,
      perceivedEffort: 7,
    },
  });
});

test('convierte el sueño reportado en una acción persistible', async () => {
  const reply = await tryDeterministicCoachReply(
    'Dormí 7 horas y descansé bien, regístralo',
    now,
    'America/Mexico_City',
    'es-MX',
  );

  assert.equal(reply?.model, 'none');
  assert.equal(reply?.task, 'sleep_log');
  assert.deepEqual(reply?.action, {
    type: 'log_sleep',
    sleep: {
      startedAt: '2026-07-16T00:00:00.000Z',
      endedAt: now,
      durationMinutes: 420,
      quality: 4,
    },
  });
});

test('registra un desayuno compuesto desde una descripción natural sin usar IA', async () => {
  const reply = await tryDeterministicCoachReply(
    'Desayuné 2 huevos, 100 gramos de machaca, 2 tortillas de maíz y frijoles',
    now,
    'America/Mexico_City',
    'es-MX',
  );

  assert.equal(reply?.model, 'none');
  assert.equal(reply?.task, 'meal_log');
  assert.equal(reply?.action?.type, 'log_meal');
  if (reply?.action?.type !== 'log_meal') assert.fail('La descripción debe producir una acción de comida.');
  assert.equal(reply.action.meal.mealType, 'breakfast');
  assert.ok(reply.action.meal.calories >= 600);
  assert.ok(reply.action.meal.proteinG >= 50);
  assert.match(reply.action.meal.name, /machaca/i);
  assert.equal(reply.action.meal.components?.length, 4);
  assert.match(reply.action.meal.dataSource ?? '', /vitamate/);
  assert.notEqual(reply.action.meal.confidence, 'HIGH', 'Las porciones implícitas deben declararse como estimación.');
});

test('tolera errores ortográficos y cantidades mixtas en una comida compuesta', async () => {
  const reply = await tryDeterministicCoachReply(
    'Desayune 2 huevos, 100 gramos de carne, 1 tortilla de mais, 1 tortilla de harina, un poco de salsa macha y una guarnicion de frijoles',
    now,
    'America/Mexico_City',
    'es-MX',
  );

  assert.equal(reply?.model, 'none');
  assert.equal(reply?.action?.type, 'log_meal');
  if (reply?.action?.type !== 'log_meal') assert.fail('La descripción debe producir una acción de comida.');
  assert.ok(reply.action.meal.calories >= 750);
  assert.ok(reply.action.meal.carbohydratesG > 0);
  assert.ok(reply.action.meal.fatG > 0);
});

test('resuelve 100 descripciones variadas en español como borradores editables', async () => {
  const prefixes = [
    'Desayuné',
    'Hoy comí',
    'Cené',
    'Mi desayuno fue',
    'Mi comida incluyó',
    'Registra mi desayuno',
    'Agrégame la comida',
    'Añade cena',
    'Regístrame colación',
    'Ya tomé',
  ];
  const descriptions = [
    '2 huevos, 100 gramos de machaca y 2 tortillas de maíz',
    'un huevo, 1 tortilla de harina y una guarnición de frijoles',
    '150 g de pechuga de pollo, 200 g de arroz blanco y medio aguacate picado',
    'una manzana y un yogurt griego',
    '150 g de salmón y 200 g de arroz',
    '130 g de atún, 2 tortillas de mais y aguacate',
    'una banana y 150 g de yogurt griego',
    '240 g de avena y una banana',
    '120 g de carne de res y 120 g de frijoles',
    '100 g de machaca y 2 huevos',
  ];
  const cases = prefixes.flatMap((prefix) => descriptions.map((description) => `${prefix} ${description}`));
  assert.equal(cases.length, 100);

  const replies = await Promise.all(cases.map((message) => tryDeterministicCoachReply(message, now, 'America/Mexico_City', 'es-MX')));
  replies.forEach((reply, index) => {
    assert.equal(reply?.action?.type, 'log_meal', `No se resolvió el caso ${index + 1}: ${cases[index]}`);
    if (reply?.action?.type === 'log_meal') {
      assert.ok(reply.action.meal.calories > 0);
      assert.ok((reply.action.meal.components?.length ?? 0) >= 2);
      assert.ok(['HIGH', 'MEDIUM', 'LOW'].includes(reply.action.meal.confidence ?? ''));
    }
  });
});

test('descompone los ejemplos complejos de regresión del producto', async () => {
  const examples = [
    'Desayuné tres huevos con jamón, dos tortillas y café con leche',
    'Comí 3 tacos de bistec, uno de pastor con queso, frijoles y una horchata chica',
    'Me comí media hamburguesa doble con papas',
    'Comí un bowl con 150 gramos de pollo, arroz, aguacate y frijoles',
    'Comí dos rebanadas de pizza pepperoni',
    'Comí un plato de chilaquiles rojos con pollo, crema y queso',
  ];
  const replies = await Promise.all(examples.map((message) => tryDeterministicCoachReply(message, now, 'America/Mexico_City', 'es-MX')));
  replies.forEach((reply, index) => {
    assert.equal(reply?.action?.type, 'log_meal', `Falló el ejemplo complejo: ${examples[index]}`);
    if (reply?.action?.type === 'log_meal') {
      assert.ok(reply.action.meal.calories > 0);
      assert.ok((reply.action.meal.components?.length ?? 0) >= 1);
    }
  });
});

test('separa dos comidas y un entrenamiento expresados en un solo mensaje', async () => {
  const reply = await tryDeterministicCoachBatch(
    'Hoy desayuné 3 huevos con jamón, dos tortillas y café con leche. En la tarde comí un bowl con 150 gramos de pollo, arroz, aguacate y frijoles. También hice una hora de pesas.',
    now,
    'America/Mexico_City',
    'es-MX',
    80,
  );
  assert.equal(reply?.actions?.length, 3);
  assert.deepEqual(reply?.actions?.map(({ type }) => type), ['log_meal', 'log_meal', 'log_workout']);
  const workout = reply?.actions?.[2];
  assert.equal(workout?.type, 'log_workout');
  if (workout?.type === 'log_workout' && workout.workout) assert.equal(workout.workout.caloriesBurned, 336);
});

test('interpreta media hora y una hora y media sin omitir el entrenamiento', async () => {
  for (const [duration, expected] of [['media hora', 30], ['una hora y media hora', 90], ['una hora y 30 minutos', 90]] as const) {
    const reply = await tryDeterministicCoachReply(`Hice ${duration} de pesas`, now, 'America/Mexico_City', 'es-MX');
    assert.equal(reply?.action?.workout?.durationMinutes, expected);
  }
});
