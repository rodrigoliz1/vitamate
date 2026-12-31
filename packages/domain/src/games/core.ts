/** Lo común a todos los juegos. Las reglas viven aquí para que el teléfono y el servidor jueguen exactamente igual. */
export const BOARD_GAMES = ['chess', 'checkers', 'stars', 'line', 'domino', 'cards'] as const;
export const PUZZLES = ['sudoku', 'crossword'] as const;
export type BoardGame = typeof BOARD_GAMES[number];
export type Puzzle = typeof PUZZLES[number];
export type GameId = BoardGame | Puzzle;
export const GAME_IDS: readonly GameId[] = [...BOARD_GAMES, ...PUZZLES];
export const GAME_NAMES: Record<GameId, string> = { chess: 'Ajedrez', checkers: 'Damas', stars: 'Damas chinas', line: 'Cuatro en línea', domino: 'Dominó', cards: 'VitaCards', sudoku: 'Sudoku', crossword: 'Crucigrama' };
export type Skill = 1 | 2 | 3;
export const SKILL_NAMES: Record<Skill, string> = { 1: 'Fácil', 2: 'Medio', 3: 'Difícil' };
/** Lugares en la mesa, contando a quien juega: uno contra uno, o hasta cuatro rivales. */
export const SEATS: Record<BoardGame, { min: number; max: number }> = { chess: { min: 2, max: 2 }, checkers: { min: 2, max: 2 }, stars: { min: 2, max: 2 }, line: { min: 2, max: 2 }, domino: { min: 2, max: 5 }, cards: { min: 2, max: 5 } };

export type EndReason = 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'captured' | 'blocked' | 'home' | 'line' | 'full' | 'limit' | 'empty' | 'score' | 'resigned' | 'timeout';
/** Sin nadie en `winners` fue empate. */
export interface GameEnd { winners: number[]; reason: EndReason; scores?: number[] }

export interface Engine<S, M> {
  start(seats: number, seed: number, goal?: number): S;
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
