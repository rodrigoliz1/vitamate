import { chessStates, moveSign, openingOf, sumChess, t, translate, uiLanguage, type ChessGame, type ChessKind, type ChessMove, type ChessState, type ChessStudy, type GradedMove } from '@vitamate/domain';
import { request } from '../services/api';
import type { CoachJob } from './coach.worker';

const make = () => new Worker(new URL('./coach.worker.ts', import.meta.url), { type: 'module' });
let helper: Worker | null = null;
let last = 0;
const waiting = new Map<number, (result: unknown) => void>();
type Ask = CoachJob extends infer Job ? Job extends { id: number } ? Omit<Job, 'id'> : never : never;
function ask<T>(job: Ask): Promise<T> {
  if (!helper) { helper = make(); helper.onmessage = ({ data }: MessageEvent<{ id: number; result: unknown }>) => { waiting.get(data.id)?.(data.result); waiting.delete(data.id); }; }
  const id = last += 1;
  return new Promise((resolve) => { waiting.set(id, resolve as (result: unknown) => void); helper!.postMessage({ id, ...job }); });
}
export const studyMove = (state: ChessState, ms = 700) => ask<ChessStudy>({ kind: 'study', state, ms });
export const gradeMove = (state: ChessState, move: ChessMove, next: ChessState, ms = 450) => ask<GradedMove>({ kind: 'grade', state, move, next, ms });

// ---------- Repasos guardados en este teléfono ----------
const KEPT = 'vitamate.chess.reviews';
type Kept = Array<{ id: string; moves: GradedMove[] }>;
const kept = (): Kept => { try { const list: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '[]'); return Array.isArray(list) ? list as Kept : []; } catch { return []; } };
export const keptReview = (id: string): GradedMove[] | null => kept().find((item) => item.id === id)?.moves ?? null;
/** Repasa la partida y avisa con cada jugada. Devuelve cómo detenerse. */
export function review(game: Pick<ChessGame, 'id' | 'moves'>, onMove: (moves: GradedMove[]) => void, onDone: (moves: GradedMove[]) => void): () => void {
  const worker = make();
  const moves: GradedMove[] = [];
  worker.onmessage = ({ data }: MessageEvent<{ graded?: GradedMove; done?: boolean }>) => {
    if (data.graded) { moves.push(data.graded); onMove(moves.slice()); return; }
    worker.terminate();
    try { localStorage.setItem(KEPT, JSON.stringify([{ id: game.id, moves }, ...kept().filter(({ id }) => id !== game.id)].slice(0, 8))); } catch { /* Sin espacio, se vuelve a repasar otro día. */ }
    onDone(moves);
  };
  worker.postMessage({ id: 1, kind: 'review', log: game.moves, ms: game.moves.length > 120 ? 170 : 260 } satisfies CoachJob);
  return () => worker.terminate();
}

export const chessApi = {
  mine: () => request<{ games: ChessGame[]; lessons: string[] }>('/v1/chess'),
  saveReview: (game: ChessGame, moves: GradedMove[]) => request(`/v1/chess/games/${game.id}/review`, { method: 'POST', body: JSON.stringify(sumChess(moves, game.seat)) }),
  learned: (lesson: string) => request('/v1/chess/lessons', { method: 'POST', body: JSON.stringify({ lesson }) }),
};

// ---------- Palabras ----------
export const KIND_NAMES: Record<ChessKind, string> = { brilliant: 'Brillante', great: 'Muy buena', best: 'La mejor', good: 'Buena', book: 'De libro', forced: 'Obligada', inaccuracy: 'Imprecisa', mistake: 'Error', blunder: 'Error grave' };
export const KIND_SIGNS: Record<ChessKind, string> = { brilliant: '!!', great: '!', best: '★', good: '✓', book: '≡', forced: '→', inaccuracy: '?!', mistake: '?', blunder: '??' };
const THE: Record<string, string> = { p: 'el peón', n: 'el caballo', b: 'el alfil', r: 'la torre', q: 'la dama', k: 'el rey' };
const the = (piece = 'p') => translate(THE[piece]);
const both = (pieces: string[] = []) => pieces.length < 2 ? the(pieces[0]) : t`${the(pieces[0])} y ${the(pieces[1])}`;
const square = (index = 0) => `${'abcdefgh'[index % 8]}${8 - (index >> 3)}`;
export const signOf = (state: ChessState, move: ChessMove): string => moveSign(state, move, uiLanguage() === 'en' ? { n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' } : { n: 'C', b: 'A', r: 'T', q: 'D', k: 'R' });
/** Por qué fue buena o mala. `mine` dice si la jugó quien está leyendo. */
export function noteText({ note }: Pick<GradedMove, 'note'>, mine: boolean): string {
  switch (note.kind) {
    case 'mate': return translate('Jaque mate.');
    case 'mating': return t`Lleva a mate en ${note.moves ?? 1}.`;
    case 'sacrifice': return t`Entrega ${the(note.piece)} y sale ganando. Hay que verlo para jugarlo.`;
    case 'wins': return t`Gana ${the(note.piece)} de ${square(note.square)}.`;
    case 'fork': return t`Horquilla: ataca a la vez ${both(note.pieces)}.`;
    case 'saves': return t`Pone a salvo ${the(note.piece)}, que estaba en peligro.`;
    case 'promotes': return translate('El peón llega hasta el final y corona.');
    case 'castles': return translate('El rey queda protegido y la torre entra en juego.');
    case 'develops': return t`Saca ${the(note.piece)} a jugar. Así se empieza bien.`;
    case 'center': return translate('Toma lugar en el centro.');
    case 'only': return translate('Era la única que mantenía la posición.');
    case 'solid': return translate('Mantiene la posición en orden.');
    case 'book': return translate('Una jugada conocida de apertura.');
    case 'forced': return translate('No había otra jugada posible.');
    case 'missed-mate': return mine ? t`Tenías mate en ${note.moves ?? 1}.` : t`Se le fue un mate en ${note.moves ?? 1}.`;
    case 'allows-mate': return t`Permite mate en ${note.moves ?? 1}.`;
    case 'hangs': return t`Deja sin defensa ${the(note.piece)} de ${square(note.square)}.`;
    case 'allows-fork': return t`Permite una horquilla de ${the(note.piece)} contra ${both(note.pieces)}.`;
    case 'missed-win': return mine ? t`Podías ganar ${the(note.piece)} de ${square(note.square)}.` : t`Podía ganar ${the(note.piece)} de ${square(note.square)}.`;
    case 'missed-fork': return t`Había una horquilla contra ${both(note.pieces)}.`;
    case 'stalemate': return translate('Deja la partida en empate cuando había ventaja.');
    default: return translate('Cede ventaja. Había una jugada con más fuerza.');
  }
}
export const openingName = (log: string[]) => openingOf(log)?.name ?? null;
export { chessStates };
