import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID as id } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test, { after, before, describe } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { lingoOrder, lingoProgress, lingoWeek, type LingoEvent } from '@vitamate/domain/lingo';
import { lingoHistory } from '../../../packages/domain/tests/lingo-history.js';

// Contra un Postgres de verdad, con personas ficticias. Necesita: sh supabase/local/start.sh. Sin él se omite, y se avisa.
const bin = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@18/bin', port = process.env.PGPORT ?? '54329';
const env = { ...process.env, LC_ALL: 'en_US.UTF-8', PGPORT: port, PGHOST: 'localhost', PGUSER: 'postgres', PGOPTIONS: '-c client_min_messages=error' };
const psql = (database: string, ...args: string[]) => execFileSync(`${bin}/psql`, ['-X', '-q', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 });
const ready = existsSync(`${bin}/psql`) && (() => { try { psql('postgres', '-c', 'select 1'); return true; } catch { return false; } })();
const DB = 'vita_lingo_test', root = fileURLToPath(new URL('../../../supabase/', import.meta.url));

describe('VitaLingo contra la base', { skip: ready ? false : 'sin Postgres local (sh supabase/local/start.sh)' }, () => {
  let app: FastifyInstance, local: { listen(port: number): Promise<unknown>; close(): Promise<unknown> | void }, sign: (claims: Record<string, unknown>) => string;
  const ana = id(), beto = id(), sql = (text: string) => psql(DB, '-Atc', text).trim();
  const call = async (user: string, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => { sql('delete from public.api_rate_limit_windows'); const reply = await app.inject({ method, url, headers: { authorization: `Bearer ${sign({ sub: user, role: 'authenticated', aal: 'aal1' })}` }, ...(payload ? { payload: payload as object } : {}) }); return { status: reply.statusCode, body: reply.json() }; };
  const today = new Date().toISOString().slice(0, 10);
  // Se corre a fechas recientes: el servidor no acepta nada del futuro ni de hace más de 400 días.
  const recent = (events: LingoEvent[]) => { const last = Math.max(...events.map(({ at }) => Date.parse(at))), move = Math.ceil((last - Date.now() + 3_600_000) / 86_400_000) * 86_400_000; return events.map((event) => { const at = new Date(Date.parse(event.at) - move).toISOString(); return { ...event, at, day: at.slice(0, 10) }; }); };
  const league = (user: string) => JSON.parse(sql(`select json_build_object('xp', total_xp, 'tier', tier, 'week', week_xp) from public.lingo_profiles where user_id = '${user}'`)) as unknown;
  const expected = (events: LingoEvent[]) => { const state = lingoProgress(events, today); return { xp: state.xp, tier: state.league.tier, week: state.league.xp }; };

  before(async () => {
    psql('postgres', '-c', `drop database if exists ${DB} with (force)`); psql('postgres', '-c', `create database ${DB}`);
    psql(DB, '-f', `${root}local/stubs.sql`);
    for (const file of readdirSync(`${root}migrations`).filter((name) => name.endsWith('.sql')).sort()) psql(DB, '-f', `${root}migrations/${file}`);
    psql(DB, '-f', `${root}migrations/202701020059_lingo2_engine.sql`);
    const server = await import('../../../supabase/local/server.mjs' as string), where = 54396;
    local = server.createLocal({ database: DB, port, host: 'localhost', user: 'postgres' }); await local.listen(where); sign = server.signToken;
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${where}`, SUPABASE_SERVICE_ROLE_KEY: server.SERVICE_KEY, SUPABASE_PUBLISHABLE_KEY: server.ANON_KEY, SUPABASE_ANON_KEY: server.ANON_KEY });
    for (const user of [ana, beto]) sql(`insert into auth.users (id, email) values ('${user}', '${user}@demo.test')`);
    const { buildApp } = await import('../src/app.js'); app = await buildApp({ logger: false });
  });
  after(async () => { await app?.close(); await local?.close(); });

  const events = recent(lingoHistory(21, 700, { perDay: 9 })).filter(({ kind }) => kind !== 'exam');
  test('en desorden y de dos teléfonos, la liga queda igual que calculando todo', async () => {
    const valid: LingoEvent[] = [], send = async (list: LingoEvent[]) => { const reply = await call(ana, 'POST', '/v1/lingo/events', { events: list }); assert.equal(reply.status, 200, JSON.stringify(reply.body)); valid.push(...list.filter((event) => (reply.body.accepted as string[]).includes(event.id))); };
    const ordered = [...events].sort(lingoOrder), one = ordered.filter((_, index) => index % 4), two = ordered.filter((_, index) => !(index % 4));
    for (let at = 0; at < one.length; at += 50) await send(one.slice(at, at + 50));
    assert.deepEqual(league(ana), expected(valid)); for (let at = 0; at < two.length; at += 50) await send(two.slice(at, at + 50));
    assert.ok(valid.length > 500, `sólo ${valid.length} válidos`); assert.deepEqual(league(ana), expected(valid));
    await send(one.slice(0, 20)); assert.equal(Number(sql(`select count(*) from public.lingo_events where user_id = '${ana}'`)), new Set(valid.map((event) => event.id)).size);
    assert.ok(Number(sql(`select jsonb_array_length(points) from public.lingo_summaries where user_id = '${ana}'`)) <= 2);
    assert.equal(sql(`select week from public.lingo_profiles where user_id = '${ana}'`), lingoWeek(today));
  });
  test('dos envíos a la vez no pierden nada en el resumen', async () => {
    const list = recent(lingoHistory(22, 200)).filter(({ kind }) => kind !== 'exam').sort(lingoOrder), parts = [0, 1, 2, 3].map((part) => list.filter((_, index) => index % 4 === part).slice(0, 45));
    const replies = await Promise.all(parts.map((part) => call(beto, 'POST', '/v1/lingo/events', { events: part }))), taken = new Set(replies.flatMap(({ body }) => body.accepted as string[]));
    await call(beto, 'GET', `/v1/lingo/board?day=${today}`); assert.deepEqual(league(beto), expected(parts.flat().filter((event) => taken.has(event.id))));
  });
  test('una app anterior recibe sólo lo que entiende y su cursor no se atora', async () => {
    const pull = async (extra: string) => { const got: LingoEvent[] = []; for (let since = 0, more = true; more;) { const { body } = await call(ana, 'GET', `/v1/lingo?since=${since}${extra}`); got.push(...body.events); assert.ok(body.cursor > since || !body.more); since = body.cursor; more = body.more; } return got; };
    const old = await pull(''), full = await pull('&edition=2'); assert.ok(old.length > 200 && old.length < full.length); assert.ok(old.every((event) => event.edition === undefined)); assert.equal(full.length, Number(sql(`select count(*) from public.lingo_events where user_id = '${ana}'`)));
  });
  const item = (code: string, skill: string) => ({ id: code, skill, type: 'choice', prompt: code, options: ['a', 'b', 'c'], points: 1 }), skills = ['read', 'listen', 'speak', 'write'];
  const paper = (exam: string, version: number, level: string, kind: string, count: number, each?: object) => { const items = skills.flatMap((skill) => Array.from({ length: count }, (_, index) => item(`${skill[0]}${index}`, skill))); sql(`insert into public.lingo_exam_papers values ('${exam}', ${version}, '${JSON.stringify({ schema: 1, exam, lang: 'en', level, kind, version, items, ...(each ? { each } : {}) })}', '${JSON.stringify(Object.fromEntries(items.map(({ id: code }) => [code, { answer: 1 }])))}')`); };
  const start = (user: string, exam: string, skip?: string[]) => call(user, 'POST', '/v1/lingo/exams', { course: 'es-en', exam, ...(skip ? { skip } : {}) });
  const answer = (body: { paper: { items: Array<{ id: string }> } }, value: number) => ({ day: today, answers: Object.fromEntries(body.paper.items.map(({ id: code }) => [code, value])) });
  test('cerrado para todos salvo quien prueba', async () => {
    paper('en2.e001', 1, 'A1', 'control', 6, { read: 2, listen: 2, speak: 2, write: 2 });
    assert.deepEqual((await call(ana, 'GET', '/v1/lingo/editions')).body, { editions: [] }); assert.equal((await start(ana, 'en2.e001')).status, 404);
    sql(`insert into public.lingo_editions (course, testers) values ('es-en', array['${ana}']::uuid[])`);
    assert.deepEqual((await call(ana, 'GET', '/v1/lingo/editions')).body, { editions: [{ course: 'es-en', packs: [] }] }); assert.deepEqual((await call(beto, 'GET', '/v1/lingo/editions')).body, { editions: [] });
    assert.equal((await start(beto, 'en2.e001')).status, 404); assert.equal((await call(ana, 'POST', '/v1/lingo/exams', { course: 'es-fr', exam: 'en2.e001' })).status, 404);
  });
  test('un control saca preguntas nuevas, no manda respuestas y reprobar hace esperar', async () => {
    const first = await start(ana, 'en2.e001'); assert.equal(first.body.paper.items.length, 8); assert.ok(!/"key"|"answer"|"each"/.test(JSON.stringify(first.body)));
    assert.equal((await start(ana, 'en2.e001')).body.id, first.body.id, 'retomar da el mismo');
    assert.equal((await call(beto, 'POST', `/v1/lingo/exams/${first.body.id}`, answer(first.body, 1))).status, 404, 'nadie entrega el de otra persona');
    const failed = await call(ana, 'POST', `/v1/lingo/exams/${first.body.id}`, answer(first.body, 0)); assert.equal(failed.body.result.passed, false);
    assert.equal((await call(ana, 'POST', `/v1/lingo/exams/${first.body.id}`, answer(first.body, 1))).body.result.passed, false, 'no se puede corregir después'); assert.equal((await start(ana, 'en2.e001')).status, 409);
    sql(`update public.lingo_exams set started_at = started_at - interval '4 days', submitted_at = submitted_at - interval '4 days'`);
    const again = await start(ana, 'en2.e001'), seen = new Set(first.body.paper.items.map((one: { id: string }) => one.id)); assert.ok(again.body.paper.items.every((one: { id: string }) => !seen.has(one.id)));
    const before = league(ana) as { xp: number }, passed = await call(ana, 'POST', `/v1/lingo/exams/${again.body.id}`, answer(again.body, 1)); assert.equal(passed.body.result.passed, true); assert.ok((league(ana) as { xp: number }).xp > before.xp);
    await call(ana, 'POST', `/v1/lingo/exams/${again.body.id}`, answer(again.body, 1)); assert.equal(sql(`select count(*) from public.lingo_events where payload->>'kind' = 'exam'`), '1');
    const { body } = await call(ana, 'GET', '/v1/lingo?since=0&edition=2'); assert.ok(body.events.length);
  });
  test('sólo el examen C2 da diploma y dice qué habilidades se evaluaron', async () => {
    paper('en2.e066', 1, 'C2', 'level', 5); const open = await start(ana, 'en2.e066', ['speak']); await call(ana, 'POST', `/v1/lingo/exams/${open.body.id}`, answer(open.body, 1));
    assert.equal(sql(`select string_agg(k, ',' order by k) from public.lingo_diplomas, jsonb_object_keys(skills) k`), 'listen,read,write');
  });
  test('una corrección se recibe una vez; las tablas están cerradas; borrar quita todo', async () => {
    for (let time = 0; time < 2; time += 1) assert.equal((await call(ana, 'POST', '/v1/lingo/reports', { course: 'es-en', item: 'en2.s00410', answer: 'May I have a coffee?' })).status, 200);
    assert.equal(sql('select count(*) from public.lingo_reports'), '1');
    for (const table of ['summaries', 'editions', 'exam_papers', 'exams', 'diplomas', 'reports']) for (const role of ['anon', 'authenticated']) assert.equal(sql(`select has_table_privilege('${role}', 'public.lingo_${table}', 'select')`), 'f');
    for (const call of ['lingo_log(uuid, text, uuid, integer)', 'lingo_erase(uuid)']) assert.equal(sql(`select has_function_privilege('authenticated', 'public.${call}', 'execute')`), 'f');
    assert.equal((await call(ana, 'DELETE', '/v1/lingo')).status, 200);
    for (const table of ['events', 'summaries', 'profiles', 'exams', 'diplomas', 'reports']) assert.equal(sql(`select count(*) from public.lingo_${table} where user_id = '${ana}'`), '0', table);
    sql(`delete from auth.users where id = '${beto}'`); assert.equal(sql('select count(*) from public.lingo_events'), '0'); assert.equal(sql('select count(*) from public.lingo_summaries'), '0');
  });
});
