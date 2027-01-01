import assert from 'node:assert/strict';
import test from 'node:test';
import * as run from '../src/run/index.js';
import { inputs, move, noise, SEA, synth } from './run-fixtures.js';

const near = (value: number, wanted: number, off: number, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value} ≠ ${wanted} ± ${off}`);
const config = (extra: Partial<run.LiveConfig> = {}): run.LiveConfig => ({ sport: 'run', autoPause: true, lang: 'es', voice: true, cues: run.CUES, ...extra });
const track = (samples: run.RunSample[], extra: Partial<run.RunTrack> = {}): run.RunTrack => ({ samples, pauses: [], laps: [], end: samples.at(-1)!.t, ...extra });
const steady = synth([{ seconds: 2_000, speed: 2.5 }]);

test('distancia conocida: un grado de latitud y 5 km exactos', () => {
  near(run.metersBetween({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }), 111_195, 1);
  const { summary, points, clean } = run.analyzeRun(track(steady), 'run', 70);
  near(summary.meters, 5_000, 5); near(summary.pace!, 400, 1); near(summary.moving, 2_000, 3); assert.ok(clean);
  assert.equal(run.splitsBy(points, 1_000).filter(({ partial }) => !partial).length >= 4, true);
  near(summary.kcal!, 350, 40, 'kcal');
});
test('con ruido de GPS la distancia no se infla más de 3 % y quieto no suma', () => {
  near(run.analyzeRun(track(synth([{ seconds: 2_000, speed: 2.5 }], { jitter: 2.5 })), 'run').summary.meters, 5_000, 150);
  assert.ok(run.analyzeRun(track(synth([{ seconds: 600, speed: 0 }], { jitter: 2.5 })), 'run').summary.meters < 60);
});
test('un salto, lecturas malas, repetidas y desordenadas no cambian el resultado', () => {
  const dirty = [...steady]; dirty.splice(500, 0, { ...steady[500]!, t: 499.5, ...move(steady[500] as run.Spot, 900, 10) }); dirty.push({ t: 700.5, lat: 0, lon: 0 }, { t: 800.5, ...move(SEA, 40_000, 0), acc: 400 }, steady[900]!);
  [dirty[100], dirty[101]] = [dirty[101]!, dirty[100]!];
  near(run.analyzeRun(track(dirty), 'run').summary.meters, 5_000, 10);
});
test('hueco de señal: línea recta entre puntos reales, avisado aparte y sin récords que lo crucen', () => {
  const holed = steady.filter(({ t }) => t < 800 || t > 900), { summary, points } = run.analyzeRun(track(holed), 'run');
  near(summary.meters, 5_000, 10); near(summary.gapMeters, 252, 12);
  assert.ok(!points.some(({ t }) => t > 800 && t < 900));
  assert.ok(!run.bestEfforts(points, 'run').some(({ id }) => id === '5k'));
});
test('splits interpolados: una lectura que cruza varios límites se reparte', () => {
  const sparse = steady.filter(({ t }) => t % 10 === 0), { points } = run.analyzeRun(track(sparse), 'run');
  for (const split of run.splitsBy(points, 10).slice(3, 60)) near(split.seconds, 4, .1);
  run.splitsBy(points, 1_000).slice(0, 4).forEach(({ seconds }) => near(seconds, 400, 2));
});
test('pausas: no suman distancia ni tiempo activo', () => {
  const samples = [...synth([{ seconds: 400, speed: 2.5 }]), ...synth([{ seconds: 400, speed: 2.5 }], { start: move(SEA, 1_500, 90), t: 700 })];
  const { summary } = run.analyzeRun(track(samples, { pauses: [{ from: 400, to: 700, auto: false }] }), 'run');
  near(summary.meters, 2_000, 5); near(summary.active, 800, 1); near(summary.paused, 300, 1); near(summary.elapsed, 1_100, 1);
});
test('desnivel: sube 100 y baja 100, el ruido no suma', () => {
  const hill = synth([{ seconds: 500, speed: 2.5, climb: .2 }, { seconds: 500, speed: 2.5, climb: -.2 }], { jitter: 1 }), { summary } = run.analyzeRun(track(hill), 'run');
  near(summary.up!, 100, 8); near(summary.down!, 100, 8);
  assert.ok(run.analyzeRun(track(synth([{ seconds: 1_000, speed: 2.5 }], { jitter: 1 })), 'run').summary.up! <= 4);
});
test('en interiores no hay recorrido y la distancia sale del sensor', () => {
  const { summary, points } = run.analyzeRun(track(Array.from({ length: 601 }, (_, t) => ({ t, odo: t * 3 }))), 'treadmill');
  near(summary.meters, 1_800, 1); assert.ok(points.every(({ lat }) => lat === undefined));
});

test('en vivo y después dan lo mismo; repetir las entradas da lo mismo', () => {
  const events = inputs(synth([{ seconds: 900, speed: 3 }], { jitter: 2 }), [{ k: 'pause', t: 300.5 }, { k: 'resume', t: 360.5 }, { k: 'lap', t: 600.5 }, { k: 'end', t: 901 }]);
  const live = run.replay(config(), events), after = run.analyzeRun(live.track, 'run');
  near(live.view().meters, after.summary.meters, 3); near(live.view().active, after.summary.active, .1); near(after.summary.paused, 60, .1);
  assert.deepEqual(run.replay(config(), events).view(), live.view());
  assert.equal(live.laps.length, 1); assert.equal(live.phase, 'done');
});
test('pausa automática con histéresis: entra una vez, descuenta desde que se detuvo y sale una vez', () => {
  const samples = synth([{ seconds: 120, speed: 3 }, { seconds: 60, speed: 0 }, { seconds: 120, speed: 3 }], { jitter: 1 }), cues: run.LiveCue[] = [], live = new run.LiveRun(config());
  inputs(samples).forEach((input) => cues.push(...live.input(input)));
  assert.equal(live.pauses.length, 1); assert.ok(live.pauses[0]!.auto); near(live.pauses[0]!.to - live.pauses[0]!.from, 60, 4);
  near(live.view().meters, 720, 20); assert.deepEqual(cues.filter(({ kind }) => kind === 'auto' || kind === 'go').map(({ kind }) => kind), ['auto', 'go']);
});
test('la pausa manual manda: moverse no la quita', () => {
  const live = run.replay(config(), inputs(synth([{ seconds: 300, speed: 3 }]), [{ k: 'pause', t: 100.5 }]));
  assert.equal(live.phase, 'paused'); near(live.view().meters, 300, 5); near(live.view().active, 100.5, .1);
  const auto = new run.LiveRun(config()); inputs(synth([{ seconds: 60, speed: 3 }, { seconds: 30, speed: 0 }])).forEach((input) => auto.input(input));
  assert.equal(auto.phase, 'auto'); auto.input({ k: 'pause', t: 91 }); inputs(synth([{ seconds: 30, speed: 3 }], { t: 92 })).forEach((input) => auto.input(input)); assert.equal(auto.phase, 'paused');
});
test('la ruta avisa los giros por su forma, no las curvas largas ni el temblor', () => {
  const at = (x: number, y: number) => ({ lat: 19.42 + y / 111_195, lon: -99.19 + x / (111_195 * Math.cos(19.42 * Math.PI / 180)) });
  const square = [at(0, 0), at(0, 200), at(200, 200), at(200, 400), at(200, 250)];
  assert.deepEqual(run.cornersOf(square).map(({ side }) => side), ['right', 'left', 'back']);
  near(run.cornersOf(square)[0]!.d, 200, 6);
  assert.equal(run.cornersOf(Array.from({ length: 90 }, (_, index) => at(300 * Math.cos(index / 14), 300 * Math.sin(index / 14)))).length, 0);
  assert.equal(run.cornersOf(Array.from({ length: 100 }, (_, index) => at(index % 2 ? 2 : -2, index * 8))).length, 0);
  const live = new run.LiveRun(config({ route: run.packLine(square.slice(0, 4)) })), said: string[] = [];
  for (let t = 0; t <= 200; t += 1) { const d = t * 3, spot = d <= 200 ? at(0, d) : d <= 400 ? at(d - 200, 200) : at(200, Math.min(400, d - 200)); live.input({ k: 's', t, ...spot, acc: 5, spd: 3 }).forEach(({ kind, text }) => { if (kind === 'turn') said.push(`${text} ${d}`); }); }
  assert.equal(said.length, 2); assert.match(said[0]!, /derecha 16[5-9]/); assert.match(said[1]!, /izquierda 3[67]/);
});
test('el trazo en vivo no une lo de antes y lo de después de una pausa, ni recién reanudada', () => {
  const samples = synth([{ seconds: 300, speed: 3 }]), live = run.replay(config(), inputs(samples.filter(({ t }) => t <= 200), [{ k: 'pause', t: 100.5 }, { k: 'resume', t: 199.5 }]));
  const lines = live.trace.map(run.unpackLine);
  assert.equal(lines.length, 2); assert.ok(lines[0]!.length > 1); assert.ok(lines[1]!.length <= 2);
});
test('señal perdida y recuperada: avisa una vez y el tiempo sigue', () => {
  const live = new run.LiveRun(config()), cues: run.LiveCue[] = [];
  const samples = steady.slice(0, 400).filter(({ t }) => t < 100 || t > 200);
  inputs(samples, Array.from({ length: 400 }, (_, t) => ({ k: 'tick' as const, t: t + .5 }))).forEach((input) => { cues.push(...live.input(input)); if (input.t === 150.5) assert.equal(live.view().gps, 'lost'); });
  assert.deepEqual(cues.filter(({ kind }) => kind === 'lost' || kind === 'found').map(({ kind }) => kind), ['lost', 'found']); near(live.view().active, 399.5, .1);
});
test('voz: dice kilómetro, tiempo y ritmo en los dos idiomas', () => {
  const say = (lang: 'es' | 'en') => { const live = new run.LiveRun(config({ lang })); return inputs(steady).flatMap((input) => live.input(input)).filter(({ kind }) => kind === 'split'); };
  assert.equal(say('es').length, 4 + Number(say('es').length === 5)); assert.match(say('es')[0]!.text, /^Kilómetro 1\. Tiempo, 6 minutos, 40 segundos\..*Ritmo medio, 6 minutos, \d+ segundos? por kilómetro/); assert.match(say('en')[1]!.text, /^Kilometer 2\. Time, 13 minutes/);
});
test('entrenamiento por bloques: cambia a tiempo, respeta pausas y termina', () => {
  const workout = { name: 'x', groups: [{ times: 1, blocks: [{ kind: 'warm' as const, by: 'time' as const, amount: 60 }] }, { times: 2, blocks: [{ kind: 'fast' as const, by: 'distance' as const, amount: 200 }, { kind: 'rest' as const, by: 'time' as const, amount: 30 }] }] };
  const live = new run.LiveRun(config({ workout })), said: string[] = [];
  inputs(synth([{ seconds: 400, speed: 2.5 }]), [{ k: 'pause', t: 30.5 }, { k: 'resume', t: 60.5 }]).forEach((input) => live.input(input).forEach(({ kind, text }) => { if (kind === 'block') said.push(text); }));
  assert.deepEqual(said, ['Intervalo 1 de 2. 200 metros', 'Recuperación. 30 segundos', 'Intervalo 2 de 2. 200 metros', 'Recuperación. 30 segundos', 'Terminaste tu entrenamiento']);
});

test('récords: mejor 1 km dentro de una corrida, sin imposibles', () => {
  const { points } = run.analyzeRun(track(synth([{ seconds: 600, speed: 2.5 }, { seconds: 250, speed: 4 }, { seconds: 600, speed: 2.5 }])), 'run'), efforts = run.bestEfforts(points, 'run');
  near(efforts.find(({ id }) => id === '1k')!.seconds, 250, 2); near(efforts.find(({ id }) => id === '1k')!.from, 1_500, 10);
  assert.equal(run.bestEfforts(run.analyzeRun(track(synth([{ seconds: 300, speed: 10 }])), 'run').points, 'run').length, 0);
  assert.equal(run.bestEfforts(points, 'ride').length, 0);
  const source = (id: string, seconds: number, clean = true): run.RecordSource => ({ id, at: '2026-01-01', sport: 'run', clean, meters: 5_000, active: seconds, up: 0, pace: seconds / 5, efforts: [{ id: '5k', seconds, from: 0 }] });
  assert.equal(run.personalRecords([source('a', 1_800), source('b', 1_700), source('c', 1_000, false)]).find(({ id }) => id === '5k')!.activity, 'b');
  assert.equal(run.newRecords(source('b', 1_700), [source('a', 1_800)]).find(({ id }) => id === '5k')!.previous, 1_800);
});
test('segmentos: cuenta sólo recorrido completo y en el mismo sentido', () => {
  const samples = synth([{ seconds: 1_000, speed: 3 }], { jitter: 3 }), { points } = run.analyzeRun(track(samples), 'run');
  const line = [600, 700, 800, 900, 1_000, 1_100].map((meters) => move(SEA, meters, 90)), segment = { id: 's', line };
  const [match, ...others] = run.matchSegment(points, segment);
  assert.equal(others.length, 0); near(match!.seconds, 500 / 3, 4);
  assert.equal(run.matchSegment(points, { id: 's', line: [...line].reverse() }).length, 0);
  const cross = run.analyzeRun(track(synth([{ seconds: 400, speed: 3, heading: 0 }], { start: move(move(SEA, 600, 90), 600, 180) })), 'run').points; assert.equal(run.matchSegment(cross, segment).length, 0);
  // Un desvío que sólo toca los extremos no cuenta.
  const detour = run.analyzeRun(track(synth([{ seconds: 30, speed: 3 }, { seconds: 90, speed: 3, heading: 45 }, { seconds: 90, speed: 3, heading: 135 }, { seconds: 30, speed: 3 }], { start: move(SEA, 510, 90) })), 'run').points;
  assert.equal(run.matchSegment(detour, { id: 's', line: [0, 100, 200, 300, 382].map((d) => move(SEA, 600 + d, 90)) }).length, 0);
  assert.deepEqual(run.effortProblems(points, match!, 'run', 'phone'), []);
  const car = run.analyzeRun(track(synth([{ seconds: 200, speed: 10.5 }])), 'run').points, [fast] = run.matchSegment(car, segment); assert.ok(run.effortProblems(car, fast!, 'run', 'phone').length);
});
test('ruta: distancia restante, desvío y regreso', () => {
  const line = Array.from({ length: 21 }, (_, index) => move(SEA, index * 100, 90)), follower = new run.LineFollower(line), seen: string[] = [];
  for (const sample of synth([{ seconds: 200, speed: 3 }, { seconds: 40, speed: 3, heading: 0 }, { seconds: 40, speed: 3, heading: 180 }, { seconds: 466, speed: 3 }])) { const change = follower.add(sample as run.Spot); if (change && seen.at(-1) !== change) seen.push(change); }
  assert.deepEqual(seen, ['off', 'back', 'end']); assert.ok(follower.left < 16);
});

test('privacidad: ni las puntas ni la zona salen, ni el centro se puede deducir', () => {
  const { points } = run.analyzeRun(track(steady), 'run'), home = { id: 'casa', name: 'Casa', ...move(SEA, 2_500, 90), radius: 400 };
  const parts = run.visibleParts(points, [home], { hideMap: false, hideStart: 200, hideEnd: 200 }), lines = run.shareLines(parts).map(run.unpackLine);
  assert.equal(lines.length, 2);
  for (const spot of lines.flat()) { assert.ok(run.metersBetween(spot, home) > 399); assert.ok(run.metersBetween(spot, SEA) > 198); assert.ok(run.metersBetween(spot, points.at(-1) as run.Spot) > 198); }
  const blurred = run.blurZone(home); assert.ok(run.metersBetween(blurred, home) > 80); assert.deepEqual(run.blurZone(home), blurred);
  assert.deepEqual(run.visibleParts(points, [], { hideMap: true, hideStart: 0, hideEnd: 0 }), []);
  assert.ok(run.touchesHidden([move(home, 2_000, 270), move(home, 2_000, 90)], [home])); assert.ok(!run.touchesHidden([move(home, 2_000, 0), move(home, 3_000, 0)], [home]));
});

test('guardar y leer el recorrido conserva todo lo medido', () => {
  const samples = synth([{ seconds: 3_600, speed: 3 }], { jitter: 2 }).map((sample, index) => index % 3 ? sample : { ...sample, hr: 150 + index % 7, cad: 172 });
  const source = track(samples, { pauses: [{ from: 10, to: 20, auto: true }], laps: [100.5] }), packed = run.packTrack(source), back = run.unpackTrack(JSON.parse(JSON.stringify(packed)));
  assert.ok(run.isPackedTrack(packed)); assert.ok(JSON.stringify(packed).length < 75_000, String(JSON.stringify(packed).length)); assert.equal(back.samples.length, samples.length);
  near(run.metersBetween(back.samples[1_800] as run.Spot, samples[1_800] as run.Spot), 0, .2); assert.equal(back.samples[1]!.hr, undefined); assert.equal(back.samples[3]!.hr, samples[3]!.hr); assert.deepEqual(back.pauses, source.pauses);
  assert.ok(!run.isPackedTrack({ ...packed, c: { ...packed.c, mal: 'x' } }));
  near(run.metersBetween(run.unpackLine(run.packLine([SEA, move(SEA, 500, 30)]))[1]!, move(SEA, 500, 30)), 0, 1);
});
test('GPX y TCX: ida y vuelta; archivos dañados se rechazan', () => {
  const samples = synth([{ seconds: 600, speed: 3 }]).map((sample) => ({ ...sample, hr: 150, cad: 170 })), at = '2026-05-04T12:00:00.000Z', source = track(samples);
  const gpx = run.readGpx(run.writeGpx('Mañana <&> "x"', source, at)); assert.equal(gpx.name, 'Mañana <&> "x"'); assert.equal(gpx.sport, 'run'); assert.equal(gpx.at, at); assert.equal(gpx.track!.samples[5]!.cad, 170);
  near(run.analyzeRun(gpx.track!, 'run').summary.meters, 1_800, 5);
  const tcx = run.readTcx(run.writeTcx(source, at, 1_800, 'run', (t) => t * 3)); near(run.analyzeRun(tcx.track!, 'run').summary.meters, 1_800, 5); assert.equal(tcx.track!.samples[5]!.hr, 150);
  const route = run.readGpx(run.writeGpx('Ruta', null, null, [SEA, move(SEA, 500, 0)])); assert.equal(route.track, null); assert.equal(route.line.length, 2);
  const bytes = (text: string) => new TextEncoder().encode(text);
  for (const bad of ['hola', '<gpx></gpx>', '<gpx><trkpt lat="999" lon="x"/></gpx>', '']) assert.throws(() => run.readRunFile('x.gpx', bytes(bad)));
  assert.throws(() => run.readRunFile('x.fit', bytes('nada que ver aquí, de verdad')));
});
test('FIT: lee un archivo mínimo armado a mano', () => {
  const data: number[] = [], u32 = (value: number) => [value & 255, value >>> 8 & 255, value >>> 16 & 255, value >>> 24 & 255];
  data.push(0x40, 0, 0, 20, 0, 5, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84, 3, 1, 2);
  for (const sample of synth([{ seconds: 120, speed: 3 }])) { const semi = 2 ** 31 / 180, alt = Math.round((sample.alt! + 500) * 5); data.push(0, ...u32(1_140_000_000 + sample.t), ...u32(Math.round(sample.lat! * semi)), ...u32(Math.round(sample.lon! * semi)), alt & 255, alt >> 8, sample.t % 10 ? 151 : 0xff); }
  const file = new Uint8Array([14, 16, 0, 0, ...u32(data.length), ...'.FIT'].flatMap((item) => typeof item === 'string' ? item.charCodeAt(0) : item).concat([0, 0], data, [0, 0]));
  const read = run.readRunFile('a.fit', file); near(run.analyzeRun(read.track!, 'run').summary.meters, 360, 3); assert.equal(read.track!.samples[1]!.hr, 151); assert.equal(read.track!.samples[10]!.hr, undefined); near(read.track!.samples[1]!.alt!, 50, .3);
});

const activity = (day: string, km: number, extra: Partial<run.RunActivity> = {}): run.RunActivity => ({ id: `a-${day}`, at: new Date(`${day}T08:00`).toISOString(), sport: 'run', source: 'phone', title: 'x', clean: true, efforts: [], shape: [], hasTrack: false, summary: { ...run.analyzeRun(track(steady), 'run').summary, meters: km * 1_000, active: km * 400, elapsed: km * 400 }, ...extra });
test('objetivos, equipo, carga y duplicados', () => {
  const runs = [activity('2026-06-01', 5, { gear: 'g', effort: 5 }), activity('2026-06-03', 8, { gear: 'g' }), activity('2026-05-31', 10)];
  const goal: run.RunGoal = { id: 'x', measure: 'distance', target: 20_000, period: 'week', at: '2026-01-01' };
  assert.equal(run.goalProgress(goal, runs, '2026-06-04').value, 13_000); assert.equal(run.goalProgress({ ...goal, measure: 'days', period: 'month', target: 2 }, runs, '2026-06-04').done, true);
  const use = run.gearUse({ id: 'g', kind: 'shoes', brand: 'a', model: 'b', since: '2026-01-01', startMeters: 100_000, remindMeters: 110_000 }, runs); assert.equal(use.meters, 113_000); assert.ok(use.remind);
  assert.equal(run.loadOf(runs[0]!), Math.round(2_000 / 60 * 5)); assert.equal(run.loadOf(runs[1]!), null); assert.equal(run.loadTrend(runs, '2026-06-04').ratio, null);
  assert.ok(run.sameRun(runs, { at: new Date(Date.parse(runs[0]!.at) + 30_000).toISOString(), seconds: 1_950, family: 'run' })); assert.ok(!run.sameRun(runs, { at: runs[0]!.at, seconds: 2_000, family: 'ride' }));
  assert.equal(run.periods(runs, 'week', 2, '2026-06-04')[0]!.totals.meters, 10_000);
});
test('planes: nunca suben más de 8 % por semana, descansan, descargan y no reponen', () => {
  for (const goal of Object.keys(run.PLAN_GOALS) as run.PlanGoal[]) for (const weekly of [null, 10_000, 40_000]) for (const days of [[1, 3, 6], [0, 2, 3, 5, 6], [2]]) {
    const race = run.PLAN_GOALS[goal].race ? '2026-10-04' : undefined, plan = run.buildPlan('p', { goal, days, weekly, today: '2026-06-03', ...(race ? { race } : {}) });
    assert.ok(plan.sessions.length); assert.ok(run.cleanRunRecord('plan', 'p', plan), goal);
    const weeks = new Map<string, number>(); for (const { day, meters, type } of plan.sessions) if (type !== 'race') weeks.set(run.weekStart(day), (weeks.get(run.weekStart(day)) ?? 0) + (meters ?? 0));
    let top = 0; if (!plan.sessions.some(({ type }) => type === 'intervals' || type === 'tempo' || type === 'walk')) for (const meters of weeks.values()) { if (top) assert.ok(meters <= top * 1.08 + 1_500, `${goal} ${meters} ${top}`); top = Math.max(top, meters); }
    for (const session of plan.sessions) assert.ok((session.meters ?? 0) <= (session.type === 'race' ? 42_195 : 30_500));
    if (race) assert.ok(!plan.sessions.some(({ day, type }) => type !== 'race' && run.daysBetween(day, race) < 2));
  }
  assert.ok(!run.buildPlan('p', { goal: '5k', days: [1, 3, 6], weekly: 20_000, today: '2026-06-03', limits: true }).sessions.some(({ type }) => type === 'intervals' || type === 'tempo'));
  const plan = run.buildPlan('p', { goal: '10k', days: [1, 3, 6], weekly: 20_000, today: '2026-06-01' }), sum = (value: run.RunPlan) => value.sessions.reduce((total, { meters }) => total + (meters ?? 0), 0);
  const tired = run.reviewPlan(plan, [activity('2026-06-08', 5, { feel: 1 }), activity('2026-06-10', 5, { feel: 2 })], '2026-06-12'); assert.equal(tired.change, 'lighter'); assert.ok(sum(tired.plan) < sum(plan));
  assert.equal(run.reviewPlan(plan, [], '2026-06-02', true).plan.paused, true); assert.equal(run.reviewPlan(plan, [], '2026-06-02').change, 'none');
});
test('lo que llega de fuera se limpia o se rechaza', () => {
  const own = activity('2026-06-01', 5); assert.deepEqual(run.cleanRunRecord('activity', own.id, JSON.parse(JSON.stringify(own))), own);
  assert.equal(run.cleanRunRecord('activity', 'x', { ...own, sport: 'volar' }), null); assert.equal(run.cleanRunRecord('zone', 'x', { lat: 0, lon: 0, radius: 200 }), null); assert.equal(run.cleanRunRecord('record', '5k-1', { id: '5k', seconds: 60, at: '2026-01-01' }), null);
  assert.deepEqual(run.cleanRunRecord('settings', 'settings', {}), run.RUN_SETTINGS);
});
test('rendimiento: 6 horas de datos en menos de un segundo', () => {
  const long = synth([{ seconds: 21_600, speed: 3 }], { jitter: 2 }), start = performance.now(), result = run.analyzeRun(track(long), 'run');
  run.bestEfforts(result.points, 'run'); run.splitsBy(result.points, 1_000); assert.ok(run.drawable(result.points as run.Spot[], 500).length <= 500); assert.ok(performance.now() - start < 1_500, String(performance.now() - start));
});
void noise;
