import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID as id } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test, { after, before, describe } from 'node:test';
import type { FastifyInstance } from 'fastify';
import Stripe from 'stripe';

// Licencias de un solo pago contra un Postgres de verdad. Los avisos de Stripe van firmados con una llave ficticia.
const bin = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@18/bin', port = process.env.PGPORT ?? '54329';
const env = { ...process.env, LC_ALL: 'en_US.UTF-8', PGPORT: port, PGHOST: 'localhost', PGUSER: 'postgres', PGOPTIONS: '-c client_min_messages=error' };
const psql = (database: string, ...args: string[]) => execFileSync(`${bin}/psql`, ['-X', '-q', '-d', database, '-v', 'ON_ERROR_STOP=1', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ready = existsSync(`${bin}/psql`) && (() => { try { psql('postgres', '-c', 'select 1'); return true; } catch { return false; } })();
const DB = 'vita_licenses_test', root = fileURLToPath(new URL('../../../supabase/', import.meta.url));
const SECRET = 'whsec_prueba_ficticia';
interface Status { entitlement: { plan: string; status: string; source: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; licenseUntil: string | null } }

describe('licencias Premium', { skip: ready ? false : 'sin Postgres local (sh supabase/local/start.sh)' }, () => {
  let app: FastifyInstance, local: { listen(port: number): Promise<unknown>; close(): Promise<unknown> | void };
  let sign: (claims: Record<string, unknown>) => string;
  const sql = (text: string) => psql(DB, '-Atc', text).trim();
  const person = () => { const user = id(); sql(`insert into auth.users (id, email) values ('${user}', '${user}@demo.test')`); return user; };

  before(async () => {
    psql('postgres', '-c', `drop database if exists ${DB} with (force)`); psql('postgres', '-c', `create database ${DB}`);
    psql(DB, '-f', `${root}local/stubs.sql`);
    for (const file of readdirSync(`${root}migrations`).filter((name) => name.endsWith('.sql')).sort()) psql(DB, '-f', `${root}migrations/${file}`);
    const server = await import('../../../supabase/local/server.mjs' as string);
    const where = 54396;
    local = server.createLocal({ database: DB, port, host: 'localhost', user: 'postgres' }); await local.listen(where);
    sign = server.signToken;
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${where}`, SUPABASE_SERVICE_ROLE_KEY: server.SERVICE_KEY, SUPABASE_PUBLISHABLE_KEY: server.ANON_KEY, SUPABASE_ANON_KEY: server.ANON_KEY, STRIPE_SECRET_KEY: 'sk_test_ficticia', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_MONTHLY: '', STRIPE_PRICE_ANNUAL: '', NODE_ENV: 'test' });
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
  });
  after(async () => { await app?.close(); await local?.close(); });

  async function notify(type: string, object: Record<string, unknown>, event = `evt_${id()}`) {
    const payload = JSON.stringify({ id: event, object: 'event', type, data: { object } });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    return app.inject({ method: 'POST', url: '/v1/billing/webhook', headers: { 'content-type': 'application/json', 'stripe-signature': signature }, payload });
  }
  const sale = (user: string, plan: string, months: number, extra: object = {}) => ({ id: `cs_test_${id()}`, object: 'checkout.session', mode: 'payment', payment_status: 'paid', status: 'complete', client_reference_id: user, amount_total: 99900, currency: 'mxn', payment_intent: `pi_${id()}`, metadata: { vitamate_kind: 'premium_license', plan, months: String(months) }, ...extra });
  const status = async (user: string) => { const answer = await app.inject({ method: 'GET', url: '/v1/billing/status', headers: { authorization: `Bearer ${sign({ sub: user, role: 'authenticated', aal: 'aal1' })}` } }); assert.equal(answer.statusCode, 200, answer.body); return answer.json<Status>().entitlement; };
  const months = (from: number, count: number) => { const date = new Date(from); date.setUTCMonth(date.getUTCMonth() + count); return date.getTime(); };
  const near = (value: string | null, expected: number) => assert.ok(value && Math.abs(Date.parse(value) - expected) < 2 * 86_400_000, `${value} no está cerca de ${new Date(expected).toISOString()}`);

  test('el pago da Premium y repetir el aviso no suma tiempo', async () => {
    const user = person(), paid = sale(user, 'license_3', 3);
    assert.equal((await notify('checkout.session.completed', paid)).statusCode, 200);
    assert.equal((await notify('checkout.session.async_payment_succeeded', paid)).statusCode, 200);
    const now = await status(user);
    assert.deepEqual([now.plan, now.status, now.source, now.cancelAtPeriodEnd], ['premium', 'active', 'license', true]);
    near(now.currentPeriodEnd, months(Date.now(), 3));
    assert.equal(sql(`select count(*) from premium_licenses where user_id = '${user}'`), '1');
    assert.equal(sql(`select public.premium_active('${user}')`), 't');
  });

  test('un pago pendiente, como OXXO, no da acceso hasta que se paga', async () => {
    const user = person(), waiting = sale(user, 'license_6', 6, { payment_status: 'unpaid' });
    await notify('checkout.session.completed', waiting);
    assert.equal((await status(user)).plan, 'free');
    await notify('checkout.session.async_payment_succeeded', { ...waiting, payment_status: 'paid' });
    assert.equal((await status(user)).plan, 'premium');
  });

  test('dos licencias se suman y devolver la primera recorre la segunda', async () => {
    const user = person(), first = sale(user, 'license_3', 3), second = sale(user, 'license_12', 12);
    await notify('checkout.session.completed', first); await notify('checkout.session.completed', second);
    near((await status(user)).currentPeriodEnd, months(Date.now(), 15));
    await notify('charge.refunded', { id: 'ch_1', object: 'charge', refunded: false, payment_intent: first.payment_intent, metadata: {} });
    near((await status(user)).currentPeriodEnd, months(Date.now(), 15));
    await notify('charge.refunded', { id: 'ch_1', object: 'charge', refunded: true, payment_intent: first.payment_intent, metadata: {} });
    const now = await status(user);
    assert.equal(now.plan, 'premium'); near(now.currentPeriodEnd, months(Date.now(), 12));
    await notify('charge.refunded', { id: 'ch_2', object: 'charge', refunded: true, payment_intent: second.payment_intent, metadata: {} });
    assert.equal((await status(user)).plan, 'free');
  });

  test('la licencia espera a que termine la suscripción y su fin no la apaga', async () => {
    const user = person(), until = Date.now() + 20 * 86_400_000;
    sql(`insert into subscription_entitlements (user_id, plan, status, source, billing_interval, current_period_end, cancel_at_period_end) values ('${user}', 'premium', 'active', 'apple', 'month', '${new Date(until).toISOString()}', true)`);
    await notify('checkout.session.completed', sale(user, 'license_3', 3));
    const before = await status(user);
    assert.equal(before.source, 'apple'); near(before.currentPeriodEnd, until); near(before.licenseUntil, months(until, 3));
    // Pasa el tiempo: la suscripción terminó y la licencia ya empezó.
    sql(`update subscription_entitlements set plan = 'free', status = 'canceled', current_period_end = now() - interval '1 day' where user_id = '${user}'`);
    sql(`update premium_licenses set starts_at = starts_at - interval '21 days', ends_at = ends_at - interval '21 days' where user_id = '${user}'`);
    const later = await status(user);
    assert.deepEqual([later.plan, later.source], ['premium', 'license']);
  });

  test('una licencia vencida vuelve a Gratis', async () => {
    const user = person();
    await notify('checkout.session.completed', sale(user, 'license_3', 3));
    sql(`update premium_licenses set starts_at = starts_at - interval '1 year', ends_at = ends_at - interval '1 year' where user_id = '${user}'`);
    assert.equal((await status(user)).plan, 'free');
    assert.equal(sql(`select public.premium_active('${user}')`), 'f');
  });

  test('una cuenta nueva puede preguntar su plan varias veces a la vez', async () => {
    const user = person();
    for (const { plan } of await Promise.all(Array.from({ length: 8 }, () => status(user)))) assert.equal(plan, 'free');
  });

  test('un aviso sin firma válida no entra y nadie lee ni escribe licencias desde la app', async () => {
    const user = person();
    const fake = await app.inject({ method: 'POST', url: '/v1/billing/webhook', headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=00' }, payload: JSON.stringify({ type: 'checkout.session.completed', data: { object: sale(user, 'license_12', 12) } }) });
    assert.equal(fake.statusCode, 400);
    assert.equal(sql(`select has_table_privilege('authenticated', 'public.premium_licenses', 'select')::text || has_function_privilege('authenticated', 'public.premium_license_grant(uuid,text,integer,integer,text,text,text)', 'execute')::text`), 'falsefalse');
  });

  test('el catálogo es público y no dice que cobra con claves de prueba', async () => {
    const plans = (await app.inject({ method: 'GET', url: '/v1/billing/plans' })).json<{ open: boolean; licenses: Array<{ id: string; amount: number }> }>();
    assert.equal(plans.open, false);
    assert.deepEqual(plans.licenses.map(({ id: plan, amount }) => [plan, amount]), [['license_3', 99900], ['license_6', 179900], ['license_12', 329900]]);
  });
});
