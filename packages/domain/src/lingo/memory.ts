/** Memoria de años (edición 2): cada palabra guarda por separado entenderla y producirla. Usa FSRS 6 con días enteros. */
import { fsrs } from 'ts-fsrs';

/** r: entender lo que se lee o se oye. p: producirlo al escribir o al hablar. */
export type LingoSkill = 'r' | 'p';
/** 1 falló, 2 costó, 3 bien, 4 fácil. */
export type LingoGrade = 1 | 2 | 3 | 4;
export interface LingoMemory { stability: number; difficulty: number; last: string; due: string; seen: number; lapses: number; /** Lo último que falló fue al oírla (h) o al decirla (v). */ weak?: 'h' | 'v' }

export const LINGO_RETENTION = .9;
/** Días de estabilidad desde los que una palabra se da por dominada. */
export const LINGO_MASTERED = 21;
const engine = fsrs({ request_retention: LINGO_RETENTION, enable_fuzz: false, enable_short_term: false });
const days = (from: string, to: string) => Math.max(0, Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000));
const shift = (day: string, count: number) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

export function lingoRemember(before: LingoMemory | undefined, grade: LingoGrade, day: string, via?: 'h' | 'v'): LingoMemory {
  // Acertar otra vez el mismo día no alarga el plazo; fallar sí lo acorta.
  if (before && before.last >= day && grade > 1) return { ...before, seen: before.seen + 1 };
  const next = engine.next_state(before ? { stability: before.stability, difficulty: before.difficulty } : null, before ? days(before.last, day) : 0, grade);
  const wait = grade === 1 ? 1 : engine.next_interval(next.stability, 0);
  const weak = grade === 1 ? via ?? before?.weak : via && via === before?.weak ? undefined : before?.weak;
  return { stability: next.stability, difficulty: next.difficulty, last: before && before.last > day ? before.last : day, due: shift(day, wait), seen: (before?.seen ?? 0) + 1, lapses: (before?.lapses ?? 0) + (grade === 1 && before ? 1 : 0), ...(weak ? { weak } : {}) };
}

/** Un repaso viaja en un solo texto: «en2.w00187:p3h» es producir, bien, de oído. */
export const LINGO_MARK = /^([a-z]{2}2\.[wg]\d{5}):([rp])([1-4])([hv]?)$/;
export function readLingoMark(mark: string): { id: string; skill: LingoSkill; grade: LingoGrade; via?: 'h' | 'v' } | null {
  const found = LINGO_MARK.exec(mark);
  return found ? { id: found[1]!, skill: found[2] as LingoSkill, grade: Number(found[3]) as LingoGrade, ...(found[4] ? { via: found[4] as 'h' | 'v' } : {}) } : null;
}
