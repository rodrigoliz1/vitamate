import type { SocialPerson } from './social.js';
import type { WorkoutSession } from './index.js';

/** Esfuerzo que cualquiera sabe contestar; de aquí sale la estimación. */
export type EffortLevel = 1 | 2 | 3;
export const EFFORT_LEVELS: Record<EffortLevel, { name: string; hint: string; perceived: number }> = {
  1: { name: 'Ligero', hint: 'Podías platicar sin problema', perceived: 3 },
  2: { name: 'Moderado', hint: 'Te faltaba un poco el aire', perceived: 6 },
  3: { name: 'Intenso', hint: 'Apenas podías hablar', perceived: 8 },
};

export type SportGroup = 'racket' | 'team' | 'move' | 'water' | 'gym' | 'other';
export const SPORT_GROUPS: Record<SportGroup, string> = { racket: 'Raqueta', team: 'Equipo', move: 'Correr y rodar', water: 'Agua', gym: 'Gimnasio y estudio', other: 'Otros' };
/** METs por esfuerzo, con base en el Compendio de Actividades Físicas para adultos. */
export interface Sport { name: string; group: SportGroup; met: [number, number, number]; type: NonNullable<WorkoutSession['activityType']>; /** Se juega contra alguien: lleva marcador. */ match?: boolean }
export const SPORTS = {
  tennis: { name: 'Tenis', group: 'racket', met: [5, 6.8, 8], type: 'sport', match: true },
  padel: { name: 'Pádel', group: 'racket', met: [4.5, 6, 8], type: 'sport', match: true },
  badminton: { name: 'Bádminton', group: 'racket', met: [4.5, 5.5, 7], type: 'sport', match: true },
  squash: { name: 'Squash', group: 'racket', met: [6, 7.3, 10], type: 'sport', match: true },
  pickleball: { name: 'Pickleball', group: 'racket', met: [3.5, 4.8, 6], type: 'sport', match: true },
  table_tennis: { name: 'Ping pong', group: 'racket', met: [3, 4, 5.5], type: 'sport', match: true },
  fronton: { name: 'Frontón', group: 'racket', met: [5, 7, 10], type: 'sport', match: true },
  football: { name: 'Futbol', group: 'team', met: [5, 7, 9.5], type: 'sport', match: true },
  basketball: { name: 'Basquetbol', group: 'team', met: [4.5, 6.5, 8], type: 'sport', match: true },
  volleyball: { name: 'Voleibol', group: 'team', met: [3, 4, 6], type: 'sport', match: true },
  baseball: { name: 'Beisbol o softbol', group: 'team', met: [3.5, 5, 6], type: 'sport', match: true },
  american_football: { name: 'Futbol americano o tochito', group: 'team', met: [4, 6, 8], type: 'sport', match: true },
  handball: { name: 'Balonmano', group: 'team', met: [6, 8, 12], type: 'sport', match: true },
  hockey: { name: 'Hockey', group: 'team', met: [6, 7.8, 10], type: 'sport', match: true },
  running: { name: 'Correr', group: 'move', met: [6, 8.5, 11], type: 'cardio' },
  walking: { name: 'Caminar', group: 'move', met: [2.8, 3.5, 4.8], type: 'cardio' },
  hiking: { name: 'Senderismo', group: 'move', met: [4, 5.8, 7.5], type: 'cardio' },
  cycling: { name: 'Bicicleta', group: 'move', met: [4, 6.8, 10], type: 'cardio' },
  skating: { name: 'Patinar', group: 'move', met: [5, 7, 9], type: 'cardio' },
  swimming: { name: 'Nadar', group: 'water', met: [4.8, 6, 9.5], type: 'cardio' },
  surf: { name: 'Surf', group: 'water', met: [3, 5, 7], type: 'sport' },
  rowing: { name: 'Remo o kayak', group: 'water', met: [3.5, 5.8, 8.5], type: 'cardio' },
  gym: { name: 'Pesas', group: 'gym', met: [3.5, 5, 6], type: 'strength' },
  functional: { name: 'Funcional o HIIT', group: 'gym', met: [4.5, 6.5, 8.5], type: 'cardio' },
  spinning: { name: 'Spinning', group: 'gym', met: [5, 7, 9], type: 'cardio' },
  yoga: { name: 'Yoga', group: 'gym', met: [2.3, 3, 4], type: 'mobility' },
  pilates: { name: 'Pilates', group: 'gym', met: [2.5, 3, 4], type: 'mobility' },
  dance: { name: 'Bailar', group: 'gym', met: [3, 5, 7.3], type: 'cardio' },
  boxing: { name: 'Box', group: 'gym', met: [5.5, 7.8, 10.5], type: 'sport', match: true },
  martial_arts: { name: 'Artes marciales', group: 'gym', met: [5, 7, 10], type: 'sport', match: true },
  climbing: { name: 'Escalar', group: 'other', met: [5, 6.5, 8], type: 'sport' },
  golf: { name: 'Golf', group: 'other', met: [3.5, 4.5, 5.3], type: 'sport', match: true },
  skateboarding: { name: 'Patineta', group: 'other', met: [4, 5, 6], type: 'sport' },
  bowling: { name: 'Boliche', group: 'other', met: [2.5, 3.3, 3.8], type: 'sport', match: true },
  other: { name: 'Otra actividad', group: 'other', met: [3, 5, 7], type: 'other' },
} satisfies Record<string, Sport>;
export type SportKey = keyof typeof SPORTS;
export const sportOf = (key: string): Sport => (SPORTS as Record<string, Sport>)[key] ?? SPORTS.other;
export const isSport = (key: string): key is SportKey => Object.hasOwn(SPORTS, key);

/** Sólo lo que se gastó por moverse: el reposo ya está contado en la meta del día. */
export const activeKcal = (met: number, weightKg: number, minutes: number): number => Math.max(0, Math.round((met - 1) * 3.5 * weightKg / 200 * minutes));
export const sportKcal = (key: string, effort: EffortLevel, weightKg: number, minutes: number): number => activeKcal(sportOf(key).met[effort - 1], weightKg, minutes);

export type Outcome = 'won' | 'lost' | 'draw';
export const OUTCOMES: Record<Outcome, string> = { won: 'Ganaste', lost: 'Perdiste', draw: 'Empate' };
export type WorkoutPersonStatus = 'invited' | 'accepted' | 'declined';
/** Un ejercicio que alguien registró para varias personas. No lleva peso ni calorías: eso lo calcula cada teléfono. */
export interface SharedWorkout {
  id: string; creator: string; sport: string; minutes: number; at: string; together: boolean; score: string;
  /** De quien lo está viendo. */
  status: WorkoutPersonStatus; outcome: Outcome | null;
  people: Array<SocialPerson & { status: WorkoutPersonStatus; outcome: Outcome | null }>;
}
export interface NewSharedWorkout { id: string; sport: string; minutes: number; at: string; together: boolean; score: string; outcome: Outcome | null; people: string[] }
