import { gamesApi } from '../services/games';
import { engineOf, soloStart, type AnyMove, type AnyState, type GameId, type GameSolo } from '@vitamate/domain';
import type { PuzzleSave } from './puzzles';

/** Una partida en curso en este teléfono. Se puede cerrar la app y seguir después. */
export interface SoloSave { solo: GameSolo; /** Lugar de quien juega. */ seat: number; moves: Array<[number, AnyMove]>; puzzle: PuzzleSave | null; /** Reglamento de VITACITY; las guardadas antes no lo traen y son del primero. */ rules?: number; /** Hora del teléfono en que empezó a correr el tiempo. */ since: number; local: boolean; /** Ajedrez con maestro al lado: explica cada jugada y deja regresar. Cuenta como fácil. */ coach?: boolean }
const key = (user: string, game: GameId, daily: boolean) => `vitamate.game.${user || 'yo'}.${game}${daily ? '.hoy' : ''}`;
/** Una partida que ya no se entiende (guardada a medias o por otra versión) se descarta: si no, su pantalla fallaría siempre. */
const sound = (save: SoloSave): boolean => {
  if (!save.solo?.game || !Array.isArray(save.moves)) return false;
  if (save.solo.game === 'sudoku' || save.solo.game === 'crossword') return true;
  const engine = engineOf(save.solo.game);
  let state: AnyState | null = soloStart(save.solo, save.rules ?? 1);
  for (const item of save.moves) { state = Array.isArray(item) ? engine.play(state, item[0], item[1]) : null; if (!state) return false; }
  return true;
};
export function readSolo(user: string, game: GameId, daily = false): SoloSave | null {
  try { const save = JSON.parse(localStorage.getItem(key(user, game, daily)) ?? 'null') as SoloSave | null; if (!save || sound(save)) return save; } catch { /* Abajo se descarta. */ }
  dropSolo(user, game, daily); return null;
}
export function writeSolo(user: string, save: SoloSave): void { try { localStorage.setItem(key(user, save.solo.game, Boolean(save.solo.daily)), JSON.stringify(save)); } catch { /* Sin espacio, la partida sigue pero no se podrá retomar. */ } }
export function dropSolo(user: string, game: GameId, daily = false): void { try { localStorage.removeItem(key(user, game, daily)); } catch { /* Nada que borrar. */ } }
export const clock = (seconds: number): string => { const minutes = Math.floor(seconds / 60); return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${minutes}:${String(seconds % 60).padStart(2, '0')}`; };

// ---------- Resultados que esperan señal ----------
interface Pending { id: string; seat?: number; moves?: Array<[number, AnyMove]>; resigned?: boolean; helped?: boolean; answer?: string | null; hints?: number }
const pendingKey = (user: string) => `vitamate.games.pending.${user || 'yo'}`;
const pending = (user: string): Pending[] => { try { const list: unknown = JSON.parse(localStorage.getItem(pendingKey(user)) ?? '[]'); return Array.isArray(list) ? list as Pending[] : []; } catch { return []; } };
const keep = (user: string, list: Pending[]) => { try { if (list.length) localStorage.setItem(pendingKey(user), JSON.stringify(list.slice(-10))); else localStorage.removeItem(pendingKey(user)); } catch { /* Sin espacio no se puede guardar. */ } };
/** Sin red o con el servidor caído vale la pena volver a intentar; un «no» del servidor es definitivo. */
export const canRetry = (error: unknown): boolean => { const { status = 0 } = error as { status?: number }; return !status || status === 429 || status >= 500; };
const post = (item: Pending) => item.moves ? gamesApi.finishBoard(item.id, item.seat ?? 0, item.moves, Boolean(item.resigned), Boolean(item.helped)) : gamesApi.finishPuzzle(item.id, item.answer ?? null, item.hints ?? 0);
/** Manda un resultado; si no hay señal, lo guarda para después. */
export async function sendResult(user: string, item: Pending): Promise<GameSolo> {
  try { return await post(item); } catch (error) { if (canRetry(error)) keep(user, [...pending(user).filter(({ id }) => id !== item.id), item]); throw error; }
}
/** Manda lo que quedó esperando. Dice si algo llegó. */
export async function flushResults(user: string): Promise<boolean> {
  let sent = false;
  for (const item of pending(user)) {
    try { await post(item); sent = true; } catch (error) { if (canRetry(error)) break; }
    keep(user, pending(user).filter(({ id }) => id !== item.id));
  }
  return sent;
}
