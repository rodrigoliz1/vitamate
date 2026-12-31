import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHESS_LESSONS, MATE, chanceOf, chess, chessFrom, chessStates, exchange, gradeChess, moveSign, openingOf, readMove, reviewChess, studyChess, sumChess, moveText, type ChessState, isGood } from '../src/index.js';

const ES = { n: 'C', b: 'A', r: 'T', q: 'D', k: 'R' };
const step = (state: ChessState, move: string): ChessState => { const next = chess.play(state, state.white ? 0 : 1, readMove(move)); assert.ok(next, `${move} no es legal`); return next; };
const grade = (fen: string, move: string, depth = 4) => { const state = chessFrom(fen); return gradeChess(state, readMove(move), studyChess(state, 60_000, depth), studyChess(step(state, move), 60_000, depth)); };

test('cada lección se puede resolver y la solución es la mejor', () => {
  assert.equal(new Set(CHESS_LESSONS.map(({ id }) => id)).size, CHESS_LESSONS.length);
  for (const lesson of CHESS_LESSONS) for (const [index, item] of lesson.steps.entries()) {
    const name = `${lesson.id} ${index + 1}`;
    const start = chessFrom(item.fen);
    if (!item.lines) { assert.ok(item.marks?.length, name); continue; }
    if (item.notes) assert.equal(item.notes.length, Math.ceil(item.lines[0].length / 2), name);
    for (const line of item.lines) {
      assert.equal(line.length % 2, 1, `${name}: termina quien aprende`);
      let state = start;
      for (const [turn, move] of line.entries()) {
        const next = step(state, move);
        if (turn % 2 === 0 && !['oposicion', 'cuadro'].includes(lesson.id)) {
          const [before, after] = [studyChess(state, 60_000, 3), studyChess(next, 60_000, 3)];
          assert.ok(chanceOf(before.value) - chanceOf(-after.value) < (lesson.course === 'opening' ? 20 : item.open ? 12 : 6), `${name}: ${move} no es buena (${before.value}, ${-after.value}, mejor ${before.best && moveText(before.best)})`);
        }
        state = next;
      }
      if (item.mate) assert.equal(state.over?.reason, 'mate', name);
    }
    // Una sola respuesta correcta: las demás son claramente peores.
    if (!item.open && !['oposicion', 'cuadro'].includes(lesson.id)) {
      const right = new Set(item.lines.map(([move]) => move));
      const value = (move: string) => -studyChess(step(start, move), 60_000, 3).value;
      const worst = Math.min(...[...right].map(value));
      for (const move of chess.moves(start).map(moveText)) if (!right.has(move) && !(item.mate && step(start, move).over?.reason === 'mate')) { const other = value(move); assert.ok(worst > MATE ? other < worst : other < worst - 90, `${name}: también sirve ${move} (${other} contra ${worst})`); }
    }
  }
});
test('la oposición y el cuadro ganan, y las otras jugadas no', () => {
  const wins = (fen: string, move: string) => -studyChess(step(chessFrom(fen), move), 60_000, 9).value;
  assert.ok(wins('8/8/8/5k2/P7/8/8/7K w - -', 'a4a5') > 600);
  assert.ok(wins('8/8/8/5k2/P7/8/8/7K w - -', 'h1g2') < 300);
});
test('una captura cuenta lo que se devuelve', () => {
  assert.equal(exchange(chessFrom('6k1/5pp1/4p2p/3p4/8/8/5PPP/3Q2K1 w - -'), 27), 0);
  assert.equal(exchange(chessFrom('6k1/5pp1/7p/3p4/8/8/5PPP/3Q2K1 w - -'), 27), 100);
});
test('explica el error y reconoce lo bueno', () => {
  assert.deepEqual([grade('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -', 'g1f1')].map(({ kind, note }) => [isGood(kind), note.kind, note.moves]), [[false, 'missed-mate', 1]]);
  assert.equal(grade('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -', 'd1d8').note.kind, 'mate');
  const hung = grade('6k1/pp3ppp/8/4p3/8/5N2/PP3PPP/6K1 w - -', 'f3d4');
  assert.equal(hung.kind, 'blunder'); assert.equal(hung.note.kind, 'hangs'); assert.equal(hung.note.piece, 'n'); assert.deepEqual(hung.idea, { kind: 'wins', piece: 'p', square: 28 });
  const fork = grade('r3k3/pp3ppp/8/1N6/8/8/PPP2PPP/4K3 w - -', 'b5c7');
  assert.ok(isGood(fork.kind)); assert.deepEqual(fork.note, { kind: 'fork', piece: 'n', pieces: ['k', 'r'] });
  const gift = grade('r4r1k/6pp/7N/8/2Q5/8/6PP/6K1 w - -', 'c4g8');
  assert.equal(gift.kind, 'brilliant');
  assert.equal(grade('7k/5K2/8/8/8/8/8/6Q1 w - -', 'g1g6').note.kind, 'stalemate');
});
test('una partida corta queda repasada', () => {
  const log = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7'.split(' ');
  const moves = [...reviewChess(log, 60_000, 3)];
  assert.equal(moves.length, 7);
  assert.equal(moves[5].note.kind, 'allows-mate'); assert.equal(moves[5].kind, 'blunder'); assert.equal(moves[6].note.kind, 'mate');
  const [white, black] = [sumChess(moves, 0), sumChess(moves, 1)];
  assert.ok(white.accuracy > black.accuracy); assert.equal(black.blunder, 1); assert.equal(black.worst, 'g8f6');
  assert.equal(openingOf('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 a2a3'.split(' '))?.name, 'Apertura italiana');
  const states = chessStates(log);
  assert.deepEqual(log.map((move, index) => moveSign(states[index], readMove(move), ES)), ['e4', 'e5', 'Ac4', 'Cc6', 'Dh5', 'Cf6', 'Dxf7#']);
});
