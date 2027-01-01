import { translate } from './i18n.js';
import type { RoutineSchedule } from './engagement/routine.js';
import type { MeasurementUnits } from './units.js';
import { isTrainingSession } from './activity.js';

import type { WeekStats } from './calendar.js';
import { withAssumed } from './mealCheck.js';
export * from './i18n.js';
export * from './units.js';
export * from './activity.js';
export * from './engagement/routine.js';
export * from './engagement/progress.js';
export * from './engagement/trainingWeek.js';
export * from './engagement/phrases.js';
export * from './engagement/followUp.js';
export * from './engagement/notices.js';
export * from './habits.js';
export * from './quitting.js';
export * from './coins.js';
export * from './social.js';
export * from './network.js';
export * from './shop.js';
export * from './live.js';
export * from './moments.js';
export * from './learn/index.js';
export * from './meals/foods.js';
export * from './meals/recipes.js';
export * from './meals/portions.js';
export * from './meals/planner.js';
export * from './meals/grocery.js';
export * from './meals/favorites.js';

export type BiologicalSexForCalculation = 'female' | 'male' | 'not_provided';
export type PrimaryGoal =
  | 'fat_loss'
  | 'muscle_gain'
  | 'recomposition'
  | 'fitness'
  | 'maintain'
  | 'habits'
  | 'strength';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'very_high';
export type DietaryPattern = 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian' | 'other';
export type CoachStyle = 'motivating' | 'direct' | 'calm' | 'technical' | 'brief';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type AppLocale = 'es-MX' | 'en-US';
export type FoodBudget = 'economy' | 'balanced' | 'flexible';
export type MealPreparationPreference = 'cook_fresh' | 'meal_prep';
export type MealPrepStructure = 'same_by_meal' | 'full_day_blocks';
export type TrainingPreference = 'gym' | 'home' | 'sport' | 'outdoor' | 'mixed';
export type TrainingEnvironment = 'gym' | 'home';
export type BodyOutcome = 'lean' | 'defined' | 'muscular';
export type SafetyFlag =
  | 'pregnancy_or_breastfeeding'
  | 'eating_disorder'
  | 'recent_surgery'
  | 'chest_pain_or_fainting'
  | 'uncontrolled_condition'
  | 'medical_exercise_restriction';

export interface UserProfile {
  fullName?: string;
  preferredName: string;
  bodyOutcome?: BodyOutcome;
  dateOfBirth: string;
  biologicalSexForCalculation: BiologicalSexForCalculation;
  heightCm: number;
  weightKg: number;
  primaryGoal: PrimaryGoal;
  activityLevel: ActivityLevel;
  weeklyTrainingDays: number;
  trainingMinutes: number;
  equipment: string;
  dietaryPattern: DietaryPattern;
  mealsPerDay: number;
  cookingLevel: 'basic' | 'intermediate' | 'advanced';
  favoriteFoods: string[];
  dislikedFoods: string[];
  allergies: string[];
  preferredCuisines: string[];
  availableCookingMinutes: number;
  foodBudget: FoodBudget;
  weeklyFoodBudgetMxn: number;
  mealPreparationPreference: MealPreparationPreference;
  mealPrepStructure: MealPrepStructure;
  mealPrepRotationDays: number;
  supplements: string[];
  trainingPreference: TrainingPreference;
  preferredSport: string;
  coachStyle: CoachStyle;
  safetyFlags: SafetyFlag[];
  consents: { terms: boolean; privacy: boolean; ai: boolean };
  locale: AppLocale;
  timezone: string;
  units: 'metric' | 'imperial';
  /** Unidades elegidas por categoría; sin valor, métrico. */
  measurement?: MeasurementUnits;
  routine?: RoutineSchedule;
  completedAt: string;
}

export interface NutritionTarget {
  status: 'calculated' | 'needs_professional_review' | 'needs_more_data';
  calories: number | null;
  proteinG: number | null;
  carbohydratesG: number | null;
  fatG: number | null;
  fiberG: number | null;
  waterMl: number | null;
  calculationMethod: 'mifflin_st_jeor' | 'professional';
  calculationVersion: '1.0.0';
  assumptions: string[];
  calculatedAt: string;
}

export interface MealEntry {
  id: string;
  occurredAt: string;
  mealType: MealType;
  name: string;
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  source: 'manual' | 'catalog' | 'barcode' | 'photo' | 'personal';
  confirmed: true;
  createdAt: string;
  quantityGrams?: number;
  planSlotId?: string;
  planOptionId?: string;
}

export interface PersonalFood {
  id: string;
  /** Código de barras con el que se capturó; el siguiente escaneo lo encuentra sin internet. */
  barcode?: string;
  name: string;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  fiberG: number;
  createdAt: string;
  updatedAt: string;
}

export interface FoodCatalogItem {
  id?: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  servingSize: string | null;
  servingQuantity: number | null;
  defaultPortionGrams: number | null;
  caloriesPer100g: number | null;
  proteinPer100g: number | null;
  carbohydratesPer100g: number | null;
  fatPer100g: number | null;
  imageUrl: string | null;
  source: 'vitamate' | 'open_food_facts' | 'usda';
  qualityStatus: 'complete' | 'partial' | 'rejected';
}

/** Converts an explicitly mass-based serving label to grams. Volume and pieces
 * are deliberately not guessed because doing so requires product density or a
 * verified unit weight. */
export function servingMassInGrams(servingSize: string | null, servingQuantity: number | null): number | null {
  const normalized = servingSize?.trim().toLocaleLowerCase('es-MX') ?? '';
  const match = normalized.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilogramos?|g|gramos?|mg|miligramos?|oz|onzas?|lb|libras?)\b/i);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  if (!value || !Number.isFinite(value) || value <= 0) return null;
  const unit = match?.[2]?.toLocaleLowerCase('es-MX');
  if (unit === 'kg' || unit?.startsWith('kilogram')) return Math.round(value * 1000 * 10) / 10;
  if (unit === 'mg' || unit?.startsWith('miligram')) return Math.round((value / 1000) * 10) / 10;
  if (unit === 'oz' || unit?.startsWith('onza')) return Math.round(value * 28.3495 * 10) / 10;
  if (unit === 'lb' || unit?.startsWith('libra')) return Math.round(value * 453.592 * 10) / 10;
  if (unit === 'g' || unit?.startsWith('gram')) return Math.round(value * 10) / 10;
  return null;
}

export function nutritionForGrams(food: Pick<FoodCatalogItem, 'caloriesPer100g' | 'proteinPer100g' | 'carbohydratesPer100g' | 'fatPer100g'>, grams: number): DailyNutritionSummary {
  const safeGrams = Number.isFinite(grams) ? Math.max(0, grams) : 0;
  const factor = safeGrams / 100;
  return {
    calories: Math.round((food.caloriesPer100g ?? 0) * factor),
    proteinG: Math.round((food.proteinPer100g ?? 0) * factor * 10) / 10,
    carbohydratesG: Math.round((food.carbohydratesPer100g ?? 0) * factor * 10) / 10,
    fatG: Math.round((food.fatPer100g ?? 0) * factor * 10) / 10,
  };
}

export interface WorkoutExercise {
  id: string;
  slug: string;
  name: string;
  sets: number;
  repRange: string;
  targetReps: number | null;
  targetSeconds: number | null;
  restSeconds: number;
  progressionMinReps?: number;
  progressionMaxReps?: number;
  note: string;
  instructions: string[];
  mediaUrl: string | null;
  /** Lo indicó un profesional: la app no cambia carga ni repeticiones. */
  prescribed?: { loadKg: number | null };
  alternatives?: Array<{ slug: string; name: string }>;
}

export interface WorkoutDay {
  id: string;
  title: string;
  focus: string;
  durationMinutes: number;
  exercises: WorkoutExercise[];
}

export interface WorkoutPlan {
  id: string;
  status: 'active' | 'needs_professional_review';
  name: string;
  goal: PrimaryGoal;
  createdAt: string;
  version: 'starter-1.0.0' | 'progressive-1.1.0' | 'progressive-1.2.0' | 'professional';
  days: WorkoutDay[];
  note: string;
}

export interface WorkoutSession {
  id: string;
  workoutDayId: string;
  workoutTitle: string;
  completedAt: string;
  durationMinutes: number;
  perceivedEffort: number;
  startedAt?: string;
  feedback?: string;
  exerciseResults?: WorkoutExerciseResult[];
  source?: 'guided' | 'manual' | 'apple_health';
  /** Entrenamiento equivalente en Salud; evita contarlo dos veces. */
  healthId?: string;
  activityType?: 'strength' | 'cardio' | 'mobility' | 'sport' | 'other';
  caloriesBurned?: number;
  requirementCreditMinutes?: number;
  /** Actividad del catálogo de deportes. */
  sport?: string;
  /** Ejercicio que se registró junto con amistades. */
  shared?: { id: string; with: string[]; outcome: 'won' | 'lost' | 'draw' | null; score: string; together: boolean };
}

export interface WorkoutExerciseResult {
  exerciseId: string;
  exerciseSlug: string;
  exerciseName: string;
  targetReps: number | null;
  completedReps: number;
  targetSeconds: number | null;
  completedSeconds: number;
  difficulty: number;
  repTimestamps?: string[];
  sets?: WorkoutSetResult[];
  prescribedLoadKg?: number | null;
}

export interface WorkoutSetResult {
  setNumber: number;
  targetReps: number;
  completedReps: number;
  loadKg: number | null;
}

export interface WeightEntry {
  id: string;
  weightKg: number;
  recordedAt: string;
}

export type SleepEntrySource = 'manual' | 'apple_health' | 'vitacoach';

export interface SleepEntry {
  id: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  source: SleepEntrySource;
  quality?: 1 | 2 | 3 | 4 | 5;
  note?: string;
  externalId?: string;
  stages?: {
    awakeMinutes?: number;
    remMinutes?: number;
    deepMinutes?: number;
    lightMinutes?: number;
  };
  createdAt: string;
}

export interface CoachChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  metadata?: {
    source: 'TEXT' | 'CALL';
    callId?: string;
    startedAt?: string;
    endedAt?: string;
    /** La nota de voz que se transcribió. `clip` es su lugar en el almacén, no un enlace. */
    voice?: { clip: string; seconds: number; peaks: number[] };
    /** Fotos que se mandaron: su lugar en el almacén, no un enlace. */
    photos?: string[];
    /** Resumen semanal: lleva los datos de esa semana. */
    week?: WeekStats;
  };
}
/** Fotos que caben en un mensaje a VITACOACH. */
export const COACH_PHOTOS = 4;
/** Lo hablado en este tiempo cabe en un mensaje. */
export const COACH_VOICE_SECONDS = 180;

export type CoachMemoryCategory = 'identity' | 'preference' | 'goal' | 'routine' | 'motivation' | 'constraint' | 'relationship' | 'health_context';

export interface CoachMemory {
  key: string;
  category: CoachMemoryCategory;
  content: string;
  importance: number;
  confidence: number;
  expiresAt: string | null;
  updatedAt: string;
}

export interface CoachMemoryUpdate {
  operation: 'upsert' | 'delete';
  key: string;
  category: CoachMemoryCategory;
  content: string;
  importance: number;
  confidence: number;
  ttlDays: number | null;
}

export interface HealthDocumentSummary {
  id: string;
  filename: string;
  mimeType: string;
  uploadedAt: string;
  summary: string;
}

export interface DailyNutritionSummary {
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
}

export interface MealPlanOption {
  id: string;
  name: string;
  mealType: MealType;
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  ingredients: string[];
  /** Misma posición que `ingredients`; null para sazonadores o un cambio escrito a mano. */
  items?: Array<PlannedIngredient | null>;
  seasonings?: string | null;
  steps: string[];
  prepMinutes: number;
  difficulty: UserProfile['cookingLevel'];
  keepsDays?: number;
  /** Costo aproximado de la porción, por persona. */
  costMxn?: number;
  imageUrl: string | null;
  /** Platillo favorito: cuánto se sirve y, si se compra hecho, dónde. */
  portion?: string;
  place?: string;
}

export interface PlannedIngredient { foodId: string; amount: number }

export interface DailyMealPlanSlot {
  id: string;
  label: string;
  mealType: MealType;
  target: DailyNutritionSummary;
  options: [MealPlanOption, MealPlanOption];
  selectedOptionIndex: 0 | 1;
  /** Plan de un profesional: las únicas opciones que autorizó, la indicada primero. */
  authorized?: MealPlanOption[];
}

export interface DailyMealPlan {
  id: string;
  dateKey: string;
  status: 'ready' | 'needs_professional_review';
  target: DailyNutritionSummary | null;
  meals: DailyMealPlanSlot[];
  note: string;
}

export interface WeeklyMealPlanDay {
  dateKey: string;
  label: string;
  plan: DailyMealPlan;
}

export interface WeeklyMealPlan {
  id: string;
  weekStart: string;
  version?: string;
  days: WeeklyMealPlanDay[];
}

export interface GroceryItem {
  id: string;
  name: string;
  quantity: number;
  unit: 'g' | 'ml' | 'pieza';
}

export type GroceryEstimateConfidence = 'high' | 'medium' | 'low' | 'unavailable';

export interface GroceryIngredientEstimate extends GroceryItem {
  canonicalName: string | null;
  category: string;
  requiredQuantity: number;
  purchaseQuantity: number | null;
  purchaseUnit: GroceryItem['unit'] | null;
  packageDescription: string | null;
  packagesToBuy: number | null;
  leftoverQuantity: number | null;
  consumedCostMxn: number | null;
  economicCostMxn: number | null;
  medianCostMxn: number | null;
  highCostMxn: number | null;
  sampleSize: number;
  latestObservedAt: string | null;
  geographicScope: 'city' | 'state' | 'national' | null;
  source: 'PROFECO QQP' | 'Estimación VITAMATE · PROFECO' | 'Referencia VITAMATE' | null;
  /** Dura varias semanas (aceite, avena, miel). */
  pantry?: boolean;
  usedInpc: boolean;
  confidence: GroceryEstimateConfidence;
  estimationBasis?: string;
  reasonUnavailable?: string;
}

export interface GroceryEstimate {
  city: string;
  state: string;
  periodDays: number;
  people: number;
  economicTotalMxn: number | null;
  medianTotalMxn: number | null;
  highTotalMxn: number | null;
  consumedTotalMxn: number | null;
  /** Lo que cuesta la semana: paquetes completos y, de la despensa, solo lo usado. */
  weekTotalMxn?: number | null;
  pricedItems: number;
  unpricedItems: number;
  categories: Array<{ category: string; medianCostMxn: number }>;
  items: GroceryIngredientEstimate[];
  calculatedAt: string;
  latestObservedAt: string | null;
  confidence: GroceryEstimateConfidence;
  cached: boolean;
  methodology: string;
  warning: string;
}

export interface GroceryEstimateRequest {
  city: string;
  state: string;
  periodDays: number;
  people: number;
  weekStart?: string;
  weeklyBudgetMxn?: number;
  items: GroceryItem[];
}

export interface WeeklyNutritionBalance {
  /** Días sin registros que se dan por cumplidos; ya están sumados en `consumed`. */
  assumedDays: number;
  consumed: DailyNutritionSummary;
  target: DailyNutritionSummary;
  balance: DailyNutritionSummary;
  daysElapsed: number;
  daysRemaining: number;
  suggestedDailyRemainder: DailyNutritionSummary;
}

export interface WeeklyWorkoutBalance {
  sessions: number;
  targetSessions: number;
  minutes: number;
  targetMinutes: number;
  caloriesBurned: number;
  targetCalories: number;
  remainingMinutes: number;
  remainingCalories: number;
}

export interface ProgressivePrescription {
  targetRepsPerSet: number;
  suggestedLoadKg: number | null;
  previousLoadKg: number | null;
  previousRepsPerSet: number[];
  progressionNote: string;
}

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
};

const GOAL_MULTIPLIERS: Record<PrimaryGoal, number> = {
  fat_loss: 0.85,
  muscle_gain: 1.08,
  recomposition: 0.95,
  fitness: 1,
  maintain: 1,
  habits: 1,
  strength: 1.05,
};

export function ageOnDate(dateOfBirth: string, referenceDate = new Date()): number {
  const birthDate = new Date(`${dateOfBirth}T12:00:00`);
  if (Number.isNaN(birthDate.getTime())) return 0;
  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const monthDifference = referenceDate.getMonth() - birthDate.getMonth();
  if (monthDifference < 0 || (monthDifference === 0 && referenceDate.getDate() < birthDate.getDate())) age -= 1;
  return age;
}

/** Mifflin-St Jeor. */
export function restingEnergyKcal(profile: UserProfile, age = ageOnDate(profile.dateOfBirth, new Date())): number {
  return 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * age + (profile.biologicalSexForCalculation === 'male' ? 5 : -161);
}

export function calculateNutritionTarget(profile: UserProfile, now = new Date()): NutritionTarget {
  const age = ageOnDate(profile.dateOfBirth, now);
  const base = {
    calculationMethod: 'mifflin_st_jeor' as const,
    calculationVersion: '1.0.0' as const,
    calculatedAt: now.toISOString(),
  };
  const waterMl = Math.round((profile.weightKg * 35) / 50) * 50;

  if (age < 18 || profile.safetyFlags.length > 0) {
    return {
      ...base,
      status: 'needs_professional_review',
      calories: null,
      proteinG: null,
      carbohydratesG: null,
      fatG: null,
      fiberG: null,
      waterMl,
      assumptions: ['El cuestionario requiere revisión profesional antes de generar objetivos personalizados.'],
    };
  }

  if (profile.biologicalSexForCalculation === 'not_provided') {
    return {
      ...base,
      status: 'needs_more_data',
      calories: null,
      proteinG: null,
      carbohydratesG: null,
      fatG: null,
      fiberG: null,
      waterMl,
      assumptions: ['Falta el dato requerido por la fórmula energética; no se asignó uno por defecto.'],
    };
  }

  const restingEnergy = restingEnergyKcal(profile, age);
  const estimate = restingEnergy * ACTIVITY_MULTIPLIERS[profile.activityLevel] * GOAL_MULTIPLIERS[profile.primaryGoal];
  const safetyFloor = profile.biologicalSexForCalculation === 'male' ? 1500 : 1200;
  const calories = Math.round(Math.max(estimate, safetyFloor) / 10) * 10;
  const proteinPerKg = ['muscle_gain', 'recomposition', 'strength', 'fat_loss'].includes(profile.primaryGoal) ? 1.8 : 1.6;
  const proteinG = Math.round(profile.weightKg * proteinPerKg);
  const fatG = Math.round(profile.weightKg * 0.8);
  const carbohydratesG = Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));

  return {
    ...base,
    status: 'calculated',
    calories,
    proteinG,
    carbohydratesG,
    fatG,
    fiberG: Math.round(calories * 0.014),
    waterMl,
    assumptions: [
      'Estimación inicial con Mifflin-St Jeor y actividad declarada.',
      'Es una referencia educativa y debe ajustarse con tendencias semanales.',
    ],
  };
}

const EXERCISES = {
  squat: { slug: 'squat', name: 'Sentadilla con barra', note: 'Compuesto principal de pierna; prioriza profundidad controlada y estabilidad.', instructions: ['Barra estable sobre la parte alta de la espalda', 'Inhala y bloquea el torso antes de bajar', 'Rodillas siguen la dirección de los pies', 'Sube empujando el suelo sin perder postura'], targetReps: 4, targetSeconds: null },
  inclinePress: { slug: 'incline-barbell-press', name: 'Press inclinado con barra', note: 'Empuje principal para pecho superior con banco a inclinación moderada.', instructions: ['Banco entre 20° y 35°', 'Escápulas atrás y pies firmes', 'Baja la barra hacia la parte alta del pecho', 'Empuja manteniendo muñecas sobre codos'], targetReps: 4, targetSeconds: null },
  chestPress: { slug: 'chest-press', name: 'Press de pecho plano', note: 'Empuje horizontal pesado con barra, mancuernas o máquina.', instructions: ['Apoya espalda alta y pies', 'Baja con control sin rebotar', 'Antebrazos casi verticales', 'Empuja sin perder la posición del hombro'], targetReps: 4, targetSeconds: null },
  row: { slug: 'row', name: 'Remo con barra', note: 'Tracción horizontal con torso firme y recorrido controlado.', instructions: ['Bisagra de cadera y espalda neutra', 'Lleva la barra hacia el abdomen', 'Codos viajan atrás sin elevar hombros', 'Baja la carga con control'], targetReps: 4, targetSeconds: null },
  hinge: { slug: 'romanian-deadlift', name: 'Peso muerto rumano', note: 'Cadena posterior; la cadera se desplaza atrás mientras la carga permanece cerca.', instructions: ['Rodillas ligeramente flexionadas', 'Lleva la cadera hacia atrás', 'Barra cerca de muslos y piernas', 'Sube extendiendo la cadera, no la espalda'], targetReps: 4, targetSeconds: null },
  pulldown: { slug: 'lat-pulldown', name: 'Jalón al pecho', note: 'Tracción vertical para espalda sin balancear el torso.', instructions: ['Fija muslos y eleva el pecho', 'Inicia bajando los hombros', 'Lleva la barra hacia la parte alta del pecho', 'Regresa sin perder control'], targetReps: 6, targetSeconds: null },
  legPress: { slug: 'leg-press', name: 'Prensa de pierna', note: 'Usa el rango que te permita mantener pelvis y espalda apoyadas.', instructions: ['Pies firmes al ancho de caderas', 'Desbloquea y baja con control', 'Rodillas alineadas con los pies', 'Empuja sin bloquear bruscamente'], targetReps: 6, targetSeconds: null },
  shoulder: { slug: 'shoulder-press', name: 'Press militar', note: 'Empuje vertical sin compensar con la zona lumbar.', instructions: ['Aprieta abdomen y glúteos', 'Codos bajo las manos', 'Empuja la carga sobre la cabeza', 'Baja con control hasta una posición cómoda'], targetReps: 4, targetSeconds: null },
  reverseLunge: { slug: 'reverse-lunge', name: 'Zancada hacia atrás', note: 'Trabajo unilateral; reduce el rango si pierdes equilibrio.', instructions: ['Da un paso atrás suficientemente largo', 'Desciende ambas rodillas', 'Mantén el pie delantero completo apoyado', 'Regresa empujando con la pierna delantera'], targetReps: 6, targetSeconds: null },
  lateralRaise: { slug: 'lateral-raise', name: 'Elevación lateral', note: 'Accesorio de hombro con carga moderada y sin impulso.', instructions: ['Brazos ligeramente flexionados', 'Eleva en el plano de las escápulas', 'Detente cerca de la altura del hombro', 'Baja lentamente'], targetReps: 8, targetSeconds: null },
  curl: { slug: 'barbell-curl', name: 'Curl con barra', note: 'Mantén los codos quietos y evita balancear el cuerpo.', instructions: ['Torso alto y abdomen activo', 'Codos junto al cuerpo', 'Flexiona sin adelantar los hombros', 'Baja hasta extender con control'], targetReps: 6, targetSeconds: null },
  triceps: { slug: 'triceps-pressdown', name: 'Extensión de tríceps en polea', note: 'Extiende el codo sin mover el hombro.', instructions: ['Codos pegados al torso', 'Antebrazos inician flexionados', 'Empuja hacia abajo hasta extender', 'Regresa despacio sin abrir codos'], targetReps: 8, targetSeconds: null },
  calf: { slug: 'standing-calf-raise', name: 'Elevación de pantorrilla de pie', note: 'Pausa arriba y controla la posición baja.', instructions: ['Apoya el antepié con estabilidad', 'Desciende el talón en rango cómodo', 'Sube al máximo sin rebotar', 'Pausa y baja lentamente'], targetReps: 8, targetSeconds: null },
  cableCrunch: { slug: 'kneeling-cable-crunch', name: 'Crunch arrodillado en polea', note: 'Flexiona el tronco con el abdomen; no tires solo con los brazos.', instructions: ['Arrodíllate estable frente a la polea', 'Mantén manos cerca de la cabeza', 'Acerca costillas hacia pelvis', 'Regresa sin hiperextender la espalda'], targetReps: 8, targetSeconds: null },
  gobletSquat: { slug: 'goblet-squat', name: 'Sentadilla goblet', note: 'Usa mancuerna, kettlebell o mochila abrazada al pecho.', instructions: ['Sostén la carga cerca del pecho', 'Pies estables al ancho cómodo', 'Baja cadera entre las piernas', 'Sube conservando torso y rodillas alineados'], targetReps: 6, targetSeconds: null },
  pushup: { slug: 'push-up', name: 'Flexión de brazos', note: 'Elige pared, banco, suelo o pies elevados para ajustar la dificultad.', instructions: ['Manos ligeramente más anchas que hombros', 'Cuerpo firme de cabeza a talones', 'Baja pecho y cadera juntos', 'Empuja el suelo sin perder la línea corporal'], targetReps: 6, targetSeconds: null },
  oneArmRow: { slug: 'one-arm-row', name: 'Remo a una mano', note: 'Usa mancuerna, garrafón o mochila y apoya la mano libre.', instructions: ['Apoya mano y pies con estabilidad', 'Espalda larga y cadera quieta', 'Lleva el codo hacia la cadera', 'Baja la carga sin girar el torso'], targetReps: 6, targetSeconds: null },
  backpackRdl: { slug: 'backpack-romanian-deadlift', name: 'Peso muerto rumano con mochila', note: 'Aumenta gradualmente el contenido de la mochila cuando completes el rango.', instructions: ['Sujeta la mochila cerca de las piernas', 'Flexiona apenas las rodillas', 'Lleva la cadera hacia atrás', 'Aprieta glúteos para volver de pie'], targetReps: 6, targetSeconds: null },
  homeLunge: { slug: 'home-reverse-lunge', name: 'Zancada atrás en casa', note: 'Puede hacerse con peso corporal, mancuernas o mochila.', instructions: ['Da un paso atrás y encuentra equilibrio', 'Desciende ambas rodillas', 'Mantén el torso estable', 'Empuja el suelo con el pie delantero'], targetReps: 6, targetSeconds: null },
  pikePress: { slug: 'pike-push-up', name: 'Flexión pica', note: 'Empuje de hombro con cadera elevada; usa un rango que controles.', instructions: ['Forma una V invertida con el cuerpo', 'Manos firmes y codos orientados atrás', 'Acerca la cabeza entre las manos', 'Empuja para volver sin colapsar hombros'], targetReps: 6, targetSeconds: null },
  splitSquat: { slug: 'split-squat', name: 'Sentadilla dividida', note: 'Mantén los pies en dos rieles y carga principalmente la pierna delantera.', instructions: ['Coloca un pie adelante y otro atrás', 'Mantén el talón delantero apoyado', 'Desciende la rodilla trasera', 'Sube empujando con la pierna delantera'], targetReps: 6, targetSeconds: null },
  gluteBridge: { slug: 'glute-bridge', name: 'Puente de glúteo', note: 'Añade mochila sobre la cadera cuando el peso corporal sea fácil.', instructions: ['Acuéstate con pies cerca de la cadera', 'Mantén costillas controladas', 'Eleva la pelvis apretando glúteos', 'Baja sin arquear la espalda'], targetReps: 8, targetSeconds: null },
  deadBug: { slug: 'dead-bug', name: 'Dead bug', note: 'Control de core; conserva la espalda baja apoyada.', instructions: ['Cadera y rodillas a 90°', 'Presiona suavemente la espalda contra el suelo', 'Extiende brazo y pierna contrarios', 'Vuelve y alterna sin acelerar'], targetReps: 6, targetSeconds: null },
  plank: { slug: 'plank', name: 'Plancha', note: 'Respira y conserva una línea larga sin hundir la cadera.', instructions: ['Apoya antebrazos bajo hombros', 'Alinea cabeza, torso y piernas', 'Activa abdomen y glúteos', 'Respira continuamente'], targetReps: null, targetSeconds: 30 },
  backpackCurl: { slug: 'backpack-curl', name: 'Curl con mochila', note: 'Ajusta el contenido de la mochila y evita usar impulso.', instructions: ['Sujeta ambos extremos de la mochila', 'Codos junto al cuerpo', 'Flexiona hasta donde controles', 'Baja lentamente'], targetReps: 8, targetSeconds: null },
  chairDip: { slug: 'chair-triceps-dip', name: 'Fondo de tríceps en silla', note: 'Usa una silla totalmente estable y limita el descenso si molesta el hombro.', instructions: ['Asegura la silla contra una pared', 'Manos cerca de la cadera', 'Flexiona codos hacia atrás', 'Empuja hasta volver sin elevar hombros'], targetReps: 6, targetSeconds: null },
  homeCalf: { slug: 'single-leg-calf-raise', name: 'Pantorrilla a una pierna', note: 'Sujétate ligeramente y usa una mochila para progresar.', instructions: ['Apoya una mano para equilibrarte', 'Eleva un pie del suelo', 'Sube el talón sin girar el tobillo', 'Pausa arriba y baja lento'], targetReps: 8, targetSeconds: null },
};

type ExerciseOptions = { restSeconds?: number; targetSeconds?: number; minReps?: number; maxReps?: number };

/** Técnica del catálogo por identificador. */
export const exerciseGuide = (slug: string): { instructions: string[]; note: string } | undefined => Object.values(EXERCISES).find((definition) => definition.slug === slug);

function exercise(id: string, key: keyof typeof EXERCISES, sets: number, repRange: string, options: ExerciseOptions = {}): WorkoutExercise {
  const definition = EXERCISES[key];
  const progressionMinReps = definition.targetReps === null ? undefined : options.minReps ?? definition.targetReps;
  const progressionMaxReps = definition.targetReps === null ? undefined : options.maxReps ?? Math.max(progressionMinReps ?? 4, definition.targetReps + 2);
  return {
    id,
    ...definition,
    sets,
    repRange,
    restSeconds: options.restSeconds ?? (definition.targetReps !== null && definition.targetReps <= 6 ? 120 : 75),
    targetSeconds: options.targetSeconds ?? definition.targetSeconds,
    progressionMinReps,
    progressionMaxReps,
    mediaUrl: null,
  };
}

function gymTemplates(minutes: number) {
  const day = (id: string, title: string, focus: string, items: WorkoutExercise[]): WorkoutDay => ({ id: `gym-${id}`, title, focus, durationMinutes: minutes, exercises: items });
  const fullA = day('full-a', 'Cuerpo completo A', 'Sentadilla, empuje inclinado, espalda y abdomen', [exercise('ga1', 'squat', 3, '4–6'), exercise('ga2', 'inclinePress', 3, '4–6'), exercise('ga3', 'row', 3, '4–6'), exercise('ga4', 'cableCrunch', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  const fullB = day('full-b', 'Cuerpo completo B', 'Cadena posterior, pecho, tracción vertical y hombro', [exercise('gb1', 'hinge', 3, '4–6'), exercise('gb2', 'chestPress', 3, '4–6'), exercise('gb3', 'pulldown', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('gb4', 'shoulder', 3, '4–6')]);
  const fullC = day('full-c', 'Cuerpo completo C', 'Pierna, torso y accesorios controlados', [exercise('gc1', 'legPress', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('gc2', 'inclinePress', 3, '4–6'), exercise('gc3', 'row', 3, '4–6'), exercise('gc4', 'calf', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  const upperA = day('upper-a', 'Torso A', 'Pecho superior, espalda y hombro', [exercise('gua1', 'inclinePress', 3, '4–6'), exercise('gua2', 'row', 3, '4–6'), exercise('gua3', 'shoulder', 3, '4–6'), exercise('gua4', 'pulldown', 3, '6–8', { minReps: 6, maxReps: 8 })]);
  const lowerA = day('lower-a', 'Pierna A', 'Sentadilla, cadena posterior, unilateral y pantorrilla', [exercise('gla1', 'squat', 3, '4–6'), exercise('gla2', 'hinge', 3, '4–6'), exercise('gla3', 'reverseLunge', 3, '6–8 por lado', { minReps: 6, maxReps: 8 }), exercise('gla4', 'calf', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  const upperB = day('upper-b', 'Torso B', 'Pecho plano, tracción y brazos', [exercise('gub1', 'chestPress', 3, '4–6'), exercise('gub2', 'pulldown', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('gub3', 'curl', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('gub4', 'triceps', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  const lowerB = day('lower-b', 'Pierna B', 'Prensa, bisagra, estabilidad y abdomen', [exercise('glb1', 'legPress', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('glb2', 'hinge', 3, '4–6'), exercise('glb3', 'reverseLunge', 3, '6–8 por lado', { minReps: 6, maxReps: 8 }), exercise('glb4', 'cableCrunch', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  const push = day('push', 'Empuje', 'Pecho, hombro y tríceps', [exercise('gp1', 'inclinePress', 3, '4–6'), exercise('gp2', 'chestPress', 3, '4–6'), exercise('gp3', 'shoulder', 3, '4–6'), exercise('gp4', 'lateralRaise', 3, '8–10', { minReps: 8, maxReps: 10 }), exercise('gp5', 'triceps', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  const pull = day('pull', 'Tracción', 'Espalda, cadena posterior y bíceps', [exercise('gpl1', 'hinge', 3, '4–6'), exercise('gpl2', 'row', 3, '4–6'), exercise('gpl3', 'pulldown', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('gpl4', 'curl', 3, '6–8', { minReps: 6, maxReps: 8 })]);
  const legs = day('legs', 'Pierna', 'Cuádriceps, glúteo, femoral y pantorrilla', [exercise('gl1', 'squat', 3, '4–6'), exercise('gl2', 'legPress', 3, '6–8', { minReps: 6, maxReps: 8 }), exercise('gl3', 'hinge', 3, '4–6'), exercise('gl4', 'calf', 3, '8–10', { minReps: 8, maxReps: 10 })]);
  return { fullA, fullB, fullC, upperA, lowerA, upperB, lowerB, push, pull, legs };
}

function homeTemplates(minutes: number) {
  const day = (id: string, title: string, focus: string, items: WorkoutExercise[]): WorkoutDay => ({ id: `home-${id}`, title, focus, durationMinutes: minutes, exercises: items });
  const fullA = day('full-a', 'Casa: cuerpo completo A', 'Sentadilla, empuje, remo y core', [exercise('ha1', 'gobletSquat', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('ha2', 'pushup', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('ha3', 'oneArmRow', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('ha4', 'plank', 3, '30–45 s', { targetSeconds: 30 })]);
  const fullB = day('full-b', 'Casa: cuerpo completo B', 'Bisagra, hombro, unilateral y control abdominal', [exercise('hb1', 'backpackRdl', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hb2', 'pikePress', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hb3', 'homeLunge', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hb4', 'deadBug', 3, '6–10 por lado', { minReps: 6, maxReps: 10 })]);
  const fullC = day('full-c', 'Casa: cuerpo completo C', 'Pierna unilateral, torso y glúteo', [exercise('hc1', 'splitSquat', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hc2', 'pushup', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hc3', 'oneArmRow', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hc4', 'gluteBridge', 3, '8–12', { minReps: 8, maxReps: 12 })]);
  const upperA = day('upper-a', 'Casa: torso A', 'Empuje, espalda y hombro', [exercise('hua1', 'pushup', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hua2', 'oneArmRow', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hua3', 'pikePress', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hua4', 'backpackCurl', 3, '8–12', { minReps: 8, maxReps: 12 })]);
  const lowerA = day('lower-a', 'Casa: pierna A', 'Sentadilla, bisagra, unilateral y pantorrilla', [exercise('hla1', 'gobletSquat', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hla2', 'backpackRdl', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hla3', 'homeLunge', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hla4', 'homeCalf', 3, '8–12', { minReps: 8, maxReps: 12 })]);
  const upperB = day('upper-b', 'Casa: torso B', 'Empuje alterno, remo y brazos', [exercise('hub1', 'pikePress', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hub2', 'oneArmRow', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hub3', 'chairDip', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hub4', 'backpackCurl', 3, '8–12', { minReps: 8, maxReps: 12 })]);
  const lowerB = day('lower-b', 'Casa: pierna B', 'Unilateral, glúteo y core', [exercise('hlb1', 'splitSquat', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hlb2', 'gluteBridge', 3, '8–12', { minReps: 8, maxReps: 12 }), exercise('hlb3', 'gobletSquat', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hlb4', 'deadBug', 3, '6–10 por lado', { minReps: 6, maxReps: 10 })]);
  const push = day('push', 'Casa: empuje', 'Pecho, hombro y tríceps', [exercise('hp1', 'pushup', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hp2', 'pikePress', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hp3', 'chairDip', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hp4', 'plank', 3, '30–45 s', { targetSeconds: 30 })]);
  const pull = day('pull', 'Casa: tracción', 'Espalda, cadena posterior y bíceps', [exercise('hpl1', 'backpackRdl', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hpl2', 'oneArmRow', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hpl3', 'backpackCurl', 3, '8–12', { minReps: 8, maxReps: 12 }), exercise('hpl4', 'deadBug', 3, '6–10 por lado', { minReps: 6, maxReps: 10 })]);
  const legs = day('legs', 'Casa: pierna', 'Cuádriceps, glúteo, femoral y pantorrilla', [exercise('hl1', 'gobletSquat', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hl2', 'backpackRdl', 3, '6–10', { minReps: 6, maxReps: 10 }), exercise('hl3', 'splitSquat', 3, '6–10 por lado', { minReps: 6, maxReps: 10 }), exercise('hl4', 'homeCalf', 3, '8–12', { minReps: 8, maxReps: 12 })]);
  return { fullA, fullB, fullC, upperA, lowerA, upperB, lowerB, push, pull, legs };
}

export function generateStarterWorkoutPlan(profile: UserProfile, now = new Date(), environmentOverride?: TrainingEnvironment): WorkoutPlan {
  if (profile.safetyFlags.length > 0) {
    return {
      id: 'starter-review',
      status: 'needs_professional_review',
      name: 'Plan pendiente de revisión',
      goal: profile.primaryGoal,
      createdAt: now.toISOString(),
      version: 'starter-1.0.0',
      days: [],
      note: 'Consulta a un profesional antes de iniciar un plan de entrenamiento personalizado.',
    };
  }

  const minutes = Math.max(30, Math.min(60, profile.trainingMinutes));
  const dayCount = Math.max(1, Math.min(5, profile.weeklyTrainingDays));
  const environment: TrainingEnvironment = environmentOverride ?? (profile.trainingPreference === 'home' ? 'home' : 'gym');
  const templates = environment === 'gym' ? gymTemplates(minutes) : homeTemplates(minutes);
  const days = dayCount === 1 ? [templates.fullA]
    : dayCount === 2 ? [templates.fullA, templates.fullB]
      : dayCount === 3 ? [templates.fullA, templates.fullB, templates.fullC]
        : dayCount === 4 ? [templates.upperA, templates.lowerA, templates.upperB, templates.lowerB]
          : [templates.push, templates.pull, templates.legs, templates.upperA, templates.lowerB];
  return {
    id: `starter-${profile.primaryGoal}`,
    status: 'active',
    name: environment === 'gym' ? 'Tu rutina de gimnasio' : 'Tu rutina en casa',
    goal: profile.primaryGoal,
    createdAt: now.toISOString(),
    version: 'progressive-1.2.0',
    days,
    note: environment === 'gym'
      ? 'Rutina de fuerza breve y repetible. Completa el rango con 1–2 repeticiones en reserva; sube repeticiones antes de aumentar la carga.'
      : 'Rutina para casa con peso corporal, mochila o mancuernas. Progresa con repeticiones, carga de la mochila o una variante más difícil sin sacrificar técnica.',
  };
}

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const mealDays = new WeakMap<MealEntry[], Map<string, MealEntry[]>>();
/** Las comidas repartidas por día. Se calcula una vez por lista: con un año de registros, recorrerla para cada día trababa la app. */
export function mealsByDay(meals: MealEntry[]): Map<string, MealEntry[]> {
  const known = mealDays.get(meals);
  if (known) return known;
  const days = new Map<string, MealEntry[]>();
  for (const meal of meals) { const key = localDateKey(new Date(meal.occurredAt)); const list = days.get(key); if (list) list.push(meal); else days.set(key, [meal]); }
  mealDays.set(meals, days);
  return days;
}

export function summarizeNutritionDay(entries: MealEntry[], dateKey = localDateKey()): DailyNutritionSummary {
  return (mealsByDay(entries).get(dateKey) ?? [])
    .reduce<DailyNutritionSummary>((summary, entry) => ({
      calories: summary.calories + entry.calories,
      proteinG: summary.proteinG + entry.proteinG,
      carbohydratesG: summary.carbohydratesG + entry.carbohydratesG,
      fatG: summary.fatG + entry.fatG,
    }), { calories: 0, proteinG: 0, carbohydratesG: 0, fatG: 0 });
}

export function startOfLocalWeek(now = new Date()): Date {
  const start = new Date(now);
  const dayFromMonday = (start.getDay() + 6) % 7;
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - dayFromMonday);
  return start;
}

export function summarizeNutritionWeek(entries: MealEntry[], now = new Date()): DailyNutritionSummary {
  const start = startOfLocalWeek(now);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return entries.filter((entry) => {
    const occurredAt = new Date(entry.occurredAt);
    return occurredAt >= start && occurredAt < end;
  }).reduce<DailyNutritionSummary>((summary, entry) => ({
    calories: summary.calories + entry.calories,
    proteinG: summary.proteinG + entry.proteinG,
    carbohydratesG: summary.carbohydratesG + entry.carbohydratesG,
    fatG: summary.fatG + entry.fatG,
  }), { calories: 0, proteinG: 0, carbohydratesG: 0, fatG: 0 });
}

export function buildWeeklyNutritionBalance(entries: MealEntry[], target: NutritionTarget | null, now = new Date(), assumed = 0): WeeklyNutritionBalance | null {
  if (!target || target.status !== 'calculated' || target.calories === null || target.proteinG === null || target.carbohydratesG === null || target.fatG === null) return null;
  const consumed = withAssumed(summarizeNutritionWeek(entries, now), target, assumed);
  const weeklyTarget = { calories: target.calories * 7, proteinG: target.proteinG * 7, carbohydratesG: target.carbohydratesG * 7, fatG: target.fatG * 7 };
  const balance = {
    calories: weeklyTarget.calories - consumed.calories,
    proteinG: weeklyTarget.proteinG - consumed.proteinG,
    carbohydratesG: weeklyTarget.carbohydratesG - consumed.carbohydratesG,
    fatG: weeklyTarget.fatG - consumed.fatG,
  };
  const daysElapsed = Math.min(7, Math.max(1, ((now.getDay() + 6) % 7) + 1));
  const daysRemaining = Math.max(1, 8 - daysElapsed);
  return {
    assumedDays: assumed,
    consumed,
    target: weeklyTarget,
    balance,
    daysElapsed,
    daysRemaining,
    suggestedDailyRemainder: {
      calories: Math.round(balance.calories / daysRemaining),
      proteinG: Math.round(balance.proteinG / daysRemaining),
      carbohydratesG: Math.round(balance.carbohydratesG / daysRemaining),
      fatG: Math.round(balance.fatG / daysRemaining),
    },
  };
}

export function buildWeeklyWorkoutBalance(profile: UserProfile, sessions: WorkoutSession[], now = new Date()): WeeklyWorkoutBalance {
  // Una caminata suma minutos y calorías, pero no reemplaza un entrenamiento.
  const weekly = activitiesThisWeek(sessions, now);
  const targetSessions = Math.max(1, profile.weeklyTrainingDays);
  const targetMinutes = targetSessions * Math.max(20, profile.trainingMinutes);
  const targetCalories = Math.round(targetMinutes * Math.max(4, profile.weightKg * 0.075));
  const minutes = weekly.reduce((sum, session) => sum + session.durationMinutes, 0);
  const caloriesBurned = weekly.reduce((sum, session) => sum + (session.caloriesBurned ?? Math.round(session.durationMinutes * Math.max(4, profile.weightKg * 0.075))), 0);
  return { sessions: weekly.filter(isTrainingSession).length, targetSessions, minutes, targetMinutes, caloriesBurned, targetCalories, remainingMinutes: Math.max(0, targetMinutes - minutes), remainingCalories: Math.max(0, targetCalories - caloriesBurned) };
}

/** Rehace el menú a media semana sin tocar los días que ya pasaron ni lo que se eligió y sigue disponible. */
export function refreshWeeklyMealPlan(previous: WeeklyMealPlan | null, next: WeeklyMealPlan, now = new Date(), keep: ReadonlySet<string> = new Set()): WeeklyMealPlan {
  if (!previous || previous.weekStart !== next.weekStart) return next;
  const today = localDateKey(now);
  return { ...next, days: next.days.map((day) => {
    const before = previous.days.find(({ dateKey }) => dateKey === day.dateKey);
    if (!before) return day;
    if (day.dateKey < today) return before;
    return { ...day, plan: { ...day.plan, meals: day.plan.meals.map((slot) => {
      const old = before.plan.meals.find(({ id }) => id === slot.id);
      if (old && keep.has(slot.id)) return old;
      const chosen = old?.options[old.selectedOptionIndex ?? 0]?.id;
      const index = slot.options.findIndex(({ id }) => id === chosen);
      return index < 0 ? slot : { ...slot, selectedOptionIndex: index as 0 | 1 };
    }) } };
  }) };
}

export function weeklyMealPlanForDate(plans: WeeklyMealPlan[], now = new Date()): WeeklyMealPlan | null {
  const weekStart = localDateKey(startOfLocalWeek(now));
  return plans.find((plan) => plan.weekStart === weekStart) ?? null;
}

export function dailyMealPlanFromWeek(plan: WeeklyMealPlan | null, date = new Date()): DailyMealPlan | null {
  if (!plan) return null;
  return plan.days.find((day) => day.dateKey === localDateKey(date))?.plan ?? null;
}

export function selectWeeklyMealPlanOption(plan: WeeklyMealPlan, slotId: string, optionIndex: 0 | 1): WeeklyMealPlan {
  return {
    ...plan,
    days: plan.days.map((day) => ({
      ...day,
      plan: {
        ...day.plan,
        meals: day.plan.meals.map((slot) => slot.id === slotId ? { ...slot, selectedOptionIndex: optionIndex } : slot),
      },
    })),
  };
}

export function replaceWeeklyMealPlanOption(plan: WeeklyMealPlan, slotId: string, replacement: MealPlanOption): WeeklyMealPlan {
  return {
    ...plan,
    days: plan.days.map((day) => ({
      ...day,
      plan: {
        ...day.plan,
        meals: day.plan.meals.map((slot) => {
          if (slot.id !== slotId) return slot;
          const optionIndex = slot.selectedOptionIndex ?? 0;
          const options = [...slot.options] as [MealPlanOption, MealPlanOption];
          options[optionIndex] = { ...replacement, mealType: slot.mealType };
          return { ...slot, options };
        }),
      },
    })),
  };
}

export function replaceWeeklyMealPlanIngredient(plan: WeeklyMealPlan, ingredientToReplace: string, replacementIngredient: string, slotId?: string): WeeklyMealPlan {
  const needle = ingredientToReplace.trim().toLocaleLowerCase('es-MX');
  if (!needle || !replacementIngredient.trim()) return plan;
  return {
    ...plan,
    days: plan.days.map((day) => ({
      ...day,
      plan: {
        ...day.plan,
        meals: day.plan.meals.map((slot) => {
          if (slotId && slot.id !== slotId) return slot;
          const optionIndex = slot.selectedOptionIndex ?? 0;
          const selected = slot.options[optionIndex];
          const ingredients = selected.ingredients.map((ingredient) => [ingredient, translate(ingredient)].some((name) => name.toLocaleLowerCase('es-MX').includes(needle)) ? replacementIngredient.trim() : ingredient);
          if (ingredients.every((ingredient, index) => ingredient === selected.ingredients[index])) return slot;
          const options = [...slot.options] as [MealPlanOption, MealPlanOption];
          // Lo escrito a mano ya no corresponde a un ingrediente con precio conocido.
          const items = selected.items?.map((item, index) => (ingredients[index] === selected.ingredients[index] ? item : null));
          options[optionIndex] = { ...selected, ingredients, items };
          return { ...slot, options };
        }),
      },
    })),
  };
}

/** Lunes de la semana, como clave estable para agrupar. */
export function getLocalWeekKey(date = new Date()): string {
  return localDateKey(startOfLocalWeek(date));
}

function activitiesThisWeek(sessions: WorkoutSession[], now: Date): WorkoutSession[] {
  const start = startOfLocalWeek(now);
  return sessions.filter((session) => new Date(session.completedAt) >= start);
}

export function sessionsThisWeek(sessions: WorkoutSession[], now = new Date()): WorkoutSession[] {
  return activitiesThisWeek(sessions, now).filter(isTrainingSession);
}

/** Lo reciente es de las últimas cuatro semanas; lo anterior sigue en el historial. */
export const RECENT_DAYS = 28;
export function recentSessions(sessions: WorkoutSession[], now = new Date()): WorkoutSession[] {
  const since = now.getTime() - RECENT_DAYS * 86_400_000;
  return sessions.filter(({ completedAt }) => Date.parse(completedAt) >= since).sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt));
}

export function getProgressivePrescription(exercise: WorkoutExercise, sessions: WorkoutSession[]): ProgressivePrescription {
  const minimum = exercise.progressionMinReps ?? exercise.targetReps ?? 4;
  const maximum = Math.max(minimum, exercise.progressionMaxReps ?? minimum + 2);
  const previous = sessions
    .flatMap((session) => session.exerciseResults ?? [])
    .find((result) => result.exerciseSlug === exercise.slug && result.sets?.length);
  if (exercise.prescribed) return {
    targetRepsPerSet: exercise.targetReps ?? minimum,
    suggestedLoadKg: exercise.prescribed.loadKg,
    previousLoadKg: previous?.sets?.find((set) => set.loadKg !== null)?.loadKg ?? null,
    previousRepsPerSet: previous?.sets?.map((set) => set.completedReps) ?? [],
    progressionNote: 'Tu entrenador marcó esta serie. Si algo no te queda, pídele un cambio.',
  };
  if (!previous?.sets?.length) return {
    targetRepsPerSet: exercise.targetReps ?? minimum,
    suggestedLoadKg: null,
    previousLoadKg: null,
    previousRepsPerSet: [],
    progressionNote: `Primera referencia: elige un peso con el que puedas completar ${minimum} repeticiones con técnica sólida y 1–2 repeticiones en reserva.`,
  };
  const previousLoadKg = previous.sets.find((set) => set.loadKg !== null)?.loadKg ?? null;
  const previousTarget = Math.max(minimum, Math.min(maximum, previous.targetReps ?? minimum));
  const completedRange = previous.sets.map((set) => set.completedReps);
  const completedTarget = completedRange.every((reps) => reps >= previousTarget);
  if (!completedTarget) return {
    targetRepsPerSet: previousTarget,
    suggestedLoadKg: previousLoadKg,
    previousLoadKg,
    previousRepsPerSet: completedRange,
    progressionNote: `Repite ${previousTarget} repeticiones con ${previousLoadKg === null ? 'el mismo peso' : `${previousLoadKg} kg`} hasta completar todas las series con buena técnica.`,
  };
  if (previousTarget < maximum) return {
    targetRepsPerSet: previousTarget + 1,
    suggestedLoadKg: previousLoadKg,
    previousLoadKg,
    previousRepsPerSet: completedRange,
    progressionNote: `La sesión anterior completaste ${previousTarget} por serie. Mantén ${previousLoadKg === null ? 'el peso' : `${previousLoadKg} kg`} e intenta ${previousTarget + 1} repeticiones por serie.`,
  };
  const lowerBody = ['squat', 'romanian-deadlift', 'reverse-lunge', 'leg-press', 'goblet-squat', 'backpack-romanian-deadlift', 'home-reverse-lunge', 'split-squat', 'glute-bridge'].includes(exercise.slug);
  const increment = lowerBody ? 5 : 2.5;
  const nextLoad = previousLoadKg === null ? null : Math.round((previousLoadKg + increment) * 2) / 2;
  return {
    targetRepsPerSet: minimum,
    suggestedLoadKg: nextLoad,
    previousLoadKg,
    previousRepsPerSet: completedRange,
    progressionNote: nextLoad === null ? `Completaste el rango de ${maximum}. Sube el peso ligeramente y vuelve a ${minimum} repeticiones.` : `Completaste ${maximum} por serie con ${previousLoadKg} kg. Prueba ${nextLoad} kg y vuelve a ${minimum} repeticiones por serie.`,
  };
}

/** Lo útil para la siguiente sesión; los totales ya se ven en la pantalla de cierre. */
export function buildWorkoutFeedback(profile: UserProfile, previousSessions: WorkoutSession[], results: WorkoutExerciseResult[], durationMinutes: number): string {
  const averageDifficulty = results.length ? results.reduce((sum, result) => sum + result.difficulty, 0) / results.length : 3;
  const recent = previousSessions.slice(0, 4);
  const previousDuration = recent.length >= 3 ? recent.reduce((sum, session) => sum + session.durationMinutes, 0) / recent.length : null;
  const strengthSets = results.flatMap((result) => result.sets ?? []);
  const incompleteSets = strengthSets.filter((set) => set.completedReps < set.targetReps).length;
  const parts = [averageDifficulty >= 4.2
    ? 'Fue una sesión exigente: la próxima baja un poco la carga si la técnica se rompe.'
    : averageDifficulty <= 2
      ? 'La sentiste fácil. Si la técnica fue sólida, la próxima te toca subir un poco.'
      : 'Estuvo en el punto justo para seguir progresando.'];
  if (incompleteSets) parts.push(`${incompleteSets === 1 ? 'Una serie quedó' : `${incompleteSets} series quedaron`} abajo del objetivo: repetimos la carga hasta completarlas.`);
  else if (strengthSets.length) parts.push('Completaste todas las series, así que ajustaremos la carga con lo que registraste.');
  if (previousDuration && durationMinutes < previousDuration * 0.6) parts.push('Terminaste mucho más rápido de lo normal; respeta tus descansos.');
  if (!previousSessions.length) parts.push(`Buen primer paso, ${profile.preferredName}.`);
  return parts.join(' ');
}

export function percentage(value: number, target: number | null): number {
  if (!target || target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / target) * 100)));
}
export * from './music.js';
export * from './meet.js';
export * from './together.js';
export * from './intimacy.js';
export * from './calendar.js';
export * from './mealCheck.js';
export * from './cycle/index.js';
export * from './games/index.js';
export * from './usualMeals.js';
