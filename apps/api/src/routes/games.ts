import type { FastifyInstance, FastifyRequest } from 'fastify';
import { soloStart, ABSENT_SECONDS, ASSIST_SECONDS, BOARD_GAMES, CITY_FULL, CITY_OPEN, CITY_TOKENS, CLAIM_HOURS, IDLE_LIMIT, cityBeat, cityKeep, idleTimes, isTimed, noteTurn, turnSeconds, type CityState, type CityStats, GAME_IDS, PUZZLES, SEATS, STAKES, TRIAL_CHIPS, botAct, chess, dailyLevel, dailySeed, endFor, engineOf, gamePoints, idleMove, isBoardGame, isTableGame, outcomeOf, potShares, puzzleAnswer, replay, type ChessMove, type TableState, type AnyMove, type AnyState, type BoardGame, type BoardRow, type DailyRow, type GameEnd, type GameId, type GameMatch, type GameOutcome, type GameSolo, type GameStats, type Skill } from '@vitamate/domain';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { callSocial } from '../repositories/socialRepository.js';
import { withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';
import { id, socialMember, today } from './social.js';

type StoredMatch = GameMatch & { state: AnyState | null; seed: number };
const gone = (code: string, message: string, statusCode = 409) => Object.assign(new Error(message), { statusCode, code });

const skill = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const goal = z.union([z.literal(0), z.literal(100), z.literal(200), z.literal(500), z.literal(5), z.literal(10), z.literal(20), z.literal(12), z.literal(24), z.literal(CITY_FULL), z.literal(CITY_OPEN)]).default(0);
/** VITACITY se juega a 12 o 24 rondas; ningún otro juego usa esas metas. */
const goalFits = ({ game, goal: rounds }: { game: GameId; goal: number }) => game === 'city' ? rounds === 12 || rounds === 24 || rounds === CITY_FULL || rounds === CITY_OPEN : rounds !== 12 && rounds !== 24 && rounds !== CITY_OPEN;
const seatNumber = z.number().int().min(0).max(6);
const tile = z.number().int().min(0).max(27);
const side = z.object({ tiles: z.array(tile).max(28), cash: z.number().int().min(0).max(1_000_000) }).strict();
const cells = z.array(z.number().int().min(0).max(120)).max(121);
/** Forma de cada jugada; si vale o no, lo decide el motor. */
export const moveSchema = z.union([
  z.object({ from: z.number().int().min(0).max(63), to: z.number().int().min(0).max(63), promote: z.enum(['q', 'r', 'b', 'n']).optional() }).strict(),
  z.object({ path: cells.min(2), took: cells.optional() }).strict(),
  z.object({ col: z.number().int().min(0).max(6) }).strict(),
  z.object({ type: z.literal('tile'), tile: z.tuple([z.number().int().min(0).max(6), z.number().int().min(0).max(6)]), side: z.enum(['left', 'right']) }).strict(),
  z.object({ type: z.literal('card'), id: z.number().int().min(0).max(107), color: z.enum(['lime', 'coral', 'sky', 'sun']).optional(), vita: z.boolean().optional() }).strict(),
  z.object({ type: z.enum(['draw', 'pass', 'keep', 'vita', 'catch']) }).strict(),
  z.object({ type: z.enum(['hit', 'stand', 'double', 'split', 'insure', 'decline', 'fold', 'check', 'call', 'leave']) }).strict(),
  z.object({ type: z.enum(['bet', 'raise', 'bid']), amount: z.number().int().min(0).max(1_000_000) }).strict(),
  // Pedir y prestar fichas en blackjack.
  z.object({ type: z.literal('ask'), to: seatNumber, want: z.enum(['chips', 'double', 'split']) }).strict(),
  z.object({ type: z.literal('lend'), to: seatNumber, amount: z.number().int().min(0).max(1_000_000), gift: z.boolean() }).strict(),
  z.object({ type: z.literal('deny'), to: seatNumber }).strict(),
  // VITACITY.
  z.object({ type: z.enum(['roll', 'buy', 'drop', 'agree', 'refuse', 'cancel', 'end']) }).strict(),
  z.object({ type: z.literal('bail'), how: z.enum(['pay', 'card']) }).strict(),
  z.object({ type: z.literal('go'), steps: z.number().int().min(0).max(3) }).strict(),
  z.object({ type: z.enum(['build', 'sell', 'loan', 'repay']), tile }).strict(),
  z.object({ type: z.literal('offer'), to: seatNumber, give: side, take: side }).strict(),
  z.object({ type: z.literal('quit'), why: z.enum(['quit', 'idle']).optional() }).strict(),
]);
/** Cada juego sólo entiende sus propias jugadas. */
const SHAPES: Record<BoardGame, (move: object) => boolean> = {
  chess: (move) => 'from' in move, checkers: (move) => 'path' in move, stars: (move) => 'path' in move, line: (move) => 'col' in move,
  domino: (move) => 'type' in move && ['tile', 'draw', 'pass'].includes(String(move.type)), cards: (move) => 'type' in move && ['card', 'draw', 'keep', 'vita', 'catch'].includes(String(move.type)),
  blackjack: (move) => 'type' in move && ['bet', 'hit', 'stand', 'double', 'split', 'insure', 'decline', 'leave', 'ask', 'lend', 'deny'].includes(String(move.type)) && (move.type !== 'bet' || 'amount' in move),
  poker: (move) => 'type' in move && ['fold', 'check', 'call', 'raise', 'leave'].includes(String(move.type)) && (move.type !== 'raise' || 'amount' in move),
  city: (move) => 'type' in move && ['roll', 'buy', 'pass', 'drop', 'agree', 'refuse', 'cancel', 'end', 'bail', 'bid', 'go', 'build', 'sell', 'loan', 'repay', 'offer', 'quit'].includes(String(move.type)),
};
const fitsGame = (game: BoardGame, move: unknown): AnyMove => { if (!SHAPES[game](move as object)) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.', 400); return move as AnyMove; };

export const soloSchema = z.object({ game: z.enum(GAME_IDS as [GameId, ...GameId[]]), level: skill, seats: z.number().int().min(1).max(7).default(1), goal, daily: today.nullable().default(null), language: z.enum(['es', 'en']).default('es') })
  .refine(({ game, seats, daily }) => isBoardGame(game) ? seats >= SEATS[game].min && seats <= SEATS[game].max && !daily : seats === 1).refine(goalFits);
export const matchSchema = z.object({ id, game: z.enum(BOARD_GAMES), people: z.array(id).max(6), bots: z.number().int().min(0).max(6).default(0), level: skill.default(2), goal, stake: z.union([z.literal(0), z.literal(STAKES[0]), z.literal(STAKES[1]), z.literal(STAKES[2]), z.literal(STAKES[3])]).default(0) })
  // Con fichas se puede jugar sin amistades: blackjack contra la casa y póker contra los bots.
  // En los demás juegos se apuesta sólo entre personas: ningún bot ocupa un lugar cuando hay bote.
  .refine(({ game, people, bots, stake }) => { const seats = 1 + people.length + bots; return seats <= SEATS[game].max && seats >= SEATS[game].min && (isTableGame(game) ? game === 'poker' || !bots : people.length > 0 && !(stake && bots)); })
  // VITACITY abre sus propias salas.
  .refine(({ game }) => game !== 'city').refine(goalFits);
const token = z.enum(CITY_TOKENS);
const rounds = z.union([z.literal(12), z.literal(24), z.literal(CITY_FULL), z.literal(CITY_OPEN)]);
export const roomSchema = z.object({ id, goal: rounds, people: z.array(id).max(3).default([]).transform((people) => [...new Set(people)]), bots: z.array(skill).max(3).default([]), look: token }).strict().refine(({ people, bots }) => 1 + people.length + bots.length <= SEATS.city.max);
export const roomChange = z.object({ look: token, ready: z.boolean(), goal: rounds, bots: z.array(skill).max(3), invite: id, remove: z.number().int().min(0).max(200) }).partial().strict().refine((change) => Object.keys(change).length === 1);
export const roomCode = z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/);
/** Sin letras ni números que se confundan al dictarlos. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** Lo que sale al teléfono: sin semilla y sólo con la mano propia. */
function shown({ seed: _seed, state, ...match }: StoredMatch): GameMatch {
  const mine = match.seats.find(({ seat }) => seat === match.mine);
  return { ...match, state: state ? engineOf(match.game).view(state, mine?.status === 'joined' ? mine.seat : -1) : null };
}
const read = (user: string, match: string) => callSocial<StoredMatch>('game_match_get', { p_user: user, p_id: match });
const humans = ({ seats }: GameMatch) => seats.flatMap(({ person }) => person ? [person.id] : []);

/** Puntos de un lugar y cuántas fichas se lleva: las suyas en las mesas, o su parte del bote en los demás juegos. */
const scoreOf = (match: StoredMatch, state: AnyState, outcome: GameOutcome, seat: number, end?: GameEnd) => ({ seat, outcome, points: gamePoints(match.game, outcome, { rivals: Math.max(1, match.seats.length - 1) }), ...(isTableGame(match.game) ? { chips: Math.floor((state as TableState).stacks[seat]) } : match.stake && end ? { chips: potShares(match.stake, match.seats, end)[seat] ?? 0 } : {}), ...(match.game === 'city' ? { city: cityKeep(state as CityState, seat) } : {}) });
/** Si a las personas se les acabaron las fichas, los bots no siguen jugando solos. */
function allBroke(match: StoredMatch, state: AnyState): GameEnd | null {
  if (match.game === 'city') {
    const { out } = state as CityState;
    const here = match.seats.filter(({ person, status }) => person && status === 'joined');
    return here.length && here.every(({ seat }) => out[seat]) ? { winners: [], reason: 'broke', results: out.map((why) => why ? 'loss' : 'draw') } : null;
  }
  if (match.game !== 'poker') return null;
  const people = match.seats.filter(({ person, status }) => person && status === 'joined');
  return people.length && people.every(({ seat }) => { const end = endFor(match.game, state, seat); return end?.reason === 'broke'; }) ? endFor(match.game, state, people[0].seat) : null;
}
/** Guarda la posición nueva y, si terminó, los puntos de cada quien. */
async function save(match: StoredMatch, state: AnyState, forced?: GameEnd): Promise<boolean> {
  const engine = engineOf(match.game);
  const end = forced ?? engine.end(state) ?? allBroke(match, state);
  const points = end ? match.seats.map(({ seat }) => scoreOf(match, state, outcomeOf(end, seat), seat, end)) : [];
  const saved = await callSocial<boolean>('game_match_save', { p_id: match.id, p_version: match.version, p_state: state, p_turn: end ? -1 : engine.turn(state), p_result: end, p_points: points });
  if (saved) await pushPending(humans(match));
  return saved;
}
/** Un bot se toma un respiro antes de jugar, para que se alcance a ver qué pasó. */
const PAUSE_MS = 1_100;
const CLOSE_MS = 5_500;
/** En póker hay que alcanzar a ver las cartas de todos. */
const SHOWDOWN_MS = 7_500;
async function letBotsPlay(user: string, match: StoredMatch): Promise<StoredMatch> {
  if (match.status !== 'playing' || !match.state) return match;
  const seat = match.seats.find((item) => item.seat === match.turn);
  if (!seat?.bot) return match;
  const closed = 'closed' in match.state && match.state.closed;
  if (Date.now() - Date.parse(match.turnAt) < (match.game === 'city' ? cityBeat(match.state as CityState) + PAUSE_MS : closed ? match.game === 'poker' ? SHOWDOWN_MS : CLOSE_MS : PAUSE_MS)) return match;
  const [who, move] = botAct(match.game, match.state, seat.bot, Math.random);
  const next = engineOf(match.game).play(match.state, who, move);
  if (!next) return match;
  await save(match, noteTurn(match.game, match.state, next, who, false));
  return read(user, match.id);
}
async function deal(user: string, match: StoredMatch): Promise<void> {
  const seats = match.seats.filter(({ status }) => status === 'joined').length;
  if (seats < SEATS[match.game].min) throw gone('GAME_PEOPLE', 'Falta que alguien acepte la invitación.');
  if (match.game === 'city' && match.seats.some(({ person, status, ready, seat }) => person && status === 'joined' && !ready && seat !== match.mine)) throw gone('GAME_READY', 'Falta que alguien toque «Estoy listo».');
  const engine = engineOf(match.game);
  const state = engine.start(seats, match.seed, match.goal, match.stake || TRIAL_CHIPS);
  if (await callSocial<boolean>('game_match_deal', { p_id: match.id, p_seats: seats, p_state: state, p_turn: engine.turn(state) })) await pushPending(humans(match).filter((person) => person !== user));
}

/** Deja su lugar para siempre. En las mesas se lleva sus fichas y lo ya apostado se queda; en VITACITY sus ciudades quedan libres. */
async function leaveTable(user: string, first: StoredMatch, seat: number, why: 'quit' | 'idle' = 'quit'): Promise<void> {
  let match = first;
  for (let turn = 0; turn < 3; turn += 1) {
    if (match.status !== 'playing' || !match.state || match.seats.find((item) => item.seat === seat)?.status !== 'joined') return;
    const engine = engineOf(match.game);
    // Quien ya quebró sólo deja de mirar.
    const watching = match.game === 'city' && (match.state as CityState).out[seat] !== null;
    const state = watching ? match.state : engine.play(match.state, seat, match.game === 'city' ? { type: 'quit', why } : { type: 'leave' });
    if (!state) throw gone('GAME_OVER', 'Esta partida ya terminó.');
    const rest = { ...match, seats: match.seats.map((item) => item.seat === seat ? { ...item, status: 'left' as const } : item) };
    const end = engine.end(state) ?? allBroke(rest, state);
    const outcome = outcomeOf(endFor(match.game, state, seat)!, seat);
    const points = end ? rest.seats.filter((item) => item.seat !== seat).map((item) => scoreOf(match, state, outcomeOf(end, item.seat), item.seat)) : [];
    if (await callSocial<boolean>('game_table_leave', { p_id: match.id, p_version: match.version, p_seat: seat, p_state: state, p_turn: end ? -1 : engine.turn(state), p_result: end, p_points: points, p_mine: scoreOf(match, state, outcome, seat) })) { await pushPending(humans(rest)); return; }
    match = await read(user, match.id);
  }
  throw gone('GAME_BUSY', 'La partida cambió. Inténtalo de nuevo.');
}
/** Deja una partida en curso: por decisión propia o por no jugar. */
async function leaveMatch(user: string, match: StoredMatch, seat: number, why: 'quit' | 'idle' = 'quit'): Promise<void> {
  if (isTableGame(match.game) || match.game === 'city') { await leaveTable(user, match, seat, why); return; }
  if (match.seats.length === 2) { if (!await save(match, match.state!, { winners: [1 - seat], reason: why === 'idle' ? 'timeout' : 'resigned' })) throw gone('GAME_BUSY', 'La partida cambió. Inténtalo de nuevo.'); return; }
  await callSocial('game_match_drop', { p_id: match.id, p_seat: seat });
  // Con bote no se sigue contra bots: si queda una sola persona, ganó.
  for (let turn = 0; match.stake && turn < 3; turn += 1) {
    const rest = await read(user, match.id);
    const here = rest.seats.filter(({ person, status }) => person && status === 'joined');
    if (rest.status !== 'playing' || !rest.state || here.length !== 1 || await save(rest, rest.state, { winners: [here[0].seat], reason: 'resigned' })) break;
  }
}
/** Cómo iba una partida de VITACITY contra bots, para sus estadísticas. */
function cityEnd(solo: GameSolo, moves: Array<[number, AnyMove]>): CityState {
  const engine = engineOf('city');
  const run = (rules?: number) => {
    let state = soloStart(solo, rules);
    for (const [seat, move] of moves) { const next = engine.play(state, seat, move); if (!next) return { state, whole: false }; state = next; }
    return { state, whole: true };
  };
  const now = run();
  const before = now.whole ? now : run(1);
  return (before.whole ? before : now).state as CityState;
}
/** Las jugadas de una partida de ajedrez, hasta donde sean válidas. */
function chessLog(moves: Array<[number, unknown]>): string[] {
  let state = chess.start(2, 0);
  for (const [seat, move] of moves) { const next = chess.play(state, seat, move as ChessMove); if (!next) break; state = next; }
  return state.log ?? [];
}

/** Juegos. Las reglas están en `@vitamate/domain`: aquí se vuelven a aplicar, porque lo que diga el teléfono no basta. */
export async function gameRoutes(app: FastifyInstance) {
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);

  app.get('/v1/games', async (request) => {
    const user = await socialMember(request, 'game', 90);
    const { day } = z.object({ day: today }).parse(request.query);
    const [stats, matches] = await Promise.all([callSocial<GameStats>('game_stats', { p_user: user, p_today: day }), callSocial<GameMatch[]>('game_matches_mine', { p_user: user })]);
    return withPhotos({ stats, matches });
  });
  app.get('/v1/games/board', async (request) => {
    const user = await socialMember(request, 'game', 90);
    const { game, scope } = z.object({ game: z.enum(GAME_IDS as [GameId, ...GameId[]]).optional(), scope: z.enum(['week', 'all']).default('week') }).parse(request.query);
    return withPhotos({ rows: await callSocial<BoardRow[]>('game_board', { p_user: user, p_game: game ?? null, p_week: scope === 'week' }) });
  });
  app.get('/v1/games/daily', async (request) => {
    const user = await socialMember(request, 'game', 90);
    const { game, day } = z.object({ game: z.enum(PUZZLES), day: today }).parse(request.query);
    return withPhotos({ rows: await callSocial<DailyRow[]>('game_daily_board', { p_user: user, p_game: game, p_day: day }) });
  });

  app.post('/v1/games/solo', async (request) => {
    const user = await socialMember(request, 'game', 90);
    const { game, daily, language, ...rest } = soloSchema.parse(request.body);
    const puzzle = isBoardGame(game) ? null : game;
    // El reto del día es igual para todas las personas: su nivel y su semilla no se eligen.
    const level: Skill = daily && puzzle ? dailyLevel(daily) : rest.level;
    return callSocial<GameSolo>('game_solo_start', { p_user: user, p_game: game, p_level: level, p_seats: rest.seats, p_goal: rest.goal, p_seed: daily && puzzle ? dailySeed(puzzle, daily) : randomInt(1, 2 ** 31), p_language: language, p_daily: daily });
  });
  app.post('/v1/games/solo/:id', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const body = z.union([
      z.object({ answer: z.string().max(200).nullable(), hints: z.number().int().min(0).max(99) }).strict(),
      z.object({ seat: z.number().int().min(0).max(6), moves: z.array(z.tuple([z.number().int().min(0).max(6), moveSchema])).max(20_000), resigned: z.boolean().default(false), helped: z.boolean().default(false) }).strict(),
    ]).parse(request.body);
    const solo = await callSocial<GameSolo | null>('game_solo_get', { p_user: user, p_id: param(request) });
    if (!solo) throw gone('GAME_NOT_FOUND', 'Esa partida ya no está disponible.', 404);
    if (solo.outcome) return solo;
    let outcome: GameOutcome = 'loss';
    let hints = 0;
    let reason = 'resigned';
    let keep: string[] | null = null;
    if (isBoardGame(solo.game)) {
      if (!('moves' in body)) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.', 400);
      if (!body.resigned) {
        const { game } = solo;
        const played = (rules?: number) => replay({ game, seats: solo.seats, seed: solo.seed, goal: solo.goal, rules, moves: body.moves.map(([seat, move]) => [seat, fitsGame(game, move)]), seat: body.seat });
        // Lo que empezó antes de las reglas clásicas, o en una app sin actualizar, se comprueba con su reglamento.
        const end = played() ?? (game === 'city' ? played(1) : null);
        if (!end || body.seat >= solo.seats) throw gone('GAME_MOVE', 'No pudimos comprobar esta partida.', 400);
        outcome = outcomeOf(end, body.seat);
        reason = end.reason;
      }
      // Lo jugado se guarda para repasarlo después, también si se rindió.
      if (solo.game === 'chess') keep = chessLog(body.moves);
    } else {
      if (!('answer' in body)) throw gone('GAME_MOVE', 'No pudimos comprobar tu respuesta.', 400);
      hints = body.hints;
      if (body.answer !== null) { if (body.answer !== puzzleAnswer(solo.game, solo.seed, solo.level, solo.language)) throw gone('GAME_WRONG', 'Todavía hay algo por corregir.'); outcome = 'win'; }
    }
    if (solo.game === 'city' && 'moves' in body && body.seat < solo.seats) await callSocial('game_city_keep', { p_user: user, p_source: solo.id, p_outcome: outcome, p_city: { ...cityKeep(cityEnd(solo, body.moves.map(([seat, move]) => [seat, fitsGame('city', move)])), body.seat), surrendered: reason === 'resigned' || reason === 'left' } });
    if (keep && 'seat' in body) await callSocial('chess_keep', { p_user: user, p_id: solo.id, p_seat: body.seat, p_rival: null, p_level: solo.level, p_outcome: outcome, p_reason: reason, p_moves: keep });
    return callSocial<GameSolo>('game_solo_finish', { p_user: user, p_id: solo.id, p_outcome: outcome, p_points: gamePoints(solo.game, outcome, { level: 'helped' in body && body.helped ? 1 : solo.level, rivals: Math.max(1, solo.seats - 1), daily: Boolean(solo.daily), hints }), p_hints: hints });
  });

  app.get('/v1/games/city/stats', async (request) => callSocial<CityStats>('game_city_stats', { p_user: await socialMember(request, 'game', 90) }));
  app.post('/v1/games/rooms', async (request) => {
    const user = await socialMember(request, 'game', 30);
    const room = roomSchema.parse(request.body);
    const made = await callSocial<GameMatch>('game_room_create', { p_user: user, p_id: room.id, p_code: newCode(), p_goal: room.goal, p_people: room.people.filter((person) => person !== user), p_bots: room.bots, p_look: room.look, p_seed: randomInt(1, 2 ** 31) });
    if (room.people.length) await pushPending(room.people);
    return withPhotos(made);
  });
  app.post('/v1/games/rooms/join', async (request) => {
    const user = await socialMember(request, 'game-code', 20);
    const { code } = z.object({ code: roomCode }).parse(request.body);
    return withPhotos(await callSocial<GameMatch>('game_room_join', { p_user: user, p_code: code }));
  });
  app.post('/v1/games/matches/:id/room', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const change = roomChange.parse(request.body);
    const room = await callSocial<GameMatch>('game_room_change', { p_user: user, p_id: param(request), p_change: change });
    if (change.invite) await pushPending([change.invite]);
    return withPhotos(room);
  });
  app.post('/v1/games/matches', async (request) => {
    const user = await socialMember(request, 'game', 30);
    const match = matchSchema.parse(request.body);
    const made = await callSocial<GameMatch>('game_match_create', { p_user: user, p_id: match.id, p_game: match.game, p_people: match.people, p_bots: match.bots, p_level: match.level, p_goal: match.goal, p_seed: randomInt(1, 2 ** 31), p_stake: match.stake });
    // Sin personas que esperar, la mesa empieza de inmediato.
    if (!match.people.length) { await deal(user, await read(user, made.id)); return withPhotos(shown(await read(user, made.id))); }
    await pushPending(match.people);
    return withPhotos(made);
  });
  app.get('/v1/games/matches/:id', async (request) => {
    const user = await socialMember(request, 'game-check', 240);
    return withPhotos(shown(await letBotsPlay(user, await read(user, param(request)))));
  });
  app.post('/v1/games/matches/:id/answer', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const { accept } = z.object({ accept: z.boolean() }).parse(request.body);
    const answered = await callSocial<GameMatch>('game_match_answer', { p_user: user, p_id: param(request), p_accept: accept });
    // Empieza sola en cuanto todas las personas invitadas contestan.
    if (answered.game !== 'city' && answered.status === 'waiting' && !answered.seats.some(({ status }) => status === 'invited')) await deal(user, await read(user, answered.id));
    return accept ? withPhotos(shown(await read(user, answered.id))) : withPhotos(answered);
  });
  app.post('/v1/games/matches/:id/start', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const match = await read(user, param(request));
    if (match.status === 'waiting') { if (!match.hosting) throw gone('GAME_PEOPLE', 'Empieza cuando quien invitó lo decida.', 403); await deal(user, match); }
    return withPhotos(shown(await read(user, match.id)));
  });
  app.post('/v1/games/matches/:id/move', async (request) => {
    const user = await socialMember(request, 'game-check', 240);
    const raw = z.object({ move: moveSchema }).parse(request.body).move;
    // Levantarse paga las fichas: tiene su propia puerta.
    if ('type' in raw && (raw.type === 'leave' || raw.type === 'quit')) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.', 400);
    // Si alguien más se adelantó, se intenta una vez sobre la posición nueva.
    for (let turn = 0; turn < 3; turn += 1) {
      const match = await read(user, param(request));
      const mine = match.seats.find(({ seat }) => seat === match.mine);
      if (match.status !== 'playing' || !match.state || mine?.status !== 'joined') throw gone('GAME_OVER', 'Esta partida ya terminó.');
      const next = engineOf(match.game).play(match.state, mine.seat, fitsGame(match.game, raw));
      if (!next) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.');
      if (await save(match, noteTurn(match.game, match.state, next, mine.seat, false))) return withPhotos(shown(await read(user, match.id)));
    }
    throw gone('GAME_BUSY', 'Alguien jugó al mismo tiempo. Inténtalo de nuevo.');
  });
  app.post('/v1/games/matches/:id/leave', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const match = await read(user, param(request));
    const { mine } = match;
    if (match.status === 'waiting') await callSocial('game_match_answer', { p_user: user, p_id: match.id, p_accept: false });
    else if (match.status === 'playing' && match.state && mine !== null) await leaveMatch(user, match, mine);
    return { left: true };
  });
  /** Se acabó el tiempo de alguien: en los juegos en vivo se juega en automático; en los de turnos, después de dos días se gana. */
  app.post('/v1/games/matches/:id/nudge', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const match = await read(user, param(request));
    const seat = match.seats.find((item) => item.seat === match.turn);
    const waited = Date.now() - Date.parse(match.turnAt);
    if (match.status !== 'playing' || !match.state || !seat || seat.bot || match.mine === null || (match.turn === match.mine && !isTimed(match.game))) throw gone('GAME_MOVE', 'No hace falta: la partida sigue.');
    if (!isTimed(match.game)) {
      if (waited < CLAIM_HOURS * 3_600_000) throw gone('GAME_SOON', 'Dale más tiempo para jugar.');
      await save(match, match.state, { winners: [match.mine], reason: 'timeout' });
    } else {
      // Con una sola persona en la mesa nadie espera: no hay reloj.
      if (match.seats.filter(({ person, status }) => person && status === 'joined').length < 2) throw gone('GAME_MOVE', 'No hace falta: la partida sigue.');
      // A quien ya no está se le espera menos.
      const allowed = Math.min(turnSeconds(match.game, match.state), seat.idle >= ASSIST_SECONDS ? ABSENT_SECONDS + (match.game === 'city' ? cityBeat(match.state as CityState) / 1_000 : 0) : Infinity);
      if (waited < allowed * 1_000) throw gone('GAME_SOON', 'Dale más tiempo para jugar.');
      const next = engineOf(match.game).play(match.state, match.turn, idleMove(match.game, match.state) ?? engineOf(match.game).bot(match.state, 2, Math.random));
      if (next) {
        const noted = noteTurn(match.game, match.state, next, match.turn, true);
        // A la tercera seguida sale de la partida. Si la jugada ya terminó el juego, vale ese resultado.
        if (idleTimes(noted, match.turn) >= IDLE_LIMIT && !engineOf(match.game).end(next)) await leaveMatch(user, match, match.turn, 'idle');
        else await save(match, noted);
      }
    }
    return withPhotos(shown(await read(user, match.id)));
  });
}
