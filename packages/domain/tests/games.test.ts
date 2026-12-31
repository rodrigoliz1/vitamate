import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLUES } from '../src/games/words.js';
import { line, BOARD_GAMES, HOLES, captured, cellsOf, chess, checkers, cards, countSolutions, dailyLevel, dailySeed, domino, engineOf, gameLevel, gamePoints, inCheck, makeCrossword, makeSudoku, pips, pointsForLevel, replay, seeded, stars, gameTrophies, type AnyMove, type AnyState, type CardsState, type ChessState, type DominoState, type VitaCard } from '../src/index.js';

const square = (name: string) => (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;
const playAll = (line: string) => line.split(' ').reduce<ChessState>((state, move) => { const next = chess.play(state, chess.turn(state), { from: square(move.slice(0, 2)), to: square(move.slice(2, 4)), promote: move[4] as 'q' | undefined }); assert.ok(next, move); return next; }, chess.start(2, 0));
const fen = (text: string): ChessState => { const [rows, side, castle, passant] = text.split(' '); return { board: rows.replace(/\//g, '').replace(/\d/g, (n) => '.'.repeat(Number(n))), white: side === 'w', castle: castle.replace('-', ''), passant: passant === '-' ? -1 : square(passant), quiet: 0, seen: [], last: null, count: 0 }; };
const perft = (state: ChessState, depth: number): number => depth === 0 ? 1 : chess.moves(state).reduce((sum, move) => sum + (depth === 1 ? 1 : perft(chess.play({ ...state, over: undefined }, state.white ? 0 : 1, move)!, depth - 1)), 0);

describe('ajedrez', () => {
  // Cuentas publicadas y conocidas del número exacto de jugadas legales.
  it('genera exactamente las jugadas legales', () => {
    assert.equal(perft(chess.start(2, 0), 3), 8902);
    assert.equal(perft(fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), 2), 2039);
    assert.equal(perft(fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), 3), 2812);
    assert.equal(perft(fen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -'), 2), 264);
    assert.equal(perft(fen('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -'), 2), 1486);
  });
  it('reconoce mate, ahogado, repetición y material insuficiente', () => {
    assert.deepEqual(chess.end(playAll('f2f3 e7e5 g2g4 d8h4')), { winners: [1], reason: 'mate' });
    assert.deepEqual(chess.end(chess.play(fen('7k/8/5KQ1/8/8/8/8/8 w - -'), 0, { from: square('g6'), to: square('f7') })!), { winners: [], reason: 'stalemate' });
    assert.equal(chess.end(playAll('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'))?.reason, 'repetition');
    assert.equal(chess.end(chess.play(fen('8/8/8/3k4/8/3K4/4p3/8 w - -'), 0, { from: square('d3'), to: square('e2') })!)?.reason, 'material');
  });
  it('enroque, al paso y coronación', () => {
    assert.equal(playAll('e2e4 a7a6 g1f3 a6a5 f1e2 a5a4 e1g1').board.slice(60), '.RK.');
    const passant = playAll('e2e4 a7a6 e4e5 d7d5 e5d6');
    assert.equal(passant.board[square('d5')], '.'); assert.deepEqual(captured(passant).black, ['p']);
    assert.equal(chess.play(fen('8/P6k/8/8/8/8/8/K7 w - -'), 0, { from: square('a7'), to: square('a8'), promote: 'n' })!.board[0], 'N');
    assert.equal(inCheck(fen('4k3/8/8/8/8/8/8/4R2K b - -')), true);
  });
  it('el bot ve el mate y no regala la dama', () => {
    const mate = fen('6k1/5ppp/8/8/8/8/8/R6K w - -');
    for (const level of [2, 3] as const) assert.equal(chess.end(chess.play(mate, 0, chess.bot(mate, level, seeded(3)))!)?.reason, 'mate');
    const free = fen('4k3/8/8/3q4/4P3/8/8/4K3 w - -');
    assert.equal(chess.bot(free, 3, seeded(1)).to, square('d5'));
  });
  it('rechaza lo que no vale', () => { const start = chess.start(2, 0); assert.equal(chess.play(start, 1, { from: 8, to: 16 }), null); assert.equal(chess.play(start, 0, { from: 60, to: 44 }), null); assert.equal(chess.play(start, 0, { from: 999, to: -4 }), null); });
});

describe('damas', () => {
  const at = (pieces: Record<number, string>) => ({ board: Array.from({ length: 64 }, (_, index) => pieces[index] ?? '.').join(''), first: true, quiet: 0, last: null, count: 0 });
  it('empieza con siete jugadas y comer es obligatorio', () => {
    assert.equal(checkers.moves(checkers.start(2, 0)).length, 7);
    const moves = checkers.moves(at({ 42: 'a', 33: 'b', 56: 'a' }));
    assert.deepEqual(moves, [{ path: [42, 24], took: [33] }]);
  });
  it('encadena capturas, corona y la dama corre', () => {
    const chain = checkers.moves(at({ 42: 'a', 35: 'b', 19: 'b' }));
    assert.deepEqual(chain[0].path, [42, 28, 10]);
    const over = checkers.play(at({ 42: 'a', 35: 'b', 19: 'b' }), 0, chain[0])!;
    assert.deepEqual(checkers.end(over), { winners: [0], reason: 'captured' });
    assert.equal(checkers.play(at({ 10: 'a', 40: 'b' }), 0, { path: [10, 1], took: [] })!.board[1], 'A');
    assert.ok(checkers.moves(at({ 63: 'A', 0: 'b' })).length >= 5);
    assert.ok(checkers.moves(at({ 63: 'A', 36: 'b' })).every(({ took }) => took.length === 1));
  });
});

describe('damas chinas', () => {
  it('tiene 121 huecos, diez canicas por lado y catorce salidas', () => { const start = stars.start(2, 0); assert.equal(HOLES.length, 121); assert.equal(start.spots.filter((spot) => spot === 0).length, 10); assert.equal(stars.moves(start).length, 14); });
  it('no deja salir de la meta', () => { const start = stars.start(2, 0); const spots = start.spots.map(() => -1); spots[9] = 0; spots[60] = 1; assert.ok(stars.moves({ ...start, spots }).every(({ path }) => path[path.length - 1] < 10)); });
});

const check = (state: DominoState) => { const seen = [...state.hands.flat(), ...state.pile, ...state.line].map(([a, b]) => `${Math.min(a, b)}${Math.max(a, b)}`); assert.equal(seen.length, 28); assert.equal(new Set(seen).size, 28); state.line.forEach(([a], index) => { if (index) assert.equal(state.line[index - 1][1], a); }); };
describe('partidas completas entre bots', () => {
  for (const game of BOARD_GAMES) it(`${game}: siempre termina y se puede volver a jugar igual`, () => {
    const engine = engineOf(game);
    const long = game === 'chess' ? 1 : 12;
    for (let round = 0; round < long; round += 1) {
      const seats = game === 'domino' || game === 'cards' ? 2 + round % 4 : 2;
      const goal = game === 'domino' && round % 3 === 0 ? 50 : game === 'blackjack' ? 10 : 0;
      const random = seeded(round * 97 + 5);
      let state: AnyState = engine.start(seats, round, goal);
      const moves: Array<[number, AnyMove]> = [];
      while (!engine.end(state)) {
        assert.ok(moves.length < 3_000, `${game} no termina`);
        const seat = engine.turn(state);
        const move = engine.bot(state, 1, random);
        const next = engine.play(state, seat, move);
        assert.ok(next, `${game}: el bot jugó algo que no vale ${JSON.stringify(move)}`);
        moves.push([seat, move]);
        state = next;
        if (game === 'domino' && !engine.end(state)) check(state as DominoState);
        if (game === 'cards') { const { hands, deck, pile } = state as CardsState; const all = [...hands.flat(), ...deck, ...pile].map(({ id }) => id); assert.equal(all.length, 108); assert.equal(new Set(all).size, 108); }
      }
      assert.equal(engine.turn(state), -1);
      assert.deepEqual(replay({ game, seats, seed: round, goal, moves }), engine.end(state));
      assert.equal(replay({ game, seats, seed: round, goal, moves: moves.slice(0, -1) }), null);
    }
  });
  it('el nivel difícil le gana al fácil', () => {
    const now = Date.now;
    let clock = 0;
    // Un reloj propio da el mismo tiempo para pensar en cualquier computadora.
    Date.now = () => { clock += .05; return clock; };
    try {
      for (const game of ['checkers', 'stars', 'line', 'domino', 'cards'] as const) {
        const engine = engineOf(game);
        const random = seeded(11);
        const many = game === 'checkers' ? 2 : ['stars', 'line'].includes(game) ? 4 : game === 'cards' ? 1_500 : 300;
        let won = 0;
        for (let round = 0; round < many; round += 1) { const strong = round % 2; let state = engine.start(2, round); while (!engine.end(state)) state = engine.play(state, engine.turn(state), engine.bot(state, engine.turn(state) === strong ? 3 : 1, random))!; if (engine.end(state)!.winners.includes(strong)) won += 1; }
        assert.ok(won / many > (game === 'cards' ? .51 : many > 10 ? .54 : .7), `${game}: ${won} de ${many}`);
      }
    } finally { Date.now = now; }
  });
});

describe('lo que ve cada quien', () => {
  it('dominó y cartas no revelan manos, mazo ni semilla', () => {
    const table = domino.start(4, 77); const mine = domino.view(table, 2);
    assert.deepEqual(mine.hands[2], table.hands[2]); assert.ok(mine.hands[0].every(([a]) => a === -1)); assert.equal(mine.pile.length, 0); assert.equal(mine.seed, 0); assert.equal(mine.stock, 4);
    const round = cards.start(5, 77); const seen = cards.view(round, 1);
    assert.deepEqual(seen.hands[1], round.hands[1]); assert.ok(seen.hands[0].every(({ id }) => id === -1)); assert.equal(seen.deck.length, 0); assert.equal(seen.seed, 0);
    // Quien ya no tiene lugar en la mesa no ve ninguna mano.
    assert.ok(cards.view(round, -1).hands.flat().every(({ id }) => id === -1));
  });
});

describe('VitaCards', () => {
  const card = (id: number, color: VitaCard['color'], kind: VitaCard['kind'], value?: number): VitaCard => ({ id, color, kind, value });
  const table = (hands: VitaCard[][], extra: Partial<CardsState> = {}): CardsState => ({ ...cards.start(hands.length, 1), hands, sizes: hands.map(({ length }) => length), pile: [card(200, 'lime', 'number', 5)], color: 'lime', turn: 0, ...extra });
  const filler = (from: number, count = 3) => Array.from({ length: count }, (_, index) => card(from + index, 'sky', 'number', 1));
  it('sumar dos, pausa y cambio de sentido', () => {
    const two = cards.play(table([[card(300, 'lime', 'two'), ...filler(310)], filler(320), filler(330)]), 0, { type: 'card', id: 300 })!;
    assert.equal(two.sizes[1], 5); assert.equal(two.turn, 2); assert.equal(two.last?.hit, 1);
    const back = cards.play(table([[card(300, 'lime', 'turn'), ...filler(310)], filler(320), filler(330)]), 0, { type: 'card', id: 300 })!;
    assert.equal(back.turn, 2); assert.equal(back.way, -1);
    assert.equal(cards.play(table([[card(300, 'lime', 'turn'), ...filler(310)], filler(320)]), 0, { type: 'card', id: 300 })!.turn, 0);
  });
  it('los +2 y +4 se acumulan sin importar el color hasta que alguien no puede responder', () => {
    let state = table([[card(300, 'lime', 'two'), ...filler(310)], [card(301, null, 'four'), ...filler(320)], [card(302, 'sun', 'two'), ...filler(330)], [card(303, 'lime', 'number', 5), ...filler(340)]]);
    state = cards.play(state, 0, { type: 'card', id: 300 })!;
    assert.equal(state.due, 2); assert.equal(state.turn, 1); assert.equal(state.sizes[1], 4);
    // Con un castigo pendiente no se puede poner otra cosa.
    assert.deepEqual(cards.moves(state).map((move) => move.type === 'card' ? move.id : move.type), [301, 301, 301, 301, 'draw']);
    const gave = cards.play(state, 1, { type: 'draw' })!;
    assert.equal(gave.sizes[1], 6); assert.equal(gave.turn, 2); assert.equal(gave.due, 0); assert.equal(gave.drew, null);
    state = cards.play(state, 1, { type: 'card', id: 301, color: 'sky' })!;
    assert.equal(state.due, 6); assert.equal(state.turn, 2);
    // El +2 amarillo va sobre el +4 azul; la siguiente persona no tiene con qué y se lleva las ocho.
    state = cards.play(state, 2, { type: 'card', id: 302 })!;
    assert.equal(state.color, 'sun'); assert.equal(state.sizes[3], 12); assert.equal(state.due, 0); assert.equal(state.turn, 0); assert.equal(state.last?.took, 8); assert.equal(state.last?.hit, 3);
  });
  it('terminar con un +2 cierra la mano y se cobra', () => {
    const state = cards.play(table([[card(300, 'lime', 'two')], [card(301, 'sun', 'two'), ...filler(320)]]), 0, { type: 'card', id: 300 })!;
    assert.deepEqual(state.over?.winners, [0]); assert.equal(state.sizes[1], 6);
  });
  it('un comodín pide color y una carta que no va se rechaza', () => {
    const state = table([[card(300, null, 'wild'), ...filler(310)], filler(320)]);
    assert.equal(cards.play(state, 0, { type: 'card', id: 300 }), null);
    assert.equal(cards.play(state, 0, { type: 'card', id: 300, color: 'sun' })!.color, 'sun');
    assert.equal(cards.play(state, 0, { type: 'card', id: 310 }), null);
  });
  it('avisar VITA o que te cachen', () => {
    const state = table([[card(300, 'lime', 'number', 2), card(301, 'sun', 'number', 1)], filler(320)]);
    const quiet = cards.play(state, 0, { type: 'card', id: 300 })!;
    assert.equal(quiet.risk, 0);
    assert.equal(cards.play(quiet, 1, { type: 'catch' })!.sizes[0], 3);
    assert.equal(cards.play(cards.play(quiet, 0, { type: 'vita' })!, 1, { type: 'catch' }), null);
    assert.equal(cards.play(state, 0, { type: 'card', id: 300, vita: true })!.risk, null);
    // En cuanto juega otra persona ya no se puede cachar.
    assert.equal(cards.play(quiet, 1, { type: 'draw' })!.risk, null);
  });
});

describe('dominó', () => {
  it('suma lo que les quedó a los demás y roba sólo cuando no puede poner', () => {
    const base = domino.start(2, 5);
    const near: DominoState = { ...base, hands: [[[2, 3]], [[6, 6], [1, 0]]], line: [[4, 2]], turn: 0, sizes: [1, 2] };
    const end = domino.play(near, 0, { type: 'tile', tile: [3, 2], side: 'right' })!;
    assert.deepEqual(domino.end(end), { winners: [0], reason: 'empty', scores: [13, 0] });
    assert.equal(domino.play(near, 0, { type: 'draw' }), null);
    assert.equal(domino.play(near, 0, { type: 'tile', tile: [2, 3], side: 'left' }), null);
    assert.equal(pips([[6, 6], [1, 0]]), 13);
  });
});

describe('pasatiempos', () => {
  it('cada sudoku tiene una sola solución y se repite con la misma semilla', () => {
    for (const level of [1, 2, 3] as const) for (let seed = 1; seed <= 4; seed += 1) {
      const { given, answer } = makeSudoku(seed * 31, level);
      assert.equal(countSolutions(given), 1); assert.ok([...given].every((digit, index) => digit === '0' || digit === answer[index]));
      assert.deepEqual(makeSudoku(seed * 31, level), { given, answer });
      for (let line = 0; line < 9; line += 1) { assert.equal(new Set(answer.slice(line * 9, line * 9 + 9)).size, 9); assert.equal(new Set(Array.from({ length: 9 }, (_, row) => answer[row * 9 + line])).size, 9); }
    }
  });
  it('los crucigramas se cruzan bien, sin palabras pegadas ni repetidas', () => {
    for (const language of ['es', 'en'] as const) for (const level of [1, 2, 3] as const) for (let seed = 1; seed <= 8; seed += 1) {
      const { width, cells, entries } = makeCrossword(seed, level, language);
      assert.ok(entries.length >= [0, 8, 12, 16][level], `${language} ${level} ${seed}: ${entries.length}`);
      assert.equal(new Set(entries.map(({ word }) => word)).size, entries.length);
      for (const entry of entries) assert.equal(cellsOf(entry, width).map((cell) => cells[cell]).join(''), entry.word);
      // Toda línea de dos letras o más tiene que ser una palabra con pista.
      const known = new Set(entries.map(({ row, column, across }) => `${row},${column},${across}`));
      for (let cell = 0; cell < cells.length; cell += 1) { if (cells[cell] === '.') continue; const [row, column] = [Math.floor(cell / width), cell % width]; const letter = (r: number, c: number) => c >= 0 && c < width && r >= 0 && r * width + c < cells.length && cells[r * width + c] !== '.'; if (!letter(row, column - 1) && letter(row, column + 1)) assert.ok(known.has(`${row},${column},true`)); if (!letter(row - 1, column) && letter(row + 1, column)) assert.ok(known.has(`${row},${column},false`)); }
    }
  });
  it('el banco de pistas está limpio', () => { for (const list of Object.values(CLUES)) { assert.equal(new Set(list.map(({ word }) => word)).size, list.length); for (const { word, clue } of list) { assert.match(word, /^[A-ZÑ]{3,11}$/); assert.ok(clue.length > 4 && clue.length < 70, word); assert.ok(!clue.toUpperCase().split(/\W+/).includes(word), word); } } });
  it('el reto del día cambia cada día', () => { assert.notEqual(dailySeed('sudoku', '2026-12-30'), dailySeed('sudoku', '2026-12-31')); assert.equal(dailyLevel('2027-01-03'), 3); assert.equal(dailyLevel('2026-12-30'), 1); });
});

describe('premios', () => {
  it('puntos, niveles y reconocimientos', () => {
    assert.ok(gamePoints('chess', 'win', { level: 3 }) > gamePoints('chess', 'win', { level: 1 })); assert.equal(gamePoints('cards', 'loss', { level: 2 }), 3);
    assert.ok(gamePoints('domino', 'win', { rivals: 4 }) > gamePoints('domino', 'win', { rivals: 1 }));
    assert.equal(gameLevel(0).level, 1); assert.equal(gameLevel(pointsForLevel(5)).level, 5);
    const list = gameTrophies({ tallies: [{ game: 'chess', played: 9, wins: 6, draws: 0, points: 100, streak: 2, best: null, hard: 0, friends: 0 }], points: 100, week: 0, daily: 0, dailyBest: 0 });
    assert.equal(list.find(({ id }) => id === 'chess')!.have, 5); assert.equal(new Set(list.map(({ id }) => id)).size, list.length);
  });
});

describe('Cuatro en línea', () => {
  const run = (cols: number[]) => cols.reduce((state, col, turn) => { const next = line.play(state, turn % 2, { col }); assert.ok(next); return next; }, line.start(2, 0));
  it('gana a lo alto, a lo largo y en diagonal', () => {
    for (const cols of [[0, 1, 0, 1, 0, 1, 0], [0, 0, 1, 1, 2, 2, 3], [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]]) { const state = run(cols); assert.deepEqual(line.end(state), { winners: [0], reason: 'line' }); assert.equal(state.line?.length, 4); assert.equal(line.play(state, 1, { col: 5 }), null); }
  });
  it('no cuenta una línea que da la vuelta, ni acepta columnas llenas o fuera', () => {
    assert.equal(line.end(run([5, 0, 6, 0, 0, 1, 1])), null);
    const full = run([0, 0, 0, 0, 0, 0]);
    assert.equal(line.play(full, 0, { col: 0 }), null); assert.equal(line.play(full, 0, { col: 7 }), null); assert.equal(line.play(full, 1, { col: 1 }), null); assert.equal(line.moves(full).length, 6);
  });
  it('todo nivel remata cuando puede y tapa cuando debe', () => {
    for (const level of [1, 2, 3] as const) { assert.equal(line.bot(run([0, 6, 1, 6, 2, 5]), level, seeded(3)).col, 3); assert.equal(line.bot(run([0, 6, 0, 5, 0]), level, seeded(3)).col, 0); }
  });
});
