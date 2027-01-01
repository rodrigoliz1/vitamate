import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { randomUUID as id } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test, { after, before, describe } from 'node:test';
import type { FastifyInstance } from 'fastify';

// Contra un Postgres de verdad, con personas ficticias. Necesita: sh supabase/local/start.sh. Sin él se omite, y se avisa.
const bin = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@18/bin', port = process.env.PGPORT ?? '54329';
const env = { ...process.env, LC_ALL: 'en_US.UTF-8', PGPORT: port, PGHOST: 'localhost', PGUSER: 'postgres', PGOPTIONS: '-c client_min_messages=error' };
const psql = (database: string, ...args: string[]) => execFileSync(`${bin}/psql`, ['-X', '-q', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ready = existsSync(`${bin}/psql`) && (() => { try { psql('postgres', '-c', 'select 1'); return true; } catch { return false; } })();
const DB = 'vita_nudge_test', root = fileURLToPath(new URL('../../../supabase/', import.meta.url));

describe('avisos inteligentes, de punta a punta', { skip: ready ? false : 'sin Postgres local (sh supabase/local/start.sh)' }, () => {
  let app: FastifyInstance, local: { listen(port: number): Promise<unknown>; close(): Promise<unknown> | void }, sign: (claims: Record<string, unknown>) => string;
  let sendNudges: typeof import('../src/services/nudgePush.js').sendNudges;
  const ana = id(), beto = id(), caro = id(), sql = (text: string) => psql(DB, '-Atc', text).trim();
  const at = (hour: number, day = 6) => new Date(`2027-01-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:07:00-06:00`);
  const out: Array<{ token: string; title: string; path?: string; nudge?: string }> = [];
  const send = async (input: { token: string; title: string; path?: string; nudge?: string }) => { out.push(input); return { status: 200 }; };

  before(async () => {
    psql('postgres', '-c', `drop database if exists ${DB} with (force)`); psql('postgres', '-c', `create database ${DB}`);
    psql(DB, '-f', `${root}local/stubs.sql`);
    for (const file of readdirSync(`${root}migrations`).filter((name) => name.endsWith('.sql')).sort()) psql(DB, '-f', `${root}migrations/${file}`);
    psql(DB, '-f', `${root}migrations/202701010054_smart_nudges.sql`);
    const server = await import('../../../supabase/local/server.mjs' as string), where = 54398;
    local = server.createLocal({ database: DB, port, host: 'localhost', user: 'postgres' }); await local.listen(where); sign = server.signToken;
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${where}`, SUPABASE_SERVICE_ROLE_KEY: server.SERVICE_KEY, SUPABASE_PUBLISHABLE_KEY: server.ANON_KEY, SUPABASE_ANON_KEY: server.ANON_KEY });
    for (const [user, name, level] of [[ana, 'Ana', 2], [beto, 'Beto', 0], [caro, 'Caro', 1]] as const) {
      sql(`insert into auth.users (id, email) values ('${user}', '${name}@demo.test')`);
      sql(`insert into public.profiles (id, preferred_name) values ('${user}', '${name}') on conflict (id) do update set preferred_name = excluded.preferred_name`);
      sql(`insert into public.notification_devices (user_id, platform, device_token, timezone, nudges, last_seen_at) values ('${user}', 'ios', 'token-${name}', 'America/Mexico_City', ${level}, '2027-01-06T10:00:00-06:00')`);
      for (const day of [3, 4, 5]) sql(`insert into public.lingo_events (user_id, id, day, payload, created_at) values ('${user}', '${id()}', '2027-01-0${day}', '{"done": true}', '2027-01-0${day}T18:00:00-06:00')`);
    }
    ({ sendNudges } = await import('../src/services/nudgePush.js'));
    const { buildApp } = await import('../src/app.js'); app = await buildApp({ logger: false });
  });
  after(async () => { await app?.close(); await local?.close(); });

  test('de madrugada no sale nada', async () => { assert.equal(await sendNudges(at(3), send as never, true), 0); });
  test('la racha en juego llega a quien lo permite, una sola vez', async () => {
    const both = await Promise.all([sendNudges(at(19), send as never, true), sendNudges(at(19), send as never, true)]);
    assert.equal(both[0] + both[1], 2); assert.deepEqual(out.map(({ token }) => token).sort(), ['token-Ana', 'token-Caro']);
    assert.ok(out.every(({ path, nudge }) => path === '/vitalingo' && nudge));
    assert.equal(sql(`select string_agg(distinct kind, ',') from public.nudges`), 'lingo_risk');
  });
  test('después de uno hay descanso, y el nivel suave no pasa de uno al día', async () => {
    assert.equal(await sendNudges(at(20), send as never, true), 0);
    assert.equal(sql(`select public.nudge_people('2027-01-06T21:59:00-06:00')::text like '%${caro}%'`), 'f');
  });
  test('si Apple no lo acepta, no cuenta como enviado', async () => {
    const before = sql('select count(*) from public.nudges');
    await sendNudges(at(19, 7), (async () => ({ status: 500 })) as never, true); assert.equal(sql('select count(*) from public.nudges'), before);
  });
  test('abrirlo se anota sólo a su dueña, y la tarea exige su llave', async () => {
    const mine = sql(`select id from public.nudges where user_id = '${ana}'`), open = (user: string) => app.inject({ method: 'POST', url: '/v1/notifications/opened', headers: { authorization: `Bearer ${sign({ sub: user, role: 'authenticated', aal: 'aal1' })}` }, payload: { id: mine } });
    await open(beto); assert.equal(sql(`select opened_at is null from public.nudges where id = '${mine}'`), 't');
    assert.equal((await open(ana)).statusCode, 200); assert.equal(sql(`select opened_at is null from public.nudges where id = '${mine}'`), 'f');
    const tick = (key?: string) => app.inject({ method: 'GET', url: '/v1/notifications/tick', headers: key ? { 'x-nudge-key': key } : {} });
    assert.equal((await tick()).statusCode, 401); assert.equal((await tick('a'.repeat(64))).statusCode, 401);
    const good = await tick(sql('select key from public.nudge_keys')); assert.equal(good.statusCode, 200, good.body);
  });
  test('el teléfono guarda el ritmo elegido', async () => {
    const saved = await app.inject({ method: 'POST', url: '/v1/notifications/devices', headers: { authorization: `Bearer ${sign({ sub: ana, role: 'authenticated', aal: 'aal1' })}` }, payload: { token: 'x'.repeat(64), platform: 'ios', environment: 'production', nudges: 3 } });
    assert.equal(saved.statusCode, 200, saved.body); assert.equal(sql(`select nudges from public.notification_devices where device_token = '${'x'.repeat(64)}'`), '3');
  });
});
