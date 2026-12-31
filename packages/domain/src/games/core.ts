/** Lo común a todos los juegos. Las reglas viven aquí para que el teléfono y el servidor jueguen exactamente igual. */
export const BOARD_GAMES = ['chess', 'checkers', 'stars', 'line', 'domino', 'cards', 'blackjack', 'poker', 'city'] as const;
export const PUZZLES = ['sudoku', 'crossword'] as const;
export type BoardGame = typeof BOARD_GAMES[number];
export type Puzzle = typeof PUZZLES[number];
export type GameId = BoardGame | Puzzle;
export const GAME_IDS: readonly GameId[] = [...BOARD_GAMES, ...PUZZLES];
export const GAME_NAMES: Record<GameId, string> = { chess: 'Ajedrez', checkers: 'Damas', stars: 'Damas chinas', line: 'Cuatro en línea', domino: 'Dominó', cards: 'VitaCards', blackjack: 'Blackjack', poker: 'Texas Hold’em', city: 'VITACITY', sudoku: 'Sudoku', crossword: 'Crucigrama' };
export type Skill = 1 | 2 | 3;
export const SKILL_NAMES: Record<Skill, string> = { 1: 'Fácil', 2: 'Medio', 3: 'Difícil' };
/** Lugares en la mesa, contando a quien juega: uno contra uno, o hasta cuatro rivales. */
export const SEATS: Record<BoardGame, { min: number; max: number }> = { chess: { min: 2, max: 2 }, checkers: { min: 2, max: 2 }, stars: { min: 2, max: 2 }, line: { min: 2, max: 2 }, domino: { min: 2, max: 5 }, cards: { min: 2, max: 5 }, blackjack: { min: 1, max: 5 }, poker: { min: 2, max: 7 }, city: { min: 2, max: 4 } };
/** Mesas con fichas, donde las cartas las reparte VITAMATE. */
export const TABLE_GAMES = ['blackjack', 'poker'] as const;
export type TableGame = typeof TABLE_GAMES[number];
export const isTableGame = (game: GameId): game is TableGame => (TABLE_GAMES as readonly string[]).includes(game);
export type GameOutcome = 'win' | 'draw' | 'loss';

export type EndReason = 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'captured' | 'blocked' | 'home' | 'line' | 'full' | 'limit' | 'empty' | 'score' | 'resigned' | 'timeout' | 'hands' | 'broke' | 'bankrupt' | 'last' | 'left';
/** Sin nadie en `winners` fue empate. */
export interface GameEnd { winners: number[]; reason: EndReason; scores?: number[]; /** En las mesas con fichas, cómo le fue a cada lugar. */ results?: GameOutcome[] }
export const outcomeOf = (end: GameEnd, seat: number): GameOutcome => end.results?.[seat] ?? (!end.winners.length ? 'draw' : end.winners.includes(seat) ? 'win' : 'loss');

export interface Engine<S, M> {
  /** `chips` sólo cuenta en las mesas con fichas: con cuántas empieza cada quien. */
  start(seats: number, seed: number, goal?: number, chips?: number): S;
  /** A quién le toca; -1 si terminó. */
  turn(state: S): number;
  moves(state: S): M[];
  /** La posición nueva, o nulo si la jugada no vale. Nunca cambia la que recibe. */
  play(state: S, seat: number, move: M): S | null;
  end(state: S): GameEnd | null;
  /** Lo que puede ver ese lugar: las manos y el mazo ajenos no salen del servidor. */
  view(state: S, seat: number): S;
  bot(state: S, level: Skill, random: () => number): M;
}

/**
 * Lo que fue pasando en la mesa, en orden y numerado. Una sola jugada puede abrir cartas, pagar y repartir de nuevo:
 * la pantalla lo cuenta paso por paso, y si se perdió algo sabe exactamente dónde iba.
 */
export type Told<E> = E & { n: number };
export function tell<E extends object, S extends { trail?: Array<Told<E>>; told?: number }>(state: S, ...events: E[]): S {
  let told = state.told ?? 0;
  return { ...state, trail: [...state.trail ?? [], ...events.map((event) => ({ ...event, n: told += 1 }))], told };
}

/** Azar repetible: la misma semilla da siempre la misma partida. */
export function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => { value = value + 0x6d2b79f5 >>> 0; let mixed = Math.imul(value ^ value >>> 15, 1 | value); mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed; return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296; };
}
export function seedOf(text: string): number {
  let hash = 2166136261;
  for (const letter of text) { hash ^= letter.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) { const other = Math.floor(random() * (index + 1)); [next[index], next[other]] = [next[other], next[index]]; }
  return next;
}
