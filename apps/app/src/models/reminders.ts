import { localDateKey } from '@vitamate/domain';
import type { PillUnit } from './pills';

export type ReminderKind = 'water' | 'medication' | 'meal' | 'workout' | 'vitacoach' | 'custom';

export interface WellnessReminder {
  id: string;
  kind: ReminderKind;
  title: string;
  details: string;
  /** Local time in HH:mm, one or more moments per selected day. */
  times: string[];
  /** JavaScript weekday numbers: Sunday 0 through Saturday 6. */
  weekdays: number[];
  enabled: boolean;
  /** Sólo en medicamentos: cuánto se toma cada vez. */
  amount?: number;
  unit?: PillUnit;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderLog {
  id: string;
  reminderId: string;
  /** Cuál de sus horarios se cumplió; falta en registros antiguos. */
  time?: string;
  /** El día al que pertenece: la dosis de las 23:50 puede contestarse después de medianoche. */
  day?: string;
  completedAt: string;
  outcome: 'completed' | 'skipped';
}

/** Cada horario cuenta aparte: tomar la dosis de la mañana no marca la de la noche. */
export function completedTimes(reminder: WellnessReminder, logs: ReminderLog[], day = new Date()): Set<string> {
  const mine = logs.filter((log) => log.reminderId === reminder.id && log.outcome === 'completed' && (log.day ?? localDateKey(new Date(log.completedAt))) === localDateKey(day));
  const done = new Set(mine.flatMap(({ time }) => time ?? []));
  let loose = mine.filter(({ time }) => !time).length;
  for (const time of [...reminder.times].sort()) if (loose > 0 && !done.has(time)) { done.add(time); loose -= 1; }
  return done;
}

export const REMINDER_KIND_LABELS: Record<ReminderKind, string> = {
  water: 'Agua',
  medication: 'Medicamento o suplemento',
  meal: 'Comidas',
  workout: 'Entrenamiento',
  vitacoach: 'VITACOACH',
  custom: 'Personalizado',
};

