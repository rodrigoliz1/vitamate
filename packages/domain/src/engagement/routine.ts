import type { MealType, UserProfile } from '../index.js';

export interface RoutineMeal { id: string; type: MealType; time: string; enabled: boolean }

export interface RoutineSchedule {
  meals: RoutineMeal[];
  /** 0 domingo … 6 sábado, igual que Date.getDay(). */
  trainingDays: number[];
  trainingTime: string;
  notices: {
    meals: boolean;
    training: boolean;
    motivation: boolean;
    motivationTime: string;
    /** Resumen nocturno, racha en juego y avisos cuando alguien deja de entrar. */
    followUp: boolean;
    /** Ritmo de los avisos que manda el servidor: 0 apagados, 1 suave, 2 activo, 3 constante. */
    nudges?: 0 | 1 | 2 | 3;
  };
}

export const MEAL_LABELS: Record<MealType, string> = { breakfast: 'Desayuno', lunch: 'Comida', dinner: 'Cena', snack: 'Colación' };

const MEAL_PRESETS: Record<number, Array<[MealType, string]>> = {
  2: [['lunch', '13:00'], ['dinner', '20:00']],
  3: [['breakfast', '08:30'], ['lunch', '14:30'], ['dinner', '20:30']],
  4: [['breakfast', '08:30'], ['lunch', '14:30'], ['snack', '17:30'], ['dinner', '20:30']],
  5: [['breakfast', '08:00'], ['snack', '11:00'], ['lunch', '14:30'], ['snack', '17:30'], ['dinner', '20:30']],
  6: [['breakfast', '07:30'], ['snack', '10:30'], ['lunch', '13:30'], ['snack', '16:30'], ['dinner', '19:30'], ['snack', '21:30']],
};
const TRAINING_PRESETS: Record<number, number[]> = {
  1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6],
};

export const isTime = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function defaultRoutine(profile: Pick<UserProfile, 'mealsPerDay' | 'weeklyTrainingDays'>): RoutineSchedule {
  const meals = MEAL_PRESETS[Math.min(6, Math.max(2, Math.round(profile.mealsPerDay) || 3))];
  return {
    meals: meals.map(([type, time], index) => ({ id: `${type}-${index}`, type, time, enabled: true })),
    trainingDays: TRAINING_PRESETS[Math.min(7, Math.max(1, Math.round(profile.weeklyTrainingDays) || 3))],
    trainingTime: '18:00',
    notices: { meals: true, training: true, motivation: true, motivationTime: '08:00', followUp: true },
  };
}

/** Horario guardado o, si aún no existe, uno razonable según el cuestionario. */
export function routineFor(profile: UserProfile): RoutineSchedule {
  return profile.routine ?? defaultRoutine(profile);
}

/** Quien había apagado el seguimiento tampoco recibe los avisos nuevos hasta que los elija. */
export const nudgeLevel = ({ notices }: RoutineSchedule): 0 | 1 | 2 | 3 => notices.nudges ?? (notices.followUp ? 2 : 0);

export function atTime(day: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date(day);
  date.setHours(hours, minutes, 0, 0);
  return date;
}
export function addDays(day: Date, amount: number): Date {
  const date = new Date(day);
  date.setDate(date.getDate() + amount);
  return date;
}
export function startOfDay(day: Date): Date {
  const date = new Date(day);
  date.setHours(0, 0, 0, 0);
  return date;
}
