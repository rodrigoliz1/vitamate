import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { analyzeRun, blurZone, metersBetween, packTrack, SHARE_PRIVACY, unpackLine, type PrivacyZone, type RunActivity, type RunTrack } from '@vitamate/domain/run';
import { SEA as HOME, synth } from '../../../packages/domain/tests/run-fixtures.js';
import { buildApp } from '../src/app.js';
import { clubEventSchema, countProblem, livePointSchema, runPushSchema, segmentSchema } from '../src/routes/run.js';
import { openRecord, resealRecord, sealRecord, vaultKeys } from '../src/services/healthVault.js';
import { assertRunCard, liveKey, liveOwner, runCard, runCardSchema, sealCard } from '../src/services/runShare.js';

const ana = '00000000-0000-4000-8000-000000000001', bea = '00000000-0000-4000-8000-000000000002';
const secret = randomBytes(32).toString('base64'), keys = vaultKeys(secret, 'run')!;
// Recorrido sintético: sale de casa, da la vuelta y regresa.
const samples = synth([{ seconds: 600, speed: 3 }, { seconds: 200, speed: 3, heading: 90 }, { seconds: 600, speed: 3, heading: 180 }]);
const track: RunTrack = { samples, pauses: [], laps: [], end: samples.at(-1)!.t };
const analysis = analyzeRun(track, 'run');
const run: RunActivity = { id: bea, at: '2026-12-30T12:00:00.000Z', sport: 'run', source: 'phone', title: 'Prueba', summary: { ...analysis.summary, hr: 150, kcal: 300 }, clean: true, efforts: [], shape: [], hasTrack: true };

test('VITARUN exige sesión en todas sus rutas', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [['GET', '/v1/run'], ['POST', '/v1/run'], ['DELETE', '/v1/run'], ['PUT', `/v1/run/files/track/${ana}`], ['GET', `/v1/run/files/track/${ana}`], ['POST', '/v1/run/card'], ['POST', '/v1/run/count'], ['DELETE', '/v1/run/count'], ['GET', '/v1/run/segments?lat=1&lon=1'], ['POST', '/v1/run/segments'], ['GET', `/v1/run/segments/${ana}`], ['GET', '/v1/run/clubs'], ['GET', `/v1/run/clubs/${ana}`], ['POST', `/v1/run/clubs/${ana}/join`], ['POST', `/v1/run/clubs/${ana}/notes`], ['GET', '/v1/run/lives'], ['POST', '/v1/run/lives'], ['GET', `/v1/run/lives/${ana}`], ['PUT', `/v1/run/lives/${ana}`], ['DELETE', `/v1/run/lives/${ana}`]] as const) {
    const response = await app.inject({ method, url, ...(method === 'POST' || method === 'PUT' ? { payload: {} } : {}) });
    assert.equal(response.statusCode, 401, `${method} ${url}`);
    assert.equal(response.headers['cache-control'], 'no-store');
  }
  await app.close();
});
test('el recorrido guardado no se lee sin la llave, ni desde otra cuenta, ni con la llave de otro módulo', () => {
  const record = { kind: 'track', key: bea, at: '', value: packTrack(track) };
  const sealed = sealRecord(keys, ana, record, 'z1');
  assert.deepEqual(openRecord(keys, ana, sealed.id, sealed.payload), record);
  assert.throws(() => openRecord(keys, bea, sealed.id, sealed.payload));
  assert.throws(() => openRecord(vaultKeys(secret, 'cycle')!, ana, sealed.id, sealed.payload));
  // No se puede hacer pasar lo comprimido por lo que no lo está.
  assert.throws(() => openRecord(keys, ana, sealed.id, sealed.payload.replace('z1.', 'v1.')));
  const next = vaultKeys(randomBytes(32).toString('base64'), 'run')!, moved = resealRecord(keys, next, ana, sealed)!;
  assert.ok(moved.payload.startsWith('z1.'));
  assert.deepEqual(openRecord(next, ana, moved.id, moved.payload), record);
});
test('lo que se comparte nunca trae la casa, las zonas ocultas ni el pulso', () => {
  const zone: PrivacyZone = { id: 'z', name: 'Trabajo', radius: 200, ...(({ lat, lon }) => ({ lat: lat!, lon: lon! }))(samples[700]!) };
  const card = runCard(run, analysis, [zone], SHARE_PRIVACY), spots = card.lines.flatMap((line) => unpackLine(line));
  assert.ok(spots.length > 10 && runCardSchema.safeParse(card).success);
  for (const spot of spots) {
    assert.ok(metersBetween(spot, HOME) >= 199, 'salida');
    assert.ok(metersBetween(spot, samples.at(-1) as typeof HOME) >= 199, 'llegada');
    assert.ok(metersBetween(spot, blurZone(zone)) >= blurZone(zone).radius - 1, 'zona');
  }
  assert.doesNotMatch(JSON.stringify(card), /"hr"|kcal|"t"|speed|2026-/);
  assert.deepEqual(runCard(run, analysis, [], { ...SHARE_PRIVACY, hideMap: true }).lines, []);
  assert.equal(runCard(run, analysis, [], { ...SHARE_PRIVACY, hideBody: false }).hr, 150);
});
test('una tarjeta alterada, sin firma o de otra cuenta no se publica', () => {
  const card = sealCard(keys, ana, { kind: 'run', ...runCard(run, analysis, [], SHARE_PRIVACY) });
  assert.equal('seal' in assertRunCard(ana, card, keys), false);
  for (const [user, bad] of [[bea, card], [ana, { ...card, meters: 42_195 }], [ana, { ...card, lines: [...card.lines, '_p~iF~ps|U'] }], [ana, { ...card, seal: undefined }], [ana, { ...card, seal: 'x' }]] as const) assert.throws(() => assertRunCard(user, bad, keys), { code: 'RUN_CARD' });
  assert.throws(() => assertRunCard(ana, card, null), { code: 'RUN_CARD' });
  assert.deepEqual(assertRunCard(ana, { kind: 'streak', days: 3 }, keys), { kind: 'streak', days: 3 });
});
test('para comparar sólo entran actividades grabadas, limpias y a una velocidad posible', () => {
  assert.equal(countProblem(run, analysis), null);
  for (const source of ['file', 'manual', 'health'] as const) assert.match(countProblem({ ...run, source }, analysis)!, /grabadas/);
  assert.match(countProblem(run, null)!, /corta/);
  assert.match(countProblem(run, { ...analysis, clean: false })!, /GPS/);
  assert.match(countProblem({ ...run, sport: 'walk' }, { ...analysis, summary: { ...analysis.summary, meters: 9_000 } })!, /velocidad/);
  const car = synth([{ seconds: 600, speed: 14 }]), driven = analyzeRun({ samples: car, pauses: [], laps: [], end: 600 }, 'run');
  assert.ok(countProblem(run, driven), 'en coche no cuenta');
});
test('sólo entran registros reconocidos y dentro de sus límites', () => {
  const push = (records: unknown[]) => runPushSchema.safeParse({ epoch: null, records });
  const record = { kind: 'activity', key: bea, at: '2026-12-30T12:00:00.000Z', value: { ...run, intruso: 'x' } }, clean = push([record]);
  assert.ok(clean.success && !JSON.stringify(clean.data).includes('intruso'));
  assert.ok(push([{ ...record, value: null }]).success);
  for (const bad of [{ ...record, kind: 'otro' }, { ...record, key: 'a b' }, { ...record, value: 'x' }, { ...record, value: { ...run, sport: 'nave' } }]) assert.equal(push([bad]).success, false);
  const segment = { id: ana, name: ' Cuesta ', sport: 'run', line: '_p~iF~ps|U_ulLnnqC', audience: 'friends' };
  assert.equal(segmentSchema.parse(segment).name, 'Cuesta');
  for (const bad of [{ ...segment, name: ' ' }, { ...segment, line: 'hola mundo' }, { ...segment, audience: 'public' }]) assert.equal(segmentSchema.safeParse(bad).success, false);
  const point = { lat: 19.4, lon: -99.1, at: '2026-12-30T12:00:00.000Z', line: '', meters: 10, active: 5, phase: 'running' };
  assert.ok(livePointSchema.safeParse(point).success);
  for (const bad of [{ ...point, lat: 91 }, { ...point, lat: 0, lon: 0 }, { ...point, nombre: 'x' }]) assert.equal(livePointSchema.safeParse(bad).success, false);
  assert.equal(clubEventSchema.safeParse({ id: ana, name: 'Domingo', at: '2020-01-01T10:00:00Z' }).success, false);
});

test('la llave de VITA LIVE sólo sirve para su actividad, sin cambios y hasta su hora', () => {
  const keys = vaultKeys(randomBytes(32).toString('base64'), 'run')!, other = vaultKeys(randomBytes(32).toString('base64'), 'run')!;
  const user = '00000000-0000-4000-8000-000000000001', live = '00000000-0000-4000-8000-0000000000aa', until = Date.now() + 60_000, key = liveKey(keys, user, live, until);
  assert.equal(liveOwner(keys, live, key), user);
  assert.equal(liveOwner(keys, user, key), null);
  assert.equal(liveOwner(other, live, key), null);
  assert.equal(liveOwner(keys, live, key, until + 1), null);
  assert.equal(liveOwner(keys, live, key.replace(String(until), String(until + 9e6))), null);
  assert.equal(liveOwner(keys, live, ''), null);
});
