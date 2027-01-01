/**
 * VITACOINS: fichas que se ganan cuidándose y usando VITAMATE. No se compran, no se venden, no se transfieren y no valen dinero.
 * El servidor las cuenta de los registros de cada persona; aquí se dice cuánto vale cada cosa.
 */
export type CoinReason = 'welcome' | 'visit' | 'meal' | 'workout' | 'sleep' | 'weight' | 'puzzle' | 'week' | 'streak' | 'chess' | 'premium' | 'table_in' | 'table_out' | 'table_back';
export interface CoinItem { reason: CoinReason; ref: string; amount: number }
export interface CoinEntry extends CoinItem { id: number; at: string }
export interface CoinHome { balance: number; adult: boolean; /** Mesas con VITACOINS abiertas en las últimas 24 horas. */ tables: number; entries: CoinEntry[]; /** Lo que se acaba de ganar. */ fresh: CoinItem[] }
export interface CoinFacts { meals: number; workouts: number; sleep: boolean; weight: boolean; puzzles: string[]; lessons: string[]; activeDays: number; visits: number }

export const COINS = { welcome: 100, visit: 5, meal: 5, workout: 30, sleep: 5, weight: 10, puzzle: 10, week: 50, streak: 25, chess: 10, premium: 50 } as const;
export const COIN_MEALS = 3;
export const COIN_WEEK_DAYS = 5;
export const COIN_STREAK_DAYS = 7;
/** Cómo se ganan, para enseñarlo. */
export const COIN_WAYS: Array<{ reason: keyof typeof COINS; name: string; text: string }> = [
  { reason: 'visit', name: 'Abrir VITAMATE', text: 'Una vez al día' },
  { reason: 'meal', name: 'Registrar tus comidas', text: 'Hasta tres al día' },
  { reason: 'workout', name: 'Terminar tu entrenamiento', text: 'Una vez al día' },
  { reason: 'sleep', name: 'Registrar tu sueño', text: 'Una vez al día' },
  { reason: 'weight', name: 'Registrar tu peso', text: 'Una vez por semana' },
  { reason: 'puzzle', name: 'Resolver un reto del día', text: 'Sudoku y crucigrama' },
  { reason: 'week', name: 'Semana activa', text: 'Cinco días con comidas o ejercicio' },
  { reason: 'streak', name: 'Siete días seguidos', text: 'Cada vez que completas siete' },
  { reason: 'chess', name: 'Lección de ajedrez', text: 'La primera vez que la terminas' },
  { reason: 'premium', name: 'Regalo Premium', text: 'Una vez al día con tu suscripción' },
];
export const COIN_NAMES: Record<CoinReason, string> = { welcome: 'Bienvenida', visit: 'Abriste VITAMATE', meal: 'Comida registrada', workout: 'Entrenamiento terminado', sleep: 'Sueño registrado', weight: 'Peso registrado', puzzle: 'Reto del día resuelto', week: 'Semana activa', streak: 'Siete días seguidos', chess: 'Lección de ajedrez', premium: 'Regalo Premium', table_in: 'Entrada a una partida', table_out: 'Lo que te llevaste de una partida', table_back: 'Entrada devuelta' };

/** Lunes de la semana de ese día. */
export const weekStartOf = (day: string): string => { const date = new Date(`${day}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7); return date.toISOString().slice(0, 10); };
/** Lo que corresponde por lo que hizo ese día. Repetirlo no paga dos veces: cada premio lleva su propia clave. */
export function coinsFor(facts: CoinFacts, day: string, premium = false): CoinItem[] {
  const item = (reason: keyof typeof COINS, ref: string): CoinItem => ({ reason, ref, amount: COINS[reason] });
  return [
    item('welcome', 'one'), item('visit', day), ...(premium ? [item('premium', day)] : []),
    ...Array.from({ length: Math.min(COIN_MEALS, facts.meals) }, (_, index) => item('meal', `${day}:${index + 1}`)),
    ...(facts.workouts > 0 ? [item('workout', day)] : []), ...(facts.sleep ? [item('sleep', day)] : []), ...(facts.weight ? [item('weight', weekStartOf(day))] : []),
    ...facts.puzzles.map((game) => item('puzzle', `${day}:${game}`)), ...facts.lessons.map((lesson) => item('chess', lesson)),
  ];
}
/** Lo que se gana por constancia. Se mira después de anotar lo del día. */
export const constancyCoins = (facts: CoinFacts, day: string): CoinItem[] => [
  ...(facts.activeDays >= COIN_WEEK_DAYS ? [{ reason: 'week' as const, ref: weekStartOf(day), amount: COINS.week }] : []),
  ...(facts.visits > 0 && facts.visits % COIN_STREAK_DAYS === 0 ? [{ reason: 'streak' as const, ref: day, amount: COINS.streak }] : []),
];
