import { createHash, randomBytes } from 'node:crypto';
import { leagueOf, progressOf, weekOf, type LearnEvent, type Library } from '@vitamate/domain';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requirePremium } from '../repositories/billingRepository.js';
import { requireAdmin, requireUser } from '../services/auth.js';
import { forgetContent, learnLibrary, publishedRows } from '../services/learnContent.js';
import { askTutor, practiceFor, reviewSource } from '../services/learnTutor.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { requireSupabase } from '../services/supabase.js';

const refuse = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, code, exposeMessage: true });
async function member(request: FastifyRequest, bucket: string, limit: number, windowMs = 60_000): Promise<string> {
  const { userId } = await requireUser(request);
  if (!await allowPersistentRequest(`learn-${bucket}:${userId}`, limit, windowMs)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
  return userId;
}
function check<T>(result: { data: T; error: { code?: string; message: string } | null }): T {
  if (result.error) throw refuse(503, 'LEARN_UNAVAILABLE', 'Tu avance se conserva en este dispositivo. La copia en tu cuenta no está disponible ahora.');
  return result.data;
}

const id = z.string().regex(/^[a-z0-9-]{2,48}$/);
const answer = z.union([z.number(), z.boolean(), z.string().max(500), z.array(z.number().int()).max(20)]);
const DAY = 86_400_000;
export const eventSchema = z.object({
  id: z.string().uuid(), type: z.enum(['lesson', 'review', 'practice', 'exam']), scope: z.enum(['unit', 'course', 'diagnostic']).optional(),
  ref: z.string().max(48), at: z.string().datetime(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), seconds: z.number().int().min(0).max(3_600),
  answers: z.array(z.object({ x: id, r: answer }).strict()).min(1).max(40),
}).strict().refine((event) => {
  const at = Date.parse(event.at);
  // La fecha local no puede alejarse de la hora real, ni venir del futuro o de hace más de un mes.
  return at <= Date.now() + 5 * 60_000 && at >= Date.now() - 45 * DAY && Math.abs(Date.parse(`${event.day}T12:00:00Z`) - at) <= 1.5 * DAY && (event.type !== 'exam' || Boolean(event.scope));
}, 'fecha');
export const profileSchema = z.object({
  interests: z.array(z.enum(['nutrition', 'training', 'body', 'sleep', 'mind', 'health', 'women'])).max(7), knowledge: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  goal: z.object({ kind: z.enum(['minutes', 'lessons', 'concepts', 'off']), value: z.number().int().min(0).max(60) }).strict(), format: z.enum(['exercises', 'reading', 'visual', 'mixed']),
  reminder: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/), ranked: z.boolean(), sound: z.boolean(), calm: z.boolean(), activeCourse: z.string().max(40), onboarded: z.boolean(), updatedAt: z.string().max(40),
}).strict();

async function eventsOf(userId: string): Promise<LearnEvent[]> {
  const rows = check(await requireSupabase().from('learn_events').select('payload').eq('user_id', userId).order('seq').limit(5_000));
  return (rows as Array<{ payload: LearnEvent }>).map((row) => row.payload);
}
/** El servidor vuelve a calificar todo: el XP de la liga nunca llega calculado desde el teléfono. */
async function summarize(userId: string, lib: Library, today: string) {
  const state = progressOf(lib, await eventsOf(userId));
  const league = leagueOf(state.weeks, today);
  check(await requireSupabase().from('learn_profiles').upsert({ user_id: userId, week: weekOf(today), week_xp: league.xp, total_xp: state.xp, tier: league.tier, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }));
  return state;
}

export async function learnRoutes(app: FastifyInstance) {
  app.get('/v1/learn', async (request) => {
    const userId = await member(request, 'read', 60);
    const { since } = z.object({ since: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    const db = requireSupabase();
    const rows = check(await db.from('learn_events').select('seq, payload').eq('user_id', userId).gt('seq', since).order('seq').limit(500)) as Array<{ seq: number; payload: LearnEvent }>;
    const profile = check(await db.from('learn_profiles').select('data').eq('user_id', userId).maybeSingle()) as { data: Record<string, unknown> } | null;
    return { events: rows.map((row) => row.payload), cursor: rows.length ? Number(rows[rows.length - 1].seq) : since, more: rows.length === 500, profile: profile?.data?.updatedAt ? profile.data : null };
  });

  app.post('/v1/learn/events', { bodyLimit: 600_000 }, async (request) => {
    const userId = await member(request, 'write', 60);
    const { events } = z.object({ events: z.array(z.unknown()).min(1).max(50) }).strict().parse(request.body);
    const good: LearnEvent[] = [];
    const rejected: string[] = [];
    for (const raw of events) {
      const parsed = eventSchema.safeParse(raw);
      if (parsed.success) good.push(parsed.data as LearnEvent);
      else rejected.push(String((raw as { id?: unknown } | null)?.id ?? ''));
    }
    if (good.length) {
      const db = requireSupabase();
      const since = new Date(Date.now() - DAY).toISOString();
      const recent = await db.from('learn_events').select('id', { count: 'exact', head: true }).eq('user_id', userId).gt('created_at', since);
      check(recent);
      if ((recent.count ?? 0) + good.length > 200) throw refuse(429, 'LEARN_DAILY_LIMIT', 'Llegaste al límite de actividades de hoy. Se enviarán mañana.');
      check(await db.from('learn_events').upsert(good.map((event) => ({ user_id: userId, id: event.id, day: event.day, payload: event })), { onConflict: 'user_id,id', ignoreDuplicates: true }));
      await summarize(userId, await learnLibrary(), good[good.length - 1].day);
    }
    return { accepted: good.map((event) => event.id), rejected };
  });

  app.put('/v1/learn/profile', async (request) => {
    const userId = await member(request, 'profile', 40);
    const data = profileSchema.parse(request.body);
    check(await requireSupabase().from('learn_profiles').upsert({ user_id: userId, data, ranked: data.ranked, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }));
    return { saved: true };
  });

  app.get('/v1/learn/content', async (request) => {
    await member(request, 'content', 30);
    return { courses: await publishedRows() };
  });

  app.get('/v1/learn/board', async (request) => {
    const userId = await member(request, 'board', 40);
    const { day } = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(request.query);
    await summarize(userId, await learnLibrary(), day);
    return { rows: check(await requireSupabase().rpc('learn_board', { p_user: userId, p_week: weekOf(day) })) ?? [] };
  });

  app.post('/v1/learn/certificates', async (request) => {
    const userId = await member(request, 'certificate', 20);
    const { course } = z.object({ course: id }).strict().parse(request.body);
    const db = requireSupabase();
    const saved = check(await db.from('learn_certificates').select('code, day, score, version').eq('user_id', userId).eq('course', course).maybeSingle());
    if (saved) return saved;
    const lib = await learnLibrary();
    const state = progressOf(lib, await eventsOf(userId));
    const day = state.courses.get(course);
    const found = lib.courses.find((item) => item.id === course);
    if (!day || !found) throw refuse(409, 'COURSE_UNFINISHED', 'Primero termina todas las lecciones y aprueba la evaluación final.');
    const code = `VL-${createHash('sha256').update(`${userId}:${course}:${randomBytes(8).toString('hex')}`).digest('hex').slice(0, 12).toUpperCase()}`;
    check(await db.from('learn_certificates').upsert({ user_id: userId, course, code, day, score: state.exams.get(`course:${course}`)?.best ?? 0, version: found.version }, { onConflict: 'user_id,course', ignoreDuplicates: true }));
    return check(await db.from('learn_certificates').select('code, day, score, version').eq('user_id', userId).eq('course', course).single());
  });

  app.delete('/v1/learn', async (request) => {
    const userId = await member(request, 'erase', 5);
    const db = requireSupabase();
    for (const table of ['learn_events', 'learn_certificates', 'learn_profiles']) check(await db.from(table).delete().eq('user_id', userId));
    return { erased: true };
  });

  const lessonRef = z.object({ lesson: id });
  /** El tutor y la práctica con IA siguen la misma regla de acceso que VITACOACH. */
  async function tutorContext(request: FastifyRequest, lessonId: string, limit: number) {
    const userId = await member(request, 'tutor', limit, 24 * 60 * 60_000);
    await requirePremium(userId);
    const found = (await learnLibrary()).lessons.get(lessonId);
    if (!found) throw refuse(404, 'LESSON_NOT_FOUND', 'Esa lección ya no está disponible.');
    return { userId, ...found };
  }
  app.post('/v1/learn/tutor', async (request) => {
    await requireUser(request);
    const { lesson, mode, question } = lessonRef.extend({ mode: z.enum(['ask', 'simpler', 'example', 'analogy', 'quiz', 'summary']), question: z.string().trim().max(500).default('') }).strict().parse(request.body);
    const context = await tutorContext(request, lesson, 40);
    const reply = await askTutor(context.userId, context.course, context.lesson, mode, question);
    if (!reply) throw refuse(502, 'TUTOR_EMPTY', 'El tutor no pudo responder. Inténtalo de nuevo.');
    return { reply };
  });
  app.post('/v1/learn/practice', async (request) => {
    await requireUser(request);
    const { lesson } = lessonRef.strict().parse(request.body);
    const context = await tutorContext(request, lesson, 40);
    return { exercises: await practiceFor(context.userId, context.course, context.lesson) };
  });

  app.put('/v1/learn/admin/courses', { bodyLimit: 600_000 }, async (request) => {
    requireAdmin(request);
    const { source, status, reviewer } = z.object({ source: z.string().max(200_000), status: z.enum(['draft', 'review', 'specialist_review', 'published', 'beta', 'unpublished']), reviewer: z.string().max(120).default('') }).strict().parse(request.body);
    const { course, errors } = reviewSource(source, status, reviewer);
    // Los borradores pueden estar incompletos; lo que se publica, no.
    if (errors.length && (status === 'published' || status === 'beta')) throw refuse(422, 'CONTENT_INCOMPLETE', errors.slice(0, 12).join(' '));
    if (!/^[a-z0-9-]{3,40}$/.test(course.id)) throw refuse(422, 'CONTENT_INCOMPLETE', 'Identificador de curso inválido.');
    check(await requireSupabase().from('learn_content').upsert({ course: course.id, version: course.version, status, source, reviewer, updated_at: new Date().toISOString() }, { onConflict: 'course,version' }));
    forgetContent();
    return { course: course.id, version: course.version, status, pending: errors };
  });
}
