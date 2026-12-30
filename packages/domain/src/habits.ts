import { localDateKey } from './index.js';

/** Un hábito: después de qué, qué tan pequeño puede ser y qué días toca. */
export interface Habit {
  id: string; name: string; icon: string; tone: number;
  /** «Después de lavarme los dientes». */
  cue: string;
  /** La versión para los días malos: también cuenta. */
  tiny: string; full: string;
  /** 0 domingo a 6 sábado. */
  days: number[]; time: string | null;
  createdAt: string; archivedAt?: string | null;
  /** Último día en que se aceptó o descartó un ajuste sugerido. */
  reviewedOn?: string | null;
}
export type HabitSize = 'tiny' | 'full' | 'rest';
/** Uno por hábito y día: `id` es `habitId:día`, así dos teléfonos nunca lo duplican. */
export interface HabitLog { id: string; habitId: string; day: string; size: HabitSize; at: string }
export const habitLogId = (habitId: string, day: string) => `${habitId}:${day}`;

const dayAt = (key: string) => new Date(`${key}T12:00:00`);
const shift = (key: string, days: number) => { const date = dayAt(key); date.setDate(date.getDate() + days); return localDateKey(date); };
export const habitDue = (habit: Habit, day: string) => day >= localDateKey(new Date(habit.createdAt)) && habit.days.includes(dayAt(day).getDay());

// Lally y col. (2010): la mitad de las personas llegó a 95 % de su automatismo en 66 días. Aquí 66 días completos dan 95 %.
const GAIN = 1 - .05 ** (1 / 66);
/**
 * Arraigo de 0 a 100. Sube cada día cumplido, un poco menos con la versión
 * pequeña; un día perdido apenas lo baja y dos seguidos pesan más. Nunca vuelve a cero.
 */
export function habitStrength(habit: Habit, logs: HabitLog[], now = new Date()): number {
  const sizes = new Map(logs.filter(({ habitId }) => habitId === habit.id).map(({ day, size }) => [day, size]));
  const today = localDateKey(now);
  let value = 0;
  let missed = 0;
  let guard = 0;
  for (let day = localDateKey(new Date(habit.createdAt)); day <= today && guard < 1_500; day = shift(day, 1), guard += 1) {
    const size = sizes.get(day);
    if (size === 'rest') continue;
    if (size) { value += (1 - value) * GAIN * (size === 'full' ? 1 : .75); missed = 0; } else if (habitDue(habit, day) && day !== today) { missed += 1; value *= missed > 1 ? .92 : .98; }
  }
  return Math.round(value * 100);
}
export function strengthLabel(strength: number): string {
  if (strength >= 90) return 'Ya es parte de ti';
  if (strength >= 65) return 'Echando raíces';
  if (strength >= 35) return 'Creciendo';
  return strength >= 10 ? 'Brotando' : 'Recién sembrado';
}

export interface HabitStatus { due: boolean; size: HabitSize | null; strength: number; /** Faltó la última vez que tocaba: hoy importa más. */ comeback: boolean; week: Array<{ day: string; due: boolean; size: HabitSize | null }>; done: number }
export function habitStatus(habit: Habit, logs: HabitLog[], now = new Date()): HabitStatus {
  const mine = new Map(logs.filter(({ habitId }) => habitId === habit.id).map(({ day, size }) => [day, size]));
  const today = localDateKey(now);
  let comeback = false;
  for (let back = 1; back <= 7; back += 1) {
    const day = shift(today, -back);
    if (mine.has(day)) break;
    if (habitDue(habit, day)) { comeback = true; break; }
  }
  const week = Array.from({ length: 7 }, (_, index) => { const day = shift(today, index - 6); return { day, due: habitDue(habit, day), size: mine.get(day) ?? null }; });
  return { due: habitDue(habit, today), size: mine.get(today) ?? null, strength: habitStrength(habit, logs, now), comeback, week, done: [...mine.values()].filter((size) => size !== 'rest').length };
}

/** Cada dos semanas propone un solo cambio, según lo que de verdad pasó. */
export function habitAdvice(habit: Habit, logs: HabitLog[], now = new Date()): 'shrink' | 'grow' | null {
  const today = localDateKey(now);
  const since = [localDateKey(new Date(habit.createdAt)), habit.reviewedOn ?? ''].sort().at(-1)!;
  if (shift(since, 14) > today) return null;
  const sizes = new Map(logs.filter(({ habitId }) => habitId === habit.id).map(({ day, size }) => [day, size]));
  let due = 0;
  let done = 0;
  let full = 0;
  for (let back = 1; back <= 14; back += 1) {
    const day = shift(today, -back);
    const size = sizes.get(day);
    if (!habitDue(habit, day) || size === 'rest') continue;
    due += 1;
    if (size) done += 1;
    if (size === 'full') full += 1;
  }
  if (due < 4) return null;
  if (done / due < .5) return 'shrink';
  return full / due >= .85 ? 'grow' : null;
}

export const HABIT_ICONS = ['water', 'footsteps', 'barbell', 'book', 'leaf', 'moon', 'nutrition', 'journal', 'sunny', 'people', 'sparkles', 'heart'] as const;
export interface HabitIdea { name: string; icon: (typeof HABIT_ICONS)[number]; cue: string; tiny: string; full: string; days: number[]; time: string | null }
const DAILY = [0, 1, 2, 3, 4, 5, 6];
export const HABIT_IDEAS: HabitIdea[] = [
  { name: 'Tomar agua al despertar', icon: 'water', cue: 'apague la alarma', tiny: 'Tres tragos', full: 'Un vaso completo', days: DAILY, time: null },
  { name: 'Caminar', icon: 'footsteps', cue: 'termine de comer', tiny: 'Salir a la puerta y dar una vuelta', full: 'Caminar 15 minutos', days: DAILY, time: null },
  { name: 'Leer', icon: 'book', cue: 'me meta a la cama', tiny: 'Una página', full: 'Diez páginas', days: DAILY, time: null },
  { name: 'Meditar', icon: 'leaf', cue: 'sirva mi café', tiny: 'Tres respiraciones lentas', full: 'Cinco minutos en silencio', days: DAILY, time: null },
  { name: 'Estirarme', icon: 'sparkles', cue: 'me lave los dientes', tiny: 'Tocarme la punta de los pies', full: 'Cinco minutos de movilidad', days: DAILY, time: null },
  { name: 'Dormir a mi hora', icon: 'moon', cue: 'termine de cenar', tiny: 'Dejar el teléfono lejos de la cama', full: 'Luces apagadas a la hora que elegí', days: DAILY, time: null },
  { name: 'Preparar mi comida', icon: 'nutrition', cue: 'regrese del súper', tiny: 'Dejar lista una comida', full: 'Dejar listas tres comidas', days: [0], time: null },
  { name: 'Escribir cómo me siento', icon: 'journal', cue: 'apague la computadora', tiny: 'Una frase', full: 'Media página', days: DAILY, time: null },
  { name: 'Hablar con alguien que quiero', icon: 'people', cue: 'salga del trabajo', tiny: 'Mandar un mensaje', full: 'Hacer una llamada', days: [3, 6], time: null },
];
