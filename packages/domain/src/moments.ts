import { localDateKey } from './index.js';

/** Minutos para capturarlo a tiempo. Después también se puede, y se dice cuánto tarde. */
export const MOMENT_MINUTES = 5;
const FROM_HOUR = 10;
const SPAN_MINUTES = 10 * 60;

/** La hora del momento: distinta cada día y la misma para todos, entre las 10:00 y las 20:00 del reloj de cada quien. */
export function momentAt(day: Date): Date {
  let seed = 2166136261;
  for (const letter of `momento:${localDateKey(day)}`) { seed ^= letter.charCodeAt(0); seed = Math.imul(seed, 16777619); }
  seed ^= seed >>> 15; seed = Math.imul(seed, 2246822507); seed ^= seed >>> 13;
  const at = new Date(day);
  at.setHours(FROM_HOUR, (seed >>> 0) % SPAN_MINUTES, 0, 0);
  return at;
}

/** Minutos de retraso; `null` si fue a tiempo o antes de la hora. */
export function momentLate(now = new Date()): number | null {
  const minutes = Math.floor((now.getTime() - momentAt(now).getTime()) / 60_000);
  return minutes > MOMENT_MINUTES ? Math.min(1_440, minutes) : null;
}
