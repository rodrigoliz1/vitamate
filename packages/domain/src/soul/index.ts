export * from './sound';
export * from './content';
export * from './liturgy';
export * from './path';
export * from './faiths';
export * from './traditions';
export * from './sun';
export { BIBLE } from './bible';
export { PASSAGES } from './passages';
import { BREATHS, REFLECTIONS } from './content';
import { PASSAGES } from './passages';
import type { Faith } from './faiths';
import type { Church } from './liturgy';
import type { Place, PrayerMethod } from './sun';

export type SoulPath = 'secular' | Church | Faith;
const PATHS: SoulPath[] = ['secular', 'catolico', 'cristiano', 'judio', 'islam', 'budista', 'hindu'];
export const isChurch = (path: SoulPath): path is Church => path === 'catolico' || path === 'cristiano';
export const isFaith = (path: SoulPath): path is Faith => path !== 'secular' && !isChurch(path);
export type NoteKind = 'gratitud' | 'intencion' | 'reflexion' | 'oracion' | 'libre';
export interface SoulNote { id: string; at: string; kind: NoteKind; text: string; favorite?: boolean }
/** Todo vive en el teléfono: ni el camino, ni el ánimo ni el diario llegan al servidor. */
export interface SoulVault {
  v: 1;
  path: SoulPath;
  /** Cuándo aceptó guardar su camino de fe; sin esto sólo hay contenido sin religión. */
  consentAt?: string;
  started?: boolean;
  locked?: boolean;
  mix: Record<string, number>;
  mixes: Array<{ name: string; mix: Record<string, number> }>;
  notes: SoulNote[];
  /** Ánimo por día, del 1 al 5. */
  moods: Record<string, number>;
  /** Momentos hechos por día: «manana» y «noche». */
  moments: Record<string, string[]>;
  /** Lugar aproximado para las horas de oración y de Shabat: tampoco sale del teléfono. */
  place?: Place;
  prayer?: { method: PrayerMethod; hanafi?: boolean };
}
export const EMPTY_VAULT: SoulVault = { v: 1, path: 'secular', mix: { lluvia: 60 }, mixes: [], notes: [], moods: {}, moments: {} };

/** Lo guardado puede venir de una versión anterior o estar incompleto: se completa sin perder nada. */
export function readVault(text: string | null): SoulVault {
  if (!text) return structuredClone(EMPTY_VAULT);
  const raw = JSON.parse(text) as Partial<SoulVault>;
  const vault = { ...structuredClone(EMPTY_VAULT), ...raw, v: 1 as const };
  if (!PATHS.includes(vault.path) || (vault.path !== 'secular' && !vault.consentAt)) vault.path = 'secular';
  return vault;
}
/** Exportación legible: sólo el diario, del más nuevo al más viejo. */
export const exportNotes = (notes: SoulNote[], label: (kind: NoteKind) => string): string =>
  [...notes].sort((a, b) => b.at.localeCompare(a.at)).map((note) => `${note.at.slice(0, 10)} · ${label(note.kind)}\n${note.text}`).join('\n\n');

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
export const reflectionFor = (day: string) => REFLECTIONS[dayNumber(day) % REFLECTIONS.length]!;
export const passageFor = (day: string) => PASSAGES[dayNumber(day) % PASSAGES.length]!;

/** En qué parte de la respiración va: fase, avance de 0 a 1 y segundos que le quedan. */
export type BreathPhase = 'inhala' | 'sosten' | 'suelta' | 'pausa';
export function breathAt(beat: readonly [number, number, number, number], seconds: number): { phase: BreathPhase; progress: number; left: number } {
  const total = beat[0] + beat[1] + beat[2] + beat[3];
  let rest = seconds % total;
  const phases: BreathPhase[] = ['inhala', 'sosten', 'suelta', 'pausa'];
  for (let i = 0; i < 4; i += 1) {
    if (rest < beat[i]!) return { phase: phases[i]!, progress: rest / beat[i]!, left: Math.ceil(beat[i]! - rest) };
    rest -= beat[i]!;
  }
  return { phase: 'inhala', progress: 0, left: beat[0] };
}
export const breathOf = (id: string) => BREATHS.find((item) => item.id === id) ?? BREATHS[1]!;
