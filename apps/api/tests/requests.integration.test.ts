import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID as id } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test, { after, before, describe } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Chat, ChatMessage, ChatSummary, GameMatch, SocialCounts, SocialNotice } from '@vitamate/domain';

// Solicitudes de mensaje, menciones y partidas dentro del chat, contra un Postgres de verdad. Personas ficticias.
const bin = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@18/bin', port = process.env.PGPORT ?? '54329';
const env = { ...process.env, LC_ALL: 'en_US.UTF-8', PGPORT: port, PGHOST: 'localhost', PGUSER: 'postgres', PGOPTIONS: '-c client_min_messages=error' };
const psql = (database: string, ...args: string[]) => execFileSync(`${bin}/psql`, ['-X', '-q', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ready = existsSync(`${bin}/psql`) && (() => { try { psql('postgres', '-c', 'select 1'); return true; } catch { return false; } })();
const DB = 'vita_requests_test', root = fileURLToPath(new URL('../../../supabase/', import.meta.url));

describe('solicitudes de mensaje', { skip: ready ? false : 'sin Postgres local (sh supabase/local/start.sh)' }, () => {
  let app: FastifyInstance, local: { listen(port: number): Promise<unknown>; close(): Promise<unknown> | void };
  let sign: (claims: Record<string, unknown>) => string;
  const people = Object.fromEntries(['ana', 'beto', 'caro', 'dani', 'eli', 'mini'].map((name) => [name, id()])) as Record<string, string>;
  const sql = (text: string) => psql(DB, '-Atc', text).trim();

  before(async () => {
    psql('postgres', '-c', `drop database if exists ${DB} with (force)`); psql('postgres', '-c', `create database ${DB}`);
    psql(DB, '-f', `${root}local/stubs.sql`);
    for (const file of readdirSync(`${root}migrations`).filter((name) => name.endsWith('.sql')).sort()) psql(DB, '-f', `${root}migrations/${file}`);
    const server = await import('../../../supabase/local/server.mjs' as string);
    const where = 54397;
    local = server.createLocal({ database: DB, port, host: 'localhost', user: 'postgres' }); await local.listen(where);
    sign = server.signToken;
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${where}`, SUPABASE_SERVICE_ROLE_KEY: server.SERVICE_KEY, SUPABASE_PUBLISHABLE_KEY: server.ANON_KEY, SUPABASE_ANON_KEY: server.ANON_KEY, HEALTH_DATA_KEY: Buffer.alloc(32, 7).toString('base64'), PUBLIC_API_URL: 'http://127.0.0.1:3001', NODE_ENV: 'test' });
    for (const [name, user] of Object.entries(people)) {
      sql(`insert into auth.users (id, email) values ('${user}', '${name}@demo.test') on conflict do nothing`);
      sql(`insert into public.profiles (id, preferred_name, profile_data) values ('${user}', '${name}', '${JSON.stringify({ appSnapshot: { profile: { dateOfBirth: `${new Date().getFullYear() - (name === 'mini' ? 15 : 30)}-01-01` } } })}') on conflict (id) do update set profile_data = excluded.profile_data`);
      sql(`insert into public.social_profiles (user_id, username) values ('${user}', '${name}_demo') on conflict (user_id) do update set username = excluded.username`);
      sql(`insert into public.social_keys (user_id, id, public) values ('${user}', '${key(name)}', '${randomBytes(65).toString('base64')}')`);
    }
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
  });
  after(async () => { await app?.close(); await local?.close(); });

  const key = (name: string) => Buffer.from(name.padEnd(16, '.')).toString('hex');
  const b = (size: number) => randomBytes(size).toString('base64');
  async function ask<T = Record<string, unknown>>(who: string, method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, auth?: string) {
    const answer = await app.inject({ method, url: `/v1/${path}`, headers: { authorization: auth ?? `Bearer ${sign({ sub: people[who], role: 'authenticated', aal: 'aal1' })}` }, ...(body === undefined ? {} : { payload: body as object }) });
    return { status: answer.statusCode, body: answer.json() as T & { code?: string } };
  }
  const sealed = (from: string, to: string) => ({ v: 1, s: key(from), n: b(32), i: b(12), c: b(176), w: { [key(from)]: { i: b(12), k: b(48) }, [key(to)]: { i: b(12), k: b(48) } } });
  const write = (from: string, to: string, extra: object = {}) => ask<ChatMessage>(from, 'POST', `social/chats/${people[to]}/messages`, { id: id(), sealed: sealed(from, to), ...extra });
  const chat = async (who: string, other: string) => (await ask<Chat>(who, 'GET', `social/chats/${people[other]}`)).body;
  const chats = async (who: string, path = '') => (await ask<{ chats: ChatSummary[] }>(who, 'GET', `social/chats${path}`)).body.chats;
  const claim = async (who: string) => (await ask<{ notices: SocialNotice[]; counts: SocialCounts }>(who, 'POST', 'social/notices/claim', {})).body;
  const friends = (one: string, two: string) => sql(`insert into public.social_friendships (requester, addressee, status) values ('${people[one]}', '${people[two]}', 'accepted')`);

  test('quien no es amigo pide escribir y la otra persona decide', async () => {
    assert.equal((await chat('ana', 'beto')).request, 'none');
    assert.equal((await ask(`ana`, 'GET', `social/chats/${people.beto}/keys`)).status, 200);
    assert.equal((await write('ana', 'beto')).status, 200);
    assert.deepEqual((({ open, request, left }) => ({ open, request, left }))(await chat('ana', 'beto')), { open: false, request: 'sent', left: 2 });
    assert.equal((await chat('beto', 'ana')).request, 'received');
    assert.equal((await chats('beto')).length, 0);
    assert.equal((await chats('beto', '/requests')).length, 1);
    assert.equal((await chats('ana')).length, 1);
    const first = await claim('beto');
    assert.equal(first.notices[0]!.extra, '#request');
    assert.deepEqual([first.counts.chats, first.counts.requests], [0, 1]);
    // Más mensajes no suenan otra vez, y al tercero se acaba.
    await write('ana', 'beto'); await write('ana', 'beto');
    assert.equal((await claim('beto')).notices.length, 0);
    assert.equal((await write('ana', 'beto')).body.code, 'CHAT_WAIT');
    // Leerla no se nota.
    await ask('beto', 'POST', `social/chats/${people.ana}/read`, { at: new Date().toISOString() });
    assert.equal((await chat('ana', 'beto')).readAt, null);
    // Contestar es aceptar.
    assert.equal((await write('beto', 'ana')).status, 200);
    assert.equal((await chat('ana', 'beto')).open, true);
    assert.equal((await chats('beto')).length, 1);
    assert.equal((await chats('beto', '/requests')).length, 0);
    assert.equal((await write('ana', 'beto')).status, 200);
  });

  test('antes de aceptar no llegan fotos ni llamadas, y rechazar no se cuenta', async () => {
    const photo = (once: boolean) => assert.throws(() => sql(`select public.social_send_message('${people.caro}', '${people.beto}', '${JSON.stringify({ id: id(), sealed: sealed('caro', 'beto'), files: [`${people.caro}/${id()}.bin`], once })}')`), /CHAT_TEXT/);
    photo(false);
    assert.equal((await chat('caro', 'beto')).request, 'none');
    await write('caro', 'beto');
    photo(true);
    assert.equal((await ask('beto', 'PUT', `social/chats/${people.caro}/request`, { accept: false })).status, 200);
    assert.equal((await chat('caro', 'beto')).request, 'sent');
    assert.equal((await chats('beto', '/requests')).length, 0);
    await write('caro', 'beto');
    assert.equal((await chats('beto', '/requests')).length, 0);
    assert.equal((await claim('beto')).counts.requests, 0);
    assert.equal((await ask('ana', 'PUT', `social/chats/${people.caro}/request`, { accept: true })).body.code, 'REQUEST_NOT_FOUND');
    // Quien la mandó no puede aceptársela.
    assert.equal((await ask('caro', 'PUT', `social/chats/${people.beto}/request`, { accept: true })).body.code, 'REQUEST_NOT_FOUND');
  });

  test('respeta los ajustes, los bloqueos y la edad', async () => {
    assert.equal((await ask('dani', 'PUT', 'social/profile', { messagesFrom: 'nobody' })).status, 200);
    assert.equal((await write('ana', 'dani')).body.code, 'CHAT_CLOSED');
    assert.equal((await chat('ana', 'dani')).request, 'closed');
    await ask('dani', 'PUT', 'social/profile', { messagesFrom: 'known' });
    assert.equal((await write('ana', 'dani')).body.code, 'CHAT_CLOSED');
    sql(`insert into public.social_follows (follower, followee) values ('${people.dani}', '${people.ana}')`);
    assert.equal((await write('ana', 'dani')).status, 200);
    assert.equal((await write('ana', 'mini')).body.code, 'CHAT_CLOSED');
    assert.equal((await write('mini', 'ana')).body.code, 'CHAT_CLOSED');
    sql(`insert into public.social_blocks (blocker, blocked) values ('${people.eli}', '${people.ana}')`);
    assert.notEqual((await write('ana', 'eli')).status, 200);
  });

  test('invitar a jugar deja una tarjeta en el chat y avisa una sola vez', async () => {
    friends('caro', 'dani'); await claim('dani');
    const match = id();
    const made = await ask<GameMatch>('caro', 'POST', 'games/matches', { id: match, game: 'chess', people: [people.dani], bots: 0, level: 2, goal: 0, stake: 0 });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const card = (await chat('dani', 'caro')).messages.at(-1)!;
    assert.ok(card.ref?.type === 'game' && card.ref.match?.status === 'waiting' && !card.mine);
    const { notices, counts } = await claim('dani');
    assert.deepEqual(notices.map(({ kind }) => kind), ['game_invite']);
    assert.equal(counts.chats, 0);
    assert.equal((await ask('dani', 'POST', `games/matches/${match}/answer`, { accept: true })).status, 200);
    const later = (await chat('caro', 'dani')).messages.at(-1)!;
    assert.ok(later.ref?.type === 'game' && later.ref.match?.seats.every(({ status }) => status === 'joined'));
  });

  test('una mención en la historia llega como mensaje y desaparece con ella', async () => {
    const sent = await ask<{ id: string }>('caro', 'POST', 'social/stories', { body: 'Con Dani', tone: 2, audience: 'followers', people: [{ id: people.dani, hidden: false }] });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const story = sent.body.id;
    const card = (await chat('dani', 'caro')).messages.at(-1)!;
    assert.ok(card.ref?.type === 'mention' && card.ref.story?.repostable, JSON.stringify(card));
    const { notices, counts } = await claim('dani');
    assert.deepEqual(notices.map(({ kind, extra }) => `${kind}${extra}`), ['message#mention']);
    assert.equal(counts.chats, 1);
    sql(`update public.social_stories set expires_at = now() - interval '1 hour' where id = '${story}'`);
    const gone = (await chat('dani', 'caro')).messages.at(-1)!;
    assert.ok(gone.ref?.type === 'mention' && gone.ref.story === null);
  });

  test('se contesta desde la notificación sin sesión, sólo con la llave de avisos', async () => {
    const { body: { token } } = await ask<{ token: string }>('dani', 'POST', 'social/inbox', {});
    const inbox = `Inbox ${token}`, place = `social/inbox/chats/${people.caro}`;
    const keys = await ask<{ keys: unknown[] }>('', 'GET', `${place}/keys`, undefined, inbox);
    assert.equal(keys.body.keys.length, 2);
    const reply = { id: id(), sealed: sealed('dani', 'caro') };
    const sent = await ask<{ badge: number }>('', 'POST', `${place}/messages`, reply, inbox);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.badge, (await claim('dani')).counts.notices);
    // Repetir el mismo intento no lo duplica.
    await ask('', 'POST', `${place}/messages`, reply, inbox);
    assert.equal((await chat('caro', 'dani')).messages.filter((message) => message.id === reply.id).length, 1);
    assert.equal((await ask('', 'POST', `${place}/messages`, { ...reply, id: id(), files: [] }, inbox)).status, 400);
    assert.equal((await ask('', 'GET', `${place}/keys`, undefined, `Inbox ${'x'.repeat(43)}`)).status, 401);
  });

  test('al ser amigos la solicitud sobra, y al dejar de serlo hay que volver a pedir', async () => {
    friends('ana', 'beto');
    assert.equal(sql(`select count(*) from public.social_chat_requests where '${people.ana}' in (a, b) and '${people.beto}' in (a, b)`), '0');
    await app.inject({ method: 'DELETE', url: `/v1/social/friends/${people.beto}`, headers: { authorization: `Bearer ${sign({ sub: people.ana, role: 'authenticated', aal: 'aal1' })}` } });
    assert.equal((await chat('ana', 'beto')).request, 'none');
  });
});
