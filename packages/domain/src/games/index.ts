import { cards, type CardsMove, type CardsState } from './cards.js';
import { checkers, type CheckersMove, type CheckersState } from './checkers.js';
import { chess, type ChessMove, type ChessState } from './chess.js';
import { BOARD_GAMES, SEATS, seedOf, type BoardGame, type Engine, type GameEnd, type GameId, type Skill, type Puzzle } from './core.js';
import { line, type LineMove, type LineState } from './line.js';
import { makeCrossword } from './crossword.js';
import { domino, type DominoMove, type DominoState } from './domino.js';
import { stars, type StarsMove, type StarsState } from './stars.js';
import { makeSudoku } from './sudoku.js';
import type { SocialPerson } from '../index.js';
import type { GameOutcome, GameStats } from './rewards.js';

export * from './core.js';
export * from './chess.js';
export * from './checkers.js';
export * from './stars.js';
export * from './line.js';
export * from './domino.js';
export * from './cards.js';
export * from './sudoku.js';
export * from './crossword.js';
export * from './rewards.js';

export interface GameStates { chess: ChessState; checkers: CheckersState; stars: StarsState; line: LineState; domino: DominoState; cards: CardsState }
export interface GameMoves { chess: ChessMove; checkers: CheckersMove; stars: StarsMove; line: LineMove; domino: DominoMove; cards: CardsMove }
export type AnyState = GameStates[BoardGame];
export type AnyMove = GameMoves[BoardGame];
const ENGINES: { [K in BoardGame]: Engine<GameStates[K], GameMoves[K]> } = { chess, checkers, stars, line, domino, cards };
/** El motor de un juego. Quien lo pide ya sabe con qué estado trabaja. */
export const engineOf = (game: BoardGame): Engine<AnyState, AnyMove> => ENGINES[game] as unknown as Engine<AnyState, AnyMove>;
export const isBoardGame = (game: GameId): game is BoardGame => (BOARD_GAMES as readonly string[]).includes(game);

export interface Replay { game: BoardGame; seats: number; seed: number; goal: number; moves: Array<[seat: number, move: AnyMove]> }
/** Vuelve a jugar una partida desde el principio. Nulo si alguna jugada no valía o si no llegó al final. */
export function replay({ game, seats, seed, goal, moves }: Replay): GameEnd | null {
  const engine = engineOf(game);
  if (seats < SEATS[game].min || seats > SEATS[game].max) return null;
  let state = engine.start(seats, seed, goal);
  for (const [seat, move] of moves) { const next = engine.play(state, seat, move); if (!next) return null; state = next; }
  return engine.end(state);
}

/** Lo que hace un bot cuando le toca. En VitaCards, además, a veces cacha a quien no avisó. */
export function botAct(game: BoardGame, state: AnyState, level: Skill, random: () => number): [seat: number, move: AnyMove] {
  const engine = engineOf(game);
  const seat = engine.turn(state);
  const risk = game === 'cards' ? (state as CardsState).risk : null;
  if (risk !== null && risk !== seat && random() < ({ 1: .2, 2: .45, 3: .7 })[level]) return [seat, { type: 'catch' }];
  return [seat, engine.bot(state, level, random)];
}

/** Una partida contra bots o un pasatiempo, como los guarda el servidor. */
export interface GameSolo { id: string; game: GameId; level: Skill; seats: number; goal: number; seed: number; language: 'es' | 'en'; daily: string | null; startedAt: string; /** Segundos desde que se abrió, según el servidor. */ elapsed: number; outcome: GameOutcome | null; seconds: number | null; points: number; hints: number }
export interface MatchSeat { seat: number; person: SocialPerson | null; bot: Skill | null; status: 'invited' | 'joined' | 'left'; points: number | null; here: boolean; /** Segundos sin asomarse. */ idle: number }
export interface GameMatch { id: string; game: BoardGame; goal: number; status: 'waiting' | 'playing' | 'done' | 'cancelled'; version: number; turn: number; turnAt: string; createdAt: string; endedAt: string | null; result: GameEnd | null; hosting: boolean; mine: number | null; seats: MatchSeat[]; state?: AnyState | null }
export interface BoardRow { person: SocialPerson; points: number; wins: number; played: number; me: boolean }
export interface DailyRow { person: SocialPerson; seconds: number; hints: number; points: number; me: boolean }
export interface GameHome { stats: GameStats; matches: GameMatch[] }
/** Horas sin jugar para poder dar por ganada una partida de dos, y segundos para que un bot juegue un turno en una mesa grande. */
export const CLAIM_HOURS = 48;
export const ASSIST_SECONDS = 60;

/** El reto del día es el mismo para todas las personas. */
export const dailySeed = (game: Puzzle, day: string): number => seedOf(`${game}:${day}`);
/** Lunes a miércoles, fácil; jueves a sábado, medio; domingo, difícil. */
export const dailyLevel = (day: string): Skill => { const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); return weekday === 0 ? 3 : weekday <= 3 ? 1 : 2; };
/** La respuesta completa de un pasatiempo, para comprobarla sin confiar en el teléfono. */
export const puzzleAnswer = (game: Puzzle, seed: number, level: Skill, language: 'es' | 'en'): string => game === 'sudoku' ? makeSudoku(seed, level).answer : makeCrossword(seed, level, language).cells;
