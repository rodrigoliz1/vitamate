import type { BlackjackState } from './blackjack.js';
import { cityBeat } from './city/show.js';
import type { CityState } from './city/engine.js';
import type { BoardGame } from './core.js';

/**
 * El reloj de las partidas en vivo. Pasado el tiempo se juega en automático, sin gastar nada por esa persona;
 * a la tercera vez seguida sale de la partida. Ajedrez, damas, damas chinas y cuatro en línea se juegan por turnos, con calma.
 */
export const IDLE_LIMIT = 3;
export const TIMED_GAMES: readonly BoardGame[] = ['domino', 'cards', 'blackjack', 'poker', 'city'];
export const isTimed = (game: BoardGame): boolean => TIMED_GAMES.includes(game);
interface Clocked { /** Turnos automáticos seguidos de cada lugar, y en qué turno fue el último. */ idle?: number[]; idleAt?: string[] }

/** Segundos para la decisión que toca, contando lo que tarda en verse lo anterior. */
export function turnSeconds(game: BoardGame, state: object): number {
  if (game === 'city') {
    const now = state as CityState;
    // En las clásicas se construye y se negocia en el propio turno: hace falta más tiempo.
    const base = now.trade ? 40 : now.rules > 1 && (now.phase === 'roll' || now.phase === 'manage') ? { roll: 30, manage: 45 }[now.phase] : { roll: 20, buy: 25, auction: 15, travel: 20, market: 60, debt: 40, manage: 30, over: 0 }[now.phase];
    return base + Math.ceil(cityBeat(now) / 1_000);
  }
  const closed = Boolean((state as { closed?: unknown }).closed);
  if (game === 'poker') return 12 + (closed ? 9 : 0);
  if (game === 'blackjack') return (state as BlackjackState).phase === 'insurance' ? 12 : (state as BlackjackState).phase === 'bet' ? 15 + (closed ? 6 : 0) : 18;
  return (game === 'cards' ? 18 : 25) + (closed ? 6 : 0);
}
/** Lo que identifica un turno, para que varias decisiones del mismo turno cuenten una sola vez. */
function turnKey(game: BoardGame, state: object): string | null {
  if (game === 'city') return `${(state as CityState).round}:${(state as CityState).at}`;
  return game === 'poker' || game === 'blackjack' ? String((state as { round: number }).round) : null;
}
const seatsOf = (state: object): number => { const { cash, stacks, hands } = state as { cash?: unknown[]; stacks?: unknown[]; hands?: unknown[] }; return (cash ?? stacks ?? hands ?? []).length; };
/** Deja anotado en la partida si ese lugar jugó por sí mismo o en automático. */
export function noteTurn<S extends object>(game: BoardGame, before: S, after: S, seat: number, auto: boolean): S & Clocked {
  const was = before as Clocked;
  const idle = was.idle ?? Array.from({ length: seatsOf(before) }, () => 0);
  const idleAt = was.idleAt ?? idle.map(() => '');
  if (!auto) return { ...after, idle: idle.map((times, index) => index === seat ? 0 : times), idleAt: idleAt.map((key, index) => index === seat ? '' : key) };
  const key = turnKey(game, before);
  // Cerrar solo un turno que sí jugó no es una falta.
  const kind = game === 'city' ? (before as unknown as CityState) : null;
  const free = Boolean(kind && !kind.trade && (kind.phase === 'manage' || kind.phase === 'market')) || (key !== null && idleAt[seat] === key);
  return { ...after, idle: free ? idle : idle.map((times, index) => index === seat ? times + 1 : times), idleAt: free ? idleAt : idleAt.map((item, index) => index === seat ? key ?? '' : item) };
}
export const idleTimes = (state: object, seat: number): number => (state as Clocked).idle?.[seat] ?? 0;
