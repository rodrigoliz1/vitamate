/** Entrenamientos por bloques. */
export type BlockKind = 'warm' | 'run' | 'fast' | 'rest' | 'cool';
export const BLOCKS: Record<BlockKind, { name: string; /** Lo que dice la voz. */ say: [string, string] }> = {
  warm: { name: 'Calentamiento', say: ['Calentamiento', 'Warm up'] }, run: { name: 'Carrera suave', say: ['Carrera suave', 'Easy run'] }, fast: { name: 'Intervalo', say: ['Intervalo', 'Interval'] },
  rest: { name: 'Recuperación', say: ['Recuperación', 'Recovery'] }, cool: { name: 'Enfriamiento', say: ['Enfriamiento', 'Cool down'] },
};
/** `by: 'open'`: termina cuando la persona marca la vuelta. `pace`: de rápido a lento, s/km. */
export interface RunBlock { kind: BlockKind; by: 'time' | 'distance' | 'open'; amount: number; pace?: [number, number] }
/** Un grupo se repite completo: 6 × (intervalo + recuperación). */
export interface BlockGroup { times: number; blocks: RunBlock[] }
export interface RunWorkout { id: string; name: string; groups: BlockGroup[]; sport?: string }
export interface WorkoutStep extends RunBlock { round: number; rounds: number }

export const flattenWorkout = (workout: Pick<RunWorkout, 'groups'>): WorkoutStep[] => workout.groups.flatMap(({ times, blocks }) => Array.from({ length: Math.max(1, Math.min(50, times)) }, (_, round) => blocks.map((block) => ({ ...block, round: round + 1, rounds: times }))).flat()).slice(0, 300);
/** Tiempo y distancia aproximados, con el ritmo del bloque o el habitual de la persona. */
export function workoutTotals(workout: Pick<RunWorkout, 'groups'>, usualPace = 390): { seconds: number; meters: number } {
  return flattenWorkout(workout).reduce((sum, { kind, by, amount, pace }) => {
    const speed = pace ? (pace[0] + pace[1]) / 2 : usualPace * { warm: 1.12, run: 1, fast: .85, rest: 1.35, cool: 1.15 }[kind];
    return by === 'time' ? { seconds: sum.seconds + amount, meters: sum.meters + amount / speed * 1_000 } : by === 'distance' ? { seconds: sum.seconds + amount / 1_000 * speed, meters: sum.meters + amount } : sum;
  }, { seconds: 0, meters: 0 });
}
/** Lleva la cuenta del bloque en curso. El tiempo se detiene en pausa: usa segundos activos. */
export class WorkoutRunner {
  readonly steps: WorkoutStep[];
  index = 0; done = false;
  private startTime = 0; private startMeters = 0;
  constructor(workout: Pick<RunWorkout, 'groups'>) { this.steps = flattenWorkout(workout); this.done = !this.steps.length; }
  get step(): WorkoutStep | null { return this.done ? null : this.steps[this.index] ?? null; }
  /** Devuelve los bloques que empezaron. Lo que sobra de uno pasa al siguiente. */
  update(active: number, meters: number): WorkoutStep[] {
    const begun: WorkoutStep[] = [];
    for (let step = this.step; step && step.by !== 'open'; step = this.step) {
      const used = step.by === 'time' ? active - this.startTime : meters - this.startMeters;
      if (used < step.amount) break;
      this.startTime = step.by === 'time' ? this.startTime + step.amount : active;
      this.startMeters = step.by === 'distance' ? this.startMeters + step.amount : meters;
      this.advance(begun);
    }
    return begun;
  }
  /** La persona marcó vuelta: pasa al siguiente bloque. */
  skip(active: number, meters: number): WorkoutStep[] { const begun: WorkoutStep[] = []; if (!this.done) { this.startTime = active; this.startMeters = meters; this.advance(begun); } return begun; }
  private advance(begun: WorkoutStep[]) { this.index += 1; if (this.index >= this.steps.length) this.done = true; else begun.push(this.steps[this.index]!); }
  progress(active: number, meters: number): { left: number; ratio: number } | null {
    const step = this.step;
    if (!step) return null;
    if (step.by === 'open') return { left: 0, ratio: 0 };
    const used = step.by === 'time' ? active - this.startTime : meters - this.startMeters;
    return { left: Math.max(0, step.amount - used), ratio: Math.max(0, Math.min(1, used / step.amount)) };
  }
}
/** Plantillas de arranque. */
export const RUN_TEMPLATES: RunWorkout[] = [
  { id: 'walk-run', name: 'Correr y caminar', groups: [{ times: 1, blocks: [{ kind: 'warm', by: 'time', amount: 300 }] }, { times: 8, blocks: [{ kind: 'run', by: 'time', amount: 60 }, { kind: 'rest', by: 'time', amount: 90 }] }, { times: 1, blocks: [{ kind: 'cool', by: 'time', amount: 300 }] }] },
  { id: 'short', name: 'Intervalos cortos', groups: [{ times: 1, blocks: [{ kind: 'warm', by: 'time', amount: 600 }] }, { times: 6, blocks: [{ kind: 'fast', by: 'distance', amount: 400 }, { kind: 'rest', by: 'time', amount: 90 }] }, { times: 1, blocks: [{ kind: 'cool', by: 'time', amount: 300 }] }] },
  { id: 'long', name: 'Intervalos de 1 km', groups: [{ times: 1, blocks: [{ kind: 'warm', by: 'time', amount: 600 }] }, { times: 4, blocks: [{ kind: 'fast', by: 'distance', amount: 1_000 }, { kind: 'rest', by: 'time', amount: 150 }] }, { times: 1, blocks: [{ kind: 'cool', by: 'time', amount: 600 }] }] },
  { id: 'tempo', name: 'Ritmo sostenido', groups: [{ times: 1, blocks: [{ kind: 'warm', by: 'time', amount: 600 }, { kind: 'fast', by: 'time', amount: 1_200 }, { kind: 'cool', by: 'time', amount: 600 }] }] },
];
