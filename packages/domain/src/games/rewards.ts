import { GAME_IDS, type GameId, type GameOutcome, type Skill } from './core.js';

/** Lo que lleva alguien en un juego. Lo cuenta el servidor. */
export interface GameTally { game: GameId; played: number; wins: number; draws: number; points: number; streak: number; best: number | null; hard: number; friends: number }
export interface GameStats { tallies: GameTally[]; points: number; week: number; /** Días seguidos con el reto diario resuelto. */ daily: number; dailyBest: number; /** Retos de hoy ya terminados. */ today?: Array<{ game: GameId; outcome: GameOutcome; seconds: number }> }

const BASE: Record<GameId, number> = { chess: 40, checkers: 25, stars: 30, line: 20, domino: 25, cards: 20, blackjack: 10, poker: 30, city: 60, sudoku: 30, crossword: 30 };
/** Puntos de una partida. Ganarle a una amistad vale como el nivel difícil, y con más gente en la mesa vale más. */
export function gamePoints(game: GameId, outcome: GameOutcome, { level = null, rivals = 1, daily = false, hints = 0 }: { level?: Skill | null; rivals?: number; daily?: boolean; hints?: number }): number {
  const base = BASE[game] * (level ? ({ 1: 1, 2: 1.6, 3: 2.5 })[level] : 2.5);
  const won = base * (1 + Math.max(0, rivals - 1) * .25) * (daily ? 1.5 : 1) * Math.max(.4, 1 - hints * .1);
  return Math.max(2, Math.round(outcome === 'win' ? won : outcome === 'draw' ? won * .4 : 3));
}
/** Puntos para llegar a cada nivel: cada uno pide un poco más que el anterior. */
export const pointsForLevel = (level: number): number => 50 * (level - 1) * level;
export function gameLevel(points: number): { level: number; from: number; to: number } {
  let level = 1;
  while (points >= pointsForLevel(level + 1)) level += 1;
  return { level, from: pointsForLevel(level), to: pointsForLevel(level + 1) };
}
export const RANKS: Array<{ from: number; name: string }> = [{ from: 1, name: 'Principiante' }, { from: 4, name: 'Aprendiz' }, { from: 8, name: 'Estratega' }, { from: 13, name: 'Experto' }, { from: 20, name: 'Maestría' }, { from: 30, name: 'Leyenda' }];
export const rankOf = (level: number): string => [...RANKS].reverse().find(({ from }) => level >= from)!.name;

export type GameTrophyTone = 'bronze' | 'silver' | 'gold';
export interface GameTrophy { id: string; name: string; text: string; tone: GameTrophyTone; game: GameId | null; have: number; need: number }
/** Reconocimientos: se calculan de lo jugado, así nunca se desfasan. */
export function gameTrophies({ tallies, points, dailyBest }: GameStats): GameTrophy[] {
  const of = (game: GameId) => tallies.find((tally) => tally.game === game);
  const sum = (pick: (tally: GameTally) => number) => tallies.reduce((total, tally) => total + pick(tally), 0);
  const list: Array<Omit<GameTrophy, 'have'> & { have: number }> = [
    { id: 'first', name: 'Primera victoria', text: 'Gana una partida de lo que sea', tone: 'bronze', game: null, have: sum(({ wins }) => wins), need: 1 },
    { id: 'ten', name: 'Racha de mesa', text: 'Gana 10 partidas', tone: 'silver', game: null, have: sum(({ wins }) => wins), need: 10 },
    { id: 'fifty', name: 'Mano maestra', text: 'Gana 50 partidas', tone: 'gold', game: null, have: sum(({ wins }) => wins), need: 50 },
    { id: 'all', name: 'De todo un poco', text: 'Juega todos los juegos', tone: 'silver', game: null, have: tallies.filter(({ played }) => played > 0).length, need: GAME_IDS.length },
    { id: 'row', name: 'En racha', text: 'Gana 5 seguidas en un mismo juego', tone: 'silver', game: null, have: Math.max(0, ...tallies.map(({ streak }) => streak)), need: 5 },
    { id: 'hard', name: 'Sin miedo', text: 'Gana 5 partidas en difícil', tone: 'gold', game: null, have: sum(({ hard }) => hard), need: 5 },
    { id: 'friends', name: 'Entre amistades', text: 'Gana 5 partidas a tus amistades', tone: 'gold', game: null, have: sum(({ friends }) => friends), need: 5 },
    { id: 'points', name: 'Mil puntos', text: 'Junta 1,000 puntos', tone: 'silver', game: null, have: points, need: 1_000 },
    { id: 'daily7', name: 'Cita diaria', text: 'Resuelve el reto del día 7 días seguidos', tone: 'gold', game: null, have: dailyBest, need: 7 },
    { id: 'chess', name: 'Jaque mate', text: 'Gana 5 partidas de ajedrez', tone: 'silver', game: 'chess', have: of('chess')?.wins ?? 0, need: 5 },
    { id: 'checkers', name: 'Dama coronada', text: 'Gana 5 partidas de damas', tone: 'silver', game: 'checkers', have: of('checkers')?.wins ?? 0, need: 5 },
    { id: 'stars', name: 'Cruce perfecto', text: 'Gana 5 partidas de damas chinas', tone: 'silver', game: 'stars', have: of('stars')?.wins ?? 0, need: 5 },
    { id: 'line', name: 'Cuatro seguidas', text: 'Gana 5 partidas de Cuatro en línea', tone: 'silver', game: 'line', have: of('line')?.wins ?? 0, need: 5 },
    { id: 'domino', name: 'Capicúa', text: 'Gana 5 partidas de dominó', tone: 'silver', game: 'domino', have: of('domino')?.wins ?? 0, need: 5 },
    { id: 'cards', name: '¡VITA!', text: 'Gana 5 partidas de VitaCards', tone: 'silver', game: 'cards', have: of('cards')?.wins ?? 0, need: 5 },
    { id: 'blackjack', name: 'Veintiuno', text: 'Sal ganando de 5 mesas de blackjack', tone: 'silver', game: 'blackjack', have: of('blackjack')?.wins ?? 0, need: 5 },
    { id: 'poker', name: 'Cara de póker', text: 'Sal ganando de 5 mesas de póker', tone: 'silver', game: 'poker', have: of('poker')?.wins ?? 0, need: 5 },
    { id: 'sudoku', name: 'Nueve por nueve', text: 'Resuelve 9 sudokus', tone: 'silver', game: 'sudoku', have: of('sudoku')?.wins ?? 0, need: 9 },
    { id: 'crossword', name: 'Buenas palabras', text: 'Resuelve 9 crucigramas', tone: 'silver', game: 'crossword', have: of('crossword')?.wins ?? 0, need: 9 },
  ];
  return list.map((trophy) => ({ ...trophy, have: Math.min(trophy.have, trophy.need) }));
}
