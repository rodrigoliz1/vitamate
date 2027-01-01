import type { ProHours } from './types.js';

/** Hora de pared de un lugar → instante. Dos pasadas bastan también en los cambios de horario. */
export function instantAt(day: string, time: string, timezone: string): number {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const offset = (at: number) => { const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(at)).map(({ type, value }) => [type, Number(value)])); return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - at; };
  return wall - offset(wall - offset(wall));
}
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
/** Horarios libres de un día de la agenda del profesional. Nunca dice quién ocupa los demás. */
export function freeSlots(hours: ProHours, busy: ReadonlyArray<{ starts: string; ends: string }>, day: string, now = Date.now()): string[] {
  if (!hours.days.includes((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) || hours.minutes < 5) return [];
  const taken = busy.map(({ starts, ends }) => [Date.parse(starts), Date.parse(ends)]), free: string[] = [];
  for (let at = minutes(hours.from); at + hours.minutes <= minutes(hours.to); at += hours.minutes) {
    const from = instantAt(day, clock(at), hours.timezone), to = from + hours.minutes * 60_000;
    if (from > now && !taken.some(([start, end]) => start < to && end > from)) free.push(new Date(from).toISOString());
  }
  return free;
}
