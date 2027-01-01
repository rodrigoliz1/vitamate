import { localDateKey, t, translate } from '@vitamate/domain';
import type { ReminderLog, WellnessReminder } from './reminders';

export const PILL_UNITS = ['pastilla', 'capsula', 'tableta', 'gotas', 'ml', 'cucharada', 'sobre', 'aplicacion', 'inyeccion', 'inhalacion'] as const;
export type PillUnit = typeof PILL_UNITS[number];
const UNIT_TEXT: Record<PillUnit, [one: string, many: string]> = {
  pastilla: ['pastilla', 'pastillas'], capsula: ['cápsula', 'cápsulas'], tableta: ['tableta', 'tabletas'], gotas: ['gota', 'gotas'], ml: ['ml', 'ml'],
  cucharada: ['cucharada', 'cucharadas'], sobre: ['sobre', 'sobres'], aplicacion: ['aplicación', 'aplicaciones'], inyeccion: ['inyección', 'inyecciones'], inhalacion: ['inhalación', 'inhalaciones'],
};
export const unitText = (unit: PillUnit, amount = 2): string => translate(UNIT_TEXT[unit][amount === 1 ? 0 : 1]);
/** «½ pastilla», «2 cápsulas». Vacío si no se indicó cuánto. */
export function amountText({ amount, unit }: Pick<WellnessReminder, 'amount' | 'unit'>): string {
  if (!amount || !unit) return '';
  const whole = Math.floor(amount), part = ({ .25: '¼', .5: '½', .75: '¾' } as Record<number, string>)[amount - whole];
  return `${part ? `${whole || ''}${part}` : amount} ${unitText(unit, amount <= 1 ? 1 : amount)}`;
}

export type DoseState = 'taken' | 'skipped' | 'late' | 'now' | 'later';
export interface Dose { reminder: WellnessReminder; time: string; day: string; state: DoseState; /** Cuándo se contestó. */ at?: string }
export const doseKey = (id: string, time: string, day: string) => `${id}|${time}|${day}`;
export const dayOfLog = (log: ReminderLog): string => log.day ?? localDateKey(new Date(log.completedAt));
export const atTime = (day: string, time: string): Date => { const [year, month, date] = day.split('-').map(Number), [hour, minute] = time.split(':').map(Number); return new Date(year, month - 1, date, hour, minute); };
export const isPill = ({ kind }: Pick<WellnessReminder, 'kind'>) => kind === 'medication';
const HOUR = 3_600_000;

/** Lo que tocaba ese día, con lo que se contestó. Antes de darlo de alta no había nada que tomar. */
export function dosesOf(reminders: WellnessReminder[], logs: ReminderLog[], day: string, now = new Date()): Dose[] {
  const answers = new Map<string, ReminderLog>();
  // La lista va de lo más nuevo a lo más viejo: cuenta la última respuesta.
  for (const log of logs) if (log.time) { const key = doseKey(log.reminderId, log.time, dayOfLog(log)); if (!answers.has(key)) answers.set(key, log); }
  const weekday = atTime(day, '12:00').getDay();
  return reminders.filter((item) => isPill(item) && item.enabled && item.weekdays.includes(weekday)).flatMap((reminder) => reminder.times.flatMap((time): Dose[] => {
    const answer = answers.get(doseKey(reminder.id, time, day)), at = atTime(day, time).getTime();
    if (answer) return [{ reminder, time, day, state: answer.outcome === 'completed' ? 'taken' : 'skipped', at: answer.completedAt }];
    if (at < Math.floor(Date.parse(reminder.createdAt) / 60_000) * 60_000) return [];
    return [{ reminder, time, day, state: at > now.getTime() ? 'later' : now.getTime() - at > HOUR ? 'late' : 'now' }];
  })).sort((left, right) => left.time.localeCompare(right.time) || left.reminder.title.localeCompare(right.reminder.title));
}

export type DayMark = 'none' | 'done' | 'part' | 'missed' | 'open';
/** Cómo quedó un día del pastillero. Lo que se decidió no tomar no es un olvido. */
export function dayMark(doses: Dose[]): DayMark {
  if (!doses.length) return 'none';
  const answered = doses.filter(({ state }) => state === 'taken' || state === 'skipped').length;
  if (answered === doses.length) return 'done';
  if (doses.some(({ state }) => state === 'later' || state === 'now')) return 'open';
  return answered ? 'part' : 'missed';
}

export interface PillPlan { owner: string; texts: Record<'dueOne' | 'dueMany' | 'againOne' | 'againMany' | 'againBody' | 'hidden' | 'take' | 'later' | 'skip', string>; doses: Array<{ id: string; time: string; weekdays: number[]; name: string; detail: string; since: number }>; answered: string[] }
/** Contrato con PillSchedule.swift. Con `discreet`, la pantalla bloqueada no dice qué se toma. */
export function pillPlan(owner: string, reminders: WellnessReminder[], logs: ReminderLog[], discreet: boolean, now = new Date()): PillPlan {
  const from = localDateKey(new Date(now.getTime() - 48 * HOUR)), ids = new Set(reminders.filter(isPill).map(({ id }) => id));
  return {
    owner,
    texts: { dueOne: translate('Hora de tomar %@'), dueMany: translate('Hora de tomar lo que te toca'), againOne: translate('¿Ya te tomaste %@?'), againMany: translate('¿Ya te tomaste lo que te tocaba?'), againBody: translate('Contesta aquí para no olvidarlo ni repetirlo.'), hidden: translate('Abre VITAMATE para ver los detalles.'), take: translate('Ya me las tomé'), later: translate('Recuérdame más tarde'), skip: translate('Hoy no') },
    doses: reminders.filter((item) => isPill(item) && item.enabled).flatMap((item) => item.times.map((time) => ({ id: item.id, time, weekdays: item.weekdays, name: discreet ? '' : item.title, detail: [amountText(item), item.details.trim()].filter(Boolean).join(' · '), since: Math.floor(Date.parse(item.updatedAt) / 1_000) }))),
    answered: logs.filter((log) => log.time && ids.has(log.reminderId) && dayOfLog(log) >= from).map((log) => doseKey(log.reminderId, log.time!, dayOfLog(log))),
  };
}
/** Lugares que el pastillero ocupa de los 64 avisos que guarda iOS: los de cada horario y los de «¿ya te la tomaste?». */
export function pillSlots(reminders: WellnessReminder[]): number {
  const mine = reminders.filter((item) => isPill(item) && item.enabled);
  if (!mine.length) return 0;
  const same = mine.every(({ weekdays }) => new Set(weekdays).size === 7);
  return new Set(mine.flatMap(({ times }) => times)).size * (same ? 1 : 7) + 7 + 24;
}

// ---------- Agua ----------
export interface WaterLog { id: string; at: string; ml: number }
export const GLASS = 250;
export const waterOf = (logs: WaterLog[], day = localDateKey()): WaterLog[] => logs.filter(({ at }) => localDateKey(new Date(at)) === day);
export const waterTotal = (logs: WaterLog[]): number => logs.reduce((sum, { ml }) => sum + ml, 0);
export const WATER_GOAL = 2_000;
export const litres = (ml: number): string => ml >= 1_000 ? t`${Math.round(ml / 10) / 100} L` : `${ml} ml`;
