import { MATE, chess, exchange, mateIn, pieceWorth, preyOf, readMove, studyChess, type ChessMove, type ChessState, type ChessStudy } from './chess.js';

/** Cómo estuvo una jugada. */
export type ChessKind = 'brilliant' | 'great' | 'best' | 'good' | 'book' | 'forced' | 'inaccuracy' | 'mistake' | 'blunder';
export type ChessNoteKind = 'mate' | 'mating' | 'sacrifice' | 'wins' | 'fork' | 'saves' | 'promotes' | 'castles' | 'develops' | 'center' | 'only' | 'solid' | 'book' | 'forced'
  | 'missed-mate' | 'allows-mate' | 'hangs' | 'allows-fork' | 'missed-win' | 'missed-fork' | 'stalemate' | 'drifts';
/** Por qué. El texto lo pone la aplicación, en el idioma de cada quien. */
export interface ChessNote { kind: ChessNoteKind; piece?: string; square?: number; /** Jugadas para el mate. */ moves?: number; pieces?: string[] }
export interface GradedMove { move: ChessMove; kind: ChessKind; /** De 0 a 100. */ accuracy: number; /** Probabilidad de que ganen las blancas después de la jugada, de 0 a 100. */ chance: number; best: ChessMove | null; /** Lo que contestaría el motor. */ reply: ChessMove | null; note: ChessNote; /** Qué lograba la mejor, cuando ésta no lo fue. */ idea?: ChessNote }
export interface ChessReview { accuracy: number; brilliant: number; good: number; inaccuracy: number; mistake: number; blunder: number; missedMates: number; hanging: number; worst: string | null }
export interface ChessGame { id: string; seat: 0 | 1; rival: string | null; level: number | null; outcome: 'win' | 'draw' | 'loss'; reason: string; moves: string[]; review: ChessReview | null; at: string }

/** Ventaja en centésimas de peón convertida en probabilidad de ganar. */
export const chanceOf = (value: number): number => 100 / (1 + Math.exp(-.00368208 * Math.max(-1_500, Math.min(1_500, value))));
const accuracyOf = (drop: number): number => Math.max(0, Math.min(100, 103.1668 * Math.exp(-.04354 * drop) - 3.1669));
export const isGood = (kind: ChessKind): boolean => !['inaccuracy', 'mistake', 'blunder'].includes(kind);

/** Todas las posiciones de una partida, desde el principio. */
export function chessStates(log: string[], start: ChessState = chess.start(2, 0)): ChessState[] {
  const out = [start];
  for (const text of log) { const now = out[out.length - 1]; const next = chess.play(now, now.white ? 0 : 1, readMove(text)); if (!next) break; out.push(next); }
  return out;
}

/** Aperturas conocidas. Se reconoce la más larga que coincida. */
const BOOK: ReadonlyArray<readonly [string, string]> = [
  ['Apertura de peón de rey', 'e2e4'], ['Apertura de peón de dama', 'd2d4'], ['Apertura inglesa', 'c2c4'], ['Apertura Réti', 'g1f3'],
  ['Defensa siciliana', 'e2e4 c7c5'], ['Siciliana abierta', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3'], ['Siciliana Najdorf', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6'],
  ['Defensa francesa', 'e2e4 e7e6 d2d4 d7d5'], ['Defensa Caro-Kann', 'e2e4 c7c6 d2d4 d7d5'], ['Defensa escandinava', 'e2e4 d7d5 e4d5 d8d5 b1c3'], ['Defensa Pirc', 'e2e4 d7d6 d2d4 g8f6 b1c3'],
  ['Partida abierta', 'e2e4 e7e5 g1f3 b8c6'], ['Apertura italiana', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'], ['Defensa de los dos caballos', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'], ['Apertura italiana', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6'], ['Apertura italiana', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6'],
  ['Apertura española', 'e2e4 e7e5 g1f3 b8c6 f1b5'], ['Apertura española', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1'], ['Apertura escocesa', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4'], ['Defensa Petrov', 'e2e4 e7e5 g1f3 g8f6'], ['Defensa Philidor', 'e2e4 e7e5 g1f3 d7d6'], ['Gambito de rey', 'e2e4 e7e5 f2f4'], ['Apertura vienesa', 'e2e4 e7e5 b1c3'],
  ['Gambito de dama', 'd2d4 d7d5 c2c4'], ['Gambito de dama rehusado', 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5'], ['Gambito de dama aceptado', 'd2d4 d7d5 c2c4 d5c4 g1f3'], ['Defensa eslava', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6'], ['Sistema Londres', 'd2d4 d7d5 g1f3 g8f6 c1f4'], ['Sistema Londres', 'd2d4 d7d5 c1f4'],
  ['Defensa india de rey', 'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7'], ['Defensa nimzoindia', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4'], ['Defensa india de dama', 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6'], ['Defensa holandesa', 'd2d4 f7f5'],
];
/** Nombre de la apertura y cuántas jugadas siguieron el libro. */
export function openingOf(log: string[]): { name: string; moves: number } | null {
  const game = log.join(' ');
  let found: { name: string; moves: number } | null = null;
  let known = 0;
  for (const [name, line] of BOOK) {
    if (`${game} `.startsWith(`${line} `) && line.split(' ').length > (found?.moves ?? 0)) found = { name, moves: line.split(' ').length };
    const steps = line.split(' ');
    let same = 0;
    while (same < steps.length && steps[same] === log[same]) same += 1;
    known = Math.max(known, same);
  }
  return found && { name: found.name, moves: known };
}

/** Piezas valiosas o sin defensa que ataca a la vez una sola. */
function forkOf(state: ChessState, square: number): string[] {
  const own = pieceWorth(state.board[square]);
  if (exchange(state, square) > 0) return [];
  const prey = preyOf(state, square).filter((to) => { const piece = state.board[to]; return piece.toLowerCase() === 'k' || pieceWorth(piece) > own + 50 || (piece.toLowerCase() !== 'p' && exchange({ ...state, white: !state.white }, to) >= 200); });
  return prey.length > 1 ? prey.map((to) => state.board[to].toLowerCase()).sort((a, b) => (b === 'k' ? 1 : 0) - (a === 'k' ? 1 : 0) || pieceWorth(b) - pieceWorth(a)) : [];
}
/** Lo que gana de verdad una captura, ya contando lo que se devuelve. */
const taken = (state: ChessState, move: ChessMove, next: ChessState): number => state.board[move.to] === '.' ? 0 : pieceWorth(state.board[move.to]) - exchange(next, move.to);

function praise(state: ChessState, move: ChessMove, next: ChessState, value: number, sacrifice: boolean, lonely: boolean): ChessNote {
  const piece = state.board[move.from].toLowerCase();
  if (next.over?.reason === 'mate') return { kind: 'mate' };
  if (value > MATE) return { kind: 'mating', moves: mateIn(value) };
  if (sacrifice) return { kind: 'sacrifice', piece };
  if (move.promote) return { kind: 'promotes', piece: move.promote };
  if (taken(state, move, next) >= 100) return { kind: 'wins', piece: state.board[move.to].toLowerCase(), square: move.to };
  const pieces = forkOf(next, move.to);
  if (pieces.length) return { kind: 'fork', piece, pieces };
  if (piece !== 'k' && exchange({ ...state, white: !state.white, passant: -1 }, move.from) >= 200 && exchange(next, move.to) === 0) return { kind: 'saves', piece };
  if (piece === 'k' && Math.abs(move.to - move.from) === 2) return { kind: 'castles' };
  if (lonely) return { kind: 'only' };
  if (state.count < 24 && 'nb'.includes(piece) && move.from >> 3 === (state.white ? 7 : 0)) return { kind: 'develops', piece };
  if (state.count < 8 && piece === 'p' && [27, 28, 35, 36].includes(move.to)) return { kind: 'center' };
  return { kind: 'solid' };
}
function blame(state: ChessState, next: ChessState, before: ChessStudy, after: ChessStudy): ChessNote {
  if (next.over && next.over.reason !== 'mate') return { kind: 'stalemate' };
  if (after.value > MATE) return { kind: 'allows-mate', moves: mateIn(after.value) };
  if (before.value > MATE) return { kind: 'missed-mate', moves: mateIn(before.value) };
  const reply = after.best;
  const answer = reply && chess.play(next, next.white ? 0 : 1, reply);
  if (reply && answer && taken(next, reply, answer) >= 100) return { kind: 'hangs', piece: next.board[reply.to].toLowerCase(), square: reply.to };
  const better = before.best;
  const wish = better && chess.play(state, state.white ? 0 : 1, better);
  if (better && wish && taken(state, better, wish) >= 100) return { kind: 'missed-win', piece: state.board[better.to].toLowerCase(), square: better.to };
  if (reply && answer) { const pieces = forkOf(answer, reply.to); if (pieces.length) return { kind: 'allows-fork', piece: answer.board[reply.to].toLowerCase(), pieces }; }
  if (better && wish) { const pieces = forkOf(wish, better.to); if (pieces.length) return { kind: 'missed-fork', piece: wish.board[better.to].toLowerCase(), pieces }; }
  return { kind: 'drifts' };
}

/** Califica una jugada con lo que el motor veía antes y lo que ve después. */
export function gradeChess(state: ChessState, move: ChessMove, before: ChessStudy, after: ChessStudy, book = false): GradedMove {
  const next = chess.play(state, state.white ? 0 : 1, move)!;
  const isBest = before.best !== null && before.best.from === move.from && before.best.to === move.to && before.best.promote === move.promote;
  const value = -after.value;
  const top = Math.max(before.value, isBest ? value : -Infinity);
  const drop = isBest ? 0 : Math.max(0, chanceOf(top) - chanceOf(value));
  const chance = state.white ? chanceOf(value) : 100 - chanceOf(value);
  const rest = { move, accuracy: book ? 100 : accuracyOf(drop), chance, best: before.best, reply: after.best };
  if (chess.moves(state).length === 1) return { ...rest, kind: 'forced', accuracy: 100, note: next.over?.reason === 'mate' ? { kind: 'mate' } : { kind: 'forced' } };
  if (book && drop < 12) return { ...rest, kind: 'book', note: { kind: 'book' } };
  // Dejar ir un mate, o permitirlo, se señala siempre: aunque la partida siga ganada, o ya fuera perdida.
  const [missed, allowed] = [before.value > MATE && value < MATE, after.value > MATE && before.value > -MATE && !isBest];
  if (missed || allowed || drop >= 6) {
    const wish = before.best && chess.play(state, state.white ? 0 : 1, before.best);
    const idea = before.best && wish ? praise(state, before.best, wish, before.value, false, false) : null;
    return { ...rest, kind: drop >= 20 ? 'blunder' : drop >= 12 || allowed ? 'mistake' : 'inaccuracy', note: blame(state, next, before, after), ...(idea && idea.kind !== 'solid' ? { idea } : {}) };
  }
  const back = state.last !== null && state.last.to === move.to && state.board[move.to] !== '.';
  const given = exchange(next, move.to) - (state.board[move.to] === '.' ? 0 : pieceWorth(state.board[move.to]));
  const sacrifice = drop <= 2 && !move.promote && given >= 200 && value >= 50 && (before.value < 700 || value > MATE) && next.over === undefined;
  const lonely = isBest && !back && before.second !== null && chanceOf(before.value) - chanceOf(before.second) >= 14;
  const kind: ChessKind = sacrifice ? 'brilliant' : lonely && next.over === undefined ? 'great' : drop <= 1 ? 'best' : 'good';
  return { ...rest, kind, note: praise(state, move, next, value, sacrifice, lonely) };
}

/** Repasa una partida jugada por jugada. Va avisando para que se pueda mirar mientras termina. */
export function* reviewChess(log: string[], ms = 260, depth = 6): Generator<GradedMove> {
  const states = chessStates(log);
  const book = openingOf(log)?.moves ?? 0;
  let before = studyChess(states[0], ms, depth);
  for (let index = 0; index + 1 < states.length; index += 1) {
    const after = studyChess(states[index + 1], ms, depth);
    yield gradeChess(states[index], states[index + 1].last!, before, after, index < book);
    before = after;
  }
}
/** Resumen de las jugadas de una persona. */
export function sumChess(moves: GradedMove[], seat: 0 | 1): ChessReview {
  const mine = moves.filter((_, index) => index % 2 === seat);
  const count = (...kinds: ChessKind[]) => mine.filter(({ kind }) => kinds.includes(kind)).length;
  const notes = (...kinds: ChessNoteKind[]) => mine.filter(({ note }) => kinds.includes(note.kind)).length;
  const worst = mine.filter(({ kind }) => !isGood(kind)).sort((a, b) => a.accuracy - b.accuracy)[0];
  return { accuracy: mine.length ? Math.round(mine.reduce((sum, { accuracy }) => sum + accuracy, 0) / mine.length) : 0, brilliant: count('brilliant'), good: count('great', 'best', 'good', 'book', 'forced'), inaccuracy: count('inaccuracy'), mistake: count('mistake'), blunder: count('blunder'), missedMates: notes('missed-mate'), hanging: notes('hangs'), worst: worst ? `${'abcdefgh'[worst.move.from % 8]}${8 - (worst.move.from >> 3)}${'abcdefgh'[worst.move.to % 8]}${8 - (worst.move.to >> 3)}${worst.move.promote ?? ''}` : null };
}
/** Precisión por etapa: apertura, medio juego y final. */
export function chessStages(moves: GradedMove[], states: ChessState[], seat: 0 | 1): Array<{ stage: 'opening' | 'middle' | 'end'; accuracy: number }> {
  const stageOf = (index: number) => { const heavy = [...states[index].board].reduce((sum, piece) => sum + ('pk.'.includes(piece.toLowerCase()) ? 0 : pieceWorth(piece)), 0); return heavy <= 2_600 ? 'end' : index < 20 ? 'opening' : 'middle'; };
  return (['opening', 'middle', 'end'] as const).flatMap((stage) => { const mine = moves.filter((_, index) => index % 2 === seat && stageOf(index) === stage); return mine.length ? [{ stage, accuracy: Math.round(mine.reduce((sum, { accuracy }) => sum + accuracy, 0) / mine.length) }] : []; });
}
