import { generateStarterWorkoutPlan, INTIMACY_OFF, type
  IntimacyEntry,
  IntimacySettings,
  CoachChatMessage,
  CoachMemory,
  Habit,
  HabitLog,
  Quit,
  QuitEvent,
  HealthDocumentSummary,
  MealEntry,
  PersonalGoal,
  NutritionTarget,
  PersonalFood,
  SleepEntry,
  UserProfile,
  WeightEntry,
  WorkoutPlan,
  WorkoutSession,
  FavoriteDish, WeeklyMealPlan,
} from '@vitamate/domain';
import { buildMenu, KEPT_MENUS, needsMenu, withMenu } from '../state/menu';
import type { WaterLog } from '../models/pills';
import type { ReminderLog, WellnessReminder } from '../models/reminders';

export interface EngagementState {
  /** id del trofeo → fecha en que se ganó. No se retira aunque se borre un registro. */
  trophies: Record<string, string>;
  goals: PersonalGoal[];
  level: number;
}

export interface AppPreferences {
  /** Contar cada repetición con un toque; apagado, se marca la serie completa. */
  countEveryRep: boolean;
  routineReviewed: boolean;
  intimacy: IntimacySettings;
  /** Lunes de la última semana que VITACOACH ya resumió. */
  coachWeek: string;
  momentNotices?: boolean;
  /** Último día en que ya se compartió el momento: ese día no se avisa. */
  momentDay?: string;
  /** Días sin registro completo por los que ya se preguntó y se contestó. */
  mealDays?: string[];
  /** Ocultó la invitación a VITACYCLE del calendario. Se activa desde Ajustes. */
  hideCycle?: boolean;
  /** Meta de agua elegida; sin ella se usa la de su perfil. */
  waterGoalMl?: number;
  /** Los avisos del pastillero no dicen el nombre de lo que toma. */
  discreetPills?: boolean;
  /** Hasta dónde ha visto el recorrido. 0: cuenta recién creada, todavía no lo ve. */
  tour?: number;
}

/** Lo que la persona lleva de una lección. */
export interface LessonState {
  id: string;
  /** Última vez que la abrió. */
  at: string;
  /** Avance de lectura, de 0 a 1. */
  place: number;
  done?: string;
  saved?: boolean;
  note?: string;
}

export interface VitamateSnapshot {
  schemaVersion: 6;
  profile: UserProfile | null;
  nutritionTarget: NutritionTarget | null;
  meals: MealEntry[];
  personalFoods: PersonalFood[];
  workoutPlan: WorkoutPlan | null;
  workoutSessions: WorkoutSession[];
  weightEntries: WeightEntry[];
  sleepEntries: SleepEntry[];
  coachMessages: CoachChatMessage[];
  coachMemories: CoachMemory[];
  healthDocuments: HealthDocumentSummary[];
  reminders: WellnessReminder[];
  reminderLogs: ReminderLog[];
  waterLogs: WaterLog[];
  mealPlans: WeeklyMealPlan[];
  /** Platillos que le gustan: los que entran al plan van una vez por semana. */
  favoriteDishes: FavoriteDish[];
  habits: Habit[];
  lessons: LessonState[];
  habitLogs: HabitLog[];
  /** Lo que se quiere dejar. Privado: no sale a Social y VITACOACH sólo lo ve con permiso. */
  quits: Quit[];
  quitEvents: QuitEvent[];
  /** Actividad sexual. Sólo para su dueña o dueño: no cuenta en rachas, trofeos, widgets, Amigos ni VITACOACH. */
  intimacy: IntimacyEntry[];
  planSelectionCompleted: boolean;
  engagement: EngagementState;
  preferences: AppPreferences;
  /** Registros de Apple Health que la persona borró: no se vuelven a importar. */
  hiddenHealthIds?: string[];
  cloudUpdatedAt?: string;
}

const STORAGE_KEY = 'vitamate.snapshot.v6';
const LEGACY_STORAGE_KEYS = ['vitamate.snapshot.v5', 'vitamate.snapshot.v4', 'vitamate.snapshot.v3', 'vitamate.snapshot.v2'];
const EMPTY: VitamateSnapshot = {
  schemaVersion: 6,
  profile: null,
  nutritionTarget: null,
  meals: [],
  personalFoods: [],
  workoutPlan: null,
  workoutSessions: [],
  weightEntries: [],
  sleepEntries: [],
  coachMessages: [],
  coachMemories: [],
  healthDocuments: [],
  reminders: [],
  reminderLogs: [],
  waterLogs: [],
  mealPlans: [],
  favoriteDishes: [],
  habits: [],
  lessons: [],
  habitLogs: [],
  quits: [],
  quitEvents: [],
  intimacy: [],
  planSelectionCompleted: false,
  engagement: { trophies: {}, goals: [], level: 1 },
  preferences: { countEveryRep: false, routineReviewed: false, intimacy: INTIMACY_OFF, coachWeek: '' },
};

function normalizeMealPlans(plans: WeeklyMealPlan[] | undefined): WeeklyMealPlan[] {
  return (plans ?? []).map((plan) => ({
    ...plan,
    days: plan.days.map((day) => ({
      ...day,
      plan: {
        ...day.plan,
        meals: day.plan.meals.map((slot) => ({ ...slot, selectedOptionIndex: slot.selectedOptionIndex ?? 0 })),
      },
    })),
  }));
}

export function normalizeVitamateSnapshot(value: Omit<Partial<VitamateSnapshot>, 'schemaVersion'> & { schemaVersion?: number }): VitamateSnapshot {
  const profile = value.profile ? {
    ...value.profile,
    locale: value.profile.locale ?? 'es-MX' as const,
    favoriteFoods: value.profile.favoriteFoods ?? [],
    dislikedFoods: value.profile.dislikedFoods ?? [],
    allergies: value.profile.allergies ?? [],
    preferredCuisines: value.profile.preferredCuisines ?? ['Mexicana'],
    availableCookingMinutes: value.profile.availableCookingMinutes ?? 30,
    foodBudget: value.profile.foodBudget ?? 'balanced' as const,
    weeklyFoodBudgetMxn: value.profile.weeklyFoodBudgetMxn ?? 1400,
    mealPreparationPreference: value.profile.mealPreparationPreference ?? 'cook_fresh' as const,
    mealPrepStructure: value.profile.mealPrepStructure ?? 'same_by_meal' as const,
    mealPrepRotationDays: value.profile.mealPrepRotationDays ?? 3,
    supplements: value.profile.supplements ?? [],
    trainingPreference: value.profile.trainingPreference ?? 'gym' as const,
    preferredSport: value.profile.preferredSport ?? '',
  } : null;
  const legacyPlan = !value.workoutPlan || value.workoutPlan.version !== 'progressive-1.2.0' || value.workoutPlan.days.some((day) => day.exercises.some((exercise) => !exercise.slug || !Array.isArray(exercise.instructions)));
  let mealPlans = normalizeMealPlans(value.mealPlans);
  if (profile && value.nutritionTarget && needsMenu(mealPlans)) {
    mealPlans = withMenu(mealPlans, buildMenu(profile, value.nutritionTarget, mealPlans, value.meals, new Date(), value.favoriteDishes));
  }
  return {
    ...EMPTY,
    ...value,
    schemaVersion: 6,
    profile,
    meals: value.meals ?? [],
    personalFoods: value.personalFoods ?? [],
    workoutPlan: profile && legacyPlan ? generateStarterWorkoutPlan(profile) : value.workoutPlan ?? null,
    workoutSessions: value.workoutSessions ?? [],
    weightEntries: value.weightEntries ?? [],
    sleepEntries: value.sleepEntries ?? [],
    coachMessages: value.coachMessages ?? [],
    coachMemories: value.coachMemories ?? [],
    healthDocuments: value.healthDocuments ?? [],
    reminders: value.reminders ?? [],
    reminderLogs: value.reminderLogs ?? [],
    waterLogs: value.waterLogs ?? [],
    habits: value.habits ?? [],
    lessons: value.lessons ?? [],
    habitLogs: value.habitLogs ?? [],
    quits: value.quits ?? [],
    quitEvents: value.quitEvents ?? [],
    intimacy: value.intimacy ?? [],
    favoriteDishes: value.favoriteDishes ?? [],
    mealPlans: mealPlans.slice(-KEPT_MENUS),
    engagement: { ...EMPTY.engagement, ...value.engagement },
    preferences: { ...EMPTY.preferences, ...value.preferences, intimacy: { ...INTIMACY_OFF, ...value.preferences?.intimacy } },
    planSelectionCompleted: value.planSelectionCompleted ?? (Boolean(value.profile) && (value.schemaVersion ?? 0) < 5),
  };
}

export const browserLocalRepository = {
  empty(): VitamateSnapshot {
    return { ...EMPTY, meals: [], personalFoods: [], workoutSessions: [], weightEntries: [], sleepEntries: [], coachMessages: [], coachMemories: [], healthDocuments: [], reminders: [], reminderLogs: [], waterLogs: [], mealPlans: [], favoriteDishes: [], habits: [], lessons: [], habitLogs: [], quits: [], quitEvents: [], intimacy: [], engagement: { trophies: {}, goals: [], level: 1 } };
  },
  load(): VitamateSnapshot {
    if (typeof window === 'undefined') return EMPTY;
    try {
      const value = window.localStorage.getItem(STORAGE_KEY) ?? LEGACY_STORAGE_KEYS.map((key) => window.localStorage.getItem(key)).find(Boolean);
      if (!value) return EMPTY;
      return normalizeVitamateSnapshot(JSON.parse(value) as Omit<Partial<VitamateSnapshot>, 'schemaVersion'> & { schemaVersion?: number });
    } catch {
      return EMPTY;
    }
  },
  save(snapshot: VitamateSnapshot): void {
    if (typeof window === 'undefined') return;
    // Sin espacio, la sesión sigue en memoria y la nube conserva la copia.
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch { /* */ }
  },
};
