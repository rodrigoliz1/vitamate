import { ageOnDate, type UserProfile } from './index.js';
import type { SocialPerson } from './social.js';
import { activeKcal, type EffortLevel } from './together.js';

/** Actividad sexual como dato de salud: sólo para mayores de edad y sólo para quien la registra.
 * No entra a rachas, trofeos, widgets, retos ni VITACOACH. */
export type Protection = 'condom' | 'internal_condom' | 'pill' | 'iud' | 'implant' | 'other';
export const PROTECTIONS: Record<Protection, string> = {
  condom: 'Condón', internal_condom: 'Condón interno', pill: 'Pastilla, parche o anillo', iud: 'DIU', implant: 'Implante o inyección', other: 'Otro método',
};
export type Finish = 'inside' | 'outside' | 'none';
export const FINISHES: Record<Finish, string> = { inside: 'Adentro', outside: 'Afuera', none: 'No hubo eyaculación' };
export type NextStep = 'emergency_taken' | 'emergency_planned' | 'pregnancy' | 'not_needed';
export const NEXT_STEPS: Record<NextStep, string> = {
  emergency_planned: 'Vamos a usar anticonceptivo de emergencia', emergency_taken: 'Ya usamos anticonceptivo de emergencia', pregnancy: 'Buscamos un embarazo', not_needed: 'No aplica en nuestro caso',
};
export type Comfort = 'good' | 'neutral' | 'pain';
export const COMFORTS: Record<Comfort, string> = { good: 'Bien', neutral: 'Regular', pain: 'Con dolor o molestia' };

export interface IntimacyEntry {
  id: string; at: string; minutes: number; intensity: EffortLevel; kcal: number;
  /** `null`: no se quiso anotar. */
  protected: boolean | null; methods: Protection[]; finish: Finish | null; next: NextStep | null; comfort: Comfort | null; note: string;
  /** Registro que se compartió con otra persona. A ella sólo le llega cuándo, cuánto y con qué intensidad. */
  shared?: { id: string; name: string };
  createdAt: string;
}
export interface IntimacySettings { on: boolean; /** Mostrar la flama en el calendario. */ flame: boolean; /** Pedir Face ID o código para ver los detalles. */ lock: boolean }
export const INTIMACY_OFF: IntimacySettings = { on: false, flame: true, lock: false };

/** Compendio 2024: 1.8, 3.0 y 5.8 METs para esfuerzo ligero, moderado y vigoroso. */
export const INTIMACY_MET: Record<EffortLevel, number> = { 1: 1.8, 2: 3, 3: 5.8 };
export const intimacyKcal = (intensity: EffortLevel, weightKg: number, minutes: number): number => activeKcal(INTIMACY_MET[intensity], weightKg, minutes);

export const isAdult = (profile: Pick<UserProfile, 'dateOfBirth'> | null | undefined, now = new Date()): boolean => {
  const age = profile ? ageOnDate(profile.dateOfBirth, now) : NaN;
  return age >= 18 && age <= 120;
};
const BARRIERS: Protection[] = ['condom', 'internal_condom'];

/** Información breve según lo que se anotó. Nunca calcula días fértiles ni probabilidad de embarazo. */
export function intimacyAdvice(entry: Pick<IntimacyEntry, 'at' | 'protected' | 'methods' | 'finish' | 'next' | 'comfort'>, now = new Date()): string[] {
  const advice: string[] = [];
  const hours = (now.getTime() - Date.parse(entry.at)) / 3_600_000;
  if (entry.next === 'emergency_planned') {
    advice.push(hours <= 120 ? 'La anticoncepción de emergencia funciona mejor mientras antes se use y tiene un límite de 5 días. En farmacias se consigue la pastilla; un DIU de cobre lo coloca personal médico.'
      : 'Ya pasaron más de 5 días: la anticoncepción de emergencia no se recomienda después de ese tiempo. Consulta a personal médico y considera una prueba de embarazo.');
  } else if (entry.protected === false && entry.next === null && entry.finish !== null && hours <= 120) {
    advice.push('Si no buscan un embarazo, todavía puede servir la anticoncepción de emergencia: mientras antes, mejor, y hasta 5 días después. Terminar afuera no lo evita por completo.');
  }
  if (entry.next === 'emergency_taken') advice.push('Si la regla se retrasa más de una semana, conviene una prueba de embarazo.');
  if (entry.next === 'pregnancy') advice.push('Una consulta antes del embarazo ayuda a revisar vacunas, medicamentos y ácido fólico.');
  if (entry.protected === false || (entry.protected && entry.methods.length > 0 && !entry.methods.some((method) => BARRIERS.includes(method)))) advice.push('Sólo el condón protege de infecciones de transmisión sexual. Una prueba periódica da tranquilidad.');
  if (entry.comfort === 'pain') advice.push('El dolor no es algo que haya que aguantar. Si se repite, vale la pena consultarlo.');
  return advice;
}

// ---------- Entre dos personas ----------

export type CoupleState = 'none' | 'sent' | 'received' | 'active';
export interface PrivateState { adult: boolean; muted: boolean; couple: CoupleState }
export type PrivateStatus = 'pending' | 'accepted' | 'declined' | 'ended';
export type PrivateRef = { type: 'private'; kind: 'couple' | 'entry'; id: string; status: PrivateStatus; at?: string; minutes?: number; intensity?: EffortLevel };
export interface PrivateInbox { adult: boolean; couples: SocialPerson[]; entries: Array<{ id: string; at: string; minutes: number; intensity: EffortLevel; person: SocialPerson }> }
