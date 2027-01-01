import { amount, count, id, list, text } from './clean.js';
import type { TrainingDay, TrainingExercise, TrainingPlan, TrainingWeekPlan } from './types.js';

export type ExerciseGroup = 'legs' | 'glutes' | 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'cardio' | 'mobility' | 'functional';
export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'band' | 'kettlebell' | 'bench' | 'none';
export interface CatalogExercise { slug: string; name: string; group: ExerciseGroup; equipment: Equipment; timed?: boolean }
const of = (group: ExerciseGroup, equipment: Equipment, ...names: Array<[slug: string, name: string, timed?: true]>): CatalogExercise[] => names.map(([slug, name, timed]) => ({ slug, name, group, equipment, ...(timed ? { timed } : {}) }));
/** Los del catálogo de VITAMATE conservan su identificador: comparten historial, técnica y video con los planes propios. */
export const PRO_EXERCISES: readonly CatalogExercise[] = [
  ...of('legs', 'barbell', ['squat', 'Sentadilla con barra'], ['romanian-deadlift', 'Peso muerto rumano'], ['front-squat', 'Sentadilla frontal'], ['deadlift', 'Peso muerto convencional']),
  ...of('legs', 'machine', ['leg-press', 'Prensa de pierna'], ['leg-extension', 'Extensión de pierna'], ['leg-curl', 'Curl femoral'], ['standing-calf-raise', 'Elevación de pantorrilla de pie'], ['hack-squat', 'Sentadilla hack']),
  ...of('legs', 'dumbbell', ['goblet-squat', 'Sentadilla goblet'], ['reverse-lunge', 'Zancada hacia atrás'], ['split-squat', 'Sentadilla dividida'], ['walking-lunge', 'Zancada caminando'], ['step-up', 'Subida al banco']),
  ...of('legs', 'bodyweight', ['bodyweight-squat', 'Sentadilla sin peso'], ['wall-sit', 'Sentadilla isométrica en pared', true], ['home-reverse-lunge', 'Zancada hacia atrás en casa']),
  ...of('glutes', 'barbell', ['hip-thrust', 'Empuje de cadera con barra']), ...of('glutes', 'bodyweight', ['glute-bridge', 'Puente de glúteo']), ...of('glutes', 'cable', ['cable-kickback', 'Patada de glúteo en polea']), ...of('glutes', 'band', ['band-lateral-walk', 'Caminata lateral con banda'], ['clamshell', 'Apertura de cadera con banda']),
  ...of('chest', 'barbell', ['incline-barbell-press', 'Press inclinado con barra'], ['chest-press', 'Press de pecho plano']), ...of('chest', 'dumbbell', ['dumbbell-press', 'Press de pecho con mancuernas'], ['dumbbell-fly', 'Aperturas con mancuernas']), ...of('chest', 'bodyweight', ['push-up', 'Lagartijas'], ['chair-triceps-dip', 'Fondos en silla']), ...of('chest', 'cable', ['cable-crossover', 'Cruce de poleas']),
  ...of('back', 'barbell', ['row', 'Remo con barra']), ...of('back', 'machine', ['lat-pulldown', 'Jalón al pecho']), ...of('back', 'cable', ['seated-row', 'Remo sentado en polea'], ['face-pull', 'Jalón a la cara']), ...of('back', 'dumbbell', ['one-arm-row', 'Remo a una mano']), ...of('back', 'bodyweight', ['pull-up', 'Dominadas'], ['inverted-row', 'Remo invertido'], ['superman', 'Extensión de espalda en el piso']),
  ...of('shoulders', 'barbell', ['shoulder-press', 'Press militar']), ...of('shoulders', 'dumbbell', ['lateral-raise', 'Elevación lateral'], ['dumbbell-shoulder-press', 'Press de hombro con mancuernas'], ['rear-delt-fly', 'Vuelos posteriores']), ...of('shoulders', 'bodyweight', ['pike-push-up', 'Flexión en pica']), ...of('shoulders', 'band', ['external-rotation', 'Rotación externa con banda']),
  ...of('arms', 'barbell', ['barbell-curl', 'Curl con barra']), ...of('arms', 'dumbbell', ['hammer-curl', 'Curl martillo'], ['overhead-triceps', 'Extensión de tríceps sobre la cabeza']), ...of('arms', 'cable', ['triceps-pressdown', 'Extensión de tríceps en polea']),
  ...of('core', 'bodyweight', ['plank', 'Plancha', true], ['side-plank', 'Plancha lateral', true], ['dead-bug', 'Bicho muerto'], ['bird-dog', 'Perro de caza'], ['hollow-hold', 'Posición hueca', true], ['mountain-climber', 'Escaladores', true]), ...of('core', 'cable', ['kneeling-cable-crunch', 'Crunch arrodillado en polea'], ['pallof-press', 'Press Pallof']),
  ...of('cardio', 'none', ['run-easy', 'Carrera suave', true], ['run-intervals', 'Intervalos de carrera', true], ['run-tempo', 'Carrera a ritmo sostenido', true], ['brisk-walk', 'Caminata rápida', true], ['cycling', 'Ciclismo', true], ['rowing', 'Remo en máquina', true], ['jump-rope', 'Saltar la cuerda', true], ['swim', 'Natación', true]),
  ...of('mobility', 'none', ['cat-cow', 'Gato y vaca', true], ['hip-flexor-stretch', 'Estiramiento de flexor de cadera', true], ['hamstring-stretch', 'Estiramiento de femoral', true], ['thoracic-rotation', 'Rotación torácica', true], ['ankle-mobility', 'Movilidad de tobillo', true], ['childs-pose', 'Postura del niño', true], ['world-greatest-stretch', 'Estiramiento completo de cadera y espalda', true]),
  ...of('functional', 'kettlebell', ['kettlebell-swing', 'Balanceo con kettlebell'], ['farmer-carry', 'Caminata con carga', true], ['turkish-get-up', 'Levantada turca']), ...of('functional', 'bodyweight', ['burpee', 'Burpees'], ['box-jump', 'Salto al cajón'], ['bear-crawl', 'Gateo de oso', true]),
];
export const proExercise = (slug: string): CatalogExercise | undefined => PRO_EXERCISES.find((one) => one.slug === slug);

const slugOf = (value: unknown, name: string): string => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value) ? value : `pro-${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'ejercicio'}`;
function exercise(value: unknown): TrainingExercise | null {
  const raw = value as Partial<TrainingExercise>, name = text(raw?.name, 120);
  if (!name) return null;
  const low = count(raw.repsMin, 1, 200), high = count(raw.repsMax, 1, 200);
  return {
    id: id(raw.id), slug: slugOf(raw.slug, name), name, sets: count(raw.sets, 1, 20) ?? 3, repsMin: low ?? high, repsMax: high === null ? low : Math.max(high, low ?? high), seconds: count(raw.seconds, 1, 21600),
    loadKg: amount(raw.loadKg, 0, 1000), rpe: amount(raw.rpe, 1, 10), rir: count(raw.rir, 0, 10), tempo: text(raw.tempo, 20), restSeconds: count(raw.restSeconds, 0, 1800) ?? 90, note: text(raw.note, 600),
    alternatives: list(raw.alternatives, 5, (one) => { const other = text((one as { name?: unknown })?.name, 120); return other ? { slug: slugOf((one as { slug?: unknown }).slug, other), name: other } : null; }),
  };
}
function trainingDay(value: unknown): TrainingDay | null {
  const raw = value as Partial<TrainingDay>, name = text(raw?.name, 80);
  return name ? { id: id(raw.id), name, weekday: count(raw.weekday, 0, 6), minutes: count(raw.minutes, 5, 300) ?? 60, warmup: text(raw.warmup, 800), cooldown: text(raw.cooldown, 800), exercises: list(raw.exercises, 30, exercise) } : null;
}
export const TRAINING_WEEKS = 26;
export function cleanTraining(value: unknown): TrainingPlan | null {
  const raw = value as Partial<TrainingPlan> | null;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.weeks) || !raw.weeks.length || raw.weeks.length > TRAINING_WEEKS) return null;
  return { goal: text(raw.goal, 200), notes: text(raw.notes, 4000), weeks: raw.weeks.map((week) => ({ label: text((week as TrainingWeekPlan)?.label, 60), days: list((week as TrainingWeekPlan)?.days, 7, trainingDay) })) };
}
export const emptyTraining = (): TrainingPlan => ({ goal: '', notes: '', weeks: [{ label: '', days: [] }] });

/** Repite la última semana con un poco más de carga, redondeada a 0.5 kg. Es un punto de partida para editar. */
export function nextWeek(plan: TrainingPlan, percent: number, newId: () => string): TrainingPlan {
  if (plan.weeks.length >= TRAINING_WEEKS) return plan;
  const last = plan.weeks[plan.weeks.length - 1];
  return { ...plan, weeks: [...plan.weeks, { label: '', days: last.days.map((day) => ({ ...day, id: newId(), exercises: day.exercises.map((one) => ({ ...one, id: newId(), loadKg: one.loadKg === null ? null : Math.round(one.loadKg * (1 + percent / 100) * 2) / 2 })) })) }] };
}
export interface TrainingWarning { code: 'empty_week' | 'empty_day' | 'no_dose' | 'load_jump' | 'no_rest'; week: number; detail: string }
export function trainingWarnings(plan: TrainingPlan): TrainingWarning[] {
  const found: TrainingWarning[] = [];
  plan.weeks.forEach((week, index) => {
    if (!week.days.length) found.push({ code: 'empty_week', week: index, detail: '' });
    if (week.days.length === 7) found.push({ code: 'no_rest', week: index, detail: '' });
    for (const day of week.days) {
      if (!day.exercises.length) found.push({ code: 'empty_day', week: index, detail: day.name });
      for (const one of day.exercises) {
        if (one.repsMin === null && one.seconds === null) found.push({ code: 'no_dose', week: index, detail: `${day.name}: ${one.name}` });
        const before = index ? plan.weeks[index - 1].days.flatMap((other) => other.exercises).filter((other) => other.slug === one.slug && other.loadKg).map((other) => other.loadKg!) : [];
        if (one.loadKg && before.length && one.loadKg > Math.max(...before) * 1.1 + 2.5) found.push({ code: 'load_jump', week: index, detail: `${one.name}: ${Math.max(...before)} → ${one.loadKg} kg` });
      }
    }
  });
  return found;
}
