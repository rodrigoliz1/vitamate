import type { CoachAttachment, CoachContext, CoachLongTermMemory } from './openaiCoach.js';

export type CoachTask = 'general' | 'nutrition' | 'meal_log' | 'training' | 'workout_log' | 'photo_log' | 'sleep_log' | 'progress' | 'health' | 'plan_change';

const normalize = (value: string) => value.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Mismas tareas para quien escribe en inglés. Exige frases claras para no confundir español. */
function classifyEnglish(message: string, history: Array<{ role: 'user' | 'assistant'; content: string }>): CoachTask | null {
  const confirmation = /^(?:yes[, ]*)?(?:please )?(?:log|add|save|record|register|do) (?:it|that|this)(?: please)?[!. ]*$/;
  let text = message;
  if (confirmation.test(text)) {
    const referent = [...history].reverse().find((item) => item.role === 'user' && item.content.trim().length > 8 && !confirmation.test(normalize(item.content)));
    if (referent) text = normalize(referent.content);
  }
  const activity = /\b(?:work(?:ed)? ?out|workout|training|trained|exercise|ran|run|running|walk(?:ed|ing)?|swam|swim(?:ming)?|cycl(?:ed|ing)|bik(?:e|ed|ing)|rode|tennis|soccer|football|basketball|padel|pickleball|yoga|pilates|weights|lifted|gym|hik(?:e|ed|ing)|row(?:ed|ing)?)\b/;
  if (/\bi slept\b|\b(?:log|add|record)\b.*\bsleep\b|\bhours? of sleep (?:last night|today)\b/.test(text)) return 'sleep_log';
  if (/\b(?:blood (?:test|work|sugar|pressure)|lab results?|glucose|cholesterol|injur(?:y|ed)|pain|hurts?|dizz(?:y|iness)|tired|exhausted|stress(?:ed)?|sick)\b/.test(text)) return 'health';
  if (/\b(?:swap|replace|substitute|change|switch)\b/.test(text) && /\b(?:plan|menu|meal|ingredient|breakfast|lunch|dinner|snack)\b/.test(text)) return 'plan_change';
  if (activity.test(text) && (/^(?:please )?(?:log|add|record|register)\b/.test(text) || (/\b(?:i|just)\b.*\b(?:did|ran|walked|trained|played|swam|biked|cycled|rode|finished|completed|lifted|hiked|rowed|worked out|had|went)\b/.test(text) && !/\?/.test(text)))) return 'workout_log';
  const notFood = /\b(?:day|night|week|headache|meeting|question|idea|problem|time|accident)\b/.test(text);
  if (!notFood && (/^(?:please )?(?:log|record|register)\b/.test(text) || /\bi(?:'ve| have)?(?: just)? (?:ate|eaten|had|drank)\b/.test(text) && !/\?/.test(text) || /^(?:for (?:breakfast|lunch|dinner)[, ]+)?i (?:ate|had|drank)\b/.test(text) || /\bmy (?:breakfast|brunch|lunch|dinner|snack) (?:was|included)\b/.test(text))) return 'meal_log';
  if (!/\b(?:the|my|i|i'm|how|what|which|is|are|should|can|give|show)\b/.test(text)) return null;
  if (/\b(?:calories?|protein|carbs?|macros?|food|meals?|recipes?|breakfast|lunch|dinner|snacks?|hungry|diet|nutrition)\b/.test(text)) return 'nutrition';
  if (/\b(?:squats?|sets?|reps?|routine|strength|mobility)\b/.test(text) || activity.test(text)) return 'training';
  if (/\b(?:progress|my weight|my goals?|this week|how am i doing|plan my day)\b/.test(text)) return 'progress';
  return null;
}

export function classifyCoachTask(message: string, attachment: CoachAttachment = {}, history: Array<{ role: 'user' | 'assistant'; content: string }> = []): CoachTask {
  let text = normalize(message);
  if (attachment.imageDataUrl) return 'photo_log';
  // Confirmaciones breves como “regístralo” dependen de la última descripción
  // hecha por el usuario. Sólo retomamos texto del usuario, nunca una inferencia
  // del asistente, y únicamente para escoger el esquema de acción.
  if (/^[¡¿]*(?:si[, ]*)?(?:registralo|registrala|agregalo|agregala|anadelo|anadela|hazlo)(?: por favor)?[!. ]*$/.test(text)) {
    const referent = [...history].reverse().find((item) => item.role === 'user' && item.content.trim().length > 8 && !/^[¡¿]*(?:si[, ]*)?(?:registralo|registrala|agregalo|agregala|anadelo|anadela|hazlo)/.test(normalize(item.content)));
    if (referent) text = `${text} ${normalize(referent.content)}`;
  }
  const english = classifyEnglish(text, history);
  if (english && !attachment.document) return english;
  if (/(?:dormi|descanse|he dormido).*(?:minut|hora)|(?:registra|registrame|registralo|agrega|anade).*(?:sueno|descanso|dormi)/.test(text)) return 'sleep_log';
  if (attachment.document || /laboratorio|analisis|estudio|documento|pdf|glucosa|colesterol|sangre|lesion|dolor|mareo|cansad|sueno|estres|enferm/.test(text)) return 'health';
  if (/cambia|reemplaza|sustituye|intercambia/.test(text) && /plan|menu|comida|ingrediente|desayuno|cena|colacion/.test(text)) return 'plan_change';
  const activityWord = /entren|actividad|correr|corri|camin|pesas|gym|ejercicio|tenis|tennis|padel|futbol|natacion|nadar|ciclismo|bici|yoga|pilates|deporte/;
  const actionWord = /registra|registrame|registralo|agrega|anade/;
  const completedActivity = /hice|entrene|corri|camine|termine|jugue|practique|nade|pedalee/;
  if ((actionWord.test(text) && activityWord.test(text)) || (completedActivity.test(text) && (activityWord.test(text) || /minut|hora|km/.test(text)))) return 'workout_log';
  if (/^[¡¿]*(?:registrame|registra|registralo|registrala|agregame|agrega|anade)\b/.test(text) || /\b(?:ya\s+)?(?:me\s+)?(?:comi|desayune|almorce|cene|tome|bebi)\b/.test(text) || /\bmi\s+(?:desayuno|comida|almuerzo|cena|colacion)\s+(?:fue|era|consistio|incluyo|tenia)\b/.test(text)) return 'meal_log';
  if (/calori|proteina|carbohidr|grasa|macro|comida|alimento|receta|desayuno|cena|colacion|hambre|dieta|nutric|foto de alimento/.test(text)) return 'nutrition';
  if (/entren|ejercicio|rutina|serie|repeticion|sentadilla|press|correr|caminar|gym|fuerza|cardio|movilidad/.test(text)) return 'training';
  if (/progreso|avance|peso|meta|semana|adherencia|balance|como voy|planea mi dia|plan my day/.test(text)) return 'progress';
  return 'general';
}

export function compactCoachContext(context: CoachContext, task: CoachTask): Record<string, unknown> {
  const base: Record<string, unknown> = {
    locale: context.locale,
    currentDateTime: context.currentDateTime,
    timezone: context.timezone,
    user: {
      preferredName: context.profile.preferredName,
      primaryGoal: context.profile.primaryGoal,
      coachStyle: context.profile.coachStyle,
      safetyFlags: context.profile.safetyFlags,
      // Siempre: un «dame un snack» sin contexto llegó a recomendar un alérgeno.
      allergies: context.profile.allergies,
      dietaryPattern: context.profile.dietaryPattern,
      ...(context.profile.measurement ? { units: context.profile.measurement } : {}),
    },
  };
  const nutritionProfile = {
    dislikedFoods: context.profile.dislikedFoods,
    favoriteFoods: context.profile.favoriteFoods,
    preferredCuisines: context.profile.preferredCuisines,
    mealsPerDay: context.profile.mealsPerDay,
    cookingLevel: context.profile.cookingLevel,
    availableBudgetMxnWeek: context.profile.weeklyFoodBudgetMxn,
    preparation: context.profile.mealPreparationPreference,
    supplements: context.profile.supplements,
  };
  const trainingProfile = {
    activityLevel: context.profile.activityLevel,
    weeklyTrainingDays: context.profile.weeklyTrainingDays,
    trainingMinutes: context.profile.trainingMinutes,
    equipment: context.profile.equipment,
    trainingPreference: context.profile.trainingPreference,
    preferredSport: context.profile.preferredSport,
  };

  if (task === 'nutrition' || task === 'meal_log' || task === 'photo_log' || task === 'plan_change' || task === 'progress' || task === 'health') {
    base.nutrition = {
      profile: nutritionProfile,
      target: context.nutritionTarget,
      today: context.todayNutrition,
      ...(task === 'progress' ? { week: context.weeklyNutrition, weightTrend: context.weightTrend } : {}),
    };
  }
  if (task === 'training' || task === 'workout_log' || task === 'photo_log' || task === 'progress' || task === 'health') {
    base.training = {
      profile: trainingProfile,
      recent: context.recentWorkouts.slice(0, 3),
      ...(task === 'training' ? { available: context.availableWorkouts.slice(0, 4) } : {}),
      week: context.weeklyWorkout,
    };
  }
  // Lo medido por el teléfono o el reloj importa al hablar de comida, carga y avance.
  if (context.healthSummary && ['nutrition', 'meal_log', 'plan_change', 'training', 'workout_log', 'progress', 'general'].includes(task)) base.activity = context.healthSummary;
  if (task === 'health' || task === 'sleep_log') {
    base.health = {
      healthSummary: context.healthSummary,
      sleep: context.sleepSummary,
      ...(task === 'health' ? { documents: context.healthDocuments.slice(0, 3).map((document) => ({ ...document, summary: document.summary.slice(0, 1200) })) } : {}),
    };
  }
  if (task === 'plan_change' && context.mealPlanContext) {
    base.currentMealPlan = compactMealPlan(context.mealPlanContext, context.planChangeTarget);
    base.planChangeTarget = context.planChangeTarget;
  }
  return base;
}

export function compactRealtimeCoachContext(context: CoachContext): Record<string, unknown> {
  return {
    locale: context.locale,
    currentDateTime: context.currentDateTime,
    timezone: context.timezone,
    user: {
      preferredName: context.profile.preferredName,
      primaryGoal: context.profile.primaryGoal,
      coachStyle: context.profile.coachStyle,
      safetyFlags: context.profile.safetyFlags,
      // Siempre: un «dame un snack» sin contexto llegó a recomendar un alérgeno.
      allergies: context.profile.allergies,
      dietaryPattern: context.profile.dietaryPattern,
      ...(context.profile.measurement ? { units: context.profile.measurement } : {}),
    },
    nutrition: {
      target: context.nutritionTarget,
      today: context.todayNutrition,
    },
    training: {
      week: context.weeklyWorkout,
      recent: context.recentWorkouts.slice(0, 2),
    },
    weightTrend: context.weightTrend,
    healthSummary: context.healthSummary,
    sleepSummary: context.sleepSummary,
    ...(context.mealPlanContext ? { currentMealPlan: compactMealPlan(context.mealPlanContext) } : {}),
  };
}

export function selectRelevantMemories(message: string, task: CoachTask, memories: CoachLongTermMemory[]): CoachLongTermMemory[] {
  const words = new Set(normalize(message).split(/[^a-z0-9]+/).filter((word) => word.length >= 4));
  const categoriesByTask: Record<CoachTask, Set<CoachLongTermMemory['category']>> = {
    general: new Set(['identity', 'relationship', 'motivation']),
    nutrition: new Set(['preference', 'goal', 'constraint', 'health_context']),
    meal_log: new Set(['preference', 'goal', 'constraint', 'health_context']),
    training: new Set(['goal', 'routine', 'constraint', 'health_context']),
    workout_log: new Set(['goal', 'routine', 'constraint', 'health_context']),
    photo_log: new Set(['preference', 'goal', 'routine', 'constraint', 'health_context']),
    sleep_log: new Set(['routine', 'health_context', 'constraint']),
    progress: new Set(['goal', 'routine', 'motivation', 'constraint']),
    health: new Set(['health_context', 'constraint', 'routine']),
    plan_change: new Set(['preference', 'goal', 'constraint', 'health_context']),
  };
  return memories
    .map((memory) => {
      const overlap = normalize(memory.content).split(/[^a-z0-9]+/).filter((word) => words.has(word)).length;
      const categoryScore = categoriesByTask[task].has(memory.category) ? 4 : 0;
      const safetyScore = ['constraint', 'health_context'].includes(memory.category) ? 2 : 0;
      return { memory, score: memory.importance * 2 + categoryScore + safetyScore + overlap * 3 };
    })
    .filter(({ memory, score }) => score >= 8 || memory.importance >= 5)
    .sort((left, right) => right.score - left.score)
    .slice(0, 10)
    .map(({ memory }) => memory);
}

function compactMealPlan(value: string, target?: CoachContext['planChangeTarget']): unknown {
  try {
    const plan = JSON.parse(value) as {
      weekStart?: string;
      days?: Array<{ dateKey?: string; label?: string; plan?: { meals?: Array<{
        id?: string; label?: string; mealType?: string; selectedOptionIndex?: number;
        target?: unknown; options?: Array<Record<string, unknown>>;
      }> } }>;
    };
    const days = (plan.days ?? []).map((day) => ({
      dateKey: day.dateKey,
      label: day.label,
      meals: (day.plan?.meals ?? [])
        .filter((slot) => !target?.slotId || slot.id === target.slotId)
        .map((slot) => {
          const selected = slot.options?.[slot.selectedOptionIndex ?? 0] ?? {};
          return {
            slotId: slot.id,
            label: slot.label,
            mealType: slot.mealType,
            target: slot.target,
            selected: {
              id: selected.id, name: selected.name, calories: selected.calories,
              proteinG: selected.proteinG, carbohydratesG: selected.carbohydratesG, fatG: selected.fatG,
              ingredients: selected.ingredients, prepMinutes: selected.prepMinutes, difficulty: selected.difficulty,
            },
          };
        }),
    })).filter((day) => day.meals.length);
    return { weekStart: plan.weekStart, days };
  } catch {
    return { unavailable: true };
  }
}
