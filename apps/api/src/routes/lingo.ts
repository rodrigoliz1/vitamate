import { courseLangs, drawExam, EXAM_RULES, EXAM_SKILLS, gradeExam, LINGO2, lingo2Unit, lingoCatchUp, LINGO_COURSES, LINGO_LEDGER, LINGO_MARK, LINGO_NODES, lingoOrder, lingoUnits, lingoView, lingoWeek, nextExam, type ExamAnswers, type ExamKey, type ExamPaper, type ExamResult, type LingoCourseId, type LingoEvent, type LingoPlace, type LingoPoint } from '@vitamate/domain/lingo';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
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
  id: z.string().uuid().toLowerCase(), at: z.string().datetime({ precision: 3 }), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), course: z.enum(LINGO_COURSES),
  kind: z.enum(['lesson', 'practice', 'jump', 'buy', 'miss', 'legend']), charged: z.boolean().optional(), combo: z.number().int().min(0).max(60).optional(), through: z.boolean().optional(), unit: z.string().max(20).optional(), node: z.number().int().min(0).max(LINGO2.lessons - 1).optional(), edition: z.literal(2).optional(), marks: z.array(z.string().regex(LINGO_MARK)).max(60).optional(),
  done: z.boolean(), correct: z.number().int().min(0).max(60), mistakes: z.number().int().min(0).max(40),
  strong: z.array(itemId).max(30), weak: z.array(itemId).max(30), seconds: z.number().int().min(0).max(3_600), item: z.enum(['hearts', 'freeze', 'boost']).optional(),
}).strict().refine((event) => {
  const at = Date.parse(event.at);
  // La fecha local no puede alejarse de la hora real, ni venir del futuro o de hace más de un año: lo estudiado sin conexión también cuenta.
  if (at > Date.now() + 5 * 60_000 || at < Date.now() - 400 * DAY || Math.abs(Date.parse(`${event.day}T12:00:00Z`) - at) > 1.5 * DAY) return false;
  if (event.kind === 'buy') return Boolean(event.item) && !event.done;
  if (event.edition === 2) {
    // Los identificadores de una edición nunca entran en la otra, ni los de un idioma en otro.
    if (event.strong.length || event.weak.length || event.kind === 'legend' || (event.marks ?? []).some((mark) => mark.slice(0, 2) !== courseLangs(event.course).to)) return false;
    const unit = lingo2Unit(event.course, event.unit);
    return event.kind === 'practice' ? event.unit === undefined || unit !== null : unit !== null && (event.kind === 'miss' ? !event.done && event.mistakes === 1 : event.kind === 'jump' || event.node !== undefined);
  }
  if (event.marks) return false;
  if (event.kind === 'practice') return true;
  if (event.kind === 'miss') return !event.done && event.mistakes === 1;
  if (event.node !== undefined && event.node >= LINGO_NODES.length) return false;
  return lingoUnits(event.course).some((unit) => unit.id === event.unit) && (event.kind === 'jump' || event.kind === 'legend' || event.node !== undefined);
}, 'suceso');
export const lingoProfileSchema = z.object({
  course: z.enum(LINGO_COURSES), goal: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(50)]), reason: z.string().max(40),
  reminder: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/), ranked: z.boolean(), sound: z.boolean(), speak: z.boolean(), onboarded: z.boolean(), updatedAt: z.string().max(40), placed: z.array(z.enum(LINGO_COURSES)).max(110).optional(),
}).strict();

/** Pone al día el resumen con lo nuevo, sin releer el historial, y lo copia a la liga. */
async function summarize(userId: string, today: string, oldest: LingoPlace | null = null) {
  const db = requireSupabase();
  const saved = check(await db.from('lingo_summaries').select('points').eq('user_id', userId).maybeSingle()) as { points: LingoPoint[] } | null;
  const before = (saved?.points ?? []).filter((point) => point.v === LINGO_LEDGER);
  const { core, points } = await lingoCatchUp(before, oldest, {
    total: async () => { const found = await db.from('lingo_events').select('id', { count: 'exact', head: true }).eq('user_id', userId); check(found); return found.count ?? 0; },
    read: async (after, limit) => (check(await db.rpc('lingo_log', { p_user: userId, p_at: after?.at ?? null, p_id: after?.id ?? null, p_limit: limit })) ?? []) as LingoEvent[],
  }, 1_000, 1);
  const now = new Date().toISOString(), last = before[before.length - 1], head = points[points.length - 1];
  if (oldest || last?.n !== head?.n || last?.id !== head?.id) check(await db.from('lingo_summaries').upsert({ user_id: userId, points, updated_at: now }, { onConflict: 'user_id' }));
  // Algo de hace semanas que llega tarde no regresa la liga a esa semana.
  const day = core.last > today ? core.last : today, state = lingoView(core, day);
  check(await db.from('lingo_profiles').upsert({ user_id: userId, week: lingoWeek(day), week_xp: state.league.xp, total_xp: state.xp, tier: state.league.tier, updated_at: now }, { onConflict: 'user_id' }));
}
const course = z.enum(LINGO_COURSES), examId = z.string().regex(/^[a-z]{2}2\.e\d{3}$/);
type Edition = { course: LingoCourseId; packs: unknown[] };
/** Los cursos cuya edición 2 puede ver esta persona. */
async function editions(userId: string): Promise<Edition[]> {
  const rows = check(await requireSupabase().from('lingo_editions').select('course, open, testers, packs')) as Array<Edition & { open: boolean; testers: string[] }>;
  return rows.filter((row) => row.open || row.testers.includes(userId)).map(({ course: id, packs }) => ({ course: id, packs }));
}
interface Attempt { id: string; course: LingoCourseId; exam: string; version: number; items: string[]; skip: Array<typeof EXAM_SKILLS[number]>; started_at: string; submitted_at: string | null; passed: boolean | null; result: ExamResult | null }
const ATTEMPT = 'id, course, exam, version, items, skip, started_at, submitted_at, passed, result';
/** Lo que se manda al teléfono: sólo las preguntas de este intento, sin respuestas ni banco. */
const sheet = (paper: ExamPaper, items: string[]): ExamPaper => { const { each: _, ...rest } = paper; return { ...rest, items: items.flatMap((id) => paper.items.find((item) => item.id === id) ?? []) }; };

export async function lingoRoutes(app: FastifyInstance) {
  app.get('/v1/lingo', async (request) => {
    const userId = await member(request, 'read', 60);
    const { since, edition } = z.object({ since: z.coerce.number().int().min(0).default(0), edition: z.coerce.number().int().optional() }).parse(request.query);
    const db = requireSupabase();
    const rows = check(await db.from('lingo_events').select('seq, payload').eq('user_id', userId).gt('seq', since).order('seq').limit(500)) as Array<{ seq: number; payload: LingoEvent }>;
    const profile = check(await db.from('lingo_profiles').select('data').eq('user_id', userId).maybeSingle()) as { data: Record<string, unknown> } | null;
    // Una app anterior no entiende la edición 2: no se le manda, pero el cursor sí pasa por encima para no atorarse.
    return { events: rows.map((row) => row.payload).filter((event) => edition === 2 || event.edition === undefined), cursor: rows.length ? Number(rows[rows.length - 1].seq) : since, more: rows.length === 500, profile: profile?.data?.updatedAt ? profile.data : null };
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
      await summarize(userId, good[good.length - 1].day, good.reduce<LingoPlace>((first, event) => lingoOrder(event, first) < 0 ? event : first, good[0]));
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

  app.delete('/v1/lingo', async (request) => {
    const userId = await member(request, 'erase', 5);
    check(await requireSupabase().rpc('lingo_erase', { p_user: userId }));
    return { erased: true };
  });

  // ---------- Edición 2. Mientras ningún curso esté abierto, estas rutas no enseñan nada. ----------
  app.get('/v1/lingo/editions', async (request) => ({ editions: await editions(await member(request, 'editions', 30)) }));

  app.post('/v1/lingo/reports', async (request) => {
    const userId = await member(request, 'report', 30, DAY);
    const report = z.object({ course, item: z.string().regex(/^([a-z]{2,20}:[ws]\d{1,2}|[a-z]{2}2\.[wsqk]\d{5})$/), answer: z.string().trim().min(1).max(300) }).strict().parse(request.body);
    check(await requireSupabase().from('lingo_reports').upsert({ user_id: userId, ...report }, { onConflict: 'user_id,course,item,answer', ignoreDuplicates: true }));
    return { received: true };
  });

  app.post('/v1/lingo/exams', async (request) => {
    const userId = await member(request, 'exam', 10);
    const { course: id, exam, skip } = z.object({ course, exam: examId, skip: z.array(z.enum(EXAM_SKILLS as unknown as ['read', 'listen', 'speak', 'write'])).max(3).default([]) }).strict().parse(request.body);
    const closed = refuse(404, 'LINGO_EXAM_CLOSED', 'Este examen todavía no está disponible.');
    if (exam.slice(0, 2) !== courseLangs(id).to || !(await editions(userId)).some((edition) => edition.course === id)) throw closed;
    const db = requireSupabase();
    const papers = check(await db.from('lingo_exam_papers').select('version, paper').eq('exam', exam)) as Array<{ version: number; paper: ExamPaper }>;
    const tries = check(await db.from('lingo_exams').select(ATTEMPT).eq('user_id', userId).eq('course', id).eq('exam', exam).order('started_at', { ascending: false })) as Attempt[];
    const paperOf = (version: number) => papers.find((one) => one.version === version)?.paper;
    // Cerrar la app a la mitad no cambia de examen.
    const open = tries.find((one) => !one.submitted_at && Date.parse(one.started_at) > Date.now() - EXAM_RULES.minutes * 60_000), resumed = open && paperOf(open.version);
    if (open && resumed) return { id: open.id, startedAt: open.started_at, skip: open.skip, paper: sheet(resumed, open.items) };
    const next = nextExam(papers.map(({ version }) => version), tries.map((one) => ({ version: one.version, started: new Date(one.started_at).toISOString(), submitted: one.submitted_at && new Date(one.submitted_at).toISOString(), passed: one.passed })));
    if (!next) throw closed;
    if ('wait' in next) throw refuse(409, 'LINGO_EXAM_WAIT', 'Repasa lo que falló: podrás repetir este examen tres días después del anterior.');
    const paper = paperOf(next.version)!;
    const items = paper.each ? drawExam(paper.items, paper.each, new Set(tries.flatMap((one) => one.items)), Math.floor(Math.random() * 2 ** 31)).map((item) => item.id) : paper.items.map((item) => item.id);
    const made = check(await db.from('lingo_exams').insert({ user_id: userId, course: id, exam, version: next.version, items, skip }).select('id, started_at').single()) as { id: string; started_at: string };
    return { id: made.id, startedAt: made.started_at, skip, paper: sheet(paper, items) };
  });

  app.post('/v1/lingo/exams/:id', { bodyLimit: 80_000 }, async (request) => {
    const userId = await member(request, 'exam-send', 10);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { answers, day } = z.object({ answers: z.record(z.string().max(20), z.union([z.string().max(6_000), z.number().int()])), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict().parse(request.body);
    const now = new Date();
    if (Math.abs(Date.parse(`${day}T12:00:00Z`) - now.getTime()) > 1.5 * DAY) throw refuse(400, 'LINGO_EXAM_DAY', 'La fecha de tu teléfono no es correcta.');
    const db = requireSupabase();
    const attempt = check(await db.from('lingo_exams').select(ATTEMPT).eq('id', id).eq('user_id', userId).maybeSingle()) as Attempt | null;
    if (!attempt) throw refuse(404, 'LINGO_EXAM_MISSING', 'No encontramos ese examen.');
    // Repetir el envío (por ejemplo, si se cortó la conexión) da el mismo resultado y termina lo que faltara.
    const finish = async ({ result, submitted_at: sent }: Pick<Attempt, 'result' | 'submitted_at'>) => {
      if (!result?.passed || !sent) return { result };
      const at = new Date(sent).toISOString();
      // El suceso lo escribe el servidor: el teléfono no puede inventarse un examen aprobado.
      const event: LingoEvent = { id, at, day, course: attempt.course, kind: 'exam', edition: 2, exam: attempt.exam, done: true, correct: 0, mistakes: 1, strong: [], weak: [], seconds: 0 };
      check(await db.from('lingo_events').upsert({ user_id: userId, id, day, payload: event }, { onConflict: 'user_id,id', ignoreDuplicates: true }));
      if (paper.level === 'C2' && paper.kind === 'level') check(await db.from('lingo_diplomas').upsert({ user_id: userId, course: attempt.course, attempt: id, skills: result.skills }, { onConflict: 'user_id,course', ignoreDuplicates: true }));
      await summarize(userId, day, event);
      return { result };
    };
    if (!attempt.submitted_at && Date.parse(attempt.started_at) < now.getTime() - (EXAM_RULES.minutes + 30) * 60_000) throw refuse(409, 'LINGO_EXAM_LATE', 'El tiempo de este examen terminó. Puedes empezar otro.');
    const found = check(await db.from('lingo_exam_papers').select('paper, key').eq('exam', attempt.exam).eq('version', attempt.version).maybeSingle()) as { paper: ExamPaper; key: ExamKey } | null;
    if (!found) throw refuse(503, 'LINGO_UNAVAILABLE', 'No pudimos calificar ahora. Inténtalo de nuevo en un momento.');
    const paper = sheet(found.paper, attempt.items);
    if (attempt.submitted_at) return finish(attempt);
    const given: ExamAnswers = Object.fromEntries(Object.entries(answers).filter(([key]) => attempt.items.includes(key)));
    const result = gradeExam(paper, found.key, given, attempt.skip);
    const taken = check(await db.from('lingo_exams').update({ submitted_at: now.toISOString(), answers: given, result, passed: result.passed }).eq('id', id).eq('user_id', userId).is('submitted_at', null).select(ATTEMPT)) as Attempt[];
    if (!taken.length) throw refuse(409, 'LINGO_EXAM_SENT', 'Este examen ya se había entregado.');
    return finish(taken[0]);
  });
}
