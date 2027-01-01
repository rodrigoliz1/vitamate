import type { RunAnalysis, RunPoint } from './analyze.js';
import { RUN_SPORTS, type RunSportId } from './sports.js';

/** Distancias clásicas. `best`: tiempo que nadie ha bajado con holgura; algo más rápido es un error del GPS, no una marca. */
export const RUN_DISTANCES = [
  { id: '400', meters: 400, name: '400 m', best: 43 }, { id: '1k', meters: 1_000, name: '1 km', best: 131 }, { id: 'mile', meters: 1_609.344, name: '1 milla', best: 223 },
  { id: '5k', meters: 5_000, name: '5 km', best: 755 }, { id: '10k', meters: 10_000, name: '10 km', best: 1_571 }, { id: '15k', meters: 15_000, name: '15 km', best: 2_460 },
  { id: 'half', meters: 21_097.5, name: 'Medio maratón', best: 3_440 }, { id: '30k', meters: 30_000, name: '30 km', best: 5_150 }, { id: 'marathon', meters: 42_195, name: 'Maratón', best: 7_230 },
] as const;
export type RunDistanceId = typeof RUN_DISTANCES[number]['id'];
export interface RunEffort { id: RunDistanceId; seconds: number; /** Dónde empezó, en metros. */ from: number }

/**
 * Mejor tiempo para cada distancia dentro de una actividad. Cuenta el reloj completo, pausas incluidas: detenerse no mejora una marca.
 * Se descarta lo que cruza un hueco de señal o un salto, y lo que sería más rápido que cualquier persona.
 */
export function bestEfforts(points: readonly RunPoint[], sport: RunSportId): RunEffort[] {
  const last = points.at(-1);
  if (RUN_SPORTS[sport].family !== 'run' || !last) return [];
  const broken = points.flatMap((point, index) => (point.gap ? [[points[index - 1]?.d ?? 0, point.d] as const] : []));
  return RUN_DISTANCES.flatMap(({ id, meters, best }) => {
    if (last.d < meters) return [];
    let found: RunEffort | null = null, head = 0;
    for (const end of points) {
      const from = end.d - meters;
      if (from < 0) continue;
      while (head + 1 < points.length && points[head + 1]!.d <= from) head += 1;
      const a = points[head]!, b = points[head + 1] ?? a;
      const start = b.d > a.d ? a.t + (b.t - a.t) * ((from - a.d) / (b.d - a.d)) : a.t;
      const seconds = end.t - start;
      if (seconds < best || (found && seconds >= found.seconds) || broken.some(([x, y]) => y > from && x < end.d)) continue;
      found = { id, seconds, from };
    }
    return found ? [found] : [];
  });
}

/** Cómo se sabe un récord. */
export type RecordProof = 'gps' | 'manual' | 'verified';
export type RunRecordId = RunDistanceId | 'longest' | 'climb' | 'pace' | 'time';
export interface RunRecord { id: RunRecordId; value: number; activity: string | null; at: string; proof: RecordProof; event?: string }
export interface RecordSource { id: string; at: string; sport: RunSportId; clean: boolean; meters: number; active: number; up: number | null; pace: number | null; efforts: RunEffort[] }
const better = (id: RunRecordId, a: number, b: number) => id === 'longest' || id === 'climb' || id === 'time' ? a > b : a < b;
/** Mejores marcas de toda la historia, con la actividad de donde salió cada una. */
export function personalRecords(activities: readonly RecordSource[], manual: readonly RunRecord[] = []): RunRecord[] {
  const best = new Map<RunRecordId, RunRecord>();
  const offer = (record: RunRecord) => { const now = best.get(record.id); if (!now || better(record.id, record.value, now.value)) best.set(record.id, record); };
  for (const run of [...activities].sort((a, b) => a.at.localeCompare(b.at))) {
    if (RUN_SPORTS[run.sport].family !== 'run' || !run.clean) continue;
    const from = { activity: run.id, at: run.at, proof: 'gps' as const };
    if (RUN_SPORTS[run.sport].gps) run.efforts.forEach(({ id, seconds }) => offer({ id, value: seconds, ...from }));
    if (run.meters >= 400) { offer({ id: 'longest', value: run.meters, ...from }); offer({ id: 'time', value: run.active, ...from }); }
    if (run.up) offer({ id: 'climb', value: run.up, ...from });
    if (run.pace && run.meters >= 3_000) offer({ id: 'pace', value: run.pace, ...from });
  }
  manual.forEach(offer);
  const order: RunRecordId[] = [...RUN_DISTANCES.map(({ id }) => id), 'longest', 'time', 'climb', 'pace'];
  return order.flatMap((id) => best.get(id) ?? []);
}
/** Récords que esta actividad acaba de mejorar. La primera vez en una distancia también cuenta. */
export function newRecords(run: RecordSource, before: readonly RecordSource[], manual: readonly RunRecord[] = []): Array<RunRecord & { previous: number | null }> {
  const old = new Map(personalRecords(before, manual).map((record) => [record.id, record.value]));
  return personalRecords([...before, run], manual).filter(({ activity }) => activity === run.id).map((record) => ({ ...record, previous: old.get(record.id) ?? null }));
}
export const sourceOf = (id: string, at: string, sport: RunSportId, { summary, points, clean }: RunAnalysis): RecordSource => ({ id, at, sport, clean, meters: summary.meters, active: summary.active, up: summary.up, pace: summary.pace, efforts: clean ? bestEfforts(points, sport) : [] });
