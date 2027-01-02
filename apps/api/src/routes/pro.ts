import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cleanDiet, cleanTraining, type BackupBase, type BackupTemplate, type CaseFile, type CasePlanFile, type CaseRow, type ProCard } from '@vitamate/domain/pro';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../config.js';
import { requireUser } from '../services/auth.js';
import { LOGO_SVG } from '../services/brand.js';
import { escapeHtml } from '../services/html.js';
import { withoutIdentity, writeDraft } from '../services/proDraft.js';
import { pushPro, remindPro } from '../services/proNotices.js';
import { checkBackup, derivedId, seal, signBackup, unseal } from '../services/proVault.js';
import { dropFiles } from '../services/proFiles.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { requireSupabase } from '../services/supabase.js';

const refuse = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, code, exposeMessage: true });
const ERRORS: Record<string, [number, string]> = {
  PRO_ONLY: [403, 'Necesitas una cuenta profesional.'], PRO_UNVERIFIED: [403, 'Tu cuenta profesional todavía no está verificada.'], PRO_SUSPENDED: [403, 'Tu cuenta profesional está suspendida.'], PRO_MFA: [403, 'Confirma tu identidad con el segundo paso para continuar.'],
  PRO_LINK: [404, 'No encontramos esa relación.'], PRO_KIND: [403, 'Esa área no está autorizada.'], PRO_SCOPE: [403, 'La persona no comparte esa información.'], PRO_LICENSE: [403, 'El historial de salud necesita una cédula verificada.'], PRO_ORG: [403, 'No tienes permiso en esa organización.'], PRO_STAFF: [403, 'No tienes permiso para revisar cuentas.'], PRO_SELF: [400, 'No puedes hacerlo con tu propia cuenta.'],
  PRO_ADULT: [403, 'Completa tu fecha de nacimiento en VITAMATE. Las cuentas profesionales son para mayores de 18 años.'], PRO_MINOR: [403, 'Por ahora sólo mayores de 18 años pueden vincularse con un profesional.'], PRO_LOCKED: [409, 'Tu nombre y especialidad no se pueden cambiar mientras se revisan o después de verificarse. Escríbenos para corregirlos.'], PRO_INCOMPLETE: [400, 'Completa tu nombre, tu especialidad y acepta los términos profesionales.'], PRO_DOCUMENTS: [400, 'Falta un documento para cada especialidad. Nutrición necesita además el número de cédula.'],
  PRO_INVITE: [404, 'Esta invitación ya no está disponible. Pide una nueva.'], PRO_CONSENT: [400, 'Hace falta que aceptes vincularte.'], PRO_LINKED: [409, 'Ya tienes una solicitud o relación con este profesional.'], PRO_FULL: [409, 'Llegaste al límite de pacientes de tu plan.'], PRO_TEMPLATES: [409, 'Llegaste al límite de plantillas de tu plan.'], PRO_PLAN_LIMIT: [409, 'Tu plan no incluye más miembros.'], PRO_LIMIT: [409, 'Llegaste al límite de elementos abiertos.'], PRO_SLOW: [429, 'Espera un momento e inténtalo de nuevo.'],
  PRO_PLAN: [409, 'Ese plan ya no está disponible o le falta la fecha de inicio.'], PRO_STALE: [409, 'Este plan se editó en otro lugar. Vuelve a abrirlo para no perder cambios.'], PRO_DATES: [400, 'Revisa las fechas.'], PRO_RECORD: [409, 'No se puede corregir ese registro.'], PRO_HISTORY: [409, 'El historial no se modifica.'], PRO_FORM: [404, 'Ese seguimiento ya no está activo.'], PRO_BUSY: [409, 'Ese horario ya está ocupado.'], PRO_CLOSED: [409, 'Esa cita ya se cerró.'], PRO_OWNER: [409, 'Quien creó la organización no puede salir de ella.'], PRO_INVALID: [400, 'Revisa la información.'], PRO_NOT_FOUND: [404, 'No encontramos esa cuenta.'],
  PRO_CONFIRM: [400, 'Escribe BORRAR para confirmar.'], PRO_BACKUP: [400, 'Este respaldo no salió de VITAMATE o alguien lo cambió.'],
  PRO_SECONDARY_OFF: [403, 'Este uso de datos está deshabilitado.'],
};
const extras = (who: { secure: boolean }) => ({ secure: who.secure, drafts: config.PRO_DRAFTS_ENABLED === 'true' });
async function db<T>(name: string, user: string, input: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await requireSupabase().rpc(name, { p_user: user, p: input });
  if (!error) return data as T;
  const known = ERRORS[error.message];
  if (known) throw refuse(known[0], error.message, known[1]);
  // Choque con una regla de la base (valor fuera de lista, fechas al revés, identificador repetido de otra persona).
  if (/^(22|23)/.test(error.code ?? '')) throw refuse(400, 'PRO_INVALID', 'Revisa la información.');
  // Nunca el contenido en el diario del servidor: sólo que falló y dónde.
  console.warn('pro database error', name, error.code);
  throw refuse(500, 'PRO_FAILED', 'No se pudo completar. Inténtalo de nuevo.');
}
/** `requireUser` ya comprobó la firma; aquí sólo se lee si pasó por el segundo paso. */
function secure(token: string): boolean {
  if (config.PRO_MFA_REQUIRED === 'false') return true;
  try { return (JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { aal?: string }).aal === 'aal2'; } catch { return false; }
}

const uuid = z.string().uuid(), kind = z.enum(['nutrition', 'training']), kinds = z.array(kind).min(1).max(2), day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/), line = (most: number) => z.string().trim().max(most), words = z.array(line(80).min(1)).max(20);
const scopes = z.array(z.enum(['basics', 'diet', 'meals', 'workouts', 'body', 'sleep', 'health', 'device', 'team'])).max(9);
const path = z.string().regex(/^(credential|photo|link|archive)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/), filed = z.object({ path, name: line(120), type: line(60) }).strict();
const timezone = z.string().max(60).refine((value) => { try { new Intl.DateTimeFormat('es', { timeZone: value }); return true; } catch { return false; } });
const hours = z.object({ days: z.array(z.number().int().min(0).max(6)).max(7), from: z.string().regex(/^\d{2}:\d{2}$/), to: z.string().regex(/^\d{2}:\d{2}$/), minutes: z.number().int().min(10).max(240), timezone }).strict();
const card = z.object({ name: line(100).min(2), photo: path.optional(), nationality: line(60).optional(), country: line(60).optional(), city: line(80).optional(), bio: line(1200).optional(), education: line(400).optional(), experienceYears: z.number().int().min(0).max(70).optional(), modality: z.array(z.enum(['in_person', 'remote'])).max(2).optional(), specialties: words.optional(), services: words.optional(), population: words.optional(), languages: words.optional(), place: line(120).optional(), phone: line(30).optional(), email: line(120).optional(), hours: hours.optional(), autoReply: line(400).optional() }).strict();
const question = z.object({ id: line(40).min(1), label: line(200).min(1), type: z.enum(['scale', 'choice', 'text', 'yesno', 'number']), options: z.array(line(80).min(1)).max(10).optional() }).strict();
const key = z.union([z.object({ token: z.string().regex(/^[\w-]{20,60}$/) }), z.object({ code: z.string().regex(/^[a-z0-9]{8}$/i) }), z.object({ pro: uuid })]);
const RECORDS = {
  measurement: z.object({ metric: line(60).min(1), value: z.number().finite().min(-10000).max(100000), unit: line(20), method: line(120), origin: z.enum(['measured', 'estimated', 'imported', 'manual']), note: line(600).optional() }).strict(),
  note: z.object({ title: line(120).optional(), text: line(8000).min(1) }).strict(), goal: z.object({ title: line(120).optional(), text: line(2000).min(1) }).strict(), summary: z.object({ title: line(120).optional(), text: line(8000).min(1) }).strict(),
  history: z.object({ fields: z.array(z.object({ label: line(120).min(1), value: line(3000) }).strict()).min(1).max(40) }).strict(), assessment: z.object({ title: line(120).min(1), fields: z.array(z.object({ label: line(120).min(1), value: line(1000) }).strict()).max(40), text: line(4000).optional() }).strict(),
  document: z.object({ title: line(120).min(1), file: filed }).strict(),
} as const;
type Row = Record<string, unknown> & { id: string; payload?: string | null };
type Told = { tell?: string[] };
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** La invitación viaja después de «#»: el navegador no la manda al servidor ni queda en sus registros. */
const inviteUrl = (token: string) => `${config.PUBLIC_API_URL}/profesional#${token}`;
const inviteKey = (input: z.infer<typeof key>) => 'token' in input ? { hash: hash(input.token) } : input;
const planValue = (area: string, value: unknown) => { const clean = area === 'nutrition' ? cleanDiet(value) : cleanTraining(value); if (!clean) throw refuse(400, 'PRO_INVALID', 'Revisa el plan.'); return clean; };
const TYPES: Record<string, [extension: string, magic: RegExp]> = { 'image/jpeg': ['jpg', /^ffd8ff/], 'image/png': ['png', /^89504e470d0a1a0a/], 'image/webp': ['webp', /^52494646.{8}57454250/], 'application/pdf': ['pdf', /^255044462d/] };

export async function proRoutes(app: FastifyInstance) {
  app.addHook('onSend', async (request, reply) => { if (request.url.startsWith('/v1/pro')) reply.header('cache-control', 'no-store'); });

  interface Who { user: string; secure: boolean }
  /** Cada ruta declara de qué lado es y cuánto se puede repetir. `pro` exige el segundo paso; los permisos finos los decide la base. */
  const route = <S extends z.ZodType>(name: string, options: { schema: S; pro?: boolean; limit?: number; bodyLimit?: number }, run: (input: z.infer<S>, who: Who, request: FastifyRequest) => Promise<unknown>) =>
    app.post(`/v1/pro/${name}`, { bodyLimit: options.bodyLimit ?? 64_000 }, async (request) => {
      const { userId, token } = await requireUser(request), who = { user: userId, secure: secure(token) };
      if (!await allowPersistentRequest(`pro-${name}:${userId}`, options.limit ?? 90, 60_000)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
      if (options.pro && !who.secure) throw refuse(403, 'PRO_MFA', ERRORS.PRO_MFA![1]);
      const result = await run(options.schema.parse(request.body ?? {}) as z.infer<S>, who, request) as Told | undefined;
      // Se espera: en un servidor sin estado, lo que queda después de contestar puede no ejecutarse.
      if (result?.tell?.length) { await pushPro(result.tell); }
      const { tell: _told, ...rest } = result ?? {};
      return rest;
    });
  const none = z.object({}).strip(), only = z.object({ id: uuid }).strict();

  // ── Alta y verificación ──
  route('me', { schema: none }, async (_input, who) => ({ ...await db<object>('pro_me', who.user), ...extras(who) }));
  route('profile', { schema: z.object({ kinds: z.array(kind).max(2), card, listed: z.boolean().optional(), openCode: z.boolean().optional(), terms: z.number().int().min(1).optional() }).strict(), limit: 30 }, async (input, who) => {
    if (input.card.photo && !input.card.photo.startsWith(`photo/${who.user}/`)) throw refuse(400, 'PRO_INVALID', 'Revisa la foto.');
    return { ...await db<object>('pro_save_profile', who.user, input), ...extras(who) };
  });
  route('credential', { schema: z.object({ id: uuid, remove: z.boolean().optional(), kind: z.enum(['license', 'degree', 'certificate']).optional(), area: kind.optional(), title: line(160).optional(), institution: line(160).optional(), number: line(40).nullish(), year: z.number().int().min(1940).max(2100).nullish(), file: path.nullish() }).strict(), limit: 30 }, async (input, who) => {
    if (input.file && !input.file.startsWith(`credential/${who.user}/`)) throw refuse(400, 'PRO_INVALID', 'Revisa el documento.');
    return { ...await db<object>('pro_credential', who.user, input), ...extras(who) };
  });
  route('submit', { schema: none, limit: 5 }, async (_input, who) => ({ ...await db<object>('pro_submit', who.user), secure: who.secure }));
  route('staff/queue', { schema: z.object({ list: z.enum(['open', 'done']) }).strict(), pro: true }, async (input, who) => db('pro_staff_queue', who.user, input));
  route('staff/decide', { schema: z.object({ id: uuid, state: z.enum(['review', 'verified', 'rejected', 'suspended']), valid: z.array(uuid).max(20).optional(), reason: line(600).optional() }).strict(), pro: true }, async (input, who) => db('pro_staff_decide', who.user, input));

  // ── Invitación y relación ──
  route('invite', { schema: z.object({ kinds, scopes, name: line(80).optional(), note: line(300).optional(), days: z.number().int().min(1).max(30).optional(), org: uuid.nullish() }).strict(), pro: true, limit: 20 }, async (input, who) => {
    const id = randomUUID(), token = randomBytes(24).toString('base64url');
    await db('pro_invite', who.user, { id, hash: hash(token), kinds: input.kinds, scopes: input.scopes, days: input.days, org: input.org, payload: seal(who.user, 'invite', id, { name: input.name ?? '', note: input.note ?? '', token }) });
    return { id, url: inviteUrl(token) };
  });
  route('invites', { schema: z.object({ revoke: uuid.optional() }).strict(), pro: true }, async (input, who) => {
    const { invites } = await db<{ invites: Array<Row & { state: string }> }>('pro_invites', who.user, input);
    return { invites: invites.map(({ payload, ...row }) => { const value = unseal<{ name: string; note: string; token: string }>(who.user, 'invite', row.id, payload); return { ...row, name: value?.name ?? '', note: value?.note ?? '', url: row.state === 'open' && value ? inviteUrl(value.token) : null }; }) };
  });
  route('look', { schema: key, limit: 15 }, async (input, who) => {
    if (!await allowPersistentRequest(`pro-look-day:${who.user}`, 80, 86_400_000)) throw refuse(429, 'RATE_LIMITED', 'Espera un momento e inténtalo de nuevo.');
    return db('pro_look', who.user, inviteKey(input));
  });
  route('accept', { schema: z.object({ token: z.string().max(60).optional(), code: z.string().max(12).optional(), pro: uuid.optional(), kinds, scopes, agree: z.literal(true), version: z.number().int().min(1).max(100) }).strict(), limit: 10 }, async (input, who) => {
    const { kinds: areas, scopes: shared, agree, version, ...rest } = input;
    return db('pro_accept', who.user, { ...inviteKey(key.parse(rest)), kinds: areas, scopes: shared, agree, version });
  });
  route('request', { schema: z.object({ id: uuid, accept: z.boolean() }).strict(), pro: true }, async (input, who) => db('pro_answer_request', who.user, input));
  route('share', { schema: z.object({ id: uuid, scopes, version: z.number().int().min(1).max(100) }).strict() }, async (input, who) => db('pro_share', who.user, input));
  route('unlink', { schema: only, limit: 20 }, async (input, who) => db('pro_unlink', who.user, input));

  // ── La persona ──
  const openPlan = ({ payload, ...row }: Row) => ({ ...row, value: unseal(String(row.link), 'plan', row.id, payload) });
  route('mine', { schema: none }, async (_input, who) => {
    // Recordatorios de citas: basta con que alguien abra la app; la base aparta cada cita una sola vez.
    if (await allowPersistentRequest('pro-remind', 1, 600_000)) await remindPro().catch(() => undefined);
    const mine = await db<{ links: unknown[]; plans: Row[]; forms: Row[]; appointments: Row[]; unseen: string[] }>('pro_mine', who.user);
    return {
      links: mine.links, unseen: mine.unseen, plans: mine.plans.map(openPlan),
      forms: mine.forms.map(({ payload, ...row }) => ({ ...row, questions: unseal<unknown[]>(String(row.link), 'form', row.id, payload) ?? [] })),
      appointments: mine.appointments.map(({ payload, link_id, ...row }) => ({ ...row, link: link_id, note: unseal<string>(String(link_id), 'appointment', row.id, payload) ?? '' })),
    };
  });
  route('follow', { schema: z.object({ id: uuid, follow: z.boolean() }).strict() }, async (input, who) => db('pro_follow', who.user, input));
  route('export', { schema: none, limit: 5 }, async (_input, who) => {
    const all = await db<{ consents: unknown[]; views: unknown[]; records: Row[]; plans: Row[]; answers: Row[] }>('pro_export', who.user);
    return { ...all, plans: all.plans.map(openPlan), records: all.records.map(({ payload, ...row }) => ({ ...row, value: unseal(String(row.link), 'record', row.id, payload) })), answers: all.answers.map(({ payload, ...row }) => ({ ...row, answers: unseal(String(row.link), 'answer', row.id, payload) })) };
  });

  // ── Pacientes y expediente ──
  route('patients', { schema: none, pro: true }, async (_input, who) => db('pro_patients', who.user));
  route('shared', { schema: z.object({ id: uuid, days: z.number().int().min(7).max(120).optional() }).strict(), pro: true }, async (input, who) => { const { patient: _patient, ...rest } = await db<Record<string, unknown>>('pro_shared', who.user, input); return rest; });
  route('record', { schema: z.object({ id: uuid, link: uuid, area: kind, kind: z.enum(Object.keys(RECORDS) as [keyof typeof RECORDS, ...Array<keyof typeof RECORDS>]), replaces: uuid.nullish(), shared: z.boolean().optional(), team: z.boolean().optional(), day, value: z.unknown() }).strict(), pro: true, bodyLimit: 200_000 }, async ({ value, ...input }, who) => {
    const clean = RECORDS[input.kind].parse(value);
    if ('file' in clean && !clean.file.path.startsWith(`link/${input.link}/`)) throw refuse(400, 'PRO_INVALID', 'Revisa el documento.');
    return db('pro_record', who.user, { ...input, payload: seal(input.link, 'record', input.id, clean) });
  });
  route('records', { schema: only, pro: true }, async (input, who) => {
    const found = await db<{ records: Row[]; team: Row[] }>('pro_records_of', who.user, input);
    return { records: found.records.map(({ payload, ...row }) => ({ ...row, value: unseal(input.id, 'record', row.id, payload) })), team: found.team.map(({ payload, link_id, author: _author, ...row }) => ({ ...row, value: unseal(String(link_id), 'record', row.id, payload) })) };
  });

  // ── Expedientes: exportar, respaldar, restaurar y borrar ──
  // Cada parte viaja como texto sellado. El mismo texto sirve para dibujar el PDF y para restaurar.
  const sealed = (value: unknown) => { const text = JSON.stringify(value); return { text, seal: signBackup(text) }; };
  type Kept = { text: string; seal: string; files?: Record<string, string> };
  route('cases', { schema: none, pro: true }, async (_input, who) => {
    const found = await db<{ cases: Array<CaseRow & { forms: number }>; restored: Array<{ id: string; label: string; at: string; plans: number }> }>('pro_cases', who.user);
    return { cases: [...found.cases.map(({ forms: _forms, ...one }) => one), ...found.restored.map((one): CaseRow => ({ ...unseal<Pick<CaseRow, 'name' | 'kinds' | 'since' | 'endedAt' | 'records'>>(who.user, 'archive-label', one.id, one.label)!, id: one.id, state: 'restored', plans: one.plans, restoredAt: one.at }))] };
  });
  route('case', { schema: only, pro: true, limit: 120 }, async (input, who) => {
    const found = await db<{ restored?: { payload: string }; case: Pick<CaseFile, 'id' | 'name' | 'state' | 'kinds' | 'since' | 'endedAt'>; pro: CaseFile['pro']; records: Row[]; plans: CaseFile['plans']; forms: Row[]; answers: Row[]; appointments: Row[]; consents: CaseFile['consents'] }>('pro_case', who.user, input);
    if (found.restored) { const { text, seal: mark, files } = unseal<Kept>(who.user, 'archive', `${input.id}:case`, found.restored.payload)!; return { text, seal: mark, files: files ?? {} }; }
    const file = {
      type: 'case', ...found.case, exportedAt: new Date().toISOString(), pro: found.pro, plans: found.plans, consents: found.consents,
      records: found.records.map(({ payload, ...row }) => ({ ...row, value: unseal(input.id, 'record', row.id, payload) ?? {} })),
      forms: found.forms.map(({ payload, ...row }) => ({ ...row, questions: unseal(input.id, 'form', row.id, payload) ?? [] })), answers: found.answers.map(({ payload, ...row }) => ({ ...row, answers: unseal(input.id, 'answer', row.id, payload) ?? {} })),
      appointments: found.appointments.map(({ payload, ...row }) => ({ ...row, note: unseal<string>(input.id, 'appointment', row.id, payload) ?? '' })),
    } as unknown as CaseFile;
    return { ...sealed(file), files: null };
  });
  const planPart = async (user: string, input: { id: string; plan: string; version: number }) => {
    const found = await db<{ restored?: string; kind: CasePlanFile['kind']; title: string; payload: string }>('pro_case_plan', user, input);
    if (found.restored) { const { text, seal: mark } = unseal<Kept>(user, 'archive', `${input.id}:${input.plan}:${input.version}`, found.restored)!; return { text, seal: mark }; }
    return sealed({ type: 'plan', case: input.id, plan: input.plan, version: input.version, kind: found.kind, title: found.title, value: unseal(input.id, 'plan', input.plan, found.payload) } as CasePlanFile);
  };
  const onePlan = z.object({ id: uuid, plan: uuid, version: z.number().int().min(0).max(100_000) });
  route('case/plan', { schema: onePlan.strict(), pro: true, limit: 240 }, async (input, who) => planPart(who.user, input));
  route('backup', { schema: z.object({ template: uuid.optional() }).strict(), pro: true, limit: 240 }, async (input, who) => {
    const { templates } = await db<{ templates: Array<Row & { pro: string; kind: string; title: string }> }>('pro_templates_of', who.user), mine = templates.filter(({ pro }) => pro === who.user);
    if (!input.template) { const { profile } = await db<{ profile: Pick<BackupBase, 'kinds' | 'card'> }>('pro_me', who.user); return sealed({ type: 'base', exportedAt: new Date().toISOString(), kinds: profile.kinds, card: profile.card, templates: mine.map(({ id }) => id) } satisfies BackupBase); }
    const found = mine.find(({ id }) => id === input.template);
    if (!found) throw refuse(404, 'PRO_INVALID', 'Esa plantilla ya no existe.');
    return sealed({ type: 'template', id: found.id, kind: found.kind, title: found.title, value: unseal(who.user, 'template', found.id, found.payload) } satisfies BackupTemplate);
  });
  route('restore', { schema: z.object({ text: z.string().min(2).max(4_000_000), seal: z.string().max(60), files: z.record(z.string().max(200), path).optional() }).strict(), pro: true, bodyLimit: 4_400_000, limit: 300 }, async (input, who) => {
    if (!checkBackup(input.text, input.seal)) throw refuse(400, 'PRO_BACKUP', ERRORS.PRO_BACKUP![1]);
    const part = JSON.parse(input.text) as CaseFile | CasePlanFile | BackupBase | BackupTemplate;
    if (part.type === 'template') { const id = derivedId('template', who.user, part.id); return db('pro_restore', who.user, { template: part.id, id, kind: part.kind, title: part.title, payload: seal(who.user, 'template', id, part.value) }); }
    if (part.type === 'base') return { skipped: true };
    if (Object.values(input.files ?? {}).some((one) => !one.startsWith(`archive/${who.user}/`))) throw refuse(400, 'PRO_INVALID', 'Revisa los documentos.');
    const source = part.type === 'case' ? part.id : part.case, name = part.type === 'case' ? 'case' : `${part.plan}:${part.version}`;
    // Restaurar otra vez, ahora con el ZIP completo, agrega los documentos que faltaban y no deja copias sueltas.
    const before = part.type === 'case' ? await db<{ restored?: { payload: string } }>('pro_case', who.user, { id: source }).then(({ restored }) => unseal<Kept>(who.user, 'archive', `${source}:case`, restored?.payload)?.files ?? {}, () => ({} as Record<string, string>)) : {}, files: Record<string, string> = { ...before, ...input.files };
    const saved = await db<{ skipped: boolean }>('pro_restore', who.user, { source, part: name, payload: seal(who.user, 'archive', `${source}:${name}`, { text: input.text, seal: input.seal, files } satisfies Kept), ...(part.type === 'case' ? { label: seal(who.user, 'archive-label', source, { name: part.name, kinds: part.kinds, since: part.since, endedAt: part.endedAt, records: part.records.length }) } : {}) });
    await dropFiles(saved.skipped ? Object.values(input.files ?? {}) : Object.entries(before).filter(([old, one]) => files[old] !== one).map(([, one]) => one));
    return saved;
  });
  /** Lo restaurado pasa a la relación nueva con la misma persona. Los planes llegan como borrador: publicarlos es otra decisión. */
  route('case/adopt', { schema: z.union([z.object({ id: uuid, link: uuid }).strict(), onePlan.extend({ link: uuid }).strict()]), pro: true, limit: 120 }, async (input, who) => {
    const again = (kind: string, id: string) => derivedId(kind, who.user, input.link, id);
    if ('plan' in input) {
      const part = JSON.parse((await planPart(who.user, { id: input.id, plan: input.plan, version: input.version })).text) as CasePlanFile, id = again('plan', input.plan);
      const made = await db('pro_plan_save', who.user, { id, link: input.link, kind: part.kind, title: part.title, rev: null, starts: null, ends: null, reviewOn: null, payload: seal(input.link, 'plan', id, planValue(part.kind, part.value)) }).then(() => 1, (reason: { code?: string }) => { if (['PRO_STALE', 'PRO_KIND', 'PRO_INVALID'].includes(reason.code ?? '')) return 0; throw reason; });
      return { added: made, left: 1 - made };
    }
    const found = await db<{ restored?: { payload: string } }>('pro_case', who.user, { id: input.id });
    if (!found.restored) throw refuse(404, 'PRO_LINK', ERRORS.PRO_LINK![1]);
    const { text, files = {} } = unseal<Kept>(who.user, 'archive', `${input.id}:case`, found.restored.payload)!, file = JSON.parse(text) as CaseFile;
    const records = [...file.records].sort((a, b) => a.created_at.localeCompare(b.created_at)).flatMap((one) => {
      const old = (one.value as { file?: { path: string } }).file;
      // Un documento cuyo archivo no venía en el respaldo no se puede abrir: se queda sólo en el expediente restaurado.
      if (old && !files[old.path]) return [];
      const id = again('record', one.id);
      return [{ id, area: one.area, kind: one.kind, day: one.day, at: one.created_at, replaces: one.replaces && again('record', one.replaces), payload: seal(input.link, 'record', id, old ? { ...one.value, file: { ...old, path: files[old.path] } } : one.value) }];
    });
    const done = await db<{ added: number; left: number }>('pro_adopt', who.user, { id: input.id, link: input.link, records });
    return { added: done.added, left: done.left + file.records.length - records.length };
  });
  route('case/erase', { schema: z.object({ ids: z.array(uuid).min(1).max(200), word: z.string().max(20) }).strict(), pro: true, limit: 20 }, async (input, who) => {
    const gone = await db<{ erased: number; files: Row[]; restored: Array<{ source: string; payload: string }>; tell: string[] }>('pro_erase', who.user, input);
    const paths = [...gone.files.flatMap((row) => unseal<{ file?: { path: string } }>(String(row.link), 'record', row.id, row.payload)?.file?.path ?? []), ...gone.restored.flatMap((row) => Object.values(unseal<Kept>(who.user, 'archive', `${row.source}:case`, row.payload)?.files ?? {}))];
    await dropFiles(paths);
    return { erased: gone.erased, tell: gone.tell };
  });

  // ── Planes y plantillas ──
  route('plan', { schema: z.object({ id: uuid, version: z.number().int().min(1).optional() }).strict(), pro: true }, async (input, who) => {
    const { plan, versions } = await db<{ plan: Row & { link_id: string; draft: string | null; review_on: string | null }; versions: Array<{ version: number; title: string; payload: string | null; starts: string; ends: string | null; published_at: string }> }>('pro_plan', who.user, input);
    const open = (payload: string | null | undefined) => unseal(plan.link_id, 'plan', plan.id, payload);
    return { id: plan.id, link: plan.link_id, kind: plan.kind, title: plan.title, state: plan.state, version: plan.version, rev: plan.rev, starts: plan.starts, ends: plan.ends, reviewOn: plan.review_on, draft: open(plan.draft), current: open(versions.find(({ payload }) => payload)?.payload), versions: versions.map((one) => ({ version: one.version, title: one.title, starts: one.starts, ends: one.ends, publishedAt: one.published_at })) };
  });
  route('plan/save', { schema: z.object({ id: uuid, link: uuid, kind, title: line(120).min(1), rev: z.number().int().nullable(), starts: day.nullable(), ends: day.nullable(), reviewOn: day.nullable(), value: z.unknown() }).strict(), pro: true, limit: 60, bodyLimit: 3_000_000 }, async ({ value, ...input }, who) => db('pro_plan_save', who.user, { ...input, payload: seal(input.link, 'plan', input.id, planValue(input.kind, value)) }));
  route('plan/publish', { schema: z.object({ id: uuid, rev: z.number().int() }).strict(), pro: true, limit: 20 }, async (input, who) => {
    const { plan } = await db<{ plan: { link_id: string; draft: string | null } }>('pro_plan', who.user, { id: input.id });
    const draft = unseal<{ days?: Array<{ meals: unknown[] }>; weeks?: Array<{ days: unknown[] }> }>(plan.link_id, 'plan', input.id, plan.draft);
    if (draft && !draft.days?.some(({ meals }) => meals.length) && !draft.weeks?.some(({ days }) => days.length)) throw refuse(400, 'PRO_EMPTY', 'El plan está vacío.');
    return db('pro_plan_publish', who.user, input);
  });
  route('plan/end', { schema: only, pro: true }, async (input, who) => db('pro_plan_end', who.user, input));
  const templateKind = z.enum(['meal', 'training', 'recipe', 'food', 'exercise', 'checkin']);
  route('templates', { schema: z.object({ kind: templateKind.optional() }).strict(), pro: true }, async (input, who) => {
    const { templates } = await db<{ templates: Array<Row & { pro: string; org_id: string | null; updated_at: string }> }>('pro_templates_of', who.user, input);
    return { templates: templates.map(({ payload, pro, org_id, updated_at, ...row }) => ({ ...row, org: org_id, updatedAt: updated_at, value: unseal(pro, 'template', row.id, payload) })) };
  });
  route('template', { schema: z.union([z.object({ remove: uuid }).strict(), z.object({ id: uuid, kind: templateKind, title: line(120).min(1), org: uuid.nullish(), value: z.unknown() }).strict()]), pro: true, bodyLimit: 3_000_000 }, async (input, who) => {
    if ('remove' in input) return db('pro_template', who.user, input);
    const { value, ...rest } = input;
    const clean = rest.kind === 'meal' ? planValue('nutrition', value) : rest.kind === 'training' ? planValue('training', value) : rest.kind === 'checkin' ? z.array(question).min(1).max(20).parse(value)
      : rest.kind === 'recipe' ? cleanDiet({ days: [{ meals: [{ label: 'x', options: [value] }] }] })!.days[0]!.meals[0]!.options[0] : rest.kind === 'food' ? cleanDiet({ days: [{ meals: [{ label: 'x', options: [{ items: [value] }] }] }] })!.days[0]!.meals[0]!.options[0]!.items[0] : cleanTraining({ weeks: [{ days: [{ name: 'x', exercises: [value] }] }] })!.weeks[0]!.days[0]!.exercises[0];
    if (!clean) throw refuse(400, 'PRO_INVALID', 'Revisa la plantilla.');
    return db('pro_template', who.user, { ...rest, payload: seal(who.user, 'template', rest.id, clean) });
  });

  // ── Seguimiento ──
  route('form', { schema: z.union([z.object({ id: uuid, link: uuid, stop: z.literal(true) }).strict(), z.object({ id: uuid, link: uuid, title: line(120).min(1), every: z.enum(['once', 'daily', 'weekly', 'biweekly', 'monthly']), starts: day, questions: z.array(question).min(1).max(20) }).strict()]), pro: true }, async (input, who) => {
    if ('stop' in input) return db('pro_form', who.user, input);
    const { questions, ...rest } = input;
    return db('pro_form', who.user, { ...rest, payload: seal(rest.link, 'form', rest.id, questions) });
  });
  route('answer', { schema: z.object({ id: uuid, form: uuid, day, answers: z.record(z.string().max(40), z.union([line(2000), z.number().finite(), z.boolean()])).refine((value) => Object.keys(value).length <= 20) }).strict() }, async (input, who) => {
    const { forms } = await db<{ forms: Array<{ id: string; link: string }> }>('pro_mine', who.user), form = forms.find(({ id }) => id === input.form);
    if (!form) throw refuse(404, 'PRO_FORM', ERRORS.PRO_FORM![1]);
    return db('pro_answer', who.user, { id: input.id, form: input.form, day: input.day, payload: seal(form.link, 'answer', input.id, input.answers) });
  });
  route('answers', { schema: only, pro: true }, async (input, who) => {
    const found = await db<{ forms: Row[]; answers: Row[] }>('pro_answers_of', who.user, input);
    return { forms: found.forms.map(({ payload, ...row }) => ({ ...row, questions: unseal(input.id, 'form', row.id, payload) })), answers: found.answers.map(({ payload, form_id, ...row }) => ({ ...row, form: form_id, answers: unseal(input.id, 'answer', row.id, payload) })) };
  });

  // ── Mensajes ──
  route('message', { schema: z.object({ id: uuid, link: uuid, kind: z.enum(['text', 'file', 'request', 'help']), text: line(4000), plan: uuid.nullish(), file: filed.nullish() }).strict(), limit: 40 }, async ({ text, file, ...input }, who) => {
    if ((!text && !file) || (file && !file.path.startsWith(`link/${input.link}/`)) || (input.kind === 'file') !== Boolean(file)) throw refuse(400, 'PRO_INVALID', 'Revisa el mensaje.');
    return db('pro_message', who.user, { ...input, mfa: who.secure, payload: seal(input.link, 'message', input.id, { text, file: file ?? null }) });
  });
  route('messages', { schema: z.object({ id: uuid, before: z.string().datetime({ offset: true }).optional() }).strict() }, async (input, who) => {
    const { patient: _patient, messages, ...rest } = await db<{ patient: string; messages: Row[] }>('pro_messages_of', who.user, { ...input, mfa: who.secure });
    return { ...rest, messages: messages.map(({ payload, ...row }) => ({ ...row, ...(unseal<object>(input.id, 'message', row.id, payload) ?? { text: '', file: null }) })) };
  });
  route('request/close', { schema: z.object({ id: uuid, accept: z.boolean() }).strict(), pro: true }, async (input, who) => db('pro_request_close', who.user, input));

  // ── Agenda ──
  route('appointment', { schema: z.object({ id: uuid, link: uuid.optional(), state: z.enum(['requested', 'proposed', 'confirmed', 'cancelled', 'done', 'missed']), starts: z.string().datetime({ offset: true }).optional(), minutes: z.number().int().min(10).max(480).optional(), timezone: timezone.optional(), modality: z.enum(['in_person', 'remote']).optional(), note: line(600).optional() }).strict().refine((value) => !value.starts || value.minutes).refine((value) => value.note === undefined || value.link), limit: 30 }, async ({ note, ...input }, who) =>
    db('pro_appointment', who.user, { ...input, mfa: who.secure, ...(note === undefined ? {} : { payload: seal(input.link!, 'appointment', input.id, note) }) }));
  route('agenda', { schema: z.object({ from: z.string().datetime({ offset: true }), to: z.string().datetime({ offset: true }), org: uuid.optional() }).strict(), pro: true }, async (input, who) => {
    const { appointments } = await db<{ appointments: Row[] }>('pro_agenda', who.user, input);
    return { appointments: appointments.map(({ payload, patient: _patient, ...row }) => ({ ...row, note: unseal<string>(String(row.link), 'appointment', row.id, payload) ?? '' })) };
  });
  route('busy', { schema: only }, async (input, who) => db('pro_busy', who.user, input));
  app.get('/v1/pro/remind', async (request, reply) => {
    if (!config.CRON_SECRET || request.headers.authorization !== `Bearer ${config.CRON_SECRET}`) return reply.code(401).send({ code: 'UNAUTHORIZED' });
    return { told: await remindPro() };
  });

  // ── Propuestas, equipos, resumen ──
  route('propose', { schema: z.object({ id: uuid, kind, title: line(160).min(1), detail: line(3000) }).strict(), limit: 10 }, async ({ title, detail, ...input }, who) => db('pro_propose', who.user, { ...input, payload: seal(who.user, 'proposal', input.id, { title, detail }) }));
  route('proposals', { schema: z.object({ id: uuid, decide: uuid.optional(), accept: z.boolean().optional() }).strict(), pro: true }, async (input, who) => {
    const { patient, proposals, tell } = await db<{ patient: string; proposals: Array<Row & { created_at: string }>; tell: string[] }>('pro_proposals_of', who.user, input);
    return { tell, proposals: proposals.map(({ payload, created_at, ...row }) => ({ id: row.id, kind: row.kind, state: row.state, createdAt: created_at, ...unseal<object>(patient, 'proposal', row.id, payload) })) };
  });
  route('org', { schema: z.object({ id: uuid.optional(), do: z.enum(['create', 'join', 'leave', 'add', 'remove', 'role', 'edit']).optional(), name: line(80).min(2).optional(), kind: z.enum(['clinic', 'gym']).optional(), logo: path.optional(), username: line(30).optional(), user: uuid.optional(), role: z.enum(['admin', 'professional', 'assistant']).optional() }).strict(), pro: true, limit: 40 }, async (input, who) => db('pro_org', who.user, input));
  route('dashboard', { schema: none, pro: true }, async (_input, who) => db('pro_dashboard', who.user));
  route('directory', { schema: z.object({ kind: kind.optional(), modality: z.enum(['in_person', 'remote']).optional(), text: line(60).optional() }).strict(), limit: 30 }, async (input, who) => db('pro_directory', who.user, input));
  route('seen', { schema: z.object({ side: z.enum(['pro', 'patient']) }).strict() }, async (input, who) => db('pro_seen', who.user, input));
  route('contribute', { schema: z.union([z.object({ revoke: z.union([uuid, z.literal('all')]) }).strict(), z.object({ id: uuid, template: uuid, version: z.number().int().min(1) }).strict()]), pro: true }, async (input, who) => db('pro_contribute', who.user, input));
  route('draft', { schema: z.object({ task: z.enum(['recipe', 'message', 'notes', 'organize']), text: line(4000).min(10) }).strict(), pro: true, limit: 6 }, async (input, who) => {
    if (config.PRO_DRAFTS_ENABLED !== 'true') throw refuse(404, 'PRO_DRAFTS_OFF', 'La ayuda para redactar no está disponible.');
    const me = await db<{ profile: { state: string } | null }>('pro_me', who.user);
    if (me.profile?.state !== 'verified') throw refuse(403, 'PRO_UNVERIFIED', ERRORS.PRO_UNVERIFIED![1]);
    if (!await allowPersistentRequest(`pro-draft-day:${who.user}`, 40, 86_400_000)) throw refuse(429, 'RATE_LIMITED', 'Llegaste al límite de borradores de hoy.');
    return { text: await writeDraft(who.user, input.task, withoutIdentity(input.text)) };
  });

  // ── Archivos: entran por la API y salen con una dirección que vence en un minuto ──
  route('file/upload', { schema: z.object({ folder: z.enum(['credential', 'photo', 'link', 'archive']), link: uuid.optional(), type: z.string().refine((value) => value in TYPES), data: z.string().max(4_200_000) }).strict(), bodyLimit: 4_400_000, limit: 40 }, async (input, who) => {
    const bytes = Buffer.from(input.data, 'base64'), [extension, magic] = TYPES[input.type]!;
    if (bytes.length < 32 || bytes.length > 3_000_000 || !magic.test(bytes.subarray(0, 16).toString('hex')) || (input.folder === 'photo' && extension === 'pdf')) throw refuse(400, 'PRO_FILE', 'Usa una imagen o un PDF de hasta 3 MB.');
    if (input.folder === 'link' && !input.link) throw refuse(400, 'PRO_FILE', 'Falta a quién pertenece el archivo.');
    const target = `${input.folder}/${input.folder === 'link' ? input.link : who.user}/${randomUUID()}.${extension}`;
    if (!(await db<{ ok: boolean }>('pro_file_ok', who.user, { path: target, write: true, mfa: who.secure })).ok) throw refuse(404, 'PRO_LINK', ERRORS.PRO_LINK![1]);
    const { error } = await requireSupabase().storage.from('pro-files').upload(target, bytes, { contentType: input.type, upsert: false });
    if (error) throw refuse(502, 'PRO_FILE', 'No se pudo guardar el archivo.');
    return { path: target };
  });
  route('file', { schema: z.object({ path }).strict() }, async (input, who) => {
    if (!(await db<{ ok: boolean }>('pro_file_ok', who.user, { path: input.path, mfa: who.secure })).ok) throw refuse(404, 'PRO_FILE', 'No encontramos ese archivo.');
    const { data, error } = await requireSupabase().storage.from('pro-files').createSignedUrl(input.path, 60);
    if (error) throw refuse(404, 'PRO_FILE', 'No encontramos ese archivo.');
    return { url: data.signedUrl };
  });

  // ── Páginas públicas ──
  const landing = async (_request: FastifyRequest, reply: { type(value: string): { header(name: string, value: string): { send(body: string): unknown } } }) => reply.type('text/html; charset=utf-8').header('referrer-policy', 'no-referrer').send(invitePage());
  app.get('/profesional', landing);
  app.get('/profesional/:code', async (request, reply) => {
    const code = (request.params as { code: string }).code.toLowerCase();
    if (!await allowPersistentRequest(`pro-page:${request.ip}`, 30)) return reply.code(429).send({ code: 'RATE_LIMITED' });
    const found = /^[a-z0-9]{8}$/.test(code) ? await db<{ pro: ProCard }>('pro_look', '00000000-0000-0000-0000-000000000000', { code }).catch(() => null) : null;
    return reply.type('text/html; charset=utf-8').code(found ? 200 : 404).send(found ? publicPage(found.pro, code) : invitePage(false));
  });
}

const STYLE = `*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));font:17px/1.45 -apple-system,system-ui,sans-serif;color:#fff;background:#101214}main{width:min(100%,440px)}main>svg{display:block;width:170px;height:auto;margin:0 0 36px}h1{margin:0 0 8px;font-size:1.8rem;line-height:1.15;letter-spacing:-.02em;overflow-wrap:anywhere}p{margin:0 0 18px;color:#c3c8c5}ul{margin:0 0 26px;padding:0;list-style:none}li{padding:10px 0;border-top:1px solid #2a2e30;color:#e8ebe9}li small{display:block;color:#a5aba8}.open{display:block;padding:16px;border-radius:16px;color:#101214;background:#afd83a;font-weight:650;text-align:center;text-decoration:none}a{color:#fff}`;
const shell = (title: string, body: string, index = false) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${escapeHtml(title)}</title>${index ? '' : '<meta name="robots" content="noindex">'}<meta name="theme-color" content="#101214"><style>${STYLE}</style></head><body><main>${LOGO_SVG}${body}</main></body></html>`;
/** No dice quién invita: eso se muestra dentro de la app, con la sesión iniciada. */
export const invitePage = (available = true): string => shell('Invitación de un profesional · VITAMATE', available
  ? `<h1>Un profesional te invitó a VITAMATE</h1><p>Abre la app para ver quién es, su especialidad y qué información te pide. Tú decides si aceptas y qué compartes.</p><a class="open" id="open" href="mx.vitamate://mis-profesionales">Abrir VITAMATE</a><p style="margin-top:22px">¿Todavía no la tienes? <a href="https://www.vitamate.mx">Consíguela aquí</a>, crea tu cuenta y vuelve a abrir esta invitación.</p><script>var k=location.hash.slice(1);if(/^[\\w-]{20,60}$/.test(k))document.getElementById('open').href='mx.vitamate://mis-profesionales?invitacion='+k</script>`
  : '<h1>Esta página no está disponible</h1><p>Pide a tu profesional un enlace nuevo.</p><a class="open" href="https://www.vitamate.mx">Conoce VITAMATE</a>');
export function publicPage(pro: ProCard, code: string): string {
  const e = escapeHtml, { card: info } = pro, area = { nutrition: 'Nutrición', training: 'Entrenamiento' };
  const rows: Array<[string, string]> = [['Especialidad', pro.kinds.map((one) => area[one]).join(' y ')], ...pro.credentials.map((one): [string, string] => [one.kind === 'license' ? 'Cédula profesional verificada' : one.kind === 'degree' ? 'Título verificado' : 'Certificación deportiva verificada', [one.title, one.institution, one.number].filter(Boolean).join(' · ')]), ['Enfoque', info.specialties?.join(', ') ?? ''], ['Modalidad', info.modality?.map((one) => one === 'remote' ? 'En línea' : 'Presencial').join(' y ') ?? ''], ['Ciudad', [info.place, info.city].filter(Boolean).join(', ')], ['Idiomas', info.languages?.join(', ') ?? '']];
  return shell(`${info.name} · VITAMATE PRO`, `<h1>${e(info.name)}</h1><p>${e(info.bio ?? '')}</p><ul>${rows.filter(([, value]) => value).map(([label, value]) => `<li><small>${e(label)}</small>${e(value)}</li>`).join('')}</ul><a class="open" href="mx.vitamate://mis-profesionales?codigo=${e(code)}">Solicitar en VITAMATE</a>`, true);
}
