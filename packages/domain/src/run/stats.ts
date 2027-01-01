import type { RunPoint } from './analyze.js';
import { RUN_SPORTS } from './sports.js';
import type { GoalMeasure, RunActivity, RunEvent, RunGear, RunGoal } from './model.js';

/** Cuentas sobre todo el historial. Las semanas empiezan en lunes y los días son los del teléfono. */
const DAY = 86_400_000;
const pad = (value: number) => String(value).padStart(2, '0');
export const dayOf = (at: string | Date): string => { const date = new Date(at); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
export const addDays = (day: string, count: number): string => { const [y, m, d] = day.split('-').map(Number); return dayOf(new Date(y!, m! - 1, d! + count, 12)); };
export const weekday = (day: string): number => { const [y, m, d] = day.split('-').map(Number); return new Date(y!, m! - 1, d!, 12).getDay(); };
export const weekStart = (day: string): string => addDays(day, -((weekday(day) + 6) % 7));
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T12:00Z`) - Date.parse(`${from}T12:00Z`)) / DAY);

export interface RunTotals { meters: number; seconds: number; count: number; up: number; days: number; kcal: number; load: number; loaded: number }
export function totalsOf(runs: readonly RunActivity[]): RunTotals {
  const days = new Set<string>(), out: RunTotals = { meters: 0, seconds: 0, count: runs.length, up: 0, days: 0, kcal: 0, load: 0, loaded: 0 };
  for (const run of runs) { days.add(dayOf(run.at)); out.meters += run.summary.meters; out.seconds += run.summary.active; out.up += run.summary.up ?? 0; out.kcal += run.summary.kcal ?? 0; const load = loadOf(run); if (load !== null) { out.load += load; out.loaded += 1; } }
  return { ...out, days: days.size };
}
export const between = (runs: readonly RunActivity[], from: string, to: string): RunActivity[] => runs.filter(({ at }) => { const day = dayOf(at); return day >= from && day <= to; });

/**
 * Carga de una sesión: minutos activos × esfuerzo percibido (1 a 10). Es el método público «session-RPE» de Foster (2001).
 * Sin esfuerzo anotado no hay carga: no se supone.
 */
export const loadOf = (run: Pick<RunActivity, 'effort' | 'summary'>): number | null => run.effort ? Math.round(run.summary.active / 60 * run.effort) : null;
export interface LoadTrend { week: number; /** Promedio semanal de las cuatro anteriores. */ usual: number | null; /** Semana entre promedio. */ ratio: number | null; rated: number; total: number }
/** Últimos 7 días contra el promedio de las cuatro semanas anteriores. Describe lo que se hizo; no predice lesiones ni mide la forma física. */
export function loadTrend(runs: readonly RunActivity[], today: string): LoadTrend {
  const now = between(runs, addDays(today, -6), today), before = between(runs, addDays(today, -34), addDays(today, -7));
  const week = totalsOf(now), past = totalsOf(before), weeks = new Set(before.filter(({ effort }) => effort).map(({ at }) => Math.floor(daysBetween(dayOf(at), today) / 7))).size;
  const usual = weeks >= 2 ? past.load / 4 : null;
  return { week: week.load, usual, ratio: usual && week.loaded ? week.load / usual : null, rated: week.loaded, total: week.count };
}
export interface PeriodBar { key: string; totals: RunTotals }
export function periods(runs: readonly RunActivity[], by: 'week' | 'month' | 'year', count: number, today: string): PeriodBar[] {
  const keyOf = (day: string) => by === 'week' ? weekStart(day) : by === 'month' ? day.slice(0, 7) : day.slice(0, 4);
  const groups = new Map<string, RunActivity[]>();
  for (const run of runs) { const key = keyOf(dayOf(run.at)); groups.set(key, [...(groups.get(key) ?? []), run]); }
  const [year, month] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, index) => { const back = count - 1 - index; const key = by === 'week' ? addDays(weekStart(today), -7 * back) : by === 'month' ? dayOf(new Date(year, month - 1 - back, 1, 12)).slice(0, 7) : String(year - back); return { key, totals: totalsOf(groups.get(key) ?? []) }; });
}
/** Zonas por porcentaje del pulso máximo que la persona declaró. Sin ese dato no hay zonas. */
export const HR_ZONES = [.5, .6, .7, .8, .9] as const;
export function zoneTimes(points: readonly RunPoint[], maxHr: number): number[] {
  const out = [0, 0, 0, 0, 0];
  for (let index = 1; index < points.length; index += 1) { const { hr, cut, active } = points[index]!, seconds = active - points[index - 1]!.active; if (!hr || cut || seconds > 15) continue; const zone = HR_ZONES.filter((floor) => hr >= floor * maxHr).length - 1; if (zone >= 0) out[zone]! += seconds; }
  return out;
}

// ---------- Objetivos ----------

export interface GoalProgress { value: number; ratio: number; done: boolean; from: string; to: string; daysLeft: number }
export function goalRange(goal: RunGoal, today: string): { from: string; to: string } {
  if (goal.period === 'custom') return { from: goal.from ?? today, to: goal.to ?? today };
  if (goal.period === 'week') { const from = weekStart(today); return { from, to: addDays(from, 6) }; }
  if (goal.period === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  const from = `${today.slice(0, 7)}-01`; return { from, to: addDays(dayOf(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1, 12)), -1) };
}
/** Distancia en metros, tiempo en segundos, desnivel en metros; lo demás, veces. Descansar nunca resta. */
export function goalProgress(goal: RunGoal, runs: readonly RunActivity[], today: string, events: readonly RunEvent[] = []): GoalProgress {
  const { from, to } = goalRange(goal, today);
  const own = between(runs, from, to).filter((run) => !goal.family || RUN_SPORTS[run.sport].family === goal.family), sum = totalsOf(own);
  const event = events.find(({ id }) => id === goal.event);
  const value = ({ distance: () => sum.meters, time: () => sum.seconds, sessions: () => sum.count, climb: () => sum.up, days: () => sum.days, route: () => own.filter(({ route }) => route && route === goal.route).length, race: () => event?.status === 'done' ? 1 : 0 } satisfies Record<GoalMeasure, () => number>)[goal.measure]();
  return { value, ratio: Math.min(1, value / goal.target), done: value >= goal.target, from, to: event?.day ?? to, daysLeft: Math.max(0, daysBetween(today, event?.day ?? to)) };
}

// ---------- Equipamiento ----------

export interface GearUse { meters: number; seconds: number; count: number; last: string | null; remind: boolean }
/** El kilometraje se suma de las actividades cada vez: no hay un contador que se pueda descuadrar. */
export function gearUse(gear: RunGear, runs: readonly RunActivity[]): GearUse {
  const own = runs.filter((run) => run.gear === gear.id), sum = totalsOf(own), meters = gear.startMeters + sum.meters;
  return { meters, seconds: sum.seconds, count: sum.count, last: own.map(({ at }) => at).sort().at(-1) ?? null, remind: Boolean(gear.remindMeters && !gear.retired && meters >= gear.remindMeters) };
}

// ---------- Duplicados ----------

/**
 * La misma salida puede llegar por el teléfono, el reloj, Apple Health y un archivo. Es la misma si comparte identificador,
 * o si se encima en más de la mitad del tiempo con otra de la misma familia.
 */
export function sameRun(runs: readonly RunActivity[], other: { at: string; seconds: number; family: 'run' | 'walk' | 'ride'; healthId?: string; id?: string }): RunActivity | null {
  const start = Date.parse(other.at), end = start + other.seconds * 1_000;
  return runs.find((run) => {
    if (run.id === other.id) return false;
    if (other.healthId && run.healthId === other.healthId) return true;
    const a = Date.parse(run.at), b = a + run.summary.elapsed * 1_000, shared = Math.min(end, b) - Math.max(start, a);
    return shared > 0 && shared >= Math.min(end - start, b - a) * .5 && RUN_SPORTS[run.sport].family === other.family;
  }) ?? null;
}

/** Puntos para gráficas: como mucho `most`, sin unir huecos. `null` corta la línea. */
export type SeriesKey = 'pace' | 'speed' | 'alt' | 'hr' | 'cad' | 'pow';
export function seriesOf(points: readonly RunPoint[], key: SeriesKey, by: 'd' | 'active', most = 240): Array<{ x: number; y: number | null; index: number }> {
  const step = Math.max(1, Math.ceil(points.length / most)), out: Array<{ x: number; y: number | null; index: number }> = [];
  for (let from = 0; from < points.length; from += step) {
    const group = points.slice(from, from + step), middle = Math.min(points.length - 1, from + (step >> 1));
    if (group[0]!.cut && out.length) out.push({ x: group[0]![by], y: null, index: from });
    const values = group.flatMap((point) => { if (key === 'pace') return point.speed && point.speed > .4 ? [1_000 / point.speed] : []; const value = point[key]; return value === undefined ? [] : [value]; });
    out.push({ x: points[middle]![by], y: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null, index: middle });
  }
  return out;
}
