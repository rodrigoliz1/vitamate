/** Resúmenes guardados del avance: un suceso nuevo se suma al último en vez de releer años de historial. */
import type { LingoCourseId } from './course.js';
import type { LingoMemory } from './memory.js';
import { lingoApply, lingoCore, lingoDayShift, lingoOrder, type LingoCore, type LingoEvent } from './progress.js';

/** Súbelo cuando cambien las reglas o el formato: los resúmenes anteriores se descartan y se recalcula todo. */
export const LINGO_LEDGER = 1;
/** Un resumen cada tantos sucesos. Además del último se guardan unos pocos, por si llega algo atrasado. */
export const LINGO_STEP = 500;
export interface LingoPlace { at: string; id: string }
export interface LingoPoint extends LingoPlace { v: number; n: number; core: unknown }

const nextDay = (day: string) => lingoDayShift(day, 1);
/** Los días seguidos se guardan como tramos: [primer día, cuántos]. */
function packDays(days: Iterable<string>): Array<[string, number]> {
  const runs: Array<[string, number]> = [];
  let expected = '';
  for (const day of [...days].sort()) {
    if (day === expected) runs[runs.length - 1]![1] += 1; else runs.push([day, 1]);
    expected = nextDay(day);
  }
  return runs;
}
function openDays(runs: Array<[string, number]>): Set<string> {
  const days = new Set<string>();
  for (const [from, count] of runs) for (let day = from, left = count; left > 0; left -= 1, day = nextDay(day)) days.add(day);
  return days;
}

export function lingoFreeze(core: LingoCore): LingoPoint {
  const { state } = core;
  // La fecha local nunca se aleja más de un día y medio de la hora del suceso: los días viejos ya no cambian.
  const floor = core.at ? lingoDayShift(core.at.slice(0, 10), -10) : '';
  const saved = {
    plain: [state.xp, state.gems, state.hearts, state.boostUntil, state.legends, state.streak, state.best, state.freezes, state.lessons, state.perfect, state.walked, state.combo, state.practices, state.languages, core.since],
    last: core.last, days: packDays(state.days), frozen: [...state.frozen], mastered: [...state.mastered], awarded: [...core.awarded], weeks: [...core.weeks],
    daily: [...core.daily].filter(([day]) => day >= floor).map(([day, { xp, lessons, perfect, paid }]) => [day, xp, lessons, perfect, [...paid]]),
    first: [...state.courses].map(([id, course]) => [id, course.xp, course.lessons, [...course.done], [...course.legend], [...course.words].map(([word, { level, due, seen, misses }]) => [word, level, due, seen, misses])]),
    second: [...state.second].map(([id, course]) => [id, course.xp, course.lessons, [...course.done], [...course.missions].map(([unit, { day, confirmed }]) => [unit, day, confirmed]), [...course.memory].map(([key, one]) => [key, one.stability, one.difficulty, one.last, one.due, one.seen, one.lapses, one.weak ?? '']), [...course.exams]]),
  };
  return { v: LINGO_LEDGER, n: core.count, at: core.at, id: core.id, core: saved };
}
type Saved = { plain: number[]; last: string; days: Array<[string, number]>; frozen: string[]; mastered: string[]; awarded: Array<[string, number]>; weeks: Array<[string, number]>; daily: Array<[string, number, number, number, string[]]>;
  first: Array<[LingoCourseId, number, number, string[], string[], Array<[string, number, string, number, number]>]>;
  second: Array<[LingoCourseId, number, number, string[], Array<[number, string, boolean]>, Array<[string, number, number, string, string, number, number, LingoMemory['weak'] | '']>, string[]]> };
export function lingoThaw(point: LingoPoint | null): LingoCore {
  const core = lingoCore();
  if (!point) return core;
  const saved = point.core as Saved;
  const { state } = core;
  [state.xp, state.gems, state.hearts, state.boostUntil, state.legends, state.streak, state.best, state.freezes, state.lessons, state.perfect, state.walked, state.combo, state.practices, state.languages, core.since] = saved.plain as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  state.days = openDays(saved.days); state.frozen = new Set(saved.frozen); state.mastered = new Set(saved.mastered);
  core.awarded = new Map(saved.awarded); core.weeks = new Map(saved.weeks); core.last = saved.last; core.count = point.n; core.at = point.at; core.id = point.id;
  core.daily = new Map(saved.daily.map(([day, xp, lessons, perfect, paid]) => [day, { xp, lessons, perfect, paid: new Set(paid) }]));
  state.courses = new Map(saved.first.map(([id, xp, lessons, done, legend, words]) => [id, { xp, lessons, done: new Set(done), legend: new Set(legend), words: new Map(words.map(([word, level, due, seen, misses]) => [word, { level, due, seen, misses }])) }]));
  state.second = new Map(saved.second.map(([id, xp, lessons, done, missions, memory, exams]) => [id, { xp, lessons, done: new Set(done), missions: new Map(missions.map(([unit, day, confirmed]) => [unit, { day, confirmed }])), exams: new Set(exams),
    memory: new Map(memory.map(([key, stability, difficulty, last, due, seen, lapses, weak]) => [key, { stability, difficulty, last, due, seen, lapses, ...(weak ? { weak } : {}) }])) }]));
  return core;
}

export interface LingoSource {
  /** Sucesos posteriores a ese lugar, en orden, hasta `limit`. */
  read(after: LingoPlace | null, limit: number): Promise<LingoEvent[]>;
  /** Cuántos sucesos hay en total. */
  total(): Promise<number>;
}
/**
 * Pone el avance al día. `oldest` es el suceso nuevo más antiguo: si llegó tarde de otro dispositivo,
 * se vuelve al resumen anterior a su hora y se repite desde ahí. Si al final faltan sucesos, se recalcula todo.
 */
export async function lingoCatchUp(points: LingoPoint[], oldest: LingoPlace | null, source: LingoSource, page = 1_000, kept = 3): Promise<{ core: LingoCore; points: LingoPoint[] }> {
  const total = await source.total();
  const usable = points.filter((point) => point.v === LINGO_LEDGER && point.n > 0 && point.n <= total && (!oldest || lingoOrder(point, oldest) < 0)).sort((a, b) => a.n - b.n);
  const run = async (base: LingoPoint[]) => {
    const core = lingoThaw(base[base.length - 1] ?? null);
    const made: LingoPoint[] = [];
    for (;;) {
      const events = await source.read(core.count ? { at: core.at, id: core.id } : null, page);
      for (const event of events) { lingoApply(core, event); if (core.count % LINGO_STEP === 0) made.push(lingoFreeze(core)); }
      if (events.length < page) break;
    }
    const steps = [...base, ...made].filter((point) => point.n % LINGO_STEP === 0).slice(-kept);
    return { core, points: !core.count || steps[steps.length - 1]?.n === core.count ? steps : [...steps, lingoFreeze(core)] };
  };
  const result = await run(usable);
  return result.core.count < total && usable.length ? run([]) : result;
}
