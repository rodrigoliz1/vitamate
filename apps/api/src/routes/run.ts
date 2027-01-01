import { analyzeRun, boxOf, cleanRunRecord, effortProblems, isPackedTrack, lengthOf, matchSegment, RUN_KINDS, RUN_SPORT_IDS, RUN_SPORTS, touchesHidden, unpackLine, unpackTrack, validSpot, type PackedTrack, type PrivacyZone, type RunActivity, type RunAnalysis, type RunKind, type RunSportId } from '@vitamate/domain/run';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../config.js';
import { callSocial as call } from '../repositories/socialRepository.js';
import { requireUser } from '../services/auth.js';
import { openRecord, recordId, resealRecord, sealRecord, vaultKeys, type Keys, type VaultRecord } from '../services/healthVault.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { assertRunCard, liveKey, liveOwner, runCard, runCardSchema, sealCard } from '../services/runShare.js';
import { decodePhoto, withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';
import { requireSupabase } from '../services/supabase.js';
import { id, socialMember } from './social.js';

const refuse = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, code, exposeMessage: true });
const ERRORS: Record<string, () => Error> = {
  RUN_ERASED: () => refuse(409, 'RUN_ERASED', 'Tus actividades se borraron desde otro dispositivo.'),
  RUN_LIMIT: () => refuse(409, 'RUN_LIMIT', 'Llegaste al límite de registros.'),
};
/** Nada de lo que llega o sale se escribe en el diario del servidor: ni coordenadas ni pulso. Sólo que falló. */
async function vault<T>(name: string, input: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().rpc(name, input);
  if (error) throw ERRORS[error.message]?.() ?? refuse(500, 'RUN_FAILED', 'No se pudo guardar. Tus actividades siguen en tu dispositivo.');
  return data as T;
}
type FileRecord = VaultRecord & { parent: { kind: string; key: string } };

/** Cambio de llave, cuenta por cuenta y por páginas. Si se corta a la mitad, la siguiente vez continúa. */
async function rekey(user: string, keys: Keys): Promise<void> {
  const previous = config.HEALTH_DATA_KEY_PREVIOUS ? vaultKeys(config.HEALTH_DATA_KEY_PREVIOUS, 'run') : null;
  if (!previous || previous.mark === keys.mark) return;
  for (let after = '', turn = 0; turn < 200; turn += 1) {
    const page = await vault<{ done: boolean; rows: Array<{ id: string; payload: string; file: boolean; at: string }> }>('run_rekey_page', { p_user: user, p_mark: keys.mark, p_after: after });
    if (page.done) return;
    const moved = page.rows.flatMap((row) => {
      const next = resealRecord(previous, keys, user, row);
      if (!next) return [];
      const parent = row.file ? openRecord<FileRecord>(keys, user, next.id, next.payload).parent : null;
      return [{ ...next, file: row.file, ...(parent ? { parent: recordId(keys, user, parent.kind, parent.key) } : {}) }];
    });
    await vault('run_rekey', { p_user: user, p_mark: keys.mark, p_last: !page.rows.length, p_rows: moved });
    if (!page.rows.length) return;
    after = page.rows[page.rows.length - 1]!.at;
  }
}
async function member(request: FastifyRequest, bucket: string, limit: number) {
  const { userId } = await requireUser(request);
  if (!await allowPersistentRequest(`run-${bucket}:${userId}`, limit, 60_000)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
  const keys = vaultKeys(undefined, 'run');
  if (!keys) throw refuse(503, 'RUN_UNAVAILABLE', 'La copia en tu cuenta todavía no está disponible. Tus actividades se guardan en este dispositivo.');
  if (config.HEALTH_DATA_KEY_PREVIOUS) await rekey(userId, keys);
  return { user: userId, keys };
}

const key = z.string().regex(/^[\w-]{1,64}$/);
export const runPushSchema = z.object({
  /** Nulo la primera vez que una cuenta guarda algo. */
  epoch: z.string().uuid().nullable(),
  records: z.array(z.object({ kind: z.enum(RUN_KINDS as [RunKind, ...RunKind[]]), key, at: z.string().datetime(), value: z.unknown() }).strict().transform((record, context) => {
    const value = record.value === null || record.value === undefined ? null : cleanRunRecord(record.kind, record.key, record.value);
    if (record.value && !value) { context.addIssue({ code: z.ZodIssueCode.custom, message: 'registro' }); return z.NEVER; }
    return { kind: record.kind, key: record.key, at: record.at, value };
  })).min(1).max(200),
}).strict();
const isUuid = (value: string) => id.safeParse(value).success;
const sport = z.enum(RUN_SPORT_IDS as [RunSportId, ...RunSportId[]]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => Number.isFinite(Date.parse(value)));
const words = (most: number) => z.string().transform((value) => value.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/\n{3,}/g, '\n\n').trim()).pipe(z.string().max(most));
const shape = (most: number) => z.string().min(4).max(most).regex(/^[?-~]+$/);
export const privacySchema = z.object({ hideMap: z.boolean(), hideStart: z.number().min(0).max(2_000), hideEnd: z.number().min(0).max(2_000), hideBody: z.boolean() }).strict();
export const segmentSchema = z.object({ id, name: words(60).pipe(z.string().min(1)), sport, line: shape(20_000), up: z.number().min(0).max(10_000).nullable().default(null), audience: z.enum(['friends', 'everyone']) }).strict();
export const clubSchema = z.object({ id, name: words(50).pipe(z.string().min(1)), about: words(500).default(''), city: words(60).default(''), family: z.enum(['run', 'walk', 'ride']).nullable().default(null), open: z.boolean().default(false), goalKm: z.number().int().min(1).max(100_000).nullable().default(null), tone: z.number().int().min(0).max(5).default(0) }).strict();
export const clubEventSchema = z.object({ id, name: words(80).pipe(z.string().min(1)), at: z.string().datetime({ offset: true }).refine((value) => { const wait = Date.parse(value) - Date.now(); return wait > -3_600_000 && wait < 400 * 86_400_000; }), meters: z.number().int().min(100).max(1_000_000).nullable().default(null), place: words(160).default(''), note: words(500).default('') }).strict();
export const livePointSchema = z.object({ lat: z.number(), lon: z.number(), at: z.string().datetime(), line: z.string().max(16_000).regex(/^[?-~]*$/), meters: z.number().min(0).max(2_000_000), active: z.number().min(0).max(604_800), phase: z.enum(['running', 'paused', 'auto']) }).strict().refine(validSpot);

/** Qué tan rápido puede ir de verdad alguien a pie o en bici, en promedio de toda la actividad. */
const AVERAGE_MAX = { run: 6.6, walk: 3.2, ride: 16 } as const;
/** Por qué una actividad no entra en lo que se compara. Nulo si entra. */
export function countProblem(run: Pick<RunActivity, 'source' | 'sport'>, analysis: RunAnalysis | null): string | null {
  if (run.source !== 'phone' && run.source !== 'watch') return 'Sólo cuentan las actividades grabadas con VITAMATE en tu iPhone o Apple Watch.';
  if (!analysis || analysis.summary.meters < 200 || analysis.summary.active < 60) return 'Esta actividad es muy corta para contar.';
  if (!analysis.clean) return 'El GPS de esta actividad tuvo saltos o huecos, así que no cuenta para comparar.';
  if (analysis.summary.meters / analysis.summary.active > AVERAGE_MAX[RUN_SPORTS[run.sport].family]) return 'La velocidad no corresponde a este deporte. Revisa si elegiste el correcto.';
  return null;
}

export async function runRoutes(app: FastifyInstance) {
  app.addHook('onSend', async (request, reply) => { if (request.url.startsWith('/v1/run')) reply.header('cache-control', 'no-store'); });
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);
  const file = (request: FastifyRequest) => z.object({ kind: z.enum(['track', 'photo']), key }).parse(request.params);

  const open = <T>(keys: Keys, user: string, rows: Array<{ id: string; payload: string }>, kind: string) => rows.map((row) => openRecord(keys, user, row.id, row.payload)).filter((record) => record.kind === kind && record.value).map((record) => record.value as T);
  const zonesOf = async (keys: Keys, user: string) => open<PrivacyZone>(keys, user, await vault('run_get', { p_user: user, p_ids: [], p_kind: 'zone' }), 'zone');
  async function activity(keys: Keys, user: string, name: string): Promise<{ run: RunActivity; analysis: RunAnalysis | null }> {
    const [run] = open<RunActivity>(keys, user, await vault('run_get', { p_user: user, p_ids: [recordId(keys, user, 'activity', name)] }), 'activity');
    if (!run) throw refuse(409, 'RUN_NOT_SYNCED', 'Tu actividad todavía no termina de guardarse en tu cuenta. Inténtalo en un momento.');
    const name2 = recordId(keys, user, 'track', name), payload = await vault<string | null>('run_file_get', { p_user: user, p_id: name2 });
    if (run.hasTrack && !payload) throw refuse(409, 'RUN_NOT_SYNCED', 'Tu actividad todavía no termina de guardarse en tu cuenta. Inténtalo en un momento.');
    return { run, analysis: payload ? analyzeRun(unpackTrack(openRecord(keys, user, name2, payload).value as PackedTrack), run.sport) : null };
  }

  // ---------- Lo privado ----------
  app.get('/v1/run', async (request) => {
    const { user, keys } = await member(request, 'read', 90);
    const { since } = z.object({ since: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    const page = await vault<{ epoch: string | null; revision: number; latest: number; records: Array<{ id: string; payload: string }> }>('run_pull', { p_user: user, p_since: since });
    return { epoch: page.epoch, revision: page.revision, more: page.revision < page.latest, records: page.records.map((row) => openRecord(keys, user, row.id, row.payload)) };
  });
  app.post('/v1/run', { bodyLimit: 4_000_000 }, async (request) => {
    const { user, keys } = await member(request, 'write', 90);
    const { epoch, records } = runPushSchema.parse(request.body);
    const sealed = [...new Map(records.map((record) => {
      const item = sealRecord(keys, user, record, 'z1');
      return [item.id, { ...item, kind: record.kind, ...(record.value === null ? { gone: true, ...(record.kind === 'activity' && isUuid(record.key) ? { activity: record.key } : {}) } : {}) }];
    })).values()];
    const result = await vault<{ epoch: string; revision: number; kept: string[] }>('run_push', { p_user: user, p_epoch: epoch, p_records: sealed });
    return { epoch: result.epoch, revision: result.revision, kept: result.kept.length };
  });
  app.delete('/v1/run', async (request) => vault<{ epoch: string; revision: number }>('run_erase', { p_user: (await member(request, 'erase', 5)).user }));
  app.put('/v1/run/files/:kind/:key', { bodyLimit: 4_200_000 }, async (request) => {
    const { user, keys } = await member(request, 'file', 120);
    const name = file(request), body = z.object({ parent: z.object({ kind: z.enum(['activity', 'gear']), key }).strict(), value: z.unknown() }).strict().parse(request.body);
    if (name.kind === 'track' ? !isPackedTrack(body.value) || body.parent.key !== name.key : typeof body.value !== 'string' || !decodePhoto(body.value)) throw refuse(400, 'RUN_INVALID', 'No pudimos leer ese archivo.');
    const sealed = sealRecord(keys, user, { kind: name.kind, key: name.key, at: '', value: body.value, parent: body.parent } as FileRecord, 'z1');
    await vault('run_file_put', { p_user: user, p_id: sealed.id, p_parent: recordId(keys, user, body.parent.kind, body.parent.key), p_kind: name.kind, p_payload: sealed.payload });
    return { saved: true };
  });
  app.get('/v1/run/files/:kind/:key', async (request) => {
    const { user, keys } = await member(request, 'read-file', 240);
    const name = file(request), row = recordId(keys, user, name.kind, name.key), payload = await vault<string | null>('run_file_get', { p_user: user, p_id: row });
    return { value: payload ? openRecord(keys, user, row, payload).value : null };
  });
  app.delete('/v1/run/files/:kind/:key', async (request) => {
    const { user, keys } = await member(request, 'file', 120), name = file(request);
    await vault('run_file_drop', { p_user: user, p_id: recordId(keys, user, name.kind, name.key) });
    return { deleted: true };
  });
  /** Avanza el cambio de llave en las cuentas que no han abierto la app. Sólo existe mientras hay una llave anterior. */
  app.get('/v1/run/rotate', async (_request, reply) => {
    const keys = vaultKeys(undefined, 'run');
    if (!keys || !config.HEALTH_DATA_KEY_PREVIOUS || !await allowPersistentRequest('run-rotate', 120, 3_600_000)) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'No encontrado.' } });
    for (const user of (await vault<{ users: string[] }>('run_rekey_queue', { p_mark: keys.mark, p_limit: 5 })).users) await rekey(user, keys);
    return { left: (await vault<{ left: number }>('run_rekey_queue', { p_mark: keys.mark, p_limit: 1 })).left };
  });

  // ---------- Compartir ----------
  /** Prepara la tarjeta: recorta aquí el recorrido y la firma. No publica nada. */
  app.post('/v1/run/card', async (request) => {
    const { user, keys } = await member(request, 'card', 30);
    const body = z.object({ activity: id, privacy: privacySchema, record: words(40).optional() }).strict().parse(request.body);
    const [{ run, analysis }, zones] = await Promise.all([activity(keys, user, body.activity), zonesOf(keys, user)]);
    return { card: sealCard(keys, user, runCard(run, analysis, zones, body.privacy, body.record || undefined)) };
  });
  /** Autoriza que cuente en segmentos, clubes y retos. El tiempo lo calcula el servidor con el recorrido guardado. */
  app.post('/v1/run/count', async (request) => {
    const { user, keys } = await member(request, 'count', 30);
    await socialMember(request, 'run-count', 60);
    const body = z.object({ activity: id, day }).strict().parse(request.body);
    const [{ run, analysis }, zones] = await Promise.all([activity(keys, user, body.activity), zonesOf(keys, user)]);
    const start = Date.parse(run.at);
    if (Math.abs(Date.parse(`${body.day}T12:00:00Z`) - start) > 36 * 3_600_000 || start > Date.now() + 600_000) throw refuse(400, 'RUN_INVALID', 'Revisa la fecha de la actividad.');
    const problem = countProblem(run, analysis);
    if (problem) throw refuse(409, 'RUN_UNFIT', problem);
    const { summary, points } = analysis!, { family } = RUN_SPORTS[run.sport];
    const spots = points.flatMap((point) => point.lat === undefined ? [] : [{ lat: point.lat, lon: point.lon! }]), box = boxOf([spots]);
    const near = box ? await call<Array<{ id: string; line: string }>>('run_segments_near', { p_user: user, p_south: box.south, p_north: box.north, p_west: box.west, p_east: box.east, p_family: family, p_most: 200 }) : [];
    const efforts = near.flatMap((segment) => {
      const line = unpackLine(segment.line);
      // Un segmento que pasa por una zona oculta diría que estuvo ahí.
      if (touchesHidden(line, zones)) return [];
      const [best] = matchSegment(points, { id: segment.id, line }).filter((match) => !effortProblems(points, match, family, run.source).length).sort((a, b) => a.seconds - b.seconds);
      return best ? [{ segment: segment.id, seconds: Math.round(best.seconds * 10) / 10 }] : [];
    });
    await call('run_count', { p_user: user, p_score: { activity: body.activity, day: body.day, family, meters: summary.meters, seconds: Math.max(1, Math.round(summary.active)), up: Math.round(summary.up ?? 0), from: Math.floor(start / 1_000), to: Math.floor(start / 1_000 + summary.elapsed) }, p_efforts: efforts });
    return { segments: efforts.map(({ segment, seconds }) => ({ id: segment, seconds })) };
  });
  app.delete('/v1/run/count/:id', async (request) => { await call('run_uncount', { p_user: await socialMember(request, 'run-count', 60), p_activity: param(request) }); return { deleted: true }; });
  app.delete('/v1/run/count', async (request) => { await call('run_uncount', { p_user: await socialMember(request, 'run-count', 60), p_activity: null }); return { deleted: true }; });

  // ---------- Segmentos ----------
  app.get('/v1/run/segments', async (request) => {
    const user = await socialMember(request, 'run-read', 90);
    const at = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180), km: z.coerce.number().min(.5).max(50).default(10), family: z.enum(['run', 'walk', 'ride']).optional() }).parse(request.query);
    const tall = at.km / 111.32, wide = tall / Math.max(.1, Math.cos(at.lat * Math.PI / 180));
    return { segments: await withPhotos(await call<unknown[]>('run_segments_near', { p_user: user, p_south: at.lat - tall, p_north: at.lat + tall, p_west: at.lon - wide, p_east: at.lon + wide, p_family: at.family ?? null, p_most: 60 })) };
  });
  app.post('/v1/run/segments', async (request) => {
    const { user, keys } = await member(request, 'segment', 20);
    await socialMember(request, 'run-segment', 40);
    const segment = segmentSchema.parse(request.body), line = unpackLine(segment.line), box = boxOf([line]), meters = lengthOf(line);
    if (!box || !line.every(validSpot) || meters < 200 || meters > 50_000) throw refuse(400, 'RUN_INVALID', 'Un segmento mide de 200 m a 50 km.');
    if (touchesHidden(line, await zonesOf(keys, user))) throw refuse(409, 'RUN_ZONE', 'Este tramo pasa por una de tus zonas ocultas. Elige otro o déjalo sólo para ti.');
    return { segment: await withPhotos(await call('run_segment_save', { p_user: user, p_segment: { ...segment, ...box, meters, family: RUN_SPORTS[segment.sport].family } })) };
  });
  app.delete('/v1/run/segments/:id', async (request) => { await call('run_segment_drop', { p_user: await socialMember(request, 'run-segment', 40), p_segment: param(request) }); return { deleted: true }; });
  app.get('/v1/run/segments/:id', async (request) => {
    const user = await socialMember(request, 'run-read', 90);
    const query = z.object({ scope: z.enum(['me', 'friends', 'club', 'all']).default('friends'), club: id.optional(), since: day.optional() }).refine(({ scope, club }) => scope !== 'club' || club).parse(request.query);
    return withPhotos(await call('run_board', { p_user: user, p_segment: param(request), p_scope: query.scope, p_club: query.club ?? null, p_since: query.since ?? null }));
  });

  // ---------- Clubes ----------
  app.get('/v1/run/clubs', async (request) => {
    const user = await socialMember(request, 'run-read', 90);
    return call('run_club_list', { p_user: user, p_search: z.object({ search: z.string().trim().max(60).default('') }).parse(request.query).search });
  });
  app.put('/v1/run/clubs/:id', async (request) => {
    const user = await socialMember(request, 'run-club', 40);
    return { club: await call('run_club_save', { p_user: user, p_club: clubSchema.parse({ ...(request.body as object), id: param(request) }) }) };
  });
  app.get('/v1/run/clubs/:id', async (request) => {
    const user = await socialMember(request, 'run-read', 90), dates = z.object({ week: day, month: day }).parse(request.query);
    return withPhotos(await call('run_club_open', { p_user: user, p_club: param(request), p_week: dates.week, p_month: dates.month }));
  });
  app.delete('/v1/run/clubs/:id', async (request) => { await call('run_club_drop', { p_user: await socialMember(request, 'run-club', 40), p_club: param(request) }); return { deleted: true }; });
  app.post('/v1/run/clubs/:id/join', async (request) => { await call('run_club_join', { p_user: await socialMember(request, 'run-club', 40), p_club: param(request) }); return { joined: true }; });
  app.post('/v1/run/clubs/:id/leave', async (request) => { await call('run_club_leave', { p_user: await socialMember(request, 'run-club', 40), p_club: param(request) }); return { left: true }; });
  app.post('/v1/run/clubs/:id/invite', async (request) => {
    const user = await socialMember(request, 'run-invite', 20);
    const sent = await call<string[]>('run_club_invite', { p_user: user, p_club: param(request), p_people: z.object({ people: z.array(id).min(1).max(50) }).parse(request.body).people });
    await pushPending(sent);
    return { sent: sent.length };
  });
  app.put('/v1/run/clubs/:id/people/:person', async (request) => {
    const user = await socialMember(request, 'run-club', 40);
    await call('run_club_member', { p_user: user, p_club: param(request), p_person: id.parse((request.params as { person: string }).person), p_role: z.object({ role: z.enum(['admin', 'member', 'banned']).nullable() }).parse(request.body).role });
    return { saved: true };
  });
  app.post('/v1/run/clubs/:id/events', async (request) => {
    const user = await socialMember(request, 'run-club', 40);
    await pushPending(await call<string[]>('run_club_event', { p_user: user, p_club: param(request), p_event: clubEventSchema.parse(request.body) }));
    return { saved: true };
  });
  app.delete('/v1/run/events/:id', async (request) => { await call('run_club_event_drop', { p_user: await socialMember(request, 'run-club', 40), p_event: param(request) }); return { deleted: true }; });
  app.put('/v1/run/events/:id/going', async (request) => {
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await call('run_club_go', { p_user: await socialMember(request, 'run-club', 40), p_event: param(request), p_on: on });
    return { going: on };
  });
  app.post('/v1/run/clubs/:id/notes', async (request) => {
    const user = await socialMember(request, 'run-note', 20);
    const note = z.object({ id, body: words(500).default(''), card: runCardSchema.nullable().default(null) }).strict().refine(({ body, card }) => body || card).parse(request.body);
    await call('run_club_note', { p_user: user, p_club: param(request), p_id: note.id, p_body: note.body, p_card: assertRunCard(user, note.card) });
    return { saved: true };
  });
  app.delete('/v1/run/notes/:id', async (request) => { await call('run_club_note_drop', { p_user: await socialMember(request, 'run-note', 20), p_note: param(request) }); return { deleted: true }; });

  // ---------- VITA LIVE: sólo mientras dura la actividad y sólo para quien se eligió ----------
  const people = z.array(id).max(20);
  const liveKeys = () => { const keys = vaultKeys(undefined, 'run'); if (!keys) throw refuse(503, 'RUN_UNAVAILABLE', 'VITA LIVE todavía no está disponible.'); return keys; };
  app.get('/v1/run/lives', async (request) => {
    const user = await socialMember(request, 'run-live-read', 120);
    const [mine, others] = await Promise.all([call('run_live_mine', { p_user: user }), call<Array<Record<string, unknown>>>('run_live_get', { p_user: user, p_live: null })]);
    return withPhotos({ mine, lives: others.map(({ user: _user, payload: _payload, ...live }) => live) });
  });
  app.post('/v1/run/lives', async (request) => {
    const user = await socialMember(request, 'run-live-start', 12);
    const keys = liveKeys(), live = z.object({ id, sport, hours: z.number().int().min(1).max(12), people: people.min(1) }).strict().parse(request.body);
    const sent = await call<string[]>('run_live_start', { p_user: user, p_live: live.id, p_sport: live.sport, p_hours: live.hours, p_people: live.people });
    await pushPending(sent);
    return { id: live.id, people: sent.length, key: liveKey(keys, user, live.id, Date.now() + live.hours * 3_600_000) };
  });
  app.put('/v1/run/lives/:id/people', async (request) => {
    const user = await socialMember(request, 'run-live-start', 12);
    await pushPending(await call<string[]>('run_live_people', { p_user: user, p_live: param(request), p_people: people.parse((request.body as { people?: unknown }).people) }));
    return { saved: true };
  });
  app.put('/v1/run/lives/:id', async (request) => {
    const user = await socialMember(request, 'run-live-send', 30), keys = liveKeys(), live = param(request), point = livePointSchema.parse(request.body);
    return { open: await call<boolean>('run_live_update', { p_user: user, p_live: live, p_payload: sealRecord(keys, user, { kind: 'live', key: live, at: point.at, value: point }, 'z1').payload }) };
  });
  /** Lo manda el iPhone por su cuenta, con la llave de esta actividad en lugar de la sesión. */
  app.put('/v1/run/lives/:id/signal', { bodyLimit: 40_000 }, async (request) => {
    const keys = liveKeys(), live = param(request), { key: pass, done, point } = z.object({ key: z.string().max(200), done: z.boolean().default(false), point: livePointSchema.nullable().default(null) }).strict().parse(request.body);
    const user = liveOwner(keys, live, pass);
    if (!user) throw refuse(401, 'RUN_GONE', 'Esta sesión ya terminó.');
    if (!await allowPersistentRequest(`run-live-signal:${live}`, 20, 60_000)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
    if (done) { await call('run_live_end', { p_user: user, p_live: live }); return { open: false }; }
    return { open: point ? await call<boolean>('run_live_update', { p_user: user, p_live: live, p_payload: sealRecord(keys, user, { kind: 'live', key: live, at: point.at, value: point }, 'z1').payload }) : true };
  });
  app.get('/v1/run/lives/:id', async (request) => {
    const user = await socialMember(request, 'run-live-read', 120), keys = liveKeys(), live = param(request);
    const [found] = await call<Array<{ id: string; user: string; payload: string | null } & Record<string, unknown>>>('run_live_get', { p_user: user, p_live: live });
    if (!found) throw refuse(404, 'RUN_GONE', 'Esta sesión ya terminó o dejaron de compartirla contigo.');
    const { user: owner, payload, ...rest } = found;
    return { live: { ...await withPhotos(rest), now: payload ? openRecord(keys, owner, recordId(keys, owner, 'live', live), payload).value : null } };
  });
  app.delete('/v1/run/lives/:id', async (request) => { await call('run_live_end', { p_user: await socialMember(request, 'run-live-end', 30), p_live: param(request) }); return { ended: true }; });
}
