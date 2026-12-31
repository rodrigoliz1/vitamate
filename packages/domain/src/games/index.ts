import { blackjack, blackjackHold, chipsEnd, type BlackjackMove, type BlackjackState } from './blackjack.js';
import { poker, pokerOptions, type PokerMove, type PokerState } from './poker.js';
import { city, cityIdle, cityStart, worthOf, type CityMove, type CityState } from './city/engine.js';
import { cards, type CardsMove, type CardsState } from './cards.js';
import { checkers, type CheckersMove, type CheckersState } from './checkers.js';
import { chess, type ChessMove, type ChessState } from './chess.js';
import { BOARD_GAMES, SEATS, isTableGame, seedOf, type BoardGame, type Engine, type GameEnd, type GameId, type GameOutcome, type Skill, type Puzzle } from './core.js';
import { line, type LineMove, type LineState } from './line.js';
import { makeCrossword } from './crossword.js';
import { domino, type DominoMove, type DominoState } from './domino.js';
import { stars, type StarsMove, type StarsState } from './stars.js';
import { makeSudoku } from './sudoku.js';
import type { SocialPerson } from '../index.js';
import type { GameStats } from './rewards.js';

export * from './core.js';
export * from './chess.js';
export * from './chess-review.js';
export * from './chess-lessons.js';
export * from './checkers.js';
export * from './stars.js';
export * from './line.js';
export * from './domino.js';
export * from './cards.js';
export * from './deck.js';
export * from './blackjack.js';
export * from './poker.js';
export { CITY_RULES, CITY_VERSION, CITY_MODES, CITY_FULL, CITY_OPEN, CITY_CREDIT, GROUP_NAMES, CITY_TOKENS, TOKEN_NAMES, START, FREE_STOP, JAIL, TRAVEL, seatTokens, type CityCard, type CityRounds, type CityRules, type CityTile, type CityToken, type Deck as CityDeck, type District, type Tile as BoardTile } from './city/rules.js';
export * from './city/engine.js';
export { cityRanking } from './city/bot.js';
export * from './sudoku.js';
export * from './crossword.js';
export * from './rewards.js';
export * from './show.js';
export * from './city/show.js';
export * from './clock.js';

export interface GameStates { chess: ChessState; checkers: CheckersState; stars: StarsState; line: LineState; domino: DominoState; cards: CardsState; blackjack: BlackjackState; poker: PokerState; city: CityState }
export interface GameMoves { chess: ChessMove; checkers: CheckersMove; stars: StarsMove; line: LineMove; domino: DominoMove; cards: CardsMove; blackjack: BlackjackMove; poker: PokerMove; city: CityMove }
export type AnyState = GameStates[BoardGame];
export type AnyMove = GameMoves[BoardGame];
const ENGINES: { [K in BoardGame]: Engine<GameStates[K], GameMoves[K]> } = { chess, checkers, stars, line, domino, cards, blackjack, poker, city };
/** El motor de un juego. Quien lo pide ya sabe con qué estado trabaja. */
export const engineOf = (game: BoardGame): Engine<AnyState, AnyMove> => ENGINES[game] as unknown as Engine<AnyState, AnyMove>;
export const isBoardGame = (game: GameId): game is BoardGame => (BOARD_GAMES as readonly string[]).includes(game);

export type TableState = BlackjackState | PokerState;
/** Manos que hay que jugar para que levantarse con ganancia cuente como victoria. */
const FAIR_HANDS = 3;
/** Cómo le fue a quien se levanta de una mesa con fichas antes de que termine. Nulo si sigue sentado. */
export function leftEnd(game: BoardGame, state: AnyState, seat: number): GameEnd | null {
  // En VITACITY quien se sale pierde; quien quiebra también, aunque los demás sigan.
  if (game === 'city') { const now = state as CityState; return now.out[seat] ? { winners: [], reason: now.out[seat] === 'broke' ? 'broke' : 'left', scores: now.cash.map((_, index) => now.out[index] ? 0 : worthOf(now, index)), results: now.cash.map((_, index) => index === seat ? 'loss' : 'draw') } : null; }
  if (!isTableGame(game)) return null;
  const { stacks, buyin, left, round } = state as TableState;
  if (!left[seat]) return null;
  const result: GameOutcome = stacks[seat] < buyin ? 'loss' : stacks[seat] > buyin && round >= FAIR_HANDS ? 'win' : 'draw';
  return { winners: result === 'win' ? [seat] : [], reason: 'left', scores: stacks, results: stacks.map((_, index) => index === seat ? result : 'draw') };
}
/** En qué terminó para ese lugar: el final de la partida, o cómo iba cuando se levantó. */
export function endFor(game: BoardGame, state: AnyState, seat: number): GameEnd | null {
  const end = engineOf(game).end(state);
  if (end && !(isTableGame(game) && (state as TableState).left[seat])) return end;
  return leftEnd(game, state, seat) ?? (game === 'poker' && !(state as PokerState).stacks[seat] && !(state as PokerState).total[seat] ? chipsEnd((state as PokerState).stacks, (state as PokerState).buyin, 'broke') : end);
}

export interface Replay { game: BoardGame; seats: number; seed: number; goal: number; moves: Array<[seat: number, move: AnyMove]>; /** Quién juega: puede levantarse, o quedarse sin fichas, antes de que acabe la mesa. */ seat?: number; /** Reglamento de VITACITY con el que se jugó. */ rules?: number }
/** La posición inicial de una partida contra bots, con las reglas que tenía al empezar. */
export const soloStart = ({ game, seats, seed, goal }: Pick<Replay, 'seats' | 'seed' | 'goal'> & { game: GameId }, rules?: number): AnyState => game === 'city' ? cityStart(seats, seed, goal, rules) : engineOf(game as BoardGame).start(seats, seed, goal);
/** Vuelve a jugar una partida desde el principio. Nulo si alguna jugada no valía o si no llegó al final. */
export function replay({ game, seats, seed, goal, moves, seat = 0, rules }: Replay): GameEnd | null {
  const engine = engineOf(game);
  if (seats < SEATS[game].min || seats > SEATS[game].max) return null;
  let state = soloStart({ game, seats, seed, goal }, rules);
  for (const [who, move] of moves) { const next = engine.play(state, who, move); if (!next) return null; state = next; }
  return endFor(game, state, seat);
}

/** Lo que se hace por alguien que no contesta en una mesa con fichas: nunca apuesta por esa persona. */
export function idleMove(game: BoardGame, state: AnyState): AnyMove | null {
  if (game === 'blackjack') { const hold = blackjackHold(state as BlackjackState); if (hold) return { type: 'deny', to: hold.from }; const { phase } = state as BlackjackState; return phase === 'bet' ? { type: 'bet', amount: 0 } : phase === 'insurance' ? { type: 'decline' } : { type: 'stand' }; }
  if (game === 'city') return cityIdle(state as CityState);
  return game === 'poker' ? { type: pokerOptions(state as PokerState).canCheck ? 'check' : 'fold' } : null;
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
export interface MatchSeat { seat: number; person: SocialPerson | null; bot: Skill | null; status: 'invited' | 'joined' | 'left'; points: number | null; /** Ficha elegida y si ya está listo, en las salas de VITACITY. */ look?: string | null; ready?: boolean; here: boolean; /** Segundos sin asomarse. */ idle: number }
export interface GameMatch { id: string; game: BoardGame; goal: number; status: 'waiting' | 'playing' | 'done' | 'cancelled'; version: number; turn: number; turnAt: string; createdAt: string; endedAt: string | null; result: GameEnd | null; /** VITACOINS que puso cada quien; cero es de prueba. */ stake?: number; /** Para entrar a la sala mientras no empieza. */ code?: string | null; hosting: boolean; mine: number | null; seats: MatchSeat[]; state?: AnyState | null }
/** Cómo le ha ido a alguien en VITACITY. */
export interface CityStats { played: number; won: number; surrendered: number; completed: number; express: number; classic: number; bought: number; worth: number; trades: number; pots: number; recent: Array<{ at: string; rounds: number; seats: number; outcome: GameOutcome; surrendered: boolean; worth: number }> }
export interface CityKeep { rounds: number; seats: number; surrendered: boolean; bought: number; worth: number; trades: number; pots: number }
export const cityKeep = (state: CityState, seat: number): CityKeep => ({ rounds: state.goal, seats: state.cash.length, surrendered: state.out[seat] === 'quit' || state.out[seat] === 'idle', ...state.tally[seat] });
export interface BoardRow { person: SocialPerson; points: number; wins: number; played: number; me: boolean }
export interface DailyRow { person: SocialPerson; seconds: number; hints: number; points: number; me: boolean }
export interface GameHome { stats: GameStats; matches: GameMatch[] }
/** Horas sin jugar para poder dar por ganada una partida de dos, y segundos para que un bot juegue un turno en una mesa grande. */
export const CLAIM_HOURS = 48;
export const ASSIST_SECONDS = 60;
/** En las mesas, a quien ya se fue se le espera menos. */
export const ABSENT_SECONDS = 10;
/** VITACOINS con las que se puede sentar alguien a una mesa, y cuántas mesas al día. */
export const STAKES = [50, 100, 250, 500] as const;
export const COIN_TABLES_A_DAY = 10;
/**
 * El bote de una partida apostada: lo que pusieron todas las personas, también las que se fueron. Se lo lleva quien gana;
 * si nadie gana, o ganó quien ya no está, se reparte entre quienes siguen. Nunca se pierde ni aparece una ficha.
 */
export function potShares(stake: number, seats: Array<Pick<MatchSeat, 'seat' | 'person' | 'status'>>, end: GameEnd): Record<number, number> {
  const pot = stake * seats.filter(({ person }) => person).length;
  const here = seats.filter(({ person, status }) => person && status === 'joined').map(({ seat }) => seat);
  const won = here.filter((seat) => end.winners.includes(seat));
  const takers = won.length ? won : here;
  return Object.fromEntries(takers.map((seat, index) => [seat, Math.floor(pot / takers.length) + (index < pot % takers.length ? 1 : 0)]));
}

/** El reto del día es el mismo para todas las personas. */
export const dailySeed = (game: Puzzle, day: string): number => seedOf(`${game}:${day}`);
/** Lunes a miércoles, fácil; jueves a sábado, medio; domingo, difícil. */
export const dailyLevel = (day: string): Skill => { const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); return weekday === 0 ? 3 : weekday <= 3 ? 1 : 2; };
/** La respuesta completa de un pasatiempo, para comprobarla sin confiar en el teléfono. */
export const puzzleAnswer = (game: Puzzle, seed: number, level: Skill, language: 'es' | 'en'): string => game === 'sudoku' ? makeSudoku(seed, level).answer : makeCrossword(seed, level, language).cells;
