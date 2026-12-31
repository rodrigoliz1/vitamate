import type { AnyMove, BoardGame, BoardRow, CityStats, CityToken, DailyRow, GameHome, GameId, GameMatch, GameSolo, Puzzle, Skill } from '@vitamate/domain';
import { request } from './api';

const send = <T>(path: string, body: unknown = {}) => request<T>(`/v1/games${path}`, { method: 'POST', body: JSON.stringify(body) });
const get = <T>(path: string) => request<T>(`/v1/games${path}`);
export interface SoloDraft { game: GameId; level: Skill; seats: number; goal: number; daily: string | null; language: 'es' | 'en' }
export interface MatchDraft { id: string; game: BoardGame; people: string[]; bots: number; level: Skill; goal: number; /** VITACOINS de entrada; cero es de prueba. */ stake?: number }
export interface RoomDraft { id: string; goal: number; people: string[]; bots: Skill[]; look: CityToken }
/** Un cambio a la vez en la sala de VITACITY. */
export type RoomChange = { look: CityToken } | { ready: boolean } | { goal: number } | { bots: Skill[] } | { invite: string } | { remove: number };
export const gamesApi = {
  home: (day: string) => get<GameHome>(`?day=${day}`),
  board: async (game: GameId | null, scope: 'week' | 'all') => (await get<{ rows: BoardRow[] }>(`/board?scope=${scope}${game ? `&game=${game}` : ''}`)).rows,
  daily: async (game: Puzzle, day: string) => (await get<{ rows: DailyRow[] }>(`/daily?game=${game}&day=${day}`)).rows,
  start: (draft: SoloDraft) => send<GameSolo>('/solo', draft),
  finishPuzzle: (id: string, answer: string | null, hints: number) => send<GameSolo>(`/solo/${id}`, { answer, hints }),
  finishBoard: (id: string, seat: number, moves: Array<[number, AnyMove]>, resigned: boolean, helped = false) => send<GameSolo>(`/solo/${id}`, { seat, moves, resigned, helped }),
  invite: (draft: MatchDraft) => send<GameMatch>('/matches', draft),
  match: (id: string) => get<GameMatch>(`/matches/${id}`),
  answer: (id: string, accept: boolean) => send<GameMatch>(`/matches/${id}/answer`, { accept }),
  begin: (id: string) => send<GameMatch>(`/matches/${id}/start`),
  move: (id: string, move: AnyMove) => send<GameMatch>(`/matches/${id}/move`, { move }),
  leave: (id: string) => send(`/matches/${id}/leave`),
  room: (draft: RoomDraft) => send<GameMatch>('/rooms', draft),
  join: (code: string) => send<GameMatch>('/rooms/join', { code }),
  change: (id: string, change: RoomChange) => send<GameMatch>(`/matches/${id}/room`, change),
  cityStats: () => get<CityStats>('/city/stats'),
  nudge: (id: string) => send<GameMatch>(`/matches/${id}/nudge`),
};
