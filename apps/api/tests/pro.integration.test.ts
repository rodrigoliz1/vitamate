import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { randomUUID as id } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test, { after, before, describe } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { emptyDiet, emptyTraining, type DietPlan, type ProKind } from '@vitamate/domain/pro';

// Recorre la API completa contra un Postgres de verdad con todas las migraciones. Personas ficticias.
// Necesita: sh supabase/local/start.sh (sólo el Postgres). Sin él se omite, y se avisa.
const bin = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@18/bin', port = process.env.PGPORT ?? '54329';
const env = { ...process.env, LC_ALL: 'en_US.UTF-8', PGPORT: port, PGHOST: 'localhost', PGUSER: 'postgres', PGOPTIONS: '-c client_min_messages=error' };
const psql = (database: string, ...args: string[]) => execFileSync(`${bin}/psql`, ['-X', '-q', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ready = existsSync(`${bin}/psql`) && (() => { try { psql('postgres', '-c', 'select 1'); return true; } catch { return false; } })();
const DB = 'vita_pro_test', root = fileURLToPath(new URL('../../../supabase/', import.meta.url));

describe('VITAMATE PRO, de punta a punta', { skip: ready ? false : 'sin Postgres local (sh supabase/local/start.sh)' }, () => {
  let app: FastifyInstance, local: { listen(port: number): Promise<unknown>; close(): Promise<unknown> | void };
  let sign: (claims: Record<string, unknown>) => string;
  const people = Object.fromEntries(['admin', 'nora', 'tono', 'otra', 'ana', 'beto', 'mini', 'recepcion'].map((name) => [name, id()])) as Record<string, string>;
  const sql = (text: string) => psql(DB, '-Atc', text).trim();
  const birth = (years: number) => `${new Date().getFullYear() - years}-01-01`;

  before(async () => {
    psql('postgres', '-c', `drop database if exists ${DB} with (force)`); psql('postgres', '-c', `create database ${DB}`);
    psql(DB, '-f', `${root}local/stubs.sql`);
    for (const file of readdirSync(`${root}migrations`).filter((name) => name.endsWith('.sql')).sort()) psql(DB, '-f', `${root}migrations/${file}`);
    const server = await import('../../../supabase/local/server.mjs' as string);
    const where = 54399;
    local = server.createLocal({ database: DB, port, host: 'localhost', user: 'postgres' }); await local.listen(where);
    sign = server.signToken;
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${where}`, SUPABASE_SERVICE_ROLE_KEY: server.SERVICE_KEY, SUPABASE_PUBLISHABLE_KEY: server.ANON_KEY, SUPABASE_ANON_KEY: server.ANON_KEY, HEALTH_DATA_KEY: Buffer.alloc(32, 7).toString('base64'), PUBLIC_API_URL: 'http://127.0.0.1:3001', PRO_MFA_REQUIRED: 'true', CRON_SECRET: 'secreto-de-prueba-123', NODE_ENV: 'test' });
    for (const [name, user] of Object.entries(people)) {
      sql(`insert into auth.users (id, email) values ('${user}', '${name}@demo.test') on conflict do nothing`);
      const snapshot = { appSnapshot: { schemaVersion: 6, profile: { fullName: `${name} de prueba`, dateOfBirth: name === 'mini' ? birth(15) : birth(30), heightCm: 165, weightKg: 62, allergies: ['cacahuate'], dislikedFoods: ['hígado'], safetyFlags: ['diabetes'], primaryGoal: 'maintenance' },
        weightEntries: [{ id: 'w', weightKg: 62, recordedAt: new Date().toISOString() }], meals: [{ id: 'm', name: 'Avena', occurredAt: new Date().toISOString(), calories: 300 }], sleepEntries: [{ id: 's', endedAt: new Date().toISOString(), source: 'apple_health' }],
        workoutSessions: [{ id: 'a', completedAt: new Date().toISOString(), source: 'apple_health', healthId: 'secreto' }, { id: 'b', completedAt: new Date().toISOString(), source: 'guided' }] } };
      sql(`insert into public.profiles (id, preferred_name, profile_data) values ('${user}', '${name}', '${JSON.stringify(snapshot)}') on conflict (id) do update set profile_data = excluded.profile_data`);
    }
    sql(`insert into public.social_profiles (user_id, username) values ('${people.admin}', 'jefa'), ('${people.recepcion}', 'recepcion') on conflict (user_id) do update set username = excluded.username`);
    sql(`insert into public.social_staff (user_id, owner) values ('${people.admin}', true) on conflict do nothing`);
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
  });
  after(async () => { await app?.close(); await local?.close(); });

  async function send(who: string, path: string, body: unknown = {}, aal = 'aal2') {
    const answer = await app.inject({ method: 'POST', url: `/v1/pro/${path}`, headers: { authorization: `Bearer ${sign({ sub: people[who], role: 'authenticated', aal })}` }, payload: body as object });
    return { status: answer.statusCode, body: answer.json() };
  }
  async function ok<T = Record<string, never>>(who: string, path: string, body: unknown = {}): Promise<T> { const answer = await send(who, path, body); assert.equal(answer.status, 200, `${path}: ${JSON.stringify(answer.body)}`); return answer.body as T; }
  async function no(who: string, path: string, body: unknown, code: string, aal?: string) { const answer = await send(who, path, body, aal); assert.equal(answer.body.code, code, `${path}: ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}`); }
  const today = new Date().toISOString().slice(0, 10);
  const jpg = Buffer.concat([Buffer.from('ffd8ffe000104a4649460001', 'hex'), Buffer.alloc(60)]).toString('base64');

  async function verify(who: string, kinds: ProKind[]) {
    await ok(who, 'profile', { kinds, card: { name: `Lic. ${who}` }, terms: 1 });
    const valid: string[] = [];
    for (const area of kinds) {
      const { path } = await ok<{ path: string }>(who, 'file/upload', { folder: 'credential', type: 'image/jpeg', data: jpg }), credential = id(); valid.push(credential);
      await ok(who, 'credential', { id: credential, kind: area === 'nutrition' ? 'license' : 'certificate', area, title: 'Documento', number: '1234567', file: path });
    }
    await ok(who, 'submit'); await ok('admin', 'staff/decide', { id: people[who], state: 'verified', valid });
  }
  async function link(pro: string, patient: string, kinds: ProKind[], scopes: string[]): Promise<string> {
    const { url } = await ok<{ url: string }>(pro, 'invite', { kinds, scopes }), token = url.split('#')[1];
    await ok(patient, 'look', { token });
    return (await ok<{ id: string }>(patient, 'accept', { token, kinds, scopes, agree: true, version: 1 })).id;
  }
  const diet = (name = 'Avena con plátano'): DietPlan => { const plan = emptyDiet(); plan.days.forEach((day, index) => day.meals.push({ id: `m${index}`, label: 'Desayuno', time: '08:00', mealType: 'breakfast', note: '', options: [{ id: 'o1', name, steps: [], note: '', items: [{ id: 'i1', name: 'Avena', quantity: 60, unit: 'g', grams: 60, state: 'raw', per100: { kcal: 389, protein: 17, carbs: 66, fat: 7 }, source: 'vitamate' }] }] })); return plan; };
  async function publish(pro: string, relation: string, kind: ProKind, plan = id(), value: unknown = kind === 'nutrition' ? diet() : { ...emptyTraining(), weeks: [{ label: '', days: [{ id: 'd1', name: 'Pierna', weekday: 0, minutes: 50, warmup: '', cooldown: '', exercises: [{ name: 'Sentadilla', slug: 'squat', sets: 4, repsMin: 6, repsMax: 8 }] }] }] }) {
    const saved = await ok<{ rev: number }>(pro, 'plan/save', { id: plan, link: relation, kind, title: 'Plan', rev: null, starts: today, ends: null, reviewOn: null, value });
    return { plan, ...await ok<{ state: string; version: number; rev: number }>(pro, 'plan/publish', { id: plan, rev: saved.rev }) };
  }
  let anaNora = '', anaTono = '';

  test('nadie se vuelve profesional por su cuenta', async () => {
    await no('nora', 'patients', {}, 'PRO_ONLY');
    await ok('nora', 'profile', { kinds: ['nutrition'], card: { name: 'Lic. Nora' }, terms: 1 });
    await no('nora', 'patients', {}, 'PRO_UNVERIFIED');
    assert.equal((await send('nora', 'profile', { kinds: ['nutrition'], card: { name: 'Lic. Nora' }, state: 'verified' })).status, 400, 'un campo de más se rechaza');
    await no('nora', 'submit', {}, 'PRO_DOCUMENTS');
    await no('nora', 'staff/decide', { id: people.nora, state: 'verified', valid: [] }, 'PRO_STAFF');
    await no('nora', 'staff/queue', { list: 'open' }, 'PRO_STAFF');
    await no('mini', 'profile', { kinds: ['training'], card: { name: 'Menor' } }, 'PRO_ADULT');
  });
  test('verificar exige documentos, deja fijo el nombre y distingue cédula de certificado', async () => {
    await verify('nora', ['nutrition']); await verify('tono', ['training']); await verify('otra', ['nutrition', 'training']);
    assert.equal((await ok<{ profile: { licensed: boolean } }>('nora', 'me')).profile.licensed, true);
    assert.equal((await ok<{ profile: { licensed: boolean } }>('tono', 'me')).profile.licensed, false, 'un certificado deportivo no es cédula');
    await no('nora', 'profile', { kinds: ['nutrition'], card: { name: 'Otro nombre' } }, 'PRO_LOCKED');
    await no('tono', 'profile', { kinds: ['nutrition'], card: { name: 'Lic. tono' } }, 'PRO_LOCKED');
  });
  test('sin el segundo paso no se ve a nadie', async () => {
    for (const path of ['patients', 'dashboard', 'invites']) await no('nora', path, {}, 'PRO_MFA', 'aal1');
    await no('admin', 'staff/queue', { list: 'open' }, 'PRO_MFA', 'aal1');
  });
  test('la invitación sirve una vez, no lleva datos y pide aceptar', async () => {
    const { url } = await ok<{ url: string }>('nora', 'invite', { kinds: ['nutrition'], scopes: ['basics', 'diet', 'meals', 'body'], name: 'Ana', note: 'Primera consulta' }), token = url.split('#')[1];
    assert.ok(!/ana|nora/i.test(url)); assert.ok(!sql('select string_agg(payload || token_hash, \' \') from pro_invites').includes(token));
    await no('nora', 'look', { token }, 'PRO_SELF'); await no('mini', 'accept', { token, kinds: ['nutrition'], scopes: [], agree: true, version: 1 }, 'PRO_MINOR');
    assert.equal((await send('ana', 'accept', { token, kinds: ['nutrition'], scopes: [], version: 1 })).status, 400, 'sin aceptar expresamente no hay vínculo');
    await no('ana', 'accept', { token, kinds: ['training'], scopes: [], agree: true, version: 1 }, 'PRO_KIND');
    // La persona comparte menos de lo que le pidieron.
    const accepted = { token, kinds: ['nutrition'], scopes: ['basics', 'diet', 'meals'], agree: true, version: 1 };
    const [one, two] = await Promise.all([ok<{ id: string }>('ana', 'accept', accepted), ok<{ id: string }>('ana', 'accept', accepted)]);
    assert.equal(one.id, two.id, 'dos toques, una relación'); anaNora = one.id;
    await no('beto', 'look', { token }, 'PRO_INVITE'); await no('beto', 'accept', accepted, 'PRO_INVITE'); await no('beto', 'look', { token: 'x'.repeat(32) }, 'PRO_INVITE');
    const second = await ok<{ id: string; url: string }>('nora', 'invite', { kinds: ['nutrition'], scopes: [] });
    await ok('nora', 'invites', { revoke: second.id }); await no('beto', 'look', { token: second.url.split('#')[1] }, 'PRO_INVITE');
  });
  test('sólo se entrega lo autorizado, y quitar un permiso surte efecto en la siguiente lectura', async () => {
    const seen = await ok<Record<string, unknown>>('nora', 'shared', { id: anaNora });
    assert.ok(seen.basics && seen.diet && seen.meals); assert.equal(seen.weights, null); assert.equal(seen.health, null); assert.equal(seen.workouts, null);
    assert.ok(!JSON.stringify(seen).includes(people.ana), 'el identificador de la cuenta no sale');
    await ok('ana', 'share', { id: anaNora, scopes: ['basics'], version: 1 });
    const less = await ok<Record<string, unknown>>('nora', 'shared', { id: anaNora }); assert.equal(less.meals, null); assert.equal(less.diet, null);
    await no('nora', 'share', { id: anaNora, scopes: ['basics', 'health'], version: 1 }, 'PRO_LINK');
    assert.equal(sql(`select count(*) from pro_consents where link_id='${anaNora}' and not granted`), '2');
    await ok('ana', 'share', { id: anaNora, scopes: ['basics', 'diet', 'meals'], version: 1 });
    anaTono = await link('tono', 'ana', ['training'], ['workouts']);
    const workouts = (await ok<{ workouts: Array<{ id: string }> }>('tono', 'shared', { id: anaTono })).workouts;
    assert.deepEqual(workouts.map((one) => one.id), ['b'], 'Apple Health sólo con su propio permiso');
  });
  test('otro profesional no entra con el identificador de la relación', async () => {
    const plan = await publish('nora', anaNora, 'nutrition'), record = id(), message = id(), form = id();
    await ok('nora', 'record', { id: record, link: anaNora, area: 'nutrition', kind: 'note', day: today, value: { text: 'Privado de Nora' } });
    await ok('ana', 'message', { id: message, link: anaNora, kind: 'request', text: 'Cambiar cena' });
    await ok('nora', 'form', { id: form, link: anaNora, title: 'Semana', every: 'weekly', starts: today, questions: [{ id: 'q', label: '¿Cómo te fue?', type: 'text' }] });
    for (const who of ['otra', 'tono', 'beto']) for (const [path, body] of [['shared', { id: anaNora }], ['records', { id: anaNora }], ['answers', { id: anaNora }], ['messages', { id: anaNora }], ['proposals', { id: anaNora }], ['plan', { id: plan.plan }], ['plan/publish', { id: plan.plan, rev: plan.rev }], ['plan/end', { id: plan.plan }], ['unlink', { id: anaNora }], ['request/close', { id: message, accept: true }], ['form', { id: form, link: anaNora, stop: true }], ['busy', { id: anaNora }]] as const) {
      const answer = await send(who, path, body); assert.ok([403, 404, 409].includes(answer.status), `${who} ${path} → ${answer.status}`); assert.ok(!JSON.stringify(answer.body).includes('Privado'));
    }
    await no('otra', 'plan/save', { id: plan.plan, link: anaNora, kind: 'nutrition', title: 'x', rev: plan.rev, starts: today, ends: null, reviewOn: null, value: diet() }, 'PRO_LINK');
    await no('otra', 'message', { id: id(), link: anaNora, kind: 'text', text: 'hola' }, 'PRO_LINK'); await no('beto', 'follow', { id: plan.plan, follow: true }, 'PRO_PLAN');
    await no('beto', 'answer', { id: id(), form, day: today, answers: { q: 'x' } }, 'PRO_FORM'); await no('tono', 'appointment', { id: id(), link: anaNora, state: 'confirmed', starts: new Date(Date.now() + 9e7).toISOString(), minutes: 30, timezone: 'America/Mexico_City', modality: 'remote' }, 'PRO_LINK');
  });
  test('cada quien en su área: el entrenador no publica dietas ni la nutrióloga rutinas', async () => {
    await no('tono', 'plan/save', { id: id(), link: anaTono, kind: 'nutrition', title: 'x', rev: null, starts: today, ends: null, reviewOn: null, value: diet() }, 'PRO_KIND');
    await no('nora', 'plan/save', { id: id(), link: anaNora, kind: 'training', title: 'x', rev: null, starts: today, ends: null, reviewOn: null, value: emptyTraining() }, 'PRO_KIND');
    await no('tono', 'record', { id: id(), link: anaTono, area: 'nutrition', kind: 'history', day: today, value: { fields: [{ label: 'x', value: 'y' }] } }, 'PRO_KIND');
    const team = await ok<{ team: unknown[]; records: unknown[] }>('tono', 'records', { id: anaTono }); assert.deepEqual(team, { records: [], team: [] });
  });
  test('publicar crea versión, no pisa cambios y repetirlo no duplica', async () => {
    const mine = await ok<{ plans: Array<{ id: string; kind: string; version: number; value: DietPlan; author: string }> }>('ana', 'mine'), plan = mine.plans.find((one) => one.kind === 'nutrition')!;
    assert.equal(plan.version, 1); assert.equal(plan.author, 'Lic. nora'); assert.equal(plan.value.days[0].meals[0].options[0].items[0].grams, 60);
    const full = await ok<{ rev: number; draft: unknown }>('nora', 'plan', { id: plan.id }); assert.equal(full.draft, null);
    const body = { id: plan.id, link: anaNora, kind: 'nutrition', title: 'Plan 2', starts: today, ends: null, reviewOn: null, value: diet('Huevo') };
    const saved = await ok<{ rev: number }>('nora', 'plan/save', { ...body, rev: full.rev });
    await no('nora', 'plan/save', { ...body, rev: full.rev }, 'PRO_STALE');
    assert.equal((await ok<{ plans: Array<{ version: number }> }>('ana', 'mine')).plans.find((one) => one.version === 2), undefined, 'un borrador no se ve');
    await Promise.all([send('nora', 'plan/publish', { id: plan.id, rev: saved.rev }), send('nora', 'plan/publish', { id: plan.id, rev: saved.rev })]);
    assert.equal(sql(`select count(*) from pro_plan_versions where plan_id='${plan.id}'`), '2');
    const old = await ok<{ current: DietPlan; versions: unknown[] }>('nora', 'plan', { id: plan.id, version: 1 }); assert.equal(old.current.days[0].meals[0].options[0].name, 'Avena con plátano'); assert.equal(old.versions.length, 2);
    await no('nora', 'plan/save', { ...body, id: id(), rev: null, value: { days: [] } }, 'PRO_INVALID');
    const empty = id(), draft = await ok<{ rev: number }>('nora', 'plan/save', { ...body, id: empty, rev: null, value: emptyDiet() }); await no('nora', 'plan/publish', { id: empty, rev: draft.rev }, 'PRO_EMPTY');
  });
  test('un solo plan activo por área: el de otra persona se ofrece y decide el paciente', async () => {
    const other = await link('otra', 'ana', ['nutrition'], []), offer = await publish('otra', other, 'nutrition'); assert.equal(offer.state, 'offered');
    const active = () => sql(`select string_agg(pro::text, ',') from pro_plans where patient='${people.ana}' and kind='nutrition' and state='active'`);
    assert.equal(active(), people.nora); await ok('ana', 'follow', { id: offer.plan, follow: true }); assert.equal(active(), people.otra);
    await publish('tono', anaTono, 'training'); assert.equal(active(), people.otra, 'entrenamiento no mueve nutrición');
    await ok('ana', 'follow', { id: offer.plan, follow: false }); assert.equal(active(), ''); await ok('ana', 'unlink', { id: other });
    await no('otra', 'shared', { id: other }, 'PRO_LINK'); await no('otra', 'plan', { id: offer.plan }, 'PRO_LINK');
    const nora = (await ok<{ plans: Array<{ id: string; kind: string }> }>('ana', 'mine')).plans.find((one) => one.kind === 'nutrition')!; await ok('ana', 'follow', { id: nora.id, follow: true }); assert.equal(active(), people.nora);
  });
  test('expediente, consentimientos y versiones no se editan', async () => {
    const first = id(), second = id(), value = { metric: 'Peso', value: 62, unit: 'kg', method: 'Báscula', origin: 'measured' };
    await ok('nora', 'record', { id: first, link: anaNora, area: 'nutrition', kind: 'measurement', day: today, value });
    await ok('nora', 'record', { id: second, link: anaNora, area: 'nutrition', kind: 'measurement', replaces: first, day: today, value: { ...value, value: 61.4 } });
    await ok('nora', 'record', { id: first, link: anaNora, area: 'nutrition', kind: 'measurement', day: today, value: { ...value, value: 1 } });
    const { records } = await ok<{ records: Array<{ id: string; replaces: string | null; value: { value: number } }> }>('nora', 'records', { id: anaNora });
    assert.equal(records.find((one) => one.id === first)!.value.value, 62); assert.equal(records.find((one) => one.id === second)!.replaces, first);
    for (const table of ['pro_records set day = day', 'pro_consents set granted = true', 'pro_plan_versions set title = title', 'pro_audit set action = action']) assert.throws(() => sql(`update ${table}`), /PRO_HISTORY/);
  });
  test('la base sólo guarda texto cifrado, y copiado a otra relación no se abre', async () => {
    const all = sql("select string_agg(payload, ' ') from (select payload from pro_records union all select payload from pro_plan_versions union all select payload from pro_messages union all select payload from pro_forms) x");
    assert.ok(all.includes('z1.')); assert.ok(!/Privado|Avena|cena|Báscula/.test(all));
    const { unseal, seal } = await import('../src/services/proVault.js'), payload = seal('a', 'record', 'x', { text: 'hola' });
    assert.deepEqual(unseal('a', 'record', 'x', payload), { text: 'hola' }); assert.throws(() => unseal('b', 'record', 'x', payload)); assert.throws(() => unseal('a', 'record', 'y', payload));
  });
  test('la llave pública y una sesión normal no llegan a ninguna tabla ni función', () => {
    for (const role of ['anon', 'authenticated']) {
      assert.equal(sql(`select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'pro\\_%' and c.relkind='r' and (has_table_privilege('${role}', c.oid, 'select') or not c.relrowsecurity)`), '0');
      assert.equal(sql(`select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'pro\\_%' and has_function_privilege('${role}', oid, 'execute')`), '0');
    }
  });
  test('mensajes, solicitudes y seguimiento', async () => {
    await ok('nora', 'message', { id: id(), link: anaNora, kind: 'text', text: 'Buen avance' }); await no('nora', 'message', { id: id(), link: anaNora, kind: 'help', text: 'x' }, 'PRO_INVALID'); await no('nora', 'message', { id: id(), link: anaNora, kind: 'text', text: 'x' }, 'PRO_MFA', 'aal1');
    const thread = await ok<{ messages: Array<{ id: string; kind: string; text: string; mine: boolean }> }>('ana', 'messages', { id: anaNora }); assert.ok(thread.messages.some((one) => one.text === 'Buen avance' && !one.mine));
    await ok('nora', 'request/close', { id: thread.messages.find((one) => one.kind === 'request')!.id, accept: true });
    const form = (await ok<{ forms: Array<{ id: string }> }>('ana', 'mine')).forms[0], answer = { form: form.id, day: today, answers: { q: 'Bien' } };
    await ok('ana', 'answer', { id: id(), ...answer }); await ok('ana', 'answer', { id: id(), ...answer }); assert.equal(sql(`select count(*) from pro_answers`), '1', 'contestar dos veces no duplica');
    assert.equal((await ok<{ answers: Array<{ answers: { q: string } }> }>('nora', 'answers', { id: anaNora })).answers[0].answers.q, 'Bien');
  });
  test('agenda: nadie confirma por el otro lado y no hay empalmes', async () => {
    const starts = new Date(Date.now() + 5 * 3_600_000).toISOString(), base = { link: anaNora, starts, minutes: 45, timezone: 'America/Mexico_City', modality: 'remote' }, one = id();
    await no('ana', 'appointment', { id: id(), ...base, state: 'confirmed' }, 'PRO_INVALID');
    await ok('ana', 'appointment', { id: one, ...base, state: 'requested', note: 'Revisión' }); await no('ana', 'appointment', { id: one, state: 'confirmed' }, 'PRO_INVALID');
    await ok('nora', 'appointment', { id: one, state: 'confirmed' }); await no('nora', 'appointment', { id: id(), ...base, state: 'proposed' }, 'PRO_BUSY');
    const answer = await app.inject({ method: 'GET', url: '/v1/pro/remind' }); assert.equal(answer.statusCode, 401);
    const agenda = await ok<{ appointments: Array<{ note: string; state: string }> }>('nora', 'agenda', { from: new Date().toISOString(), to: new Date(Date.now() + 9e7).toISOString() }); assert.equal(agenda.appointments[0].note, 'Revisión');
    await ok('ana', 'appointment', { id: one, state: 'cancelled' }); await no('ana', 'appointment', { id: one, state: 'requested', starts, minutes: 30 }, 'PRO_CLOSED');
  });
  test('recepción agenda, pero no ve expedientes ni notas', async () => {
    await no('otra', 'org', { do: 'create', name: 'Clínica', kind: 'clinic' }, 'PRO_PLAN_LIMIT'); sql(`update pro_profiles set plan='clinic' where user_id='${people.otra}'`);
    const org = (await ok<{ id: string }>('otra', 'org', { do: 'create', name: 'Clínica Norte', kind: 'clinic' })).id;
    await ok('otra', 'org', { id: org, do: 'add', username: 'recepcion', role: 'assistant' }); await no('recepcion', 'org', { id: org }, 'PRO_ORG'); await ok('recepcion', 'org', { id: org, do: 'join' });
    const { url } = await ok<{ url: string }>('otra', 'invite', { kinds: ['nutrition'], scopes: ['basics'], org }), token = url.split('#')[1], relation = (await ok<{ id: string }>('beto', 'accept', { token, kinds: ['nutrition'], scopes: ['basics'], agree: true, version: 1 })).id;
    await ok('recepcion', 'appointment', { id: id(), link: relation, state: 'proposed', starts: new Date(Date.now() + 9e7).toISOString(), minutes: 30, timezone: 'America/Mexico_City', modality: 'in_person', note: 'Nota clínica' });
    const range = { from: new Date().toISOString(), to: new Date(Date.now() + 2e8).toISOString(), org }, agenda = await ok<{ appointments: Array<{ note: string; name: string }> }>('recepcion', 'agenda', range);
    assert.equal(agenda.appointments.length, 1); assert.equal(agenda.appointments[0].note, '');
    await no('recepcion', 'shared', { id: relation }, 'PRO_ONLY'); await no('recepcion', 'records', { id: relation }, 'PRO_ONLY'); await no('recepcion', 'messages', { id: relation }, 'PRO_LINK'); await no('nora', 'agenda', range, 'PRO_ORG'); await no('nora', 'org', { id: org }, 'PRO_ORG');
    await no('recepcion', 'org', { id: org, do: 'add', username: 'jefa', role: 'assistant' }, 'PRO_ORG');
  });
  test('coordinación: sólo objetivos y resúmenes, y sólo si la persona la activó con los dos', async () => {
    await ok('nora', 'record', { id: id(), link: anaNora, area: 'nutrition', kind: 'goal', team: true, day: today, value: { text: 'Más proteína' } });
    await ok('ana', 'share', { id: anaNora, scopes: ['basics', 'diet', 'meals', 'team'], version: 1 }); assert.equal((await ok<{ team: unknown[] }>('tono', 'records', { id: anaTono })).team.length, 0);
    await ok('ana', 'share', { id: anaTono, scopes: ['workouts', 'team'], version: 1 });
    const { team } = await ok<{ team: Array<{ kind: string; value: { text: string } }> }>('tono', 'records', { id: anaTono }); assert.deepEqual(team.map((one) => [one.kind, one.value.text]), [['goal', 'Más proteína']]);
  });
  test('VITACOACH propone y el profesional decide', async () => {
    await no('beto', 'propose', { id: id(), kind: 'nutrition', title: 'x', detail: 'y' }, 'PRO_PLAN'); const before = sql('select count(*) from pro_plan_versions'), proposal = id();
    await ok('ana', 'propose', { id: proposal, kind: 'nutrition', title: 'Cambiar cena', detail: 'Pescado por pollo' });
    const { proposals } = await ok<{ proposals: Array<{ title: string; state: string }> }>('nora', 'proposals', { id: anaNora }); assert.deepEqual([proposals[0].title, proposals[0].state], ['Cambiar cena', 'open']);
    await no('tono', 'proposals', { id: anaNora, decide: proposal, accept: true }, 'PRO_LINK'); await ok('nora', 'proposals', { id: anaNora, decide: proposal, accept: true }); assert.equal(sql('select count(*) from pro_plan_versions'), before, 'aprobar no cambia el plan solo');
  });
  test('archivos: tipo comprobado, dirección temporal y nadie ajeno', async () => {
    const { path } = await ok<{ path: string }>('ana', 'file/upload', { folder: 'link', link: anaNora, type: 'image/jpeg', data: jpg }); assert.match((await ok<{ url: string }>('nora', 'file', { path })).url, /token=/);
    for (const who of ['tono', 'otra', 'beto', 'admin']) await no(who, 'file', { path }, 'PRO_FILE'); await no('beto', 'file/upload', { folder: 'link', link: anaNora, type: 'image/jpeg', data: jpg }, 'PRO_LINK');
    await no('ana', 'file/upload', { folder: 'link', link: anaNora, type: 'application/pdf', data: jpg }, 'PRO_FILE'); assert.equal((await send('ana', 'file', { path: `link/${anaNora}/../../x.jpg` })).status, 400);
    const document = sql(`select file from pro_credentials where user_id='${people.nora}' limit 1`); await ok('admin', 'file', { path: document }); await no('tono', 'file', { path: document }, 'PRO_FILE');
  });
  test('usos secundarios apagados', async () => {
    const template = id(); await ok('nora', 'template', { id: template, kind: 'meal', title: 'Base', value: diet() }); await no('nora', 'contribute', { id: id(), template, version: 1 }, 'PRO_SECONDARY_OFF'); assert.equal(sql('select count(*) from pro_contributions'), '0');
    await no('tono', 'template', { remove: template }, '' as string).catch(() => undefined); assert.equal(sql(`select count(*) from pro_templates where id='${template}'`), '1', 'nadie borra la plantilla de otro');
  });
  test('la página pública sólo existe si la activó, y no muestra contacto', async () => {
    const { code } = (await ok<{ profile: { code: string } }>('nora', 'me')).profile; assert.equal((await app.inject(`/profesional/${code}`)).statusCode, 404);
    await ok('nora', 'profile', { kinds: ['nutrition'], card: { name: 'Lic. nora', phone: '3312345678', bio: '<b>hola</b>' }, openCode: true });
    const page = await app.inject(`/profesional/${code}`); assert.equal(page.statusCode, 200); assert.match(page.body, /1234567/); assert.ok(!page.body.includes('3312345678') && !page.body.includes('<b>hola'));
    const request = await ok<{ id: string; state: string }>('beto', 'accept', { code, kinds: ['nutrition'], scopes: ['basics'], agree: true, version: 1 }); assert.equal(request.state, 'requested'); await no('nora', 'shared', { id: request.id }, 'PRO_LINK'); await ok('nora', 'request', { id: request.id, accept: true }); await ok('nora', 'shared', { id: request.id });
  });
  test('terminar la relación corta todo y deja el historial a la persona', async () => {
    await ok('ana', 'unlink', { id: anaNora }); await ok('ana', 'unlink', { id: anaNora });
    for (const path of ['shared', 'records', 'messages', 'answers', 'proposals']) await no('nora', path, { id: anaNora }, 'PRO_LINK');
    assert.equal((await ok<{ patients: Array<{ id: string }> }>('nora', 'patients')).patients.some((one) => one.id === anaNora), false);
    assert.ok((await ok<{ messages: unknown[] }>('ana', 'messages', { id: anaNora })).messages.length); await no('ana', 'message', { id: id(), link: anaNora, kind: 'text', text: 'x' }, 'PRO_LINK');
    const mine = await ok<{ plans: Array<{ kind: string }> }>('ana', 'mine'); assert.deepEqual(mine.plans.map((one) => one.kind), ['training'], 'el otro profesional sigue');
    const copy = await ok<{ plans: unknown[]; records: Array<{ value: unknown }>; consents: unknown[]; views: Array<{ by: string }> }>('ana', 'export'); assert.ok(copy.plans.length >= 3 && copy.consents.length && copy.views.some((one) => one.by === 'Lic. nora')); assert.ok(copy.records.every((one) => one.value === null), 'lo que el profesional no compartió se pide a él');
  });
  test('suspender corta el acceso al momento', async () => {
    await ok('tono', 'shared', { id: anaTono }); await ok('admin', 'staff/decide', { id: people.tono, state: 'suspended', reason: 'Prueba' }); await no('tono', 'shared', { id: anaTono }, 'PRO_SUSPENDED'); await no('tono', 'patients', {}, 'PRO_SUSPENDED');
  });
  test('la ayuda para redactar está apagada mientras no se apruebe su evaluación', async () => {
    await no('nora', 'draft', { task: 'message', text: 'Recordarle que anote su cena.' }, 'PRO_DRAFTS_OFF');
  });

  // ── Expedientes: exportar, respaldar, restaurar y borrar ──
  const open = <T,>({ text }: { text: string }) => JSON.parse(text) as T;
  type Case = { id: string; name: string; state: string; records: Array<{ id: string; kind: string; value: { text?: string; file?: { path: string } } }>; plans: Array<{ id: string; version: number }> };
  test('expedientes: se exportan, sobreviven al fin de la relación, se restauran en otra cuenta y se borran con confirmación', async () => {
    const who = Object.fromEntries(['dora', 'dora2', 'pepe'].map((name) => [name, id()])); Object.assign(people, who);
    for (const [name, user] of Object.entries(who)) { sql(`insert into auth.users (id, email) values ('${user}', '${name}@demo.test')`); sql(`insert into public.profiles (id, preferred_name, profile_data) values ('${user}', '${name}', '${JSON.stringify({ appSnapshot: { profile: { fullName: `${name} de prueba`, dateOfBirth: birth(30) } } })}') on conflict (id) do update set profile_data = excluded.profile_data`); }
    for (const pro of ['dora', 'dora2']) await verify(pro, ['nutrition']);
    const relation = await link('dora', 'pepe', ['nutrition'], ['basics']);
    const { path } = await ok<{ path: string }>('dora', 'file/upload', { folder: 'link', link: relation, type: 'image/jpeg', data: jpg }), note = id(), fixed = id();
    await ok('dora', 'record', { id: note, link: relation, area: 'nutrition', kind: 'note', day: today, value: { text: 'Secreto clínico' } });
    await ok('dora', 'record', { id: fixed, link: relation, area: 'nutrition', kind: 'note', replaces: note, day: today, value: { text: 'Secreto corregido' } });
    await ok('dora', 'record', { id: id(), link: relation, area: 'nutrition', kind: 'document', day: today, value: { title: 'Estudio', file: { path, name: 'a.jpg', type: 'image/jpeg' } } });
    const { plan } = await publish('dora', relation, 'nutrition'); await ok('dora', 'template', { id: id(), kind: 'meal', title: 'Mi plantilla', value: diet() });

    // Nadie más lo abre, ni la persona, ni sin segundo paso.
    for (const other of ['nora', 'pepe']) { await no(other, 'case', { id: relation }, other === 'nora' ? 'PRO_LINK' : 'PRO_ONLY'); await no(other, 'case/plan', { id: relation, plan, version: 1 }, other === 'nora' ? 'PRO_PLAN' : 'PRO_ONLY'); }
    await no('dora', 'case', { id: relation }, 'PRO_MFA', 'aal1'); await no('dora', 'case/erase', { ids: [relation], word: 'BORRAR' }, 'PRO_MFA', 'aal1');

    await ok('pepe', 'unlink', { id: relation });
    await no('dora', 'records', { id: relation }, 'PRO_LINK'); await no('dora', 'shared', { id: relation }, 'PRO_LINK');
    const sealed = await ok<{ text: string; seal: string; files: null }>('dora', 'case', { id: relation }), file = open<Case>(sealed);
    assert.equal(file.state, 'ended'); assert.equal(file.records.length, 3); assert.ok(file.records.some(({ value }) => value.text === 'Secreto corregido'));
    await ok('dora', 'file', { path }); await no('nora', 'file', { path }, 'PRO_FILE'); await no('dora', 'file/upload', { folder: 'link', link: relation, type: 'image/jpeg', data: jpg }, 'PRO_LINK');
    const planPart = await ok<{ text: string; seal: string }>('dora', 'case/plan', { id: relation, plan, version: 1 }), base = await ok<{ text: string; seal: string }>('dora', 'backup'), [template] = open<{ templates: string[] }>(base).templates, templatePart = await ok<{ text: string; seal: string }>('dora', 'backup', { template });
    await no('nora', 'backup', { template }, 'PRO_INVALID');

    // La cuenta no se borra sin decidir antes sobre los expedientes.
    const leave = (name: string, query = '') => app.inject({ method: 'DELETE', url: `/v1/auth/account${query}`, headers: { authorization: `Bearer ${sign({ sub: people[name], role: 'authenticated', aal: 'aal1' })}` } });
    const stopped = await leave('dora'); assert.equal(stopped.statusCode, 409); assert.equal(stopped.json().code, 'PRO_CASES'); assert.equal(sql(`select count(*) from public.pro_records where link_id = '${relation}'`), '3');

    // Mientras sigue viva, restaurar no la duplica; un respaldo cambiado se rechaza.
    assert.equal((await ok<{ skipped: boolean }>('dora', 'restore', { text: sealed.text, seal: sealed.seal })).skipped, true);
    await no('dora2', 'restore', { text: sealed.text.replace('Secreto', 'Otro'), seal: sealed.seal }, 'PRO_BACKUP');
    const { path: copy } = await ok<{ path: string }>('dora2', 'file/upload', { folder: 'archive', type: 'image/jpeg', data: jpg }); await no('dora', 'file', { path: copy }, 'PRO_FILE');
    await no('dora2', 'restore', { text: sealed.text, seal: sealed.seal, files: { [path]: `archive/${people.dora}/${id()}.jpg` } }, 'PRO_INVALID');
    for (let turn = 0; turn < 2; turn += 1) { await ok('dora2', 'restore', { text: sealed.text, seal: sealed.seal, files: turn ? {} : { [path]: copy } }); await ok('dora2', 'restore', planPart); await ok('dora2', 'restore', templatePart); }
    assert.equal(sql(`select count(*) from public.pro_archive where pro = '${people.dora2}'`), '2'); assert.ok(!sql(`select payload || label from public.pro_archive where pro = '${people.dora2}'`).includes('Secreto'));
    assert.equal((await ok<{ templates: unknown[] }>('dora2', 'templates')).templates.length, 1);
    const { cases } = await ok<{ cases: Array<{ id: string; state: string; name: string; records: number; plans: number }> }>('dora2', 'cases'); assert.deepEqual(cases.map(({ id: one, state, name, records, plans }) => [one, state, name, records, plans]), [[relation, 'restored', 'pepe de prueba', 3, 1]]);
    const again = await ok<{ text: string; files: Record<string, string> }>('dora2', 'case', { id: relation }); assert.equal(again.text, sealed.text); assert.deepEqual(again.files, { [path]: copy }); assert.equal((await ok<{ text: string }>('dora2', 'case/plan', { id: relation, plan, version: 1 })).text, planPart.text);

    // La persona acepta de nuevo y su expediente pasa a la relación nueva, una sola vez.
    const fresh = await link('dora2', 'pepe', ['nutrition'], ['basics']);
    await no('dora', 'case/adopt', { id: relation, link: fresh }, 'PRO_LINK');
    assert.deepEqual(await ok('dora2', 'case/adopt', { id: relation, link: fresh }), { added: 3, left: 0 }); assert.deepEqual(await ok('dora2', 'case/adopt', { id: relation, link: fresh }), { added: 0, left: 0 });
    assert.deepEqual(await ok('dora2', 'case/adopt', { id: relation, link: fresh, plan, version: 1 }), { added: 1, left: 0 });
    const { records } = await ok<{ records: Array<{ id: string; replaces: string | null; shared: boolean; value: { text?: string; file?: { path: string } } }> }>('dora2', 'records', { id: fresh }); assert.ok(records.some(({ replaces, value }) => value.text === 'Secreto corregido' && records.some((one) => one.id === replaces))); assert.ok(records.some(({ value }) => value.file?.path === copy)); assert.ok(records.every((one) => !one.shared));
    assert.equal((await ok<{ plans: unknown[] }>('pepe', 'mine')).plans.length, 0);

    // Borrar: la palabra también la exige el servidor, y sólo borra lo propio.
    await no('dora', 'case/erase', { ids: [relation], word: 'borrar' }, 'PRO_CONFIRM');
    assert.deepEqual(await ok('nora', 'case/erase', { ids: [relation], word: 'BORRAR' }), { erased: 0 }); assert.equal(sql(`select count(*) from public.pro_records where link_id = '${relation}'`), '3');
    assert.deepEqual(await ok('dora', 'case/erase', { ids: [relation], word: 'BORRAR' }), { erased: 1 });
    assert.equal(sql(`select (select count(*) from public.pro_records where link_id = '${relation}') + (select count(*) from public.pro_plans where link_id = '${relation}')`), '0'); assert.equal((await ok<{ cases: unknown[] }>('dora', 'cases')).cases.length, 0);
    assert.ok(Number(sql(`select count(*) from public.pro_consents where link_id = '${relation}'`)) > 0); await no('dora', 'file', { path: 'link/' + relation + '/' + id() + '.pdf' }, 'PRO_FILE').catch(() => undefined);
    // Decidido: la cuenta se va completa, sin dejar nada de sus expedientes.
    const { requireSupabase } = await import('../src/services/supabase.js');
    const { path: credential } = (await ok<{ credentials: Array<{ file: string }> }>('dora', 'me')).credentials.map(({ file: path }) => ({ path }))[0]!, kept = async (one: string) => !(await requireSupabase().storage.from('pro-files').createSignedUrl(one, 60)).error;
    assert.equal(await kept(path), false); assert.equal(await kept(credential), true);
    const gone = await leave('dora'); assert.equal(gone.statusCode, 200, gone.body); assert.equal(sql(`select count(*) from auth.users where id = '${people.dora}'`), '0'); assert.equal(await kept(credential), false);
    assert.deepEqual(await ok('dora2', 'case/erase', { ids: [fresh, relation], word: 'BORRAR' }), { erased: 2 }); assert.equal((await ok<{ patients: unknown[] }>('dora2', 'patients')).patients.length, 0);
    await link('dora2', 'pepe', ['nutrition'], ['basics']); assert.equal((await leave('dora2')).statusCode, 409); assert.equal((await leave('dora2', '?expedientes=borrar')).statusCode, 200); assert.equal(sql(`select count(*) from public.pro_profiles where user_id = '${people.dora2}'`), '0'); assert.equal(sql(`select count(*) from auth.users where id = '${people.pepe}'`), '1');
    assert.equal(sql(`select has_function_privilege('authenticated', 'public.pro_erase(uuid, jsonb)', 'execute') or has_function_privilege('anon', 'public.pro_case(uuid, jsonb)', 'execute') or has_table_privilege('authenticated', 'public.pro_archive', 'select')`), 'f');
  });
});
