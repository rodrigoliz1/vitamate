/**
 * Un Supabase de bolsillo para desarrollo y pruebas: Auth (contraseña y segundo paso), REST y Storage sobre un Postgres
 * local, con los mismos roles y las mismas reglas de acceso. Sólo datos ficticios; jamás apunta a producción.
 *
 *   sh supabase/local/start.sh
 */
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PSQL = process.env.PSQL ?? 'psql';
export const LOCAL_SECRET = 'solo-para-desarrollo-local-vitamate';
const b64 = (value) => Buffer.from(value).toString('base64url');
export const signToken = (claims, seconds = 3600) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iat: now, exp: now + seconds, ...claims }))}`;
  return `${body}.${createHmac('sha256', LOCAL_SECRET).update(body).digest('base64url')}`;
};
const readToken = (token) => {
  const [head, body, sign] = (token ?? '').split('.');
  if (!sign || createHmac('sha256', LOCAL_SECRET).update(`${head}.${body}`).digest('base64url') !== sign) return null;
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  return claims.exp > Date.now() / 1000 ? claims : null;
};
export const SERVICE_KEY = signToken({ role: 'service_role' }, 10 * 365 * 86400);
export const ANON_KEY = signToken({ role: 'anon' }, 10 * 365 * 86400);

const quote = (value) => value === null || value === undefined ? 'null' : `'${String(value).replace(/'/g, "''")}'`;
const ident = (value) => { if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error(`Nombre inválido: ${value}`); return `"${value}"`; };

/** Cada consulta abre su conexión: es lento, pero no pide instalar nada. */
export function createLocal({ database, port = 54329, host = 'localhost', user = 'postgres' }) {
  const run = (sql) => new Promise((resolve, reject) => {
    const child = spawn(PSQL, ['-qAtX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-h', host, '-p', String(port), '-U', user, '-d', database], { env: { ...process.env, PGOPTIONS: '-c client_min_messages=error -c lc_messages=C', PGCLIENTENCODING: 'UTF8' } });
    const out = [], err = [];
    child.stdout.on('data', (data) => out.push(data)); child.stderr.on('data', (data) => err.push(data));
    child.on('error', reject);
    child.on('close', (code) => {
      if (!code) return resolve(Buffer.concat(out).toString().trim());
      const text = Buffer.concat(err).toString(), found = text.match(/ERROR:\s+(\w{5}): (.*)/);
      reject(Object.assign(new Error(found?.[2] ?? text), { code: found?.[1] ?? 'XX000' }));
    });
    child.stdin.end(sql);
  });
  const as = (claims, sql) => run(`begin; set local role ${ident(claims.role)}; select set_config('request.jwt.claim.sub', ${quote(claims.sub ?? '')}, true) \\g /dev/null\nselect set_config('request.jwt.claim.role', ${quote(claims.role)}, true) \\g /dev/null\n${sql}; commit;`);

  const shapes = new Map();
  const shape = async (key, sql) => { if (!shapes.has(key)) shapes.set(key, JSON.parse(await run(sql) || 'null')); return shapes.get(key); };
  const columns = (table) => shape(`t:${table}`, `select json_object_agg(attname, format_type(atttypid, atttypmod)) from pg_attribute where attrelid = ${quote(`public.${table}`)}::regclass and attnum > 0 and not attisdropped`);
  const procedure = (name) => shape(`f:${name}`, `select json_build_object('set', bool_or(p.proretset), 'type', max(t.typname), 'composite', bool_or(t.typtype = 'c' or t.typname = 'record'), 'args', (select json_object_agg(a.name, format_type(a.type, null)) from pg_proc q, unnest(q.proargnames[1:q.pronargs], q.proargtypes::oid[]) a(name, type) where q.oid = max(p.oid::int8)::oid)) from pg_proc p join pg_type t on t.oid = p.prorettype where p.pronamespace = 'public'::regnamespace and p.proname = ${quote(name)}`);
  const literal = (value, type = 'text') => {
    if (value === null || value === undefined) return 'null';
    if (/^jsonb?$/.test(type)) return `${quote(JSON.stringify(value))}::${type}`;
    if (Array.isArray(value)) return `array[${value.map((item) => quote(item)).join()}]::${type}`;
    return `${quote(typeof value === 'object' ? JSON.stringify(value) : value)}::${type}`;
  };

  const rpc = async (claims, name, args) => {
    const fn = await procedure(name);
    if (!fn?.type) throw Object.assign(new Error(`No existe ${name}`), { code: 'PGRST202' });
    const call = `public.${ident(name)}(${Object.entries(args).map(([key, value]) => `${ident(key)} => ${literal(value, fn.args?.[key])}`).join(', ')})`;
    if (fn.type === 'void') { await as(claims, `select ${call}`); return null; }
    const text = await as(claims, fn.composite ? fn.set ? `select coalesce(json_agg(r), '[]') from ${call} r` : `select row_to_json(r) from ${call} r` : fn.set ? `select coalesce(json_agg(r), '[]') from ${call} r` : `select to_json(${call})`);
    return text ? JSON.parse(text) : null;
  };

  const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };
  const where = (params, types) => {
    const parts = [];
    for (const [key, raw] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;
      if (!(key in types)) throw Object.assign(new Error(`Sin columna ${key}`), { code: '42703' });
      const no = raw.startsWith('not.'), text = no ? raw.slice(4) : raw, dot = text.indexOf('.'), op = text.slice(0, dot), value = text.slice(dot + 1);
      const list = () => value.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g)?.map((item) => quote(item.startsWith('"') ? JSON.parse(item) : item)) ?? [];
      const sql = op === 'is' ? `${ident(key)} is ${value === 'null' ? 'null' : value === 'true' ? 'true' : 'false'}` : op === 'in' ? (list().length ? `${ident(key)} in (${list().join()})` : 'false') : `${ident(key)} ${OPS[op]} ${quote(op === 'like' || op === 'ilike' ? value.replaceAll('*', '%') : value)}`;
      parts.push(no ? `not (${sql})` : sql);
    }
    return parts.length ? ` where ${parts.join(' and ')}` : '';
  };
  const rest = async (claims, method, table, params, body, headers) => {
    const types = await columns(table);
    const prefer = headers.prefer ?? '', wanted = (params.get('select') ?? '*').split(',').map((name) => name.trim()).filter((name) => name in types);
    const fields = wanted.length ? wanted.map(ident).join() : '*';
    const give = (sql) => `with r as (${sql}) select coalesce(json_agg(r), '[]') from r`;
    const order = params.get('order')?.split(',').map((item) => { const [name, ...rest] = item.split('.'); return `${ident(name)} ${rest.includes('desc') ? 'desc' : 'asc'}${rest.includes('nullslast') ? ' nulls last' : rest.includes('nullsfirst') ? ' nulls first' : ''}`; }).join();
    let sql;
    if (method === 'GET' || method === 'HEAD') sql = `select ${fields} from public.${ident(table)}${where(params, types)}${order ? ` order by ${order}` : ''}${params.get('limit') ? ` limit ${Number(params.get('limit'))}` : ''}${params.get('offset') ? ` offset ${Number(params.get('offset'))}` : ''}`;
    else if (method === 'POST') {
      const rows = Array.isArray(body) ? body : [body]; if (!rows.length) return [];
      const names = [...new Set(rows.flatMap(Object.keys))];
      const keys = params.get('on_conflict')?.split(',') ?? (/resolution=/.test(prefer) ? JSON.parse(await run(`select coalesce(json_agg(a.attname), '[]') from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indisprimary and i.indrelid = ${quote(`public.${table}`)}::regclass`)) : []);
      const changed = names.filter((name) => !keys.includes(name));
      const conflict = /resolution=merge/.test(prefer) ? ` on conflict (${keys.map(ident).join()}) do ${changed.length ? `update set ${changed.map((name) => `${ident(name)} = excluded.${ident(name)}`).join()}` : 'nothing'}` : /resolution=ignore/.test(prefer) ? ' on conflict do nothing' : '';
      sql = `insert into public.${ident(table)} (${names.map(ident).join()}) values ${rows.map((row) => `(${names.map((name) => row[name] === undefined ? 'default' : literal(row[name], types[name])).join()})`).join()}${conflict} returning ${fields}`;
    } else if (method === 'PATCH') sql = `update public.${ident(table)} set ${Object.entries(body).map(([name, value]) => `${ident(name)} = ${literal(value, types[name])}`).join()}${where(params, types)} returning ${fields}`;
    else sql = `delete from public.${ident(table)}${where(params, types)} returning ${fields}`;
    return JSON.parse(await as(claims, give(sql)));
  };

  // Códigos de seis cifras, como los de cualquier app de autenticación (RFC 6238).
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const secretOf = (bytes) => [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('').match(/.{1,5}/g).map((bits) => B32[Number.parseInt(bits.padEnd(5, '0'), 2)]).join('');
  const code = (secret, step) => {
    const bits = [...secret].map((letter) => B32.indexOf(letter).toString(2).padStart(5, '0')).join('');
    const key = Buffer.from(bits.match(/.{8}/g).map((byte) => Number.parseInt(byte, 2))), counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
    const mac = createHmac('sha1', key).update(counter).digest(), at = mac[19] & 15;
    return String((mac.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, '0');
  };
  const totp = (secret) => code(secret, Math.floor(Date.now() / 30000));
  const hash = (password) => createHash('sha256').update(`local:${password}`).digest('hex');
  const userOf = async (column, value) => JSON.parse(await run(`select coalesce((select row_to_json(u) from (select u.*, coalesce((select json_agg(json_build_object('id', f.id, 'factor_type', 'totp', 'status', case when f.verified then 'verified' else 'unverified' end, 'friendly_name', f.name, 'created_at', f.created_at, 'updated_at', f.created_at)) from auth.factors f where f.user_id = u.id), '[]') factors from auth.users u where u.${ident(column)} = ${quote(value)}) u), 'null')`));
  const publicUser = (user) => ({ id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, email_confirmed_at: user.created_at, created_at: user.created_at, app_metadata: user.raw_app_meta_data ?? {}, user_metadata: user.raw_user_meta_data ?? {}, identities: [], factors: user.factors ?? [] });
  const session = (user, aal = 'aal1') => ({ access_token: signToken({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', aal, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }], session_id: randomUUID() }), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: signToken({ refresh: user.id, aal }, 30 * 86400), user: publicUser(user) });
  const files = new Map();

  const auth = async (path, method, body, query, claims) => {
    if (path === '/token' && query.get('grant_type') === 'password') { const user = await userOf('email', body.email?.toLowerCase()); return user && user.password === hash(body.password) ? [200, session(user)] : [400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }]; }
    if (path === '/token' && query.get('grant_type') === 'refresh_token') { const saved = readToken(body.refresh_token); const user = saved && await userOf('id', saved.refresh); return user ? [200, session(user, saved.aal)] : [400, { msg: 'Invalid refresh token' }]; }
    if (path === '/admin/users' && method === 'POST') { const id = await run(`insert into auth.users (email, password, email_confirmed_at, raw_user_meta_data) values (${quote(body.email.toLowerCase())}, ${quote(hash(body.password ?? randomUUID()))}, now(), ${quote(JSON.stringify(body.user_metadata ?? {}))}) returning id`); return [200, publicUser(await userOf('id', id))]; }
    if (path.startsWith('/admin/users/') && method === 'GET') { const user = await userOf('id', path.split('/')[3]); return user ? [200, publicUser(user)] : [404, { msg: 'User not found' }]; }
    if (path.startsWith('/admin/users/') && method === 'DELETE') { await run(`delete from auth.users where id = ${quote(path.split('/')[3])}`); return [200, {}]; }
    const user = claims?.sub && await userOf('id', claims.sub);
    if (!user) return [401, { msg: 'No session' }];
    if (path === '/user') return [200, publicUser(user)];
    if (path === '/logout') return [204, null];
    if (path === '/factors' && method === 'POST') { const secret = secretOf(randomBytes(20)); const id = await run(`insert into auth.factors (user_id, secret, name) values (${quote(user.id)}, ${quote(secret)}, ${quote(body.friendly_name ?? '')}) returning id`); const uri = `otpauth://totp/VITAMATE%20local:${encodeURIComponent(user.email)}?secret=${secret}&issuer=VITAMATE%20local`; return [200, { id, type: 'totp', friendly_name: body.friendly_name, totp: { secret, uri, qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>' } }]; }
    const factor = path.match(/^\/factors\/([\w-]+)(?:\/(challenge|verify))?$/);
    if (factor && method === 'DELETE') { await run(`delete from auth.factors where id = ${quote(factor[1])} and user_id = ${quote(user.id)}`); return [200, { id: factor[1] }]; }
    if (factor?.[2] === 'challenge') return [200, { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }];
    if (factor?.[2] === 'verify') {
      const secret = await run(`select secret from auth.factors where id = ${quote(factor[1])} and user_id = ${quote(user.id)}`), now = Math.floor(Date.now() / 30000);
      if (!secret || ![now - 1, now, now + 1].some((step) => code(secret, step) === body.code)) return [422, { error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }];
      await run(`update auth.factors set verified = true where id = ${quote(factor[1])}`);
      return [200, session(await userOf('id', user.id), 'aal2')];
    }
    return [404, { msg: `Sin ${method} ${path}` }];
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://local'), send = (status, data, type = 'application/json') => { response.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }); response.end(data === null ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
    if (request.method === 'OPTIONS') return send(204, null);
    try {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const raw = Buffer.concat(chunks), isJson = /json/.test(request.headers['content-type'] ?? '') || raw[0] === 123 || raw[0] === 91;
      const body = raw.length && isJson ? JSON.parse(raw) : {};
      const claims = readToken((request.headers.authorization ?? '').replace(/^Bearer /i, '') || request.headers.apikey) ?? { role: 'anon' };
      if (url.pathname.startsWith('/auth/v1')) return send(...await auth(url.pathname.slice(8), request.method, body, url.searchParams, claims));
      if (url.pathname.startsWith('/rest/v1/rpc/')) return send(200, await rpc(claims, url.pathname.slice(13), body));
      if (url.pathname.startsWith('/rest/v1/')) {
        const rows = await rest(claims, request.method, url.pathname.slice(9), url.searchParams, body, request.headers);
        if (/vnd\.pgrst\.object/.test(request.headers.accept ?? '')) return rows.length === 1 ? send(200, rows[0]) : send(406, { code: 'PGRST116', message: 'No rows', details: `The result contains ${rows.length} rows` });
        return send(200, rows);
      }
      const file = url.pathname.match(/^\/storage\/v1\/object\/(?:(sign|public|authenticated|upload\/sign|info)\/)?(.+)$/);
      if (file) {
        const [, mode, path] = file, name = decodeURIComponent(path);
        if (!mode && name.startsWith('list/') && request.method === 'POST') { const folder = `${name.slice(5)}/${body.prefix ?? ''}/`; return send(200, [...files.keys()].filter((key) => key.startsWith(folder)).map((key) => ({ name: key.slice(folder.length), id: key }))); }
        if (mode === 'sign' && request.method === 'POST') {
          if (body.paths) return send(200, body.paths.map((item) => ({ path: item, signedURL: `/object/sign/${name}/${item}?token=${signToken({ file: `${name}/${item}` }, body.expiresIn)}`, error: null })));
          return files.has(name) ? send(200, { signedURL: `/object/sign/${name}?token=${signToken({ file: name }, body.expiresIn)}` }) : send(400, { message: 'Object not found' });
        }
        if (mode === 'upload/sign' && request.method === 'POST') return send(200, { url: `/object/upload/sign/${name}?token=${signToken({ file: name, upload: true }, 7200)}` });
        if (request.method === 'GET') { const saved = files.get(name); if (mode === 'sign' && readToken(url.searchParams.get('token'))?.file !== name) return send(400, { message: 'InvalidJWT' }); return saved ? send(200, saved.data, saved.type) : send(404, { message: 'not found' }); }
        if (request.method === 'DELETE') { (body.prefixes ?? []).forEach((item) => files.delete(`${name}/${item}`)); return send(200, []); }
        if (mode === 'upload/sign' && readToken(url.searchParams.get('token'))?.file !== name) return send(400, { message: 'InvalidJWT' });
        files.set(name, { data: raw, type: request.headers['content-type'] ?? 'application/octet-stream' }); return send(200, { Key: name, path: name });
      }
      send(404, { message: `Sin ${url.pathname}` });
    } catch (error) { if (process.env.LOCAL_DEBUG) console.error(request.method, url.pathname, error.message); send(error.code === '42501' ? 403 : 400, { code: error.code ?? 'XX000', message: error.message, details: null, hint: null }); }
  });
  return { run, server, totp, listen: (to = 0) => new Promise((resolve) => server.listen(to, '127.0.0.1', () => resolve(server.address().port))), close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const local = createLocal({ database: process.env.LOCAL_DB ?? 'vita', port: Number(process.env.PGPORT ?? 54329) });
  console.log(`Supabase local en http://127.0.0.1:${await local.listen(Number(process.env.LOCAL_PORT ?? 54321))}`);
  console.log(`VITE_SUPABASE_PUBLISHABLE_KEY=${ANON_KEY}`);
}
