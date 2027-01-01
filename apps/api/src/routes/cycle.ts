import { cleanRecord, COACH_SCOPES, RECORD_KINDS, type RecordKind } from '@vitamate/domain';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../services/auth.js';
import { config } from '../config.js';
import { openRecord, resealRecord, sealRecord, vaultKeys } from '../services/healthVault.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { requireSupabase } from '../services/supabase.js';

const refuse = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, code, exposeMessage: true });
const ERRORS: Record<string, () => Error> = {
  CYCLE_ERASED: () => refuse(409, 'CYCLE_ERASED', 'Tus registros se borraron desde otro dispositivo.'),
  CYCLE_LIMIT: () => refuse(409, 'CYCLE_LIMIT', 'Llegaste al límite de registros.'),
};
/** Nada de lo que llega o sale de la base se escribe en el diario del servidor: sólo que falló. */
async function vault<T>(name: string, input: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().rpc(name, input);
  if (error) throw ERRORS[error.message]?.() ?? refuse(500, 'CYCLE_FAILED', 'No se pudieron guardar tus registros. Se conservan en tu dispositivo.');
  return data as T;
}
type Keys = NonNullable<ReturnType<typeof vaultKeys>>;
/** Cambio de llave, cuenta por cuenta y por páginas. Si se corta a la mitad, la siguiente vez continúa. */
async function rekey(userId: string, keys: Keys): Promise<void> {
  const previous = config.HEALTH_DATA_KEY_PREVIOUS ? vaultKeys(config.HEALTH_DATA_KEY_PREVIOUS) : null;
  if (!previous || previous.mark === keys.mark) return;
  for (let after = '', turn = 0; turn < 60; turn += 1) {
    const page = await vault<{ done: boolean; records: Array<{ id: string; payload: string }> }>('cycle_rekey_page', { p_user: userId, p_mark: keys.mark, p_after: after });
    if (page.done) return;
    const moved = page.records.map((row) => resealRecord(previous, keys, userId, row)).filter((row) => row !== null);
    await vault('cycle_rekey', { p_user: userId, p_mark: keys.mark, p_last: page.records.length < 200, p_records: moved });
    if (page.records.length < 200) return;
    after = page.records[page.records.length - 1]!.id;
  }
}
async function member(request: FastifyRequest, bucket: string, limit: number) {
  const { userId } = await requireUser(request);
  if (!await allowPersistentRequest(`cycle-${bucket}:${userId}`, limit, 60_000)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
  const keys = vaultKeys();
  if (!keys) throw refuse(503, 'CYCLE_UNAVAILABLE', 'La copia en tu cuenta todavía no está disponible. Tus registros se guardan en este dispositivo.');
  if (bucket === 'read' || bucket === 'write') await rekey(userId, keys);
  return { userId, keys };
}

export const cyclePushSchema = z.object({
  /** Nulo la primera vez que una cuenta guarda algo. */
  epoch: z.string().uuid().nullable(),
  records: z.array(z.object({ kind: z.enum(RECORD_KINDS as [RecordKind, ...RecordKind[]]), key: z.string().min(1).max(64), at: z.string().datetime(), value: z.unknown() }).strict().transform((record, context) => {
    // Lo borrado viaja como nulo, pero su clave tiene que seguir siendo una fecha o un identificador.
    const value = record.value === null || record.value === undefined ? null : cleanRecord(record.kind, record.key, record.value);
    const valid = record.value === null ? /^[\w-]+$/.test(record.key) : value !== null;
    if (!valid) { context.addIssue({ code: z.ZodIssueCode.custom, message: 'registro' }); return z.NEVER; }
    return { kind: record.kind, key: record.key, at: record.at, value };
  })).min(1).max(200),
}).strict();
const scopes = ['storage', 'health_read', 'health_write', ...Object.keys(COACH_SCOPES).map((scope) => `coach_${scope}`)] as [string, ...string[]];

export async function cycleRoutes(app: FastifyInstance) {
  app.addHook('onSend', async (request, reply) => { if (request.url.startsWith('/v1/cycle')) reply.header('cache-control', 'no-store'); });

  app.get('/v1/cycle', async (request) => {
    const { userId, keys } = await member(request, 'read', 60);
    const { since } = z.object({ since: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    const page = await vault<{ epoch: string | null; revision: number; latest: number; records: Array<{ id: string; payload: string }> }>('cycle_pull', { p_user: userId, p_since: since });
    return { epoch: page.epoch, revision: page.revision, more: page.revision < page.latest, records: page.records.map(({ id, payload }) => openRecord(keys, userId, id, payload)) };
  });
  app.post('/v1/cycle', { bodyLimit: 1_500_000 }, async (request) => {
    const { userId, keys } = await member(request, 'write', 60);
    const { epoch, records } = cyclePushSchema.parse(request.body);
    // Si el mismo registro viene dos veces, cuenta el último.
    const sealed = [...new Map(records.map((record) => { const item = sealRecord(keys, userId, record); return [item.id, item]; })).values()];
    const result = await vault<{ epoch: string; revision: number; kept: string[] }>('cycle_push', { p_user: userId, p_epoch: epoch, p_records: sealed });
    return { epoch: result.epoch, revision: result.revision, kept: result.kept.length };
  });
  /** Avanza el cambio de llave en las cuentas que no han abierto la app. Sólo existe mientras hay una llave anterior; responde cuántas faltan. */
  app.get('/v1/cycle/rotate', async (_request, reply) => {
    const keys = vaultKeys();
    if (!keys || !config.HEALTH_DATA_KEY_PREVIOUS || !await allowPersistentRequest('cycle-rotate', 120, 3_600_000)) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'No encontrado.' } });
    const { users } = await vault<{ users: string[]; left: number }>('cycle_rekey_queue', { p_mark: keys.mark, p_limit: 20 });
    for (const user of users) await rekey(user, keys);
    return { left: (await vault<{ left: number }>('cycle_rekey_queue', { p_mark: keys.mark, p_limit: 1 })).left };
  });
  app.post('/v1/cycle/consents', async (request) => {
    const { userId } = await member(request, 'consent', 40);
    const { scope, granted, version } = z.object({ scope: z.enum(scopes), granted: z.boolean(), version: z.number().int().min(1).max(1_000) }).strict().parse(request.body);
    await vault('cycle_consent', { p_user: userId, p_scope: scope, p_granted: granted, p_version: version });
    return { saved: true };
  });
  app.delete('/v1/cycle', async (request) => {
    const { userId } = await member(request, 'erase', 5);
    return vault<{ epoch: string; revision: number }>('cycle_erase', { p_user: userId });
  });
}
