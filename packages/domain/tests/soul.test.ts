import assert from 'node:assert/strict';
import test from 'node:test';
import { BIBLE, BREATHS, breathAt, easter, EVANGELICAL_TEXTS, feasts, mixWav, MYSTERIES, mysteriesFor, PASSAGES, passageFor, PAUSES, readVault, REFLECTIONS, season, soundLoop, SOUNDS, upcomingFeasts } from '../src/soul/index';

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
test('la Pascua cae en las fechas conocidas', () => {
  assert.deepEqual([2024, 2025, 2026, 2027, 2028, 2038].map((year) => iso(easter(year))), ['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2028-04-16', '2038-04-25']);
});
test('tiempos litúrgicos y fiestas', () => {
  const expected = { '2026-12-31': 'navidad', '2027-01-10': 'navidad', '2027-01-11': 'ordinario', '2027-02-09': 'ordinario', '2027-02-10': 'cuaresma', '2027-03-24': 'cuaresma', '2027-03-25': 'triduo', '2027-03-28': 'pascua', '2027-05-16': 'pascua', '2027-05-17': 'ordinario', '2026-11-28': 'ordinario', '2026-11-29': 'adviento', '2022-11-27': 'adviento', '2023-12-03': 'adviento' };
  for (const [day, name] of Object.entries(expected)) assert.equal(season(day), name, day);
  const year = Object.fromEntries(feasts(2027, 'catolico').map((feast) => [feast.name, feast.day]));
  assert.equal(year['Miércoles de Ceniza'], '2027-02-10');
  assert.equal(year['Pentecostés'], '2027-05-16');
  assert.equal(year['La Epifanía del Señor'], '2027-01-03');
  assert.equal(year['El Bautismo del Señor'], '2027-01-10');
  assert.equal(year['La Inmaculada Concepción'], '2027-12-08');
  assert.equal(feasts(2030, 'catolico').find((feast) => feast.name === 'La Inmaculada Concepción')!.day, '2030-12-09');
  const late = Object.fromEntries(feasts(2028, 'catolico').map((feast) => [feast.name, feast.day]));
  assert.deepEqual([late['La Epifanía del Señor'], late['El Bautismo del Señor']], ['2028-01-02', '2028-01-09']);
  assert.equal(feasts(2029, 'catolico').find((feast) => feast.name === 'El Bautismo del Señor')!.day, '2029-01-08');
  assert.equal(year['Corpus Christi'], '2027-05-27');
  assert.equal(year['Cristo Rey'], '2027-11-21');
  assert.equal(year['La Anunciación'], undefined);
  assert.ok(!feasts(2027, 'cristiano').some((feast) => /Virgen|Guadalupe|Santos/.test(feast.name)));
  assert.equal(upcomingFeasts('2026-12-31', 'catolico')[0]!.name, 'Santa María, Madre de Dios');
});
test('cada cita existe en la Biblia incluida', () => {
  const refs = [...PASSAGES.map(([ref]) => ref), ...EVANGELICAL_TEXTS, ...Object.values(MYSTERIES).flatMap((set) => set.list.map((item) => item.ref))].filter((ref) => ref !== null);
  for (const ref of refs) { const [name, text] = BIBLE[ref] ?? []; assert.ok(name && text && text.length > 20 && !/[[\]]/.test(text), ref); }
  assert.equal(new Set(PASSAGES.map(([ref]) => ref)).size, PASSAGES.length);
  assert.notEqual(passageFor('2027-01-01'), passageFor('2027-01-02'));
  for (const set of Object.values(MYSTERIES)) assert.equal(set.list.length, 5);
  assert.deepEqual([0, 1, 4, 5].map(mysteriesFor), ['gloriosos', 'gozosos', 'luminosos', 'dolorosos']);
});
test('respiración cómoda y pausas completas', () => {
  for (const { beat } of BREATHS) assert.ok(beat.every((part) => part <= 7) && beat[1] <= 3);
  assert.deepEqual(breathAt([4, 0, 6, 0], 5), { phase: 'suelta', progress: 1 / 6, left: 5 });
  assert.deepEqual(breathAt([4, 0, 6, 0], 10), { phase: 'inhala', progress: 0, left: 4 });
  assert.ok(REFLECTIONS.length >= 20 && PAUSES.every((pause) => pause.steps.length >= 4));
});
test('cada ambiente suena parejo, sin salto al repetirse y sin reventar', () => {
  for (const { id } of SOUNDS) {
    const loop = soundLoop(id);
    let power = 0, peak = 0;
    for (const value of loop) { assert.ok(Number.isFinite(value)); power += value * value; peak = Math.max(peak, Math.abs(value)); }
    assert.ok(Math.abs(Math.sqrt(power / loop.length) - 0.14) < 0.002, id);
    assert.ok(peak < 6, `${id} ${peak}`);
  }
  const tone = soundLoop('acorde');
  let step = 0;
  for (let i = 1; i < tone.length; i += 1) step = Math.max(step, Math.abs(tone[i]! - tone[i - 1]!));
  assert.ok(Math.abs(tone[0]! - tone.at(-1)!) <= step * 1.5);
  const wav = mixWav({ lluvia: 50, mar: 30 })!;
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF');
  assert.equal(mixWav({ lluvia: 0 }), null);
});
test('sin consentimiento no hay camino de fe', () => {
  assert.equal(readVault('{"path":"catolico"}').path, 'secular');
  assert.equal(readVault('{"path":"catolico","consentAt":"2027-01-01"}').path, 'catolico');
  assert.deepEqual(readVault(null).notes, []);
});
