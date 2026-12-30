import type { CoachReply } from '../providers/openaiCoach.js';
import { calculateEnergyExpenditure } from './energyExpenditure.js';
import type { MealEstimator } from './mealEstimator.js';
import { normalizeFoodText, resolveIngredient, splitMealDescription, sumMacros, type NutritionConfidence, type ResolvedIngredient } from './mealResolver.js';

type Locale = 'es-MX' | 'en-US';

export async function tryDeterministicCoachReply(message: string, currentDateTime: string, timezone: string, locale: Locale, weightKg = 70, estimator?: MealEstimator): Promise<CoachReply | null> {
  const sleep = extractSleepLog(message);
  if (sleep) {
    const endedAt = new Date(currentDateTime);
    const startedAt = new Date(endedAt.getTime() - sleep.durationMinutes * 60_000);
    const label = durationLabel(sleep.durationMinutes, locale);
    return {
      ...noModelReply(locale === 'en-US' ? `I registered ${label} of sleep.` : `Registré ${label} de sueño.`, 'sleep_log'),
      action: { type: 'log_sleep', sleep: { startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(), durationMinutes: sleep.durationMinutes, quality: sleep.quality } },
    };
  }

  const workout = extractWorkoutLog(message, locale);
  if (workout) {
    const energy = calculateEnergyExpenditure({
      title: workout.title,
      activityType: workout.activityType,
      durationMinutes: workout.durationMinutes,
      weightKg,
    });
    const caloriesBurned = energy.activeCalories;
    const replyMessage = locale === 'en-US'
      ? `I prepared ${workout.label}: ${durationLabel(workout.durationMinutes, locale)} and an estimated ${caloriesBurned} active kcal. Review it before saving.`
      : `Preparé ${workout.label}: ${durationLabel(workout.durationMinutes, locale)} y aproximadamente ${caloriesBurned} kcal activas. Revísalo antes de guardarlo.`;
    return {
      ...noModelReply(replyMessage, 'workout_log'),
      action: { type: 'log_workout', workout: { title: workout.label, activityType: workout.activityType, occurredAt: new Date(currentDateTime).toISOString(), durationMinutes: workout.durationMinutes, caloriesBurned, perceivedEffort: workout.perceivedEffort } },
    };
  }

  const lookup = extractLookup(message);
  if (lookup) {
    const food = await resolveIngredient(lookup);
    if (!food) return null;
    const { macros, component } = food;
    return noModelReply(locale === 'en-US'
      ? `${component.name}, ${component.amount} ${component.unit} (about ${component.grams} g): ${macros.calories} kcal, ${macros.proteinG} g protein, ${macros.carbohydratesG} g carbohydrates and ${macros.fatG} g fat. It is an estimate; tell me if your serving was different.`
      : `${component.name}, ${component.amount} ${component.unit} (unos ${component.grams} g): ${macros.calories} kcal, ${macros.proteinG} g de proteína, ${macros.carbohydratesG} g de carbohidratos y ${macros.fatG} g de grasa. Es una estimación; dime si tu porción fue distinta.`, 'nutrition');
  }

  return prepareMealLog(message, currentDateTime, timezone, locale, estimator);
}

export async function tryDeterministicCoachBatch(message: string, currentDateTime: string, timezone: string, locale: Locale, weightKg = 70, estimator?: MealEstimator): Promise<CoachReply | null> {
  const clauses = message
    .replace(/(?:[.!?]+|\b(?:adem[aá]s|tambi[eé]n|despu[eé]s|en la tarde|en la noche|then|later|also)\b)\s*/gi, '\n')
    .split(/\n+/)
    .map((clause) => clause.trim().replace(/^(?:y|luego|and)\s+/i, ''))
    .filter((clause) => clause.length >= 4);
  if (clauses.length < 2 || clauses.length > 8) return null;
  const replies = await Promise.all(clauses.map((clause) => tryDeterministicCoachReply(clause, currentDateTime, timezone, locale, weightKg, estimator)));
  const actions = replies.flatMap((reply) => reply?.action ? [reply.action] : []);
  if (actions.length < 2) return null;
  const missed = clauses.filter((clause, index) => !replies[index]?.action && consumedMealDescription(clause));
  const missedNote = !missed.length ? '' : locale === 'en-US'
    ? ` I could not estimate: ${missed.join('; ')}. Tell me the amounts to add it.`
    : ` No pude estimar: ${missed.join('; ')}. Dime las cantidades y lo agrego.`;
  const billed = replies.filter((reply): reply is CoachReply => Boolean(reply && reply.model !== 'none'));
  const messageText = locale === 'en-US'
    ? `I prepared ${actions.length} editable records from your message. Review each one before saving.`
    : `Preparé ${actions.length} registros editables a partir de tu mensaje. Revisa cada uno antes de guardarlo.`;
  return {
    ...noModelReply(messageText + missedNote, 'general'),
    ...(billed.length ? {
      model: billed[0].model,
      usage: billed.reduce((sum, { usage }) => ({
        inputTokens: sum.inputTokens + usage.inputTokens, cachedInputTokens: sum.cachedInputTokens + usage.cachedInputTokens,
        outputTokens: sum.outputTokens + usage.outputTokens, totalTokens: sum.totalTokens + usage.totalTokens,
      }), { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, totalTokens: 0 }),
    } : {}),
    action: actions[0],
    actions,
  };
}

async function prepareMealLog(message: string, currentDateTime: string, timezone: string, locale: Locale, estimator?: MealEstimator): Promise<CoachReply | null> {
  const parsed = consumedMealDescription(message);
  if (!parsed) return null;
  const whole = await resolveIngredient(parsed.description);
  const segments = whole ? [parsed.description] : splitMealDescription(parsed.description);
  if (!segments.length || segments.length > 12) return null;
  const ingredients = whole ? [whole] : await Promise.all(segments.map(resolveIngredient));
  let resolved = ingredients.filter((ingredient): ingredient is ResolvedIngredient => Boolean(ingredient));
  let billing: Pick<CoachReply, 'model' | 'usage'> | null = null;
  if (resolved.length !== ingredients.length) {
    // Algo no está en el catálogo. Se estima el plato completo en lugar de
    // sustituirlo por el alimento más parecido.
    const estimate = await estimator?.(parsed.description, locale).catch(() => null);
    if (!estimate) return null;
    resolved = estimate.items;
    billing = { model: estimate.model, usage: estimate.usage };
  }
  const totals = sumMacros(resolved.map(({ macros }) => macros));
  const cleanName = parsed.description.trim().replace(/\s+/g, ' ');
  const name = `${cleanName.charAt(0).toLocaleUpperCase('es-MX')}${cleanName.slice(1)}`.slice(0, 180);
  const detail = resolved.length > 1
    ? `\n${resolved.map(({ component, macros }) => `- ${component.name}: ${macros.calories} kcal`).join('\n')}`
    : '';
  const replyMessage = locale === 'en-US'
    ? `I estimate ${totals.calories} kcal and ${totals.proteinG} g of protein for this meal.${detail}\nCheck the portions and confirm to save it.`
    : `Calculo ${totals.calories} kcal y ${totals.proteinG} g de proteína en esta comida.${detail}\nRevisa las porciones y confirma para guardarla.`;
  return {
    ...noModelReply(replyMessage, 'meal_log'),
    ...(billing ?? {}),
    action: {
      type: 'log_meal',
      meal: {
        name,
        mealType: parsed.mealType ?? inferMealType(new Date(currentDateTime), timezone),
        occurredAt: new Date(currentDateTime).toISOString(),
        ...totals,
        components: resolved.map(({ component }) => component),
        confidence: lowestConfidence(resolved.map(({ component }) => component.confidence)),
        dataSource: [...new Set(resolved.map(({ component }) => component.source))].join('+'),
        sourceReference: resolved.map(({ component }) => component.sourceId).filter(Boolean).join(',').slice(0, 240) || null,
        estimationNote: resolved.some(({ estimatedPortion }) => estimatedPortion)
          ? 'Las porciones se calcularon con medidas habituales; puedes corregirlas antes de guardar.'
          : null,
        entrySource: 'chat',
      },
    },
  };
}

function consumedMealDescription(message: string): { description: string; mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null } | null {
  const text = message.trim().replace(/[.!?]+$/, '');
  const consumed = text.match(/^(?:(?:hoy|ya)\s+)?(?:me\s+)?(desayun[eé]|almorc[eé]|com[ií]|cen[eé]|tom[eé]|beb[ií])\s+(.+)$/i);
  if (consumed?.[2]) {
    const verb = normalizeFoodText(consumed[1]);
    return {
      description: consumed[2],
      mealType: verb.startsWith('desayun') ? 'breakfast' : verb.startsWith('cen') ? 'dinner' : verb.startsWith('almorc') || verb === 'comi' ? 'lunch' : 'snack',
    };
  }
  const described = text.match(/^(?:mi\s+)?(desayuno|comida|almuerzo|cena|colaci[oó]n)\s+(?:fue|era|consisti[oó]|incluy[oó]|ten[ií]a)\s+(.+)$/i);
  if (described?.[2]) {
    const noun = normalizeFoodText(described[1]);
    return { description: described[2], mealType: noun === 'desayuno' ? 'breakfast' : noun === 'cena' ? 'dinner' : noun === 'colacion' ? 'snack' : 'lunch' };
  }
  const requested = text.match(/^(?:registra|reg[ií]strame|agrega|agr[eé]game|a[nñ]ade)\s+(?:(?:mi|el|la)\s+)?(?:(desayuno|comida|almuerzo|cena|colaci[oó]n)\s+)?(.+)$/i);
  if (!requested?.[2]) return consumedMealInEnglish(text);
  const noun = normalizeFoodText(requested[1] ?? '');
  if (!noun && /\b(?:entrenamiento|entreno|actividad|ejercicio|rutina|peso|sueno|siesta|agua|pasos|recordatorio|meta|objetivo|plan|menu|lista|super|cita|medida)\b/.test(normalizeFoodText(requested[2]))) return null;
  return { description: requested[2], mealType: noun === 'desayuno' ? 'breakfast' : noun === 'cena' ? 'dinner' : noun === 'colacion' ? 'snack' : noun ? 'lunch' : null };
}

const ENGLISH_MEALS: Record<string, 'breakfast' | 'lunch' | 'dinner' | 'snack'> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', supper: 'dinner', snack: 'snack', brunch: 'lunch' };
const englishMeal = (value: string | undefined) => (value ? ENGLISH_MEALS[value.toLowerCase()] ?? null : null);

function consumedMealInEnglish(text: string): ReturnType<typeof consumedMealDescription> {
  // «Had» y «took» también cuentan sueño, dolor o ejercicio: esos casos los resuelve el modelo.
  const notFood = /\b(?:workout|training|exercise|session|walk|run|sleep|slept|nap|weight|headache|pain|day|time|meeting|plan|goal|reminder|water reminder|hours?|minutes?|km|miles?)\b/i;
  const meal = '(breakfast|brunch|lunch|dinner|supper|snack)';
  const eaten = text.match(/^(?:(?:today|just now|yesterday)[, ]+)?(?:for (breakfast|brunch|lunch|dinner|supper|snack)[, ]+)?(?:i(?:'ve| have)?(?: just)? )?(?:ate|eaten|had|drank|drunk)\s+(.+)$/i);
  if (eaten?.[2] && !notFood.test(eaten[2])) {
    const tail = eaten[2].match(new RegExp(`^(.+?)\\s+(?:for|as)\\s+(?:a\\s+|my\\s+)?${meal}(?:\\s+today)?$`, 'i'));
    return { description: tail?.[1] ?? eaten[2], mealType: englishMeal(eaten[1] ?? tail?.[2]) };
  }
  const described = text.match(new RegExp(`^(?:my\\s+)?${meal}\\s+(?:was|included|consisted of)\\s+(.+)$`, 'i'));
  if (described) return { description: described[2], mealType: englishMeal(described[1]) };
  const requested = text.match(new RegExp(`^(?:please\\s+)?(?:log|add|record|register)\\s+(?:(?:my|a|the)\\s+)?(?:${meal}\\s*:?\\s+(?:of\\s+)?)?(.+?)(?:\\s+(?:for|to)\\s+(?:my\\s+)?${meal})?$`, 'i'));
  if (!requested || notFood.test(requested[2]) || /^(?:it|that|this|breakfast|lunch|dinner|snack|meal|food)$/i.test(requested[2])) return null;
  return { description: requested[2], mealType: englishMeal(requested[1] ?? requested[3]) };
}

function lowestConfidence(values: NutritionConfidence[]): NutritionConfidence {
  return values.includes('LOW') ? 'LOW' : values.includes('MEDIUM') ? 'MEDIUM' : 'HIGH';
}

function extractDurationMinutes(message: string): number | null {
  const normalized = message.replace(/\bmedia\s+hora\b/gi, '30 minutos').replace(/\b(?:un|una)\s+(hora|minuto)\b/gi, '1 $1')
    .replace(/\b(?:an?|one)\s+hour\s+and\s+a\s+half\b/gi, '90 min').replace(/\bhalf\s+an?\s+hour\b/gi, '30 min').replace(/\b(?:an?|one)\s+hour\b/gi, '1 hour');
  const hourMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hrs?|horas?|hours?)\b/i);
  const minuteMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*(?:min|mins|minutos?|minutes?)\b/i);
  const hours = hourMatch ? Number(hourMatch[1].replace(',', '.')) * 60 : 0;
  const minutes = minuteMatch ? Number(minuteMatch[1].replace(',', '.')) : 0;
  const total = Math.round(hours + minutes);
  return Number.isFinite(total) && total > 0 ? Math.min(1_440, total) : null;
}

function extractSleepLog(message: string): { durationMinutes: number; quality?: 1 | 2 | 3 | 4 | 5 } | null {
  const normalized = message.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!/(dormi|he dormido|descanse|sueno|\bi slept\b|^slept\b|\blog\b.*\bsleep\b|\bhours? of sleep\b)/.test(normalized)) return null;
  const durationMinutes = extractDurationMinutes(normalized);
  if (!durationMinutes || durationMinutes < 30) return null;
  const quality = /muy bien|excelente|profundo|very well|great|deeply/.test(normalized) ? 5 : /bien|descansad|\bwell\b|rested/.test(normalized) ? 4 : /muy mal|pesimo|very badly|terribl/.test(normalized) ? 1 : /mal|interrumpido|badly|poorly/.test(normalized) ? 2 : undefined;
  return { durationMinutes, quality };
}

function extractWorkoutLog(message: string, locale: Locale): { title: string; label: string; durationMinutes: number; activityType: 'strength' | 'cardio' | 'mobility' | 'sport' | 'other'; perceivedEffort: number } | null {
  const normalized = message.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const completed = /(\bi (?:just )?(?:did|ran|walked|trained|played|swam|biked|cycled|rode|finished|completed|lifted|worked out)\b|^(?:ran|walked|trained|played|swam|biked|cycled|lifted|worked out|did)\b|\blog\b|hice|entrene|corri|camine|termine|jugue|practique|nade|pedalee|registre|registrame|registralo|registra)/.test(normalized);
  const durationMinutes = extractDurationMinutes(normalized);
  if (!completed || !durationMinutes) return null;
  const activities = [
    { pattern: /tenis|tennis/, title: 'Tenis', english: 'Tennis', activityType: 'sport' as const, perceivedEffort: 7 },
    { pattern: /padel/, title: 'Pádel', english: 'Padel', activityType: 'sport' as const, perceivedEffort: 7 },
    { pattern: /futbol|soccer/, title: 'Fútbol', english: 'Soccer', activityType: 'sport' as const, perceivedEffort: 7 },
    { pattern: /natacion|nade|nadar|\bswam\b|\bswim/, title: 'Natación', english: 'Swimming', activityType: 'sport' as const, perceivedEffort: 7 },
    { pattern: /correr|corri|carrera|\bran\b|\brun(?:ning)?\b/, title: 'Carrera', english: 'Run', activityType: 'cardio' as const, perceivedEffort: 7 },
    { pattern: /camine|caminar|caminata|\bwalk(?:ed|ing)?\b/, title: 'Caminata', english: 'Walk', activityType: 'cardio' as const, perceivedEffort: 5 },
    { pattern: /ciclismo|bici|pedalee|\bcycl(?:ed|ing)\b|\bbik(?:e|ed|ing)\b/, title: 'Ciclismo', english: 'Cycling', activityType: 'cardio' as const, perceivedEffort: 6 },
    { pattern: /yoga|movilidad|estiramiento|mobility|stretch/, title: 'Movilidad', english: 'Mobility', activityType: 'mobility' as const, perceivedEffort: 4 },
    { pattern: /pesas|fuerza|gym|gimnasio|rutina|entrene|\bweights?\b|\blifted\b|strength|\bworked out\b|\bworkout\b|\btrained\b/, title: 'Entrenamiento de fuerza', english: 'Strength training', activityType: 'strength' as const, perceivedEffort: 6 },
  ];
  const match = activities.find((activity) => activity.pattern.test(normalized));
  return match ? { title: match.title, label: locale === 'en-US' ? match.english : match.title, activityType: match.activityType, perceivedEffort: match.perceivedEffort, durationMinutes } : null;
}

function durationLabel(minutes: number, locale: 'es-MX' | 'en-US'): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return locale === 'en-US' ? `${minutes} minutes` : `${minutes} minutos`;
  const hourLabel = locale === 'en-US' ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  return remainder ? `${hourLabel} ${remainder} min` : hourLabel;
}

function extractLookup(message: string): string | null {
  const text = message.trim().replace(/^[¿¡]+/, '').replace(/[?.!]+$/, '');
  const match = text.match(/^(?:cu[aá]ntas? calor[ií]as|cu[aá]nta prote[ií]na|qu[eé] macros|calor[ií]as y macros)\s+(?:tiene|hay en|aporta)?\s*(?:una?|la|el)?\s*(.+)$/i);
  return match?.[1]?.trim() || null;
}

export async function recalculateMealFromSources(input: {
  description: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  occurredAt: string;
  timezone: string;
  locale: Locale;
  estimator?: MealEstimator;
}): Promise<NonNullable<NonNullable<CoachReply['action']>['meal']> | null> {
  const label = ({ breakfast: 'desayuno', lunch: 'comida', dinner: 'cena', snack: 'colación' } as const)[input.mealType];
  const reply = await tryDeterministicCoachReply(`Registra ${label} ${input.description.replace(/^[\s·-]+/, '')}`, input.occurredAt, input.timezone, input.locale, 70, input.estimator);
  return reply?.action?.type === 'log_meal' && reply.action.meal
    ? { ...reply.action.meal, mealType: input.mealType, occurredAt: input.occurredAt }
    : null;
}

function inferMealType(date: Date, timezone: string): 'breakfast' | 'lunch' | 'dinner' | 'snack' {
  let hour = date.getUTCHours();
  try {
    const hourPart = new Intl.DateTimeFormat('en-US', { hour: '2-digit', hour12: false, timeZone: timezone })
      .formatToParts(date).find((part) => part.type === 'hour')?.value;
    if (hourPart) hour = Number(hourPart) % 24;
  } catch { /* The request schema validates the timestamp; UTC is a safe fallback for an unknown zone. */ }
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 17) return 'lunch';
  if (hour >= 17 && hour < 23) return 'dinner';
  return 'snack';
}

function noModelReply(message: string, task: CoachReply['task']): CoachReply {
  return { message, action: null, memoryUpdates: [], task, model: 'none', usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, totalTokens: 0 } };
}
