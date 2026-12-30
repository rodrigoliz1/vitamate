import type { SocialConnection } from './network.js';

/** Lo que alguien puede decir de sí para que otras personas lo encuentren. Nada de salud ni de peso. */
export const MEET_INTERESTS = {
  running: 'Correr', gym: 'Gimnasio', cycling: 'Ciclismo', swimming: 'Natación', hiking: 'Senderismo', yoga: 'Yoga', football: 'Futbol', basketball: 'Basquetbol',
  racket: 'Tenis y pádel', dance: 'Baile', boxing: 'Box y artes marciales', crossfit: 'Entrenamiento funcional', cooking: 'Cocinar', plants: 'Comida vegetal', coffee: 'Café',
  meditation: 'Meditación', music: 'Música', travel: 'Viajar', reading: 'Leer', photography: 'Fotografía', pets: 'Mascotas', movies: 'Cine y series', games: 'Videojuegos', outdoors: 'Aire libre',
} as const;
export const MEET_GOALS = { strength: 'Ganar fuerza', endurance: 'Tener más resistencia', race: 'Prepararme para una carrera', consistency: 'Ser más constante', eating: 'Comer mejor', rest: 'Descansar mejor' } as const;
export const MEET_LOOKING = { training: 'Con quién entrenar', friends: 'Nuevas amistades', people: 'Conocer gente nueva', events: 'Ir a eventos y carreras', motivation: 'Motivarnos' } as const;
export type MeetInterest = keyof typeof MEET_INTERESTS;
export type MeetGoal = keyof typeof MEET_GOALS;
export type MeetLooking = keyof typeof MEET_LOOKING;

export interface MeetProfile { active: boolean; birthday: string; showAge: boolean; about: string; interests: MeetInterest[]; goals: MeetGoal[]; looking: MeetLooking[]; zone: boolean }
/** `zone`: si no viene se conserva; con null se borra. */
export type MeetChanges = Omit<MeetProfile, 'zone' | 'birthday'> & { birthday?: string; zone?: { lat: number; lng: number } | null };
export interface MeetFilters { from?: number; to?: number; near?: boolean; interest?: MeetInterest }
export type MeetPerson = SocialConnection & { age: number | null; about: string; interests: MeetInterest[]; goals: MeetGoal[]; looking: MeetLooking[]; shared: Array<MeetInterest | MeetGoal>; near: 'zone' | 'region' | null };

export function ageOn(birthday: string, today = new Date()): number {
  const [year, month, day] = birthday.split('-').map(Number);
  const before = today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day);
  return today.getFullYear() - year - (before ? 1 : 0);
}
/** Un decimal son unos 10 km: lo exacto no sale del teléfono. */
export const coarse = (lat: number, lng: number): { lat: number; lng: number } => ({ lat: Math.round(lat * 10) / 10, lng: Math.round(lng * 10) / 10 });
