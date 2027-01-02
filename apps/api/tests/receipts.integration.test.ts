import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID as id } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test, { after, before, describe } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { arrivedUntil, messageState, type Chat, type ChatMessage, type ChatSummary, type SocialCounts, type SocialNotice } from '@vitamate/domain';

// Entregado, leído, eliminar para mí y borrar avisos, contra un Postgres de verdad. Personas ficticias.
const bin = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@18/bin', port = process.env.PGPORT ?? '54329';
const env = { ...process.env, LC_ALL: 'en_US.UTF-8', PGPORT: port, PGHOST: 'localhost', PGUSER: 'postgres', PGOPTIONS: '-c client_min_messages=error' };
const psql = (database: string, ...args: string[]) => execFileSync(`${bin}/psql`, ['-X', '-q', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ready = existsSync(`${bin}/psql`) && (() => { try { psql('postgres', '-c', 'select 1'); return true; } catch { return false; } })();
const DB = 'vita_receipts_test', root = fileURLToPath(new URL('../../../supabase/', import.meta.url));

describe('acuses y avisos', { skip: ready ? false : 'sin Postgres local (sh supabase/local/start.sh)' }, () => {
  let app: FastifyInstance, local: { listen(port: number): Promise<unknown>; close(): Promise<unknown> | void };
  let sign: (claims: Record<string, unknown>) => string;
  const people = Object.fromEntries(['ana', 'beto', 'caro', 'dani'].map((name) => [name, id()])) as Record<string, string>;
  const sql = (text: string) => psql(DB, '-Atc', text).trim();

  before(async () => {
    psql('postgres', '-c', `drop database if exists ${DB} with (force)`); psql('postgres', '-c', `create database ${DB}`);
    psql(DB, '-f', `${root}local/stubs.sql`);
    for (const file of readdirSync(`${root}migrations`).filter((name) => name.endsWith('.sql')).sort()) psql(DB, '-f', `${root}migrations/${file}`);
    const server = await import('../../../supabase/local/server.mjs' as string);
    const where = 54395;
    local = server.createLocal({ database: DB, port, host: 'localhost', user: 'postgres' }); await local.listen(where);
    sign = server.signToken;
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${where}`, SUPABASE_SERVICE_ROLE_KEY: server.SERVICE_KEY, SUPABASE_PUBLISHABLE_KEY: server.ANON_KEY, SUPABASE_ANON_KEY: server.ANON_KEY, HEALTH_DATA_KEY: Buffer.alloc(32, 7).toString('base64'), PUBLIC_API_URL: 'http://127.0.0.1:3001', NODE_ENV: 'test' });
    for (const [name, user] of Object.entries(people)) {
      sql(`insert into auth.users (id, email) values ('${user}', '${name}@demo.test') on conflict do nothing`);
      sql(`insert into public.profiles (id, preferred_name, profile_data) values ('${user}', '${name}', '${JSON.stringify({ appSnapshot: { profile: { dateOfBirth: `${new Date().getFullYear() - 30}-01-01` } } })}') on conflict (id) do update set profile_data = excluded.profile_data`);
      sql(`insert into public.social_profiles (user_id, username) values ('${user}', '${name}_demo') on conflict (user_id) do update set username = excluded.username`);
      sql(`insert into public.social_keys (user_id, id, public) values ('${user}', '${key(name)}', '${randomBytes(65).toString('base64')}')`);
    }
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
  });
  after(async () => { await app?.close(); await local?.close(); });

  const key = (name: string) => Buffer.from(name.padEnd(16, '.')).toString('hex');
  const b = (size: number) => randomBytes(size).toString('base64');
  async function ask<T = Record<string, unknown>>(who: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, auth?: string) {
    const answer = await app.inject({ method, url: `/v1/${path}`, headers: { authorization: auth ?? `Bearer ${sign({ sub: people[who], role: 'authenticated', aal: 'aal1' })}` }, ...(body === undefined ? {} : { payload: body as object }) });
    return { status: answer.statusCode, body: answer.json() as T & { code?: string } };
  }
  const sealed = (from: string, to: string) => ({ v: 1, s: key(from), n: b(32), i: b(12), c: b(176), w: { [key(from)]: { i: b(12), k: b(48) }, [key(to)]: { i: b(12), k: b(48) } } });
  const write = (from: string, to: string, extra: object = {}) => ask<ChatMessage>(from, 'POST', `social/chats/${people[to]}/messages`, { id: id(), sealed: sealed(from, to), ...extra });
  const chat = async (who: string, other: string) => (await ask<Chat>(who, 'GET', `social/chats/${people[other]}`)).body;
  const chats = async (who: string, path = '') => (await ask<{ chats: ChatSummary[] }>(who, 'GET', `social/chats${path}`)).body.chats;
  const claim = async (who: string) => (await ask<{ notices: SocialNotice[]; counts: SocialCounts }>(who, 'POST', 'social/notices/claim', {})).body;
  const friends = (one: string, two: string) => sql(`insert into public.social_friendships (requester, addressee, status) values ('${people[one]}', '${people[two]}', 'accepted')`);

  const state = async (who: string, other: string, message: string) => { const now = await chat(who, other); return messageState(now.messages.find(({ id: one }) => one === message)!, now.readAt, arrivedUntil(now.messages)); };
  const read = (who: string, other: string, at: string) => ask(who, 'POST', `social/chats/${people[other]}/read`, { at });

  test('una palomita, dos y dos azules, con su hora', async () => {
    friends('ana', 'beto');
    const sent = (await write('ana', 'beto')).body;
    assert.deepEqual(sent.receipt, { arrived: false, seen: false, total: 1, people: [] });
    assert.equal(await state('ana', 'beto', sent.id), 'sent');
    // Que ana vuelva a entrar no cuenta: a quien le tiene que llegar es a beto.
    await claim('ana');
    assert.equal(await state('ana', 'beto', sent.id), 'sent');
    await claim('beto');
    assert.equal(await state('ana', 'beto', sent.id), 'arrived');
    const arrived = (await chat('ana', 'beto')).messages.at(-1)!.receipt!;
    assert.ok(arrived.people[0].deliveredAt && !arrived.people[0].readAt);
    assert.equal((await chats('ana'))[0].last?.receipt?.arrived, true);
    await read('beto', 'ana', sent.createdAt);
    assert.equal(await state('ana', 'beto', sent.id), 'seen');
    const seen = (await chat('ana', 'beto')).messages.at(-1)!.receipt!;
    assert.equal(seen.people[0].deliveredAt, arrived.people[0].deliveredAt);
    assert.ok(Date.parse(seen.people[0].readAt!) >= Date.parse(seen.people[0].deliveredAt!));
    // Releer no mueve la hora, y quien recibe no ve acuses de lo ajeno.
    await read('beto', 'ana', sent.createdAt);
    assert.equal((await chat('ana', 'beto')).messages.at(-1)!.receipt!.people[0].readAt, seen.people[0].readAt);
    assert.equal((await chat('beto', 'ana')).messages.at(-1)!.receipt, undefined);
  });

  test('el iPhone confirma con la app cerrada, y su llave no sirve para otra cosa', async () => {
    const { messageKey } = await import('../src/services/callKey.js');
    const first = (await write('ana', 'beto')).body, second = (await write('ana', 'beto')).body;
    const confirm = async (message: string, key: string) => (await app.inject({ method: 'POST', url: '/v1/social/received', headers: { 'x-message-key': key }, payload: { message } })).statusCode;
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    assert.equal(await confirm(second.id, messageKey(secret, people.beto, first.id)), 401);
    assert.equal(await confirm(first.id, 'x'), 401);
    // Alguien que no recibe ese mensaje no lo marca.
    assert.equal(await confirm(first.id, messageKey(secret, people.caro, first.id)), 200);
    assert.equal(await state('ana', 'beto', first.id), 'sent');
    assert.equal(await confirm(first.id, messageKey(secret, people.beto, first.id)), 200);
    assert.deepEqual([await state('ana', 'beto', first.id), await state('ana', 'beto', second.id)], ['arrived', 'sent']);
    await claim('beto');
    assert.equal(await state('ana', 'beto', second.id), 'arrived');
  });

  test('leer una solicitud no se delata hasta que la acepta', async () => {
    const asked = (await write('caro', 'beto')).body;
    await claim('beto');
    await read('beto', 'caro', asked.createdAt);
    assert.equal(await state('caro', 'beto', asked.id), 'arrived');
    assert.equal((await chat('caro', 'beto')).messages.at(-1)!.receipt!.people[0].readAt, null);
    await ask('beto', 'PUT', `social/chats/${people.caro}/request`, { accept: true });
    assert.equal(await state('caro', 'beto', asked.id), 'seen');
    assert.ok((await chat('caro', 'beto')).messages.at(-1)!.receipt!.people[0].readAt);
  });

  test('en un grupo cuenta cuando les llegó a todos', async () => {
    friends('ana', 'caro');
    const group = (await ask<{ id: string }>('ana', 'POST', 'social/groups', { name: 'Equipo', photo: null, people: [people.beto, people.caro] })).body.id;
    people.grupo = group;
    const members = ['ana', 'beto', 'caro'];
    const message = (await ask<ChatMessage>('ana', 'POST', `social/chats/${group}/messages`, { id: id(), sealed: { v: 1, s: key('ana'), n: b(32), i: b(12), c: b(176), w: Object.fromEntries(members.map((name) => [key(name), { i: b(12), k: b(48) }])) } })).body;
    assert.equal(message.receipt?.total, 2);
    await claim('beto');
    assert.equal(await state('ana', 'grupo', message.id), 'sent');
    assert.equal((await chat('ana', 'grupo')).messages.at(-1)!.receipt!.people.length, 1);
    await claim('caro');
    assert.equal(await state('ana', 'grupo', message.id), 'arrived');
    await read('beto', 'grupo', message.createdAt);
    assert.equal(await state('ana', 'grupo', message.id), 'arrived');
    await read('caro', 'grupo', message.createdAt);
    assert.equal(await state('ana', 'grupo', message.id), 'seen');
  });

  test('el chat temporal también avisa', async () => {
    const message = (await write('ana', 'beto', { temporary: true })).body;
    const temporal = async () => (await ask<Chat>('ana', 'GET', `social/chats/${people.beto}/temporary`)).body.messages.at(-1)!.receipt!;
    assert.equal((await temporal()).arrived, false);
    await claim('beto');
    assert.equal((await temporal()).arrived, true);
    await ask('beto', 'POST', `social/chats/${people.ana}/temporary/read`, { at: message.createdAt });
    assert.equal((await temporal()).seen, true);
  });

  test('eliminar para mí sólo lo quita de mi lado', async () => {
    const message = (await write('ana', 'beto')).body;
    assert.equal((await ask('dani', 'POST', `social/messages/${message.id}/hide`, {})).status, 404);
    assert.equal((await ask('beto', 'POST', `social/messages/${message.id}/hide`, {})).status, 200);
    assert.ok(!(await chat('beto', 'ana')).messages.some(({ id: one }) => one === message.id));
    assert.ok((await chat('ana', 'beto')).messages.some(({ id: one }) => one === message.id));
    assert.notEqual((await chats('beto')).find(({ person }) => person.id === people.ana)?.last?.id, message.id);
    assert.equal((await chats('ana')).find(({ person }) => person.id === people.beto)?.last?.id, message.id);
    // Quien lo escribió también puede; y lo ya eliminado para todos se puede quitar de la vista.
    await ask('ana', 'DELETE', `social/messages/${message.id}`);
    assert.equal((await ask('ana', 'POST', `social/messages/${message.id}/hide`, {})).status, 200);
    assert.ok(!(await chat('ana', 'beto')).messages.some(({ id: one }) => one === message.id));
  });

  test('borrar un aviso y vaciarlos, sin tocar los de otros ni los que van llegando', async () => {
    const add = (who: string, when: string) => sql(`insert into public.social_notices (user_id, actor, kind, created_at) values ('${people[who]}', '${people.ana}', 'follow', ${when}) returning id`);
    const list = async (who: string) => (await ask<{ notices: SocialNotice[] }>(who, 'GET', 'social/notices')).body.notices;
    sql(`delete from public.social_notices`);
    const old = add('beto', `now() - interval '2 hours'`), middle = add('beto', `now() - interval '1 hour'`), theirs = add('caro', `now() - interval '1 hour'`);
    assert.equal((await ask('beto', 'DELETE', `social/notices/${theirs}`)).status, 200);
    assert.equal((await list('caro')).length, 1);
    await ask('beto', 'DELETE', `social/notices/${old}`);
    const seen = await list('beto');
    assert.deepEqual(seen.map((notice) => notice.id), [middle]);
    const late = add('beto', 'now()');
    await ask('beto', 'DELETE', `social/notices?until=${encodeURIComponent(seen[0].createdAt)}`);
    assert.deepEqual((await list('beto')).map((notice) => notice.id), [late]);
    assert.equal((await claim('beto')).counts.notices, 1);
    assert.equal((await ask('beto', 'DELETE', 'social/notices')).status, 400);
  });
});
