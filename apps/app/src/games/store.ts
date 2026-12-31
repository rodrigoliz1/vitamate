import type { AnyMove, GameId, GameSolo } from '@vitamate/domain';
import type { PuzzleSave } from './puzzles';

/** Una partida en curso en este teléfono. Se puede cerrar la app y seguir después. */
export interface SoloSave { solo: GameSolo; /** Lugar de quien juega. */ seat: number; moves: Array<[number, AnyMove]>; puzzle: PuzzleSave | null; /** Hora del teléfono en que empezó a correr el tiempo. */ since: number; local: boolean }
const key = (user: string, game: GameId, daily: boolean) => `vitamate.game.${user || 'yo'}.${game}${daily ? '.hoy' : ''}`;
export function readSolo(user: string, game: GameId, daily = false): SoloSave | null { try { return JSON.parse(localStorage.getItem(key(user, game, daily)) ?? 'null') as SoloSave | null; } catch { return null; } }
export function writeSolo(user: string, save: SoloSave): void { try { localStorage.setItem(key(user, save.solo.game, Boolean(save.solo.daily)), JSON.stringify(save)); } catch { /* Sin espacio, la partida sigue pero no se podrá retomar. */ } }
export function dropSolo(user: string, game: GameId, daily = false): void { try { localStorage.removeItem(key(user, game, daily)); } catch { /* Nada que borrar. */ } }
export const clock = (seconds: number): string => { const minutes = Math.floor(seconds / 60); return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${minutes}:${String(seconds % 60).padStart(2, '0')}`; };
