import type { RunPoint } from './analyze.js';
import { bearing, between, measure, metersBetween, onLeg, turn, type Spot } from './geo.js';

/** Sigue una línea prevista: cuánto falta y si ya se salió. Sirve para rutas y para segmentos en vivo. */
export class LineFollower {
  readonly line: readonly Spot[]; readonly sums: number[]; readonly total: number;
  /** Metros avanzados sobre la línea. */
  done = 0; away = 0; off = false;
  private lost = 0;
  private started = false;
  constructor(line: readonly Spot[]) { this.line = line; this.sums = measure(line); this.total = this.sums.at(-1) ?? 0; }

  /** Busca hacia adelante para no brincar en rutas que se cruzan o regresan por la misma calle. */
  private near(spot: Spot, from: number, to: number): { away: number; d: number } {
    let best = { away: Infinity, d: from };
    for (let index = 1; index < this.line.length; index += 1) {
      if (this.sums[index]! < from || this.sums[index - 1]! > to) continue;
      const { away, at } = onLeg(spot, this.line[index - 1]!, this.line[index]!);
      const d = this.sums[index - 1]! + (this.sums[index]! - this.sums[index - 1]!) * at;
      // Ante un empate, lo más cercano a lo ya recorrido.
      if (away < best.away - 3) best = { away, d };
    }
    return best;
  }
  /** Devuelve qué cambió: se salió, volvió o llegó. */
  add(spot: Spot, acc = 5): 'off' | 'back' | 'end' | null {
    if (this.line.length < 2) return null;
    let hit = this.near(spot, this.done - 40, this.started ? this.done + 250 : this.total);
    if (hit.away > 40 && this.started) { const anywhere = this.near(spot, this.done, this.total); if (anywhere.away <= 20) hit = anywhere; }
    this.away = hit.away;
    const limit = Math.max(40, acc * 2);
    if (hit.away <= Math.max(25, acc * 1.5)) {
      this.lost = 0; this.started = true; this.done = Math.max(this.done, hit.d);
      if (this.off) { this.off = false; return 'back'; }
      return this.total - this.done <= 15 ? 'end' : null;
    }
    // Tres lecturas seguidas lejos: una sola es ruido.
    if (hit.away > limit && this.started) { this.lost += 1; if (this.lost === 3 && !this.off) { this.off = true; return 'off'; } }
    return null;
  }
  get left(): number { return Math.max(0, this.total - this.done); }
  /** Punto de la línea al que conviene volver. */
  get target(): Spot { let index = this.sums.findIndex((sum) => sum >= this.done); if (index < 0) index = this.line.length - 1; return this.line[index]!; }
}

export interface Corner { /** Metros desde el inicio de la ruta. */ d: number; side: 'left' | 'right' | 'back' }
/** Giros de una ruta, por la forma del trazo: cambios de rumbo de 50° o más entre los 20 m de antes y los 20 de después. Una curva larga no cuenta. */
export function cornersOf(line: readonly Spot[], sums: readonly number[] = measure(line)): Corner[] {
  const total = sums.at(-1) ?? 0, REACH = 20, out: Array<Corner & { size: number }> = [];
  let leg = 1;
  const at = (d: number, from: number): Spot => { let index = from; while (index > 1 && sums[index - 1]! > d) index -= 1; while (index < line.length - 1 && sums[index]! < d) index += 1; const size = sums[index]! - sums[index - 1]!; return between(line[index - 1]!, line[index]!, size ? (d - sums[index - 1]!) / size : 0); };
  for (let d = REACH; d <= total - REACH; d += 5) {
    while (leg < line.length - 1 && sums[leg]! < d) leg += 1;
    const here = at(d, leg), change = ((bearing(here, at(d + REACH, leg)) - bearing(at(d - REACH, leg), here) + 540) % 360) - 180, size = Math.abs(change);
    if (size < 50) continue;
    const corner = { d, size, side: size > 150 ? 'back' as const : change > 0 ? 'right' as const : 'left' as const }, last = out.at(-1);
    if (last && d - last.d <= 30) { if (size > last.size) out[out.length - 1] = corner; } else out.push(corner);
  }
  return out.map(({ d, side }) => ({ d, side }));
}

// ---------- VITA SEGMENTS ----------

export interface SegmentLine { id: string; line: readonly Spot[] }
export interface SegmentMatch { id: string; /** Tiempo de reloj del tramo. */ seconds: number; /** Cuándo empezó, en segundos de la actividad. */ at: number; from: number; to: number; coverage: number }
export const SEGMENT = { min: 200, max: 50_000, /** Ancho del corredor, en metros. */ away: 30, coverage: .9, length: .15, angle: 60 };

/** Momento exacto en que el recorrido pasa más cerca de un punto, entre dos lecturas. */
function passes(points: readonly RunPoint[], spot: Spot, away: number): Array<{ index: number; t: number; d: number }> {
  const out: Array<{ index: number; t: number; d: number; away: number }> = [];
  let open = false;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!, b = points[index]!;
    if (b.cut || a.lat === undefined || b.lat === undefined) { open = false; continue; }
    const leg = onLeg(spot, a as Required<RunPoint>, b as Required<RunPoint>);
    if (leg.away > away) { open = false; continue; }
    const hit = { index, t: a.t + (b.t - a.t) * leg.at, d: a.d + (b.d - a.d) * leg.at, away: leg.away };
    if (!open) out.push(hit); else if (leg.away < out[out.length - 1]!.away) out[out.length - 1] = hit;
    open = true;
  }
  return out;
}
/**
 * Un segmento cuenta sólo si se recorrió de verdad: pasó por el inicio, luego por el final, en el mismo sentido,
 * con un largo parecido (±15 %) y cubriendo al menos 90 % de sus puntos en orden. Tocar un punto no basta.
 */
export function matchSegment(points: readonly RunPoint[], segment: SegmentLine, tolerance = SEGMENT.away): SegmentMatch[] {
  const { line } = segment;
  if (line.length < 2) return [];
  const sums = measure(line), total = sums.at(-1)!;
  if (total < SEGMENT.min * .9) return [];
  const starts = passes(points, line[0]!, tolerance), ends = passes(points, line[line.length - 1]!, tolerance);
  const out: SegmentMatch[] = [];
  for (const start of starts) {
    const end = ends.find((candidate) => candidate.d - start.d >= total * (1 - SEGMENT.length) && candidate.d - start.d <= total * (1 + SEGMENT.length) + tolerance);
    if (!end || out.some((match) => start.t < match.at + match.seconds)) continue;
    const between = points.slice(start.index - 1, end.index + 1);
    if (between.slice(1).some(({ cut, gap }) => cut || gap)) continue;
    // Se revisa en orden cada trozo de unos 20 m del segmento.
    const marks = Math.max(10, Math.min(400, Math.round(total / 20)));
    let covered = 0, cursor = 1;
    for (let mark = 0; mark <= marks; mark += 1) {
      const d = total * mark / marks; let leg = sums.findIndex((sum) => sum >= d); if (leg < 1) leg = 1;
      const a = line[leg - 1]!, b = line[leg]!, part = sums[leg]! - sums[leg - 1]!, spot = part ? { lat: a.lat + (b.lat - a.lat) * (d - sums[leg - 1]!) / part, lon: a.lon + (b.lon - a.lon) * (d - sums[leg - 1]!) / part } : a;
      for (let index = cursor; index < between.length; index += 1) {
        const from = between[index - 1] as Required<RunPoint>, to = between[index] as Required<RunPoint>;
        if (onLeg(spot, from, to).away > tolerance) { if (to.d - start.d > d + 120) break; continue; }
        if (turn(bearing(a, b), bearing(from, to)) > SEGMENT.angle && metersBetween(from, to) > 4 && part > 8) continue;
        covered += 1; cursor = index; break;
      }
    }
    const coverage = covered / (marks + 1);
    if (coverage >= SEGMENT.coverage && end.t > start.t) out.push({ id: segment.id, seconds: end.t - start.t, at: start.t, from: start.d, to: end.d, coverage });
  }
  return out;
}

export type EffortProblem = 'vehicle' | 'gps' | 'source' | 'impossible';
/** Motivos para no clasificar. No acusa a nadie: el esfuerzo sigue en su historial personal. */
export function effortProblems(points: readonly RunPoint[], match: SegmentMatch, family: 'run' | 'walk' | 'ride', source: string): EffortProblem[] {
  const meters = match.to - match.from, speed = meters / match.seconds, out: EffortProblem[] = [];
  const inside = points.filter(({ d }) => d >= match.from && d <= match.to), speeds = inside.flatMap((point) => point.speed ?? []).sort((a, b) => a - b);
  const usual = { run: meters < 1_000 ? 8.6 : meters < 5_000 ? 7.4 : 6.6, walk: 3.4, ride: meters < 1_000 ? 20 : 17 }[family];
  if (speed > usual) out.push(speed > usual * 1.5 ? 'vehicle' : 'impossible');
  const peak = speeds[Math.floor(speeds.length * .95)] ?? 0;
  if (!out.length && peak > { run: 9.5, walk: 4, ride: 24 }[family]) out.push('vehicle');
  const step = inside.length > 1 ? (inside.at(-1)!.t - inside[0]!.t) / (inside.length - 1) : Infinity;
  if (step > 20 || match.coverage < .93) out.push('gps');
  // Una velocidad idéntica todo el camino no la hace una persona: es un archivo fabricado.
  if (speeds.length > 30 && (speeds[Math.floor(speeds.length * .9)]! - speeds[Math.floor(speeds.length * .1)]!) < .03) out.push('gps');
  if (source === 'manual' || source === 'file') out.push('source');
  return [...new Set(out)];
}
