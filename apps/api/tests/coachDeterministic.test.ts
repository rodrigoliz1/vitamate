import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeEstimatedItem, type MealEstimator } from '../src/services/mealEstimator.js';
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

const meal = async (message: string, estimator?: MealEstimator) =>
  (await tryDeterministicCoachReply(message, now, 'America/Mexico_City', 'es-MX', 70, estimator))?.action?.meal;

test('dos platos de pozole se calculan por plato, no como 100 g', async () => {
  for (const text of ['Comi dos platos de pozole', 'Comí 2 platos de pozole rojo']) {
    const result = await meal(text);
    assert.ok(result, text);
    assert.equal(result.calories, 920);
    assert.equal(result.proteinG, 60);
    assert.equal(result.components?.[0].grams, 1000);
  }
});

test('las porciones de platillos comunes caen en rangos realistas', async () => {
  const cases: Array<[string, number, number]> = [
    ['Comí un plato de pozole', 380, 560], ['Cené 3 tacos al pastor', 550, 800], ['Comí una orden de tacos de suadero', 700, 1000],
    ['Desayuné dos tamales verdes', 600, 850], ['Comí una torta de milanesa', 550, 800], ['Comí media torta de jamón', 260, 400],
    ['Tomé una coca', 130, 150], ['Desayuné 2 huevos revueltos con frijoles refritos', 350, 450], ['Comí un plato grande de menudo', 400, 520],
    ['Comí 200 g de arroz blanco', 250, 270], ['Desayuné café con leche y pan dulce', 380, 480], ['Comí caldo de pollo', 220, 340],
    ['Cené 2 rebanadas de pizza', 520, 680], ['Tomé dos cervezas', 280, 320], ['Comí una hamburguesa con queso y papas', 800, 1000],
  ];
  for (const [text, minimum, maximum] of cases) {
    const result = await meal(text);
    assert.ok(result, `Sin resolver: ${text}`);
    assert.ok(result.calories >= minimum && result.calories <= maximum, `${text}: ${result.calories} kcal`);
  }
});

test('no confunde un alimento desconocido con otro parecido', async () => {
  for (const text of ['Comí fresas', 'Comí pastel de carne de puerco', 'Comí papas cocidas', 'Comí ensalada de atún con aguacate', 'Registra mi peso 80 kg', 'Registra 2 vasos de agua']) {
    assert.equal(await meal(text), undefined, text);
  }
});

test('lo desconocido usa el estimador y multiplica las porciones en código', async () => {
  const estimator: MealEstimator = async () => ({
    items: [normalizeEstimatedItem({ name: 'Mixiote', servings: 2, servingUnit: 'pieza', gramsPerServing: 250, caloriesPerServing: 90, proteinGPerServing: 30, carbohydratesGPerServing: 6, fatGPerServing: 20, alcoholic: false })!],
    model: 'test', usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, totalTokens: 2 },
  });
  const result = await meal('Comí dos mixiotes de borrego', estimator);
  assert.equal(result?.calories, 648, 'Las calorías incoherentes con los macros se corrigen');
  assert.equal(result?.components?.[0].source, 'estimate');
});

test('descarta estimaciones físicamente imposibles', () => {
  const base = { name: 'x', servings: 1, servingUnit: 'plato', gramsPerServing: 50, caloriesPerServing: 500, proteinGPerServing: 60, carbohydratesGPerServing: 20, fatGPerServing: 10, alcoholic: false };
  assert.equal(normalizeEstimatedItem(base), null);
});

test('prepara en inglés comida, entrenamiento y sueño', async () => {
  const seen: string[] = [];
  const estimator: MealEstimator = async (description) => {
    seen.push(description);
    const item = normalizeEstimatedItem({ name: description, servings: 1, servingUnit: 'plate', gramsPerServing: 300, caloriesPerServing: 450, proteinGPerServing: 30, carbohydratesGPerServing: 45, fatGPerServing: 16, alcoholic: false });
    return { items: [item!], model: 'test', usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, totalTokens: 2 } };
  };
  const ask = (message: string) => tryDeterministicCoachReply(message, now, 'America/Mexico_City', 'en-US', 70, estimator);
  const meal = await ask('I had scrambled eggs and toast for breakfast');
  assert.equal(meal?.action?.meal?.mealType, 'breakfast');
  assert.deepEqual(seen, ['scrambled eggs and toast']);
  assert.match(meal!.message, /^I estimate/);
  assert.equal((await ask('Log chicken soup for dinner'))?.action?.meal?.mealType, 'dinner');
  const run = await ask('I ran for half an hour');
  assert.equal(run?.action?.workout?.title, 'Run');
  assert.equal(run?.action?.workout?.durationMinutes, 30);
  assert.equal((await ask('I slept 7 hours and 30 minutes'))?.action?.sleep?.durationMinutes, 450);
  for (const text of ['I had a headache', 'I had a great workout', 'Log it', 'I had a bad day at work, what should I do?']) assert.equal((await ask(text))?.action ?? null, null, text);
});
