import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ASSIST_SECONDS, BOARD_GAMES, CLAIM_HOURS, GAME_IDS, PUZZLES, SEATS, botAct, dailyLevel, dailySeed, engineOf, gamePoints, isBoardGame, puzzleAnswer, replay, type AnyMove, type AnyState, type BoardGame, type BoardRow, type DailyRow, type GameEnd, type GameId, type GameMatch, type GameOutcome, type GameSolo, type GameStats, type Skill } from '@vitamate/domain';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { callSocial } from '../repositories/socialRepository.js';
import { withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';
import { id, socialMember, today } from './social.js';

type StoredMatch = GameMatch & { state: AnyState | null; seed: number };
const gone = (code: string, message: string, statusCode = 409) => Object.assign(new Error(message), { statusCode, code });

const skill = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const goal = z.union([z.literal(0), z.literal(100), z.literal(200), z.literal(500)]).default(0);
const cells = z.array(z.number().int().min(0).max(120)).max(121);
/** Forma de cada jugada; si vale o no, lo decide el motor. */
export const moveSchema = z.union([
  z.object({ from: z.number().int().min(0).max(63), to: z.number().int().min(0).max(63), promote: z.enum(['q', 'r', 'b', 'n']).optional() }).strict(),
  z.object({ path: cells.min(2), took: cells.optional() }).strict(),
  z.object({ col: z.number().int().min(0).max(6) }).strict(),
  z.object({ type: z.literal('tile'), tile: z.tuple([z.number().int().min(0).max(6), z.number().int().min(0).max(6)]), side: z.enum(['left', 'right']) }).strict(),
  z.object({ type: z.literal('card'), id: z.number().int().min(0).max(107), color: z.enum(['lime', 'coral', 'sky', 'sun']).optional(), vita: z.boolean().optional() }).strict(),
  z.object({ type: z.enum(['draw', 'pass', 'keep', 'vita', 'catch']) }).strict(),
]);
/** Cada juego sólo entiende sus propias jugadas. */
const SHAPES: Record<BoardGame, (move: object) => boolean> = {
  chess: (move) => 'from' in move, checkers: (move) => 'path' in move, stars: (move) => 'path' in move, line: (move) => 'col' in move,
  domino: (move) => 'type' in move && ['tile', 'draw', 'pass'].includes(String(move.type)), cards: (move) => 'type' in move && ['card', 'draw', 'keep', 'vita', 'catch'].includes(String(move.type)),
};
const fitsGame = (game: BoardGame, move: unknown): AnyMove => { if (!SHAPES[game](move as object)) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.', 400); return move as AnyMove; };

export const soloSchema = z.object({ game: z.enum(GAME_IDS as [GameId, ...GameId[]]), level: skill, seats: z.number().int().min(1).max(5).default(1), goal, daily: today.nullable().default(null), language: z.enum(['es', 'en']).default('es') })
  .refine(({ game, seats, daily }) => isBoardGame(game) ? seats >= SEATS[game].min && seats <= SEATS[game].max && !daily : seats === 1);
export const matchSchema = z.object({ id, game: z.enum(BOARD_GAMES), people: z.array(id).min(1).max(4), bots: z.number().int().min(0).max(3).default(0), level: skill.default(2), goal })
  .refine(({ game, people, bots }) => 1 + people.length + bots <= SEATS[game].max);

const outcomeOf = (end: GameEnd, seat: number): GameOutcome => !end.winners.length ? 'draw' : end.winners.includes(seat) ? 'win' : 'loss';

/** Lo que sale al teléfono: sin semilla y sólo con la mano propia. */
function shown({ seed: _seed, state, ...match }: StoredMatch): GameMatch {
  const mine = match.seats.find(({ seat }) => seat === match.mine);
  return { ...match, state: state ? engineOf(match.game).view(state, mine?.status === 'joined' ? mine.seat : -1) : null };
}
const read = (user: string, match: string) => callSocial<StoredMatch>('game_match_get', { p_user: user, p_id: match });
const humans = ({ seats }: GameMatch) => seats.flatMap(({ person }) => person ? [person.id] : []);

/** Guarda la posición nueva y, si terminó, los puntos de cada quien. */
async function save(match: StoredMatch, state: AnyState, forced?: GameEnd): Promise<boolean> {
  const engine = engineOf(match.game);
  const end = forced ?? engine.end(state);
  const points = end ? match.seats.map(({ seat }) => { const outcome = outcomeOf(end, seat); return { seat, outcome, points: gamePoints(match.game, outcome, { rivals: match.seats.length - 1 }) }; }) : [];
  const saved = await callSocial<boolean>('game_match_save', { p_id: match.id, p_version: match.version, p_state: state, p_turn: end ? -1 : engine.turn(state), p_result: end, p_points: points });
  if (saved) await pushPending(humans(match));
  return saved;
}
/** Un bot se toma un respiro antes de jugar, para que se alcance a ver qué pasó. */
const PAUSE_MS = 1_100;
const CLOSE_MS = 5_500;
async function letBotsPlay(user: string, match: StoredMatch): Promise<StoredMatch> {
  if (match.status !== 'playing' || !match.state) return match;
  const seat = match.seats.find((item) => item.seat === match.turn);
  if (!seat?.bot) return match;
  const closed = 'closed' in match.state && match.state.closed;
  if (Date.now() - Date.parse(match.turnAt) < (closed ? CLOSE_MS : PAUSE_MS)) return match;
  const [who, move] = botAct(match.game, match.state, seat.bot, Math.random);
  const next = engineOf(match.game).play(match.state, who, move);
  if (!next) return match;
  await save(match, next);
  return read(user, match.id);
}
async function deal(user: string, match: StoredMatch): Promise<void> {
  const seats = match.seats.filter(({ status }) => status === 'joined').length;
  if (seats < 2) throw gone('GAME_PEOPLE', 'Falta que alguien acepte la invitación.');
  const engine = engineOf(match.game);
  const state = engine.start(seats, match.seed, match.goal);
  if (await callSocial<boolean>('game_match_deal', { p_id: match.id, p_seats: seats, p_state: state, p_turn: engine.turn(state) })) await pushPending(humans(match).filter((person) => person !== user));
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
      z.object({ seat: z.number().int().min(0).max(4), moves: z.array(z.tuple([z.number().int().min(0).max(4), moveSchema])).max(4_000), resigned: z.boolean().default(false) }).strict(),
    ]).parse(request.body);
    const solo = await callSocial<GameSolo | null>('game_solo_get', { p_user: user, p_id: param(request) });
    if (!solo) throw gone('GAME_NOT_FOUND', 'Esa partida ya no está disponible.', 404);
    if (solo.outcome) return solo;
    let outcome: GameOutcome = 'loss';
    let hints = 0;
    if (isBoardGame(solo.game)) {
      if (!('moves' in body)) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.', 400);
      if (!body.resigned) {
        const { game } = solo;
        const end = replay({ game, seats: solo.seats, seed: solo.seed, goal: solo.goal, moves: body.moves.map(([seat, move]) => [seat, fitsGame(game, move)]) });
        if (!end || body.seat >= solo.seats) throw gone('GAME_MOVE', 'No pudimos comprobar esta partida.', 400);
        outcome = outcomeOf(end, body.seat);
      }
    } else {
      if (!('answer' in body)) throw gone('GAME_MOVE', 'No pudimos comprobar tu respuesta.', 400);
      hints = body.hints;
      if (body.answer !== null) { if (body.answer !== puzzleAnswer(solo.game, solo.seed, solo.level, solo.language)) throw gone('GAME_WRONG', 'Todavía hay algo por corregir.'); outcome = 'win'; }
    }
    return callSocial<GameSolo>('game_solo_finish', { p_user: user, p_id: solo.id, p_outcome: outcome, p_points: gamePoints(solo.game, outcome, { level: solo.level, rivals: Math.max(1, solo.seats - 1), daily: Boolean(solo.daily), hints }), p_hints: hints });
  });

  app.post('/v1/games/matches', async (request) => {
    const user = await socialMember(request, 'game', 30);
    const match = matchSchema.parse(request.body);
    const made = await callSocial<GameMatch>('game_match_create', { p_user: user, p_id: match.id, p_game: match.game, p_people: match.people, p_bots: match.bots, p_level: match.level, p_goal: match.goal, p_seed: randomInt(1, 2 ** 31) });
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
    if (answered.status === 'waiting' && !answered.seats.some(({ status }) => status === 'invited')) await deal(user, await read(user, answered.id));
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
    // Si alguien más se adelantó, se intenta una vez sobre la posición nueva.
    for (let turn = 0; turn < 3; turn += 1) {
      const match = await read(user, param(request));
      const mine = match.seats.find(({ seat }) => seat === match.mine);
      if (match.status !== 'playing' || !match.state || mine?.status !== 'joined') throw gone('GAME_OVER', 'Esta partida ya terminó.');
      const next = engineOf(match.game).play(match.state, mine.seat, fitsGame(match.game, raw));
      if (!next) throw gone('GAME_MOVE', 'Esa jugada no se puede hacer.');
      if (await save(match, next)) return withPhotos(shown(await read(user, match.id)));
    }
    throw gone('GAME_BUSY', 'Alguien jugó al mismo tiempo. Inténtalo de nuevo.');
  });
  app.post('/v1/games/matches/:id/leave', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const match = await read(user, param(request));
    const { mine } = match;
    if (match.status === 'waiting') await callSocial('game_match_answer', { p_user: user, p_id: match.id, p_accept: false });
    else if (match.status === 'playing' && match.state && mine !== null) {
      if (match.seats.length === 2) { if (!await save(match, match.state, { winners: [1 - mine], reason: 'resigned' })) throw gone('GAME_BUSY', 'La partida cambió. Inténtalo de nuevo.'); }
      else await callSocial('game_match_drop', { p_id: match.id, p_seat: mine });
    }
    return { left: true };
  });
  /** Cuando a alguien se le olvida: en una mesa grande un bot juega ese turno; entre dos, después de dos días se gana. */
  app.post('/v1/games/matches/:id/nudge', async (request) => {
    const user = await socialMember(request, 'game', 60);
    const match = await read(user, param(request));
    const seat = match.seats.find((item) => item.seat === match.turn);
    const waited = Date.now() - Date.parse(match.turnAt);
    if (match.status !== 'playing' || !match.state || !seat || seat.bot || match.turn === match.mine || match.mine === null) throw gone('GAME_MOVE', 'No hace falta: la partida sigue.');
    if (match.seats.length === 2) {
      if (waited < CLAIM_HOURS * 3_600_000) throw gone('GAME_SOON', 'Dale más tiempo para jugar.');
      await save(match, match.state, { winners: [match.mine], reason: 'timeout' });
    } else {
      if (waited < ASSIST_SECONDS * 1_000 || seat.idle < ASSIST_SECONDS) throw gone('GAME_SOON', 'Dale más tiempo para jugar.');
      const next = engineOf(match.game).play(match.state, match.turn, engineOf(match.game).bot(match.state, 2, Math.random));
      if (next) await save(match, next);
    }
    return withPhotos(shown(await read(user, match.id)));
  });
}
