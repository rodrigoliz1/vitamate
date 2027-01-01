import { LINGO_COURSES, LINGO_LANGS, LINGO_LEVELS, LINGO_NODES, courseLangs, lingoProgress, lingoUnits, lingoWeek, type LingoCourseId, type LingoEvent } from '@vitamate/domain/lingo';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../config.js';
import { askPico, LINGO_SCENES, lingoInstructions, type LingoScene } from '../providers/openaiLingo.js';
import { requireUser } from '../services/auth.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { requireSupabase } from '../services/supabase.js';

const refuse = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, code, exposeMessage: true });
async function member(request: FastifyRequest, bucket: string, limit: number, windowMs = 60_000): Promise<string> {
  const { userId } = await requireUser(request);
  if (!await allowPersistentRequest(`lingo-${bucket}:${userId}`, limit, windowMs)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
  return userId;
}
function check<T>(result: { data: T; error: { code?: string; message: string } | null }): T {
  if (result.error) throw refuse(503, 'LINGO_UNAVAILABLE', 'Tu avance se conserva en este dispositivo. La copia en tu cuenta no está disponible ahora.');
  return result.data;
}

const DAY = 86_400_000;
const itemId = z.string().regex(/^[a-z]{2,20}:[ws]\d{1,2}$/);
export const lingoEventSchema = z.object({
  id: z.string().uuid(), at: z.string().datetime(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), course: z.enum(LINGO_COURSES),
  kind: z.enum(['lesson', 'practice', 'jump', 'buy', 'miss', 'legend']), charged: z.boolean().optional(), combo: z.number().int().min(0).max(60).optional(), through: z.boolean().optional(), unit: z.string().max(20).optional(), node: z.number().int().min(0).max(LINGO_NODES.length - 1).optional(),
  done: z.boolean(), correct: z.number().int().min(0).max(60), mistakes: z.number().int().min(0).max(40),
  strong: z.array(itemId).max(30), weak: z.array(itemId).max(30), seconds: z.number().int().min(0).max(3_600), item: z.enum(['hearts', 'freeze', 'boost']).optional(),
}).strict().refine((event) => {
  const at = Date.parse(event.at);
  // La fecha local no puede alejarse de la hora real, ni venir del futuro o de hace más de un mes.
  if (at > Date.now() + 5 * 60_000 || at < Date.now() - 45 * DAY || Math.abs(Date.parse(`${event.day}T12:00:00Z`) - at) > 1.5 * DAY) return false;
  if (event.kind === 'buy') return Boolean(event.item) && !event.done;
  if (event.kind === 'practice') return true;
  if (event.kind === 'miss') return !event.done && event.mistakes === 1;
  return lingoUnits(event.course).some((unit) => unit.id === event.unit) && (event.kind === 'jump' || event.kind === 'legend' || event.node !== undefined);
}, 'suceso');
export const lingoProfileSchema = z.object({
  course: z.enum(LINGO_COURSES), goal: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(50)]), reason: z.string().max(40),
  reminder: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/), ranked: z.boolean(), sound: z.boolean(), speak: z.boolean(), onboarded: z.boolean(), updatedAt: z.string().max(40), placed: z.array(z.enum(LINGO_COURSES)).max(110).optional(),
}).strict();

const course = z.enum(LINGO_COURSES);
const level = z.enum(LINGO_LEVELS.map(({ id }) => id) as [string, ...string[]]);
const line = z.string().trim().min(1).max(400);
export const lingoAiSchema = z.discriminatedUnion('task', [
  z.object({ task: z.literal('chat'), course, level, scene: z.enum(Object.keys(LINGO_SCENES) as [LingoScene, ...LingoScene[]]), messages: z.array(z.object({ role: z.enum(['user', 'pico']), text: line }).strict()).max(20) }).strict(),
  z.object({ task: z.literal('story'), course, level }).strict(),
  z.object({ task: z.literal('explain'), course, level, prompt: line, answer: line, expected: line }).strict(),
]);
/** Cuántas veces al día, para que el costo de la IA tenga tope. */
const AI_LIMITS = { chat: 80, story: 8, explain: 40 } as const;

async function summarize(userId: string, today: string) {
  const db = requireSupabase();
  const events: LingoEvent[] = [];
  for (let from = 0; from < 20_000; from += 1_000) {
    const rows = check(await db.from('lingo_events').select('payload').eq('user_id', userId).order('seq').range(from, from + 999)) as Array<{ payload: LingoEvent }>;
    events.push(...rows.map((row) => row.payload));
    if (rows.length < 1_000) break;
  }
  const state = lingoProgress(events, today);
  check(await db.from('lingo_profiles').upsert({ user_id: userId, week: lingoWeek(today), week_xp: state.league.xp, total_xp: state.xp, tier: state.league.tier, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }));
}

async function transcribe(audio: Buffer, course: LingoCourseId): Promise<string> {
  const failed = () => refuse(503, 'LINGO_VOICE_UNAVAILABLE', 'No pudimos escucharte. Puedes saltar este ejercicio.');
  if (!config.OPENAI_API_KEY) throw failed();
  const { to } = courseLangs(course);
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audio)], { type: 'audio/wav' }), 'frase.wav');
  form.append('model', config.OPENAI_VOICE_NOTE_MODEL);
  form.append('languages[]', to);
  form.append('prompt', `A language learner reads a short sentence aloud in ${LINGO_LANGS[to].en}.`);
  const answer = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${config.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!answer?.ok) throw failed();
  return String(((await answer.json()) as { text?: string }).text ?? '').trim().slice(0, 300);
}

export async function lingoRoutes(app: FastifyInstance) {
  app.get('/v1/lingo', async (request) => {
    const userId = await member(request, 'read', 60);
    const { since } = z.object({ since: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    const db = requireSupabase();
    const rows = check(await db.from('lingo_events').select('seq, payload').eq('user_id', userId).gt('seq', since).order('seq').limit(500)) as Array<{ seq: number; payload: LingoEvent }>;
    const profile = check(await db.from('lingo_profiles').select('data').eq('user_id', userId).maybeSingle()) as { data: Record<string, unknown> } | null;
    return { events: rows.map((row) => row.payload), cursor: rows.length ? Number(rows[rows.length - 1].seq) : since, more: rows.length === 500, profile: profile?.data?.updatedAt ? profile.data : null };
  });

  app.post('/v1/lingo/events', { bodyLimit: 400_000 }, async (request) => {
    const userId = await member(request, 'write', 60);
    const { events } = z.object({ events: z.array(z.unknown()).min(1).max(50) }).strict().parse(request.body);
    const good: LingoEvent[] = [];
    const rejected: string[] = [];
    for (const raw of events) {
      const parsed = lingoEventSchema.safeParse(raw);
      if (parsed.success) good.push(parsed.data as LingoEvent);
      else rejected.push(String((raw as { id?: unknown } | null)?.id ?? ''));
    }
    if (good.length) {
      const db = requireSupabase();
      const recent = await db.from('lingo_events').select('id', { count: 'exact', head: true }).eq('user_id', userId).gt('created_at', new Date(Date.now() - DAY).toISOString());
      check(recent);
      if ((recent.count ?? 0) + good.length > 900) throw refuse(429, 'LINGO_DAILY_LIMIT', 'Llegaste al límite de actividades de hoy. Se enviarán mañana.');
      check(await db.from('lingo_events').upsert(good.map((event) => ({ user_id: userId, id: event.id, day: event.day, payload: event })), { onConflict: 'user_id,id', ignoreDuplicates: true }));
      await summarize(userId, good[good.length - 1].day);
    }
    return { accepted: good.map((event) => event.id), rejected };
  });

  app.put('/v1/lingo/profile', async (request) => {
    const userId = await member(request, 'profile', 40);
    const data = lingoProfileSchema.parse(request.body);
    check(await requireSupabase().from('lingo_profiles').upsert({ user_id: userId, data, ranked: data.ranked, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }));
    return { saved: true };
  });

  app.get('/v1/lingo/board', async (request) => {
    const userId = await member(request, 'board', 40);
    const { day } = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(request.query);
    await summarize(userId, day);
    return { rows: check(await requireSupabase().rpc('lingo_board', { p_user: userId, p_week: lingoWeek(day) })) ?? [] };
  });

  /** Escucha una frase corta para el ejercicio de hablar. El audio no se guarda. */
  app.post('/v1/lingo/speak', { bodyLimit: 700_000 }, async (request) => {
    const userId = await member(request, 'speak', 60, 86_400_000);
    const { audio, course } = z.object({ audio: z.string().min(100).max(650_000).regex(/^[A-Za-z0-9+/=]+$/), course: z.enum(LINGO_COURSES) }).strict().parse(request.body);
    return { text: await transcribe(Buffer.from(audio, 'base64'), course) };
  });

  app.post('/v1/lingo/ai', { bodyLimit: 40_000 }, async (request) => {
    const body = lingoAiSchema.parse((await requireUser(request), request.body));
    const userId = await member(request, `ai-${body.task}`, AI_LIMITS[body.task], DAY);
    const messages = body.task === 'chat' ? [{ role: 'user' as const, content: 'Start the scene.' }, ...body.messages.map((message) => ({ role: message.role === 'pico' ? 'assistant' as const : 'user' as const, content: message.text }))]
      : [{ role: 'user' as const, content: body.task === 'story' ? `Write a new one. Variation ${Math.floor(Math.random() * 1_000_000)}.` : JSON.stringify({ task: body.prompt, expected: body.expected, learnerAnswer: body.answer }) }];
    try {
      return { result: await askPico(body.task, lingoInstructions(body.task, body.course, body.level, body.task === 'chat' ? body.scene : undefined), messages, userId) };
    } catch (error) {
      request.log.warn({ error }, 'Pico no respondió');
      throw refuse(503, 'LINGO_AI_UNAVAILABLE', 'Pico no puede responder ahora. Inténtalo en un momento.');
    }
  });

  app.delete('/v1/lingo', async (request) => {
    const userId = await member(request, 'erase', 5);
    const db = requireSupabase();
    check(await db.from('lingo_events').delete().eq('user_id', userId));
    check(await db.from('lingo_profiles').delete().eq('user_id', userId));
    return { erased: true };
  });
}
