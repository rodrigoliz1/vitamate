import type { PlanGoal, PlanSession, RunActivity, RunPlan } from './model.js';
import { addDays, between, daysBetween, totalsOf, weekStart, weekday } from './stats.js';
import type { BlockGroup } from './workout.js';

/**
 * Planes de carrera. Reglas fijas y a la vista, siempre del lado prudente:
 * - Arranca de lo que la persona ya corre; sin historial, de un mínimo caminando y corriendo.
 * - Sube como mucho 8 % por semana, y cada cuarta semana baja 25 % para recuperar.
 * - Como mucho una sesión exigente por semana (dos con más de 30 km semanales), nunca en días seguidos a la larga.
 * - La larga no pasa de 35 % de la semana ni de 2.5 horas, y antes de la carrera se descarga.
 * - Lo que no se hizo no se repone. Cansancio, mala sensación o dolor bajan el plan; nunca lo suben.
 * No sustituye a un entrenador ni a un profesional de la salud.
 */
export const PLAN_GOALS: Record<PlanGoal, { name: string; weeks: number; race?: number; /** Metros por semana al llegar. */ peak: number; long: number; /** Metros semanales con los que conviene empezar. */ base: number }> = {
  start: { name: 'Empezar a correr', weeks: 8, peak: 12_000, long: 4_000, base: 0 }, first: { name: 'Completar mi primera carrera', weeks: 8, race: 5_000, peak: 15_000, long: 5_000, base: 0 },
  '5k': { name: 'Preparar 5 km', weeks: 8, race: 5_000, peak: 25_000, long: 8_000, base: 10_000 }, '10k': { name: 'Preparar 10 km', weeks: 10, race: 10_000, peak: 35_000, long: 13_000, base: 15_000 },
  half: { name: 'Preparar medio maratón', weeks: 14, race: 21_097.5, peak: 45_000, long: 18_000, base: 20_000 }, marathon: { name: 'Preparar maratón', weeks: 18, race: 42_195, peak: 60_000, long: 30_000, base: 30_000 },
  endurance: { name: 'Ganar resistencia', weeks: 10, peak: 40_000, long: 14_000, base: 10_000 }, pace: { name: 'Mejorar mi ritmo', weeks: 8, peak: 30_000, long: 10_000, base: 12_000 },
};
export interface PlanInput { goal: PlanGoal; /** Días de la semana disponibles, 0 domingo. */ days: number[]; /** Metros por semana que corre hoy; nulo si no lo sabe. */ weekly: number | null; race?: string; today: string; /** Dijo tener dolor, lesión o una indicación médica. */ limits?: boolean; pace?: number | null }
export type PlanWarning = 'pain' | 'low-base' | 'short-time' | 'few-days' | 'no-history';
const GROWTH = 1.08;
const round = (meters: number) => Math.max(1_000, Math.round(meters / 500) * 500);

export function planWarnings(input: PlanInput): PlanWarning[] {
  const info = PLAN_GOALS[input.goal], out: PlanWarning[] = [];
  if (input.limits) out.push('pain');
  if (input.weekly === null) out.push('no-history');
  if (info.base && (input.weekly ?? 0) < info.base * .8) out.push('low-base');
  if (input.race && daysBetween(input.today, input.race) < info.weeks * 7 * .7) out.push('short-time');
  if (input.days.length < (info.peak > 30_000 ? 4 : 3)) out.push('few-days');
  return out;
}
const time = (kind: 'warm' | 'run' | 'fast' | 'rest' | 'cool', amount: number, pace?: [number, number]) => ({ kind, by: 'time' as const, amount, ...(pace ? { pace } : {}) });
function walkRun(week: number): { groups: BlockGroup[]; seconds: number } {
  // De 1 minuto corriendo a 20 seguidos en ocho semanas.
  const steps: Array<[number, number, number]> = [[8, 60, 90], [7, 90, 90], [6, 120, 90], [5, 180, 90], [4, 300, 90], [3, 480, 120], [2, 600, 120], [1, 1_200, 60]];
  const [times, run, rest] = steps[Math.min(week, steps.length - 1)]!;
  return { groups: [{ times: 1, blocks: [time('warm', 300)] }, { times, blocks: [time('run', run), time('rest', rest)] }, { times: 1, blocks: [time('cool', 300)] }], seconds: 600 + times * (run + rest) };
}
function quality(goal: PlanGoal, week: number, meters: number, pace: number | null): { type: 'intervals' | 'tempo'; name: string; groups: BlockGroup[] } {
  const range = (factor: number): [number, number] | undefined => pace ? [Math.round(pace * factor - 8), Math.round(pace * factor + 8)] : undefined;
  if (week % 2 === 1 || goal === 'half' || goal === 'marathon') { const minutes = Math.min(30, 12 + week * 2); return { type: 'tempo', name: `Ritmo sostenido, ${minutes} min`, groups: [{ times: 1, blocks: [time('warm', 600), time('fast', minutes * 60, range(.93)), time('cool', 600)] }] }; }
  const size = goal === '5k' || goal === 'pace' ? 400 : 800, times = Math.max(4, Math.min(8, Math.round(meters * .5 / size)));
  const target = range(.86);
  return { type: 'intervals', name: `${times} × ${size} m`, groups: [{ times: 1, blocks: [time('warm', 600)] }, { times, blocks: [{ kind: 'fast', by: 'distance', amount: size, ...(target ? { pace: target } : {}) }, time('rest', size / 400 * 90)] }, { times: 1, blocks: [time('cool', 600)] }] };
}

export function buildPlan(id: string, input: PlanInput): RunPlan {
  const info = PLAN_GOALS[input.goal], days = [...new Set(input.days)].sort((a, b) => a - b);
  const first = weekday(input.today) === 1 ? input.today : addDays(weekStart(input.today), 7);
  const room = input.race ? Math.ceil((daysBetween(first, input.race) + 1) / 7) : info.weeks;
  const weeks = Math.max(1, Math.min(24, input.race ? room : info.weeks));
  const beginner = (input.goal === 'start' || input.goal === 'first') && (input.weekly ?? 0) < 8_000;
  const taper = input.race ? info.race! >= 40_000 ? 3 : info.race! >= 20_000 ? 2 : 1 : 0;
  const sessions: PlanSession[] = [];
  let volume = Math.max(6_000, Math.min(input.weekly ?? 6_000, info.peak)), top = volume;
  for (let week = 0; week < weeks; week += 1) {
    const monday = addDays(first, week * 7), left = weeks - week, easy = week % 4 === 3;
    const tapering = input.race !== undefined && left <= taper;
    let target = easy ? volume * .75 : volume;
    if (tapering) target = top * (left === 1 ? .45 : left === 2 ? .65 : .8);
    else if (!easy) { top = Math.max(top, volume); volume = Math.min(info.peak, volume * GROWTH); }
    if (input.limits) target = Math.min(target, Math.max(6_000, input.weekly ?? 6_000));
    const order = days.map((day) => addDays(monday, (day + 6) % 7)).sort().filter((day) => !input.race || day < addDays(input.race, -1));
    // La larga va en el último día disponible; la exigente, lo más lejos posible de ella.
    const longDay = order.at(-1), hardDay = order.length >= 3 ? order.find((day) => daysBetween(day, longDay!) >= 2 && daysBetween(day, longDay!) <= 5) : undefined;
    const pace = input.pace ?? null;
    const allowed = !input.limits && !beginner && !easy && week >= 2;
    const long = Math.min(info.long, target * (order.length <= 2 ? .55 : .35), pace ? 9_000 / (pace * 1.15) * 1_000 : Infinity), rest = order.length > 1 ? (target - long) / (order.length - 1) : 0;
    order.forEach((day, index) => {
      const session = (value: Omit<PlanSession, 'id' | 'day'>) => sessions.push({ id: `${week}-${index}`, day, ...value });
      if (beginner) { const mix = walkRun(Math.floor(week * 8 / weeks)); session({ type: 'walk', name: 'Correr y caminar', seconds: mix.seconds, workout: mix.groups, tip: 'Corre despacio, a un ritmo en el que puedas hablar. Si te falta el aire, camina más.' }); return; }
      if (day === longDay && order.length > 1) { session({ type: 'long', name: 'Salida larga', meters: round(long), tip: 'Suave de principio a fin. Importa la distancia, no el ritmo.' }); return; }
      if (day === hardDay && allowed) { const hard = quality(input.goal, week, rest, pace); session({ type: hard.type, name: hard.name, workout: hard.groups, tip: 'Si llegas con cansancio o molestias, cámbiala por una salida suave.' }); return; }
      session({ type: 'easy', name: 'Salida suave', meters: round(Math.min(rest, 12_000)), tip: 'Deberías poder conversar mientras corres.' });
    });
  }
  if (input.race && info.race) sessions.push({ id: 'race', day: input.race, type: 'race', name: 'Día de la carrera', meters: info.race, tip: 'Sal más despacio de lo que te pida el cuerpo.' });
  return { id, goal: input.goal, at: new Date().toISOString(), days, weekly: input.weekly ?? 0, sessions, log: [], ...(input.race ? { race: input.race } : {}) };
}

/** Marca lo que ya se hizo: una actividad por sesión, el mismo día o uno antes o después. */
export function matchPlan(plan: RunPlan, runs: readonly RunActivity[]): RunPlan {
  const used = new Set(plan.sessions.flatMap(({ done }) => done ?? []));
  const own = runs.filter(({ sport }) => sport === 'run' || sport === 'track' || sport === 'trail' || sport === 'treadmill' || sport === 'walk');
  const sessions = plan.sessions.map((session) => {
    if (session.done || session.skipped || session.type === 'rest') return session;
    const found = [0, 1, -1].flatMap((shift) => own.filter((run) => !used.has(run.id) && daysBetween(session.day, localDay(run.at)) === shift && (run.plan === plan.id || enough(session, run)))).at(0);
    if (!found) return session;
    used.add(found.id); return { ...session, done: found.id };
  });
  return { ...plan, sessions };
}
const localDay = (at: string) => { const date = new Date(at); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const enough = (session: PlanSession, run: RunActivity) => session.meters ? run.summary.meters >= session.meters * .6 : run.summary.active >= (session.seconds ?? 1_200) * .6;

export interface PlanReview { plan: RunPlan; change: 'none' | 'lighter' | 'paused'; why: string | null }
/** Revisa los últimos siete días y, si hace falta, aligera lo que viene. Nunca agrega. */
export function reviewPlan(plan: RunPlan, runs: readonly RunActivity[], today: string, pain = false): PlanReview {
  const current = matchPlan(plan, runs);
  const note = (what: string, patch: Partial<RunPlan>, change: 'lighter' | 'paused'): PlanReview => ({ plan: { ...current, ...patch, log: [...current.log, { at: new Date().toISOString(), what }].slice(-40) }, change, why: what });
  if (pain) return note('Pausaste el plan por dolor o molestia. Retómalo cuando ya no la sientas; si sigue o empeora, consulta a un profesional de la salud.', { paused: true }, 'paused');
  const last = current.log.at(-1);
  if (current.paused || (last && Date.now() - Date.parse(last.at) < 6 * 86_400_000)) return { plan: current, change: 'none', why: null };
  const week = between(runs, addDays(today, -6), today), due = current.sessions.filter(({ day, type }) => day < today && day >= addDays(today, -7) && type !== 'rest');
  const hard = week.filter(({ effort, type }) => (effort ?? 0) >= 9 && type !== 'race').length, bad = week.filter(({ feel }) => feel !== undefined && feel <= 2).length, missed = due.filter(({ done }) => !done).length;
  const usual = totalsOf(between(runs, addDays(today, -34), addDays(today, -7))).meters / 4, extra = usual > 5_000 && totalsOf(week).meters > usual * 1.5;
  const why = bad >= 2 ? 'Tus últimas salidas se sintieron mal, así que la próxima semana es más ligera.' : hard >= 2 ? 'Anotaste un esfuerzo muy alto en varias salidas, así que la próxima semana es más ligera.' : extra ? 'Corriste bastante más de lo habitual, así que la próxima semana es más ligera.' : due.length >= 2 && missed >= Math.ceil(due.length * .6) ? 'Esta semana no se pudo. No hay que reponerla: la siguiente es más ligera para retomar.' : null;
  if (!why) return { plan: current, change: 'none', why: null };
  const until = addDays(today, 7);
  const sessions = current.sessions.map((session): PlanSession => session.done || session.day < today || session.day > until || session.type === 'race' ? session
    : session.type === 'intervals' || session.type === 'tempo' ? { id: session.id, day: session.day, type: 'recovery', name: 'Salida de recuperación', seconds: 1_800, tip: 'Muy suave. Descansar también cuenta.' }
      : session.meters ? { ...session, meters: round(session.meters * .75) } : session);
  return note(why, { sessions }, 'lighter');
}
