import { Climb, SampleFilter } from './filter.js';
import { RUN_SPORTS, type RunSportId } from './sports.js';
import type { RunSample, RunTrack } from './track.js';

/** Un punto aceptado, con todo lo acumulado hasta él. */
export interface RunPoint { t: number; /** Segundos sin contar pausas. */ active: number; d: number; lat?: number; lon?: number; alt?: number; hr?: number; cad?: number; pow?: number; /** m/s, suavizada. */ speed?: number; /** Empieza un trazo nuevo: antes hubo pausa o salto. */ cut?: boolean; /** Llegó tras un hueco de señal. */ gap?: boolean }
export interface RunSplit { from: number; to: number; meters: number; seconds: number; /** Segundos por kilómetro. */ pace: number | null; up: number; down: number; hr?: number; cad?: number; pow?: number; /** Último tramo incompleto. */ partial?: boolean }
export interface RunSummary {
  meters: number; elapsed: number; active: number; moving: number; paused: number;
  /** s/km sobre el tiempo activo. */
  pace: number | null; speed: number; maxSpeed: number | null; /** Mejor kilómetro, s/km. */ bestPace: number | null;
  up: number | null; down: number | null; altMax: number | null; altMin: number | null;
  hr: number | null; hrMax: number | null; cad: number | null; pow: number | null;
  /** Estimación con su peso; no es una medición. */
  kcal: number | null;
  /** Metros contados en línea recta por falta de señal. */
  gapMeters: number;
  /** Variación de ritmo entre kilómetros, en por ciento. */
  variation: number | null;
}
export interface RunAnalysis { summary: RunSummary; points: RunPoint[]; clean: boolean }

const inPause = (track: RunTrack, t: number) => track.pauses.some(({ from, to }) => t > from && t < to);
const mean = (sum: number, weight: number) => weight > 0 ? sum / weight : null;

export function analyzeRun(track: RunTrack, sport: RunSportId, weightKg?: number): RunAnalysis {
  const info = RUN_SPORTS[sport];
  // Las lecturas pueden llegar desordenadas o repetidas: se ordenan y se queda la primera de cada instante.
  const samples = [...track.samples].sort((a, b) => a.t - b.t).filter((sample, index, all) => !index || sample.t !== all[index - 1]!.t);
  const pauses = [...track.pauses].sort((a, b) => a.from - b.from);
  const filter = new SampleFilter(sport), climb = new Climb();
  const points: RunPoint[] = [];
  let meters = 0, gapMeters = 0, moving = 0, pauseIndex = 0, pausedBefore = 0, jumps = 0, used = 0, hasAlt = false, altMax = -Infinity, altMin = Infinity, odoStart: number | null = null, odoBase = 0, lastOdo = 0;
  const sums = { hr: [0, 0, 0], cad: [0, 0, 0], pow: [0, 0, 0] };
  let lastT = 0, latest: Pick<RunSample, 'hr' | 'cad' | 'pow'> & { at: number } = { at: -99 };

  const settle = () => {
    const end = filter.settle();
    if (!end) return;
    meters += end.meters; if (end.meters / end.seconds >= info.still) moving += end.seconds;
    points.push({ t: end.sample.t, active: end.sample.t - pausedBefore, d: meters, lat: end.sample.lat!, lon: end.sample.lon!, ...(points.at(-1)?.alt === undefined ? {} : { alt: points.at(-1)!.alt! }) });
  };
  for (const sample of samples) {
    let crossed = false;
    if (pauses[pauseIndex] && sample.t >= pauses[pauseIndex]!.from) settle();
    while (pauseIndex < pauses.length && pauses[pauseIndex]!.to <= sample.t) { pausedBefore += pauses[pauseIndex]!.to - pauses[pauseIndex]!.from; pauseIndex += 1; crossed = true; }
    if (crossed) { filter.cut(); odoStart = null; odoBase = meters; }
    if (inPause(track, sample.t)) continue;
    const active = sample.t - pausedBefore;
    const dt = crossed ? 0 : Math.min(10, Math.max(0, sample.t - lastT)); lastT = sample.t;
    for (const key of ['hr', 'cad', 'pow'] as const) { const value = sample[key]; if (value !== undefined && value > 0) { sums[key][0]! += value * (dt || 1); sums[key][1]! += dt || 1; sums[key][2] = Math.max(sums[key][2]!, value); latest = { ...latest, [key]: value, at: sample.t }; } }
    const sensors = sample.t - latest.at <= 10 ? { ...(latest.hr ? { hr: latest.hr } : {}), ...(latest.cad ? { cad: latest.cad } : {}), ...(latest.pow ? { pow: latest.pow } : {}) } : {};
    if (!info.gps) {
      if (sample.odo !== undefined) { odoStart ??= sample.odo; const next = odoBase + Math.max(0, sample.odo - odoStart); if ((next - meters) > 0 && dt > 0 && (next - meters) / Math.max(dt, sample.t - lastOdo) <= info.max) { moving += sample.t - lastOdo > 10 ? Math.min(sample.t - lastOdo, (next - meters) / 1.2) : dt; } meters = Math.max(meters, next); lastOdo = sample.t; }
      points.push({ t: sample.t, active, d: meters, ...sensors, ...(crossed ? { cut: true } : {}) });
      continue;
    }
    if (sample.lat === undefined) continue;
    used += 1;
    const fresh = !filter.at;
    const { verdict, meters: step, seconds } = filter.add(sample);
    if (verdict === 'jump') jumps += 1;
    if (verdict === 'bad' || verdict === 'jump') continue;
    let level: number | undefined;
    if (sample.alt !== undefined) { level = climb.add(sample.alt, Boolean(sample.baro)); hasAlt = true; altMax = Math.max(altMax, level); altMin = Math.min(altMin, level); }
    if (verdict === 'still') continue;
    meters += step;
    if (verdict === 'gap') gapMeters += step;
    if (step && step / seconds >= info.still) moving += seconds;
    points.push({ t: sample.t, active, d: meters, lat: sample.lat, lon: sample.lon!, ...(level === undefined ? {} : { alt: level }), ...sensors, ...(verdict === 'gap' ? { gap: true } : {}), ...(verdict === 'moved-anchor' && (fresh || crossed || points.length) ? { cut: true } : {}) });
  }
  settle(); smoothSpeed(points);
  const elapsed = Math.max(track.end, lastT);
  const paused = pauses.reduce((sum, { from, to }) => sum + Math.max(0, Math.min(to, elapsed) - from), 0);
  const active = Math.max(0, elapsed - paused);
  moving = Math.min(moving || (info.gps ? 0 : active), active);
  const full = splitsBy(points, 1_000, active).filter(({ partial }) => !partial);
  const paces = full.map(({ pace }) => pace!).filter(Number.isFinite);
  const average = paces.reduce((sum, pace) => sum + pace, 0) / (paces.length || 1);
  const maxSpeed = points.reduce((most, { speed }) => Math.max(most, speed ?? 0), 0);
  const summary: RunSummary = {
    meters, elapsed, active, moving, paused,
    pace: meters >= 50 && active > 0 ? active / meters * 1_000 : null, speed: active > 0 ? meters / active : 0, maxSpeed: maxSpeed || null, bestPace: paces.length ? Math.min(...paces) : null,
    up: hasAlt ? Math.round(climb.up) : null, down: hasAlt ? Math.round(climb.down) : null, altMax: hasAlt ? Math.round(altMax) : null, altMin: hasAlt ? Math.round(altMin) : null,
    hr: mean(sums.hr[0]!, sums.hr[1]!), hrMax: sums.hr[2] || null, cad: mean(sums.cad[0]!, sums.cad[1]!), pow: mean(sums.pow[0]!, sums.pow[1]!),
    kcal: weightKg ? runKcal(sport, meters, moving || active, weightKg, hasAlt ? climb.up : 0) : null, gapMeters,
    variation: paces.length >= 3 ? Math.sqrt(paces.reduce((sum, pace) => sum + (pace - average) ** 2, 0) / paces.length) / average * 100 : null,
  };
  return { summary, points, clean: !info.gps || (used > 0 && jumps / used < .05 && gapMeters <= meters * .2) };
}

/** Velocidad en cada punto: metros entre segundos en una ventana de unos 12 s alrededor, sin cruzar pausas. */
function smoothSpeed(points: RunPoint[]): void {
  let from = 0, to = 0, start = 0;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index]!;
    if (point.cut) start = index;
    from = Math.max(from, start);
    while (from < index && points[from]!.t < point.t - 6) from += 1;
    to = Math.max(to, index);
    while (to + 1 < points.length && !points[to + 1]!.cut && points[to + 1]!.t <= point.t + 6) to += 1;
    const seconds = points[to]!.t - points[from]!.t;
    if (seconds >= 3) point.speed = (points[to]!.d - points[from]!.d) / seconds;
  }
}

/** En qué segundo activo se cruzó una distancia: reparte en línea recta entre las dos lecturas que la rodean. */
export function activeAt(points: readonly RunPoint[], d: number, key: 'active' | 't' = 'active'): number {
  let low = 0, high = points.length - 1;
  if (high < 0) return 0;
  while (low < high) { const middle = (low + high) >> 1; if (points[middle]!.d < d) low = middle + 1; else high = middle; }
  const after = points[low]!, before = points[low - 1];
  if (!before || after.d === before.d) return after[key];
  return before[key] + (after[key] - before[key]) * Math.max(0, Math.min(1, (d - before.d) / (after.d - before.d)));
}
function splitOf(points: readonly RunPoint[], from: number, to: number, start: number, end: number): RunSplit {
  const inside = points.filter(({ active, d }) => active >= start && active <= end && d >= from - 1 && d <= to + 1);
  const climb = { up: 0, down: 0 }; let mark: number | undefined;
  for (const { alt } of inside) { if (alt === undefined) continue; if (mark === undefined) { mark = alt; continue; } if (Math.abs(alt - mark) >= 2) { if (alt > mark) climb.up += alt - mark; else climb.down += mark - alt; mark = alt; } }
  const average = (key: 'hr' | 'cad' | 'pow') => { const values = inside.flatMap((point) => point[key] === undefined ? [] : [point[key]!]); return values.length ? { [key]: values.reduce((sum, value) => sum + value, 0) / values.length } : {}; };
  const meters = to - from, seconds = end - start;
  return { from, to, meters, seconds, pace: meters >= 20 ? seconds / meters * 1_000 : null, up: Math.round(climb.up), down: Math.round(climb.down), ...average('hr'), ...average('cad'), ...average('pow') };
}
/** Tramos de `size` metros. Una lectura que cruza varios límites se reparte entre ellos. */
export function splitsBy(points: readonly RunPoint[], size: number, active?: number): RunSplit[] {
  const last = points.at(-1);
  if (!last || size <= 0) return [];
  const out: RunSplit[] = [];
  let start = points[0]!.active;
  for (let from = 0; from + size <= last.d + .01; from += size) { const end = activeAt(points, from + size); out.push(splitOf(points, from, from + size, start, end)); start = end; }
  const from = out.length * size;
  if (last.d - from >= 20) out.push({ ...splitOf(points, from, last.d, start, Math.max(last.active, active ?? 0)), partial: true });
  return out;
}
/** Vueltas marcadas a mano. */
export function splitsByLap(points: readonly RunPoint[], laps: readonly number[], track: RunTrack): RunSplit[] {
  const last = points.at(-1);
  if (!last || !laps.length) return [];
  const activeOf = (t: number) => t - track.pauses.reduce((sum, { from, to }) => sum + Math.max(0, Math.min(t, to) - from) * (t > from ? 1 : 0), 0);
  const metersAt = (t: number) => { let index = points.findIndex((point) => point.t >= t); if (index < 0) index = points.length - 1; const after = points[index]!, before = points[index - 1]; return !before || after.cut || after.t === before.t ? after.d : before.d + (after.d - before.d) * Math.max(0, Math.min(1, (t - before.t) / (after.t - before.t))); };
  const marks = [0, ...[...laps].sort((a, b) => a - b).filter((t) => t > 0 && t < track.end), track.end];
  return marks.slice(1).map((t, index) => splitOf(points, metersAt(marks[index]!), metersAt(t), activeOf(marks[index]!), activeOf(t))).filter(({ meters, seconds }) => meters > 1 || seconds > 5);
}
/** Primera contra segunda mitad de la distancia. */
export function halves(points: readonly RunPoint[]): [RunSplit, RunSplit] | null {
  const last = points.at(-1);
  if (!last || last.d < 400) return null;
  const middle = last.d / 2, at = activeAt(points, middle);
  return [splitOf(points, 0, middle, points[0]!.active, at), splitOf(points, middle, last.d, at, last.active)];
}

/** Calorías por moverse, sin contar el reposo. A pie, ecuaciones metabólicas del ACSM; en bicicleta, MET por velocidad del Compendio de Actividades Físicas. */
export function runKcal(sport: RunSportId, meters: number, seconds: number, weightKg: number, up = 0): number | null {
  const minutes = seconds / 60;
  if (!(minutes > 0) || !(weightKg > 0)) return null;
  const perMinute = meters / minutes, grade = meters > 0 ? Math.min(.25, up / meters) : 0, { family } = RUN_SPORTS[sport];
  if (!meters) return null;
  if (family === 'ride') { const kmh = perMinute * .06, met = kmh < 16 ? 4 : kmh < 19 ? 6.8 : kmh < 22.5 ? 8 : kmh < 25.7 ? 10 : 12; return Math.round((met - 1) * 3.5 * weightKg / 200 * minutes); }
  const oxygen = perMinute > 110 ? .2 * perMinute + .9 * perMinute * grade : .1 * perMinute + 1.8 * perMinute * grade;
  return Math.round(oxygen * weightKg / 1_000 * 5 * minutes);
}
