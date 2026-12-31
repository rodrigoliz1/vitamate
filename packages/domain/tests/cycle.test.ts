import assert from 'node:assert/strict';
import test from 'node:test';
import { activePregnancy, beforePeriod, buildCycle, categoriesFor, cleanRecord, collectRecords, cycleCoachLines, daysBetween, defaultSettings, dueError, dueFromLastPeriod, editedByHand, fertileOn, fertileWindows, gestation, healthWrites, isDayKey, mergeHealth, periodDays, periodOn, phaseOn, planCycleNotices, shiftDay, toggleMark, topMarks, visitSummary, type CycleDay, type CycleRecords, type CycleSettings } from '../src/index.ts';

const TODAY = '2026-12-30';
const make = (settings: Partial<CycleSettings> = {}, patch: Partial<CycleRecords> = {}): CycleRecords => ({ settings: { ...defaultSettings('2026-01-01'), ...settings }, days: new Map(), stages: [], pregnancies: [], events: [], kicks: [], fixes: [], ...patch });
const put = (records: CycleRecords, day: string, change: Partial<CycleDay>) => { records.days.set(day, { ...(records.days.get(day) ?? { day, marks: {}, scales: {} }), ...change }); return records; };
const bleed = (records: CycleRecords, start: string, length = 5) => { for (let index = 0; index < length; index += 1) put(records, shiftDay(start, index), { flow: 'medium' }); return records; };
/** Periodos con estas duraciones de ciclo, que terminan `ago` días antes de hoy. */
const history = (lengths: number[], ago = 10, settings: Partial<CycleSettings> = {}) => {
  const records = make(settings);
  let start = shiftDay(TODAY, -ago);
  bleed(records, start);
  for (const length of [...lengths].reverse()) { start = shiftDay(start, -length); bleed(records, start); }
  return records;
};

test('sin datos no inventa nada', () => {
  const view = buildCycle(make(), TODAY);
  assert.equal(view.why, 'no_data');
  assert.deepEqual([view.day, view.forecasts, view.stats.average, view.periods], [null, [], null, []]);
  assert.equal(buildCycle(make({}, { settings: null }), TODAY).why, 'off');
});
test('un solo periodo sin duración conocida parte de 28 días y lo dice', () => {
  const view = buildCycle(history([]), TODAY);
  assert.equal(view.day, 11);
  assert.equal(view.assumed, true);
  assert.deepEqual([view.forecasts[0].expected, view.forecasts[0].confidence], [shiftDay(TODAY, 18), 'low']);
  assert.ok(daysBetween(view.forecasts[0].from, view.forecasts[0].to) >= 14);
  assert.equal(buildCycle(history([], 10, { cycleDays: 30 }), TODAY).assumed, false);
  // Con un supuesto no se le puede decir que va tarde.
  const old = buildCycle(history([], 40), TODAY);
  assert.deepEqual([old.why, old.late, old.skipped, old.forecasts[0].expected], [null, 0, true, shiftDay(TODAY, 16)]);
  assert.ok(!cycleCoachLines({ ...history([]), settings: { ...history([]).settings!, coach: { status: 'x' as never } } }, TODAY).join().includes('estimado entre'));
});
test('con lo que ella dice de su ciclo predice con margen amplio y confianza baja', () => {
  const view = buildCycle(history([], 10, { cycleDays: 30, periodDays: 4 }), TODAY);
  const [next, second, third] = view.forecasts;
  assert.equal(next.expected, shiftDay(TODAY, 20));
  assert.equal(next.confidence, 'low');
  assert.equal(next.days, 4);
  assert.ok(daysBetween(next.from, next.to) >= 8);
  assert.deepEqual([second.expected, third.expected, view.forecasts.length], [shiftDay(TODAY, 50), shiftDay(TODAY, 80), 6]);
});
test('ciclos regulares: más confianza, rango corto y más ciclos por delante', () => {
  const view = buildCycle(history([28, 29, 28, 28, 27, 28, 29]), TODAY);
  assert.equal(view.stats.cycles, 7);
  assert.equal(view.stats.average, 28.1);
  assert.equal(view.stats.variation, 2);
  assert.equal(view.forecasts[0].confidence, 'good');
  assert.equal(daysBetween(view.forecasts[0].from, view.forecasts[0].to), 4);
  assert.equal(view.forecasts.length, 12);
  const widths = view.forecasts.map(({ from, to }) => daysBetween(from, to));
  assert.deepEqual(widths, [...widths].sort((a, b) => a - b), 'el margen crece con la distancia');
});
test('la proyección parte del perfil y se va volviendo suya', () => {
  const next = (records: CycleRecords, age: number | null = null) => { const view = buildCycle({ ...records, age }, TODAY); return daysBetween(view.periods.at(-1)!.start, view.forecasts[0].expected); };
  assert.deepEqual([22, 34, 44, null].map((age) => next(history([]), age)), [30, 29, 28, 28], 'sin historial manda la edad');
  assert.equal(next(history([], 10, { cycleDays: 33 }), 22), 33, 'lo que ella dice pesa más que su edad');
  assert.equal(next(history([26]), 22), 27, 'un ciclo propio ya acerca el cálculo');
  assert.equal(next(history([26, 26, 26]), 22), 26, 'con tres, sólo cuentan los suyos');
  assert.ok(next(history([26, 26, 26, 31, 31, 31])) >= 29, 'los recientes pesan más');
  assert.equal(next(history([28, 28, 28, 41, 28, 28])), 28, 'uno raro no mueve la fecha');
});
test('una ovulación observada corrige el periodo que sigue', () => {
  const records = history([28, 28, 28], 20);
  const start = buildCycle(records, TODAY).periods.at(-1)!.start;
  put(records, shiftDay(start, 17), { marks: { lh_negative: 1 } });
  assert.equal(buildCycle(records, TODAY).observed, null);
  put(records, shiftDay(start, 18), { marks: { lh_positive: 1 } }); put(records, shiftDay(start, 19), { marks: { lh_positive: 1 } });
  const view = buildCycle(records, TODAY);
  assert.deepEqual([view.observed, view.forecasts[0].expected, fertileWindows(view, records)[0].ovulation], [shiftDay(start, 19), shiftDay(start, 32), shiftDay(start, 19)]);
  assert.equal(view.forecasts[1].expected, shiftDay(start, 60));
  // Con temperatura: seis bajas y tres altas.
  const warm = history([28, 28, 28], 20);
  for (let index = 8; index <= 18; index += 1) put(warm, shiftDay(start, index), { bbt: index < 16 ? 36.4 + index % 2 * .05 : 36.75 });
  assert.equal(buildCycle(warm, TODAY).observed, shiftDay(start, 15));
  // Si sus propios ciclos muestran otra distancia entre ovulación y periodo, se usa la suya.
  const own = history([28, 28, 28], 5);
  for (const { start: from, length } of buildCycle(own, TODAY).cycles) if (length) put(own, shiftDay(from, 16), { marks: { lh_positive: 1 } });
  assert.equal(buildCycle(own, TODAY).luteal, 11);
});
test('ciclos irregulares: margen grande o suspender la predicción', () => {
  const some = buildCycle(history([25, 34, 29, 37]), TODAY);
  assert.equal(some.forecasts[0].confidence, 'low');
  assert.ok(daysBetween(some.forecasts[0].from, some.forecasts[0].to) >= 12);
  const many = buildCycle(history([24, 52, 31, 60]), TODAY);
  assert.equal(many.why, 'irregular');
  assert.deepEqual(many.forecasts, []);
});
test('el manchado no abre un periodo y un día sin anotar no lo parte', () => {
  const records = make();
  put(records, '2026-12-01', { flow: 'spotting' });
  for (const day of ['2026-12-05', '2026-12-06', '2026-12-08']) put(records, day, { flow: 'light' });
  assert.deepEqual(buildCycle(records, TODAY).periods, [{ start: '2026-12-05', end: '2026-12-08', days: 4, open: false }]);
});
test('un sangrado a media etapa no parte el ciclo, a menos que ella diga que empezó otro', () => {
  const records = bleed(make(), '2026-12-01');
  put(records, '2026-12-13', { flow: 'light' });
  assert.equal(buildCycle(records, TODAY).periods.length, 1);
  put(records, '2026-12-13', { flow: 'light', start: true });
  assert.equal(buildCycle(records, TODAY).periods.length, 2);
});
test('marcar el final separa el sangrado que siga', () => {
  const records = make();
  put(records, '2026-12-01', { flow: 'medium' }); put(records, '2026-12-02', { flow: 'light', end: true }); put(records, '2026-12-04', { flow: 'light' });
  assert.equal(buildCycle(records, TODAY).periods[0].end, '2026-12-02');
});
test('editar el pasado recalcula todo igual, sin importar el orden en que se anotó', () => {
  const records = history([28, 28, 28]);
  const middle = buildCycle(records, TODAY).cycles[1].start;
  const reversed: CycleRecords = { ...records, days: new Map([...records.days].reverse()) };
  assert.deepEqual(buildCycle(reversed, TODAY), buildCycle(records, TODAY));
  for (let index = 0; index < 5; index += 1) records.days.delete(shiftDay(middle, index));
  assert.deepEqual(buildCycle(records, TODAY).cycles.map(({ length }) => length), [56, 28, null]);
});
test('un hueco de más de 90 días y un ciclo excluido no entran en promedios', () => {
  const records = history([28, 140, 28, 29]);
  let view = buildCycle(records, TODAY);
  assert.equal(view.cycles.find(({ length }) => length === 140)?.excluded, 'gap');
  assert.equal(view.stats.cycles, 3);
  records.fixes.push({ start: view.cycles.at(-2)!.start, excluded: true });
  view = buildCycle(records, TODAY);
  assert.equal(view.stats.cycles, 2);
  assert.equal(view.cycles.at(-2)?.excluded, 'person');
});
test('al pasarse de la fecha dice cuántos días y deja de prometer los siguientes', () => {
  const view = buildCycle(history([28, 28, 28, 28, 28, 28], 40), TODAY);
  assert.equal(view.late, 10);
  assert.equal(view.forecasts.length, 1);
  assert.equal(buildCycle(history([28, 28, 28], 100), TODAY).why, 'stale');
});
test('cada modalidad tiene sus reglas y cambiarla no toca los registros', () => {
  const records = history([28, 28, 28, 28]);
  const before = JSON.stringify([...records.days]);
  const why = (mode: CycleSettings['mode']) => buildCycle({ ...records, settings: { ...records.settings!, mode } }, TODAY).why;
  assert.deepEqual([why('cycle'), why('conceive'), why('no_period'), why('pregnancy')], [null, null, 'no_period', 'pregnancy']);
  assert.equal(buildCycle({ ...records, settings: { ...records.settings!, mode: 'perimenopause' } }, TODAY).forecasts[0].confidence, 'low');
  assert.equal(JSON.stringify([...records.days]), before);
});
test('las hormonas no se mezclan con ciclos naturales, y con implante o inyección no se predice', () => {
  const records = history([33, 33, 33, 28, 28, 28]);
  const start = buildCycle(records, TODAY).cycles[3].start;
  records.settings!.methods = [{ method: 'pill', from: start }];
  const view = buildCycle(records, TODAY);
  assert.equal(view.scheduled, true);
  assert.equal(daysBetween(view.periods.at(-1)!.start, view.forecasts[0].expected), 28);
  records.settings!.methods = [{ method: 'implant', from: start }];
  assert.equal(buildCycle(records, TODAY).why, 'hormones');
});
test('el embarazo suspende la predicción, no entra en promedios y se cierra sin perder nada', () => {
  const records = history([28, 28, 28, 28], 60);
  const lmp = buildCycle(records, TODAY).periods.at(-1)!.start;
  records.pregnancies.push({ id: 'p', confirmed: TODAY, basis: 'lmp', due: dueFromLastPeriod(lmp) });
  records.settings!.mode = 'pregnancy';
  assert.equal(buildCycle(records, TODAY).why, 'pregnancy');
  assert.equal(buildCycle(records, TODAY).day, null);
  assert.deepEqual(gestation(activePregnancy(records)!, TODAY), { week: 8, day: 4, trimester: 1, left: 220, ratio: 60 / 280, past: false });
  // Un sangrado durante el embarazo se conserva como dato, no como periodo.
  put(records, shiftDay(TODAY, -5), { flow: 'light' });
  assert.equal(buildCycle(records, TODAY).periods.at(-1)!.start, lmp);
  // Terminar el seguimiento, sin decir por qué.
  records.pregnancies[0] = { ...records.pregnancies[0], endedAt: TODAY, ending: null };
  records.settings!.mode = 'cycle';
  const later = shiftDay(TODAY, 40);
  assert.equal(buildCycle(records, later).why, 'postpartum');
  bleed(records, shiftDay(TODAY, 35));
  const view = buildCycle(records, later);
  assert.equal(view.cycles.at(-2)?.excluded, 'pregnancy');
  assert.equal(view.stats.average, 28);
  assert.equal(view.stats.longest, 28);
  assert.equal(view.day, 6);
});
test('tras el parto, el sangrado de las primeras ocho semanas no es un periodo', () => {
  const records = make({ mode: 'postpartum' }, { pregnancies: [{ id: 'p', confirmed: '2026-02-01', basis: 'due', due: '2026-10-01', endedAt: '2026-10-01', ending: 'birth' }] });
  bleed(records, '2026-10-01', 20);
  assert.equal(buildCycle(records, TODAY).periods.length, 0);
  assert.equal(buildCycle(records, TODAY).why, 'postpartum');
  bleed(records, '2026-12-20', 4);
  assert.equal(buildCycle(records, TODAY).periods.length, 1);
});
test('años bisiestos, fin de mes y husos: sólo se cuentan días', () => {
  assert.equal(shiftDay('2028-02-28', 1), '2028-02-29');
  assert.equal(shiftDay('2027-02-28', 1), '2027-03-01');
  assert.equal(daysBetween('2027-12-31', '2029-01-01'), 367);
  // Cambio de horario en varios países: sigue siendo un día.
  assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2);
  assert.ok(isDayKey('2028-02-29') && !isDayKey('2027-02-29') && !isDayKey('2027-13-01') && !isDayKey('hoy'));
  const zone = process.env.TZ;
  const views = ['Pacific/Kiritimati', 'America/Mexico_City', 'Pacific/Pago_Pago'].map((TZ) => { process.env.TZ = TZ; return JSON.stringify(buildCycle(history([28, 30, 29]), TODAY)); });
  if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  assert.equal(new Set(views).size, 1);
});
test('el calendario distingue lo anotado de lo estimado', () => {
  const records = history([28, 28, 28, 28, 28, 28]);
  const view = buildCycle(records, TODAY);
  const [next] = view.forecasts;
  assert.equal(periodOn(view, records, view.periods.at(-1)!.start), 'sure');
  assert.equal(periodOn(view, records, next.expected), 'likely');
  assert.equal(periodOn(view, records, next.from), 'maybe');
  assert.equal(periodOn(view, records, shiftDay(next.from, -1)), null);
  assert.equal(phaseOn(view, view.periods.at(-1)!.start), 'period');
  assert.equal(phaseOn(view, TODAY), 'after');
});
test('los días fértiles son seis y terminan en la ovulación, 13 días antes de cada periodo estimado', () => {
  const records = history([28, 28, 28, 28, 28, 28]);
  const view = buildCycle(records, TODAY);
  const windows = fertileWindows(view, records);
  assert.equal(windows.length, view.forecasts.length);
  assert.equal(daysBetween(windows[0].ovulation, view.forecasts[0].expected), 13);
  assert.equal(daysBetween(windows[0].from, windows[0].to), 5);
  assert.deepEqual([fertileOn(windows, windows[0].from), fertileOn(windows, windows[0].ovulation), fertileOn(windows, shiftDay(windows[0].to, 1))], ['fertile', 'ovulation', null]);
  assert.equal(fertileWindows(buildCycle(history([]), TODAY), history([])).length, 6, 'también con un solo periodo');
});
test('no hay días fértiles con hormonas, embarazo, perimenopausia ni al pasarse de la fecha', () => {
  const count = (records: CycleRecords) => fertileWindows(buildCycle(records, TODAY), records).length;
  assert.equal(count(history([28, 28], 10, { methods: [{ method: 'pill', from: '2026-01-01' }] })), 0);
  assert.equal(count(history([28, 28], 10, { mode: 'perimenopause' })), 0);
  assert.equal(count(history([28, 28], 10, { mode: 'pregnancy' })), 0);
  assert.equal(count(history([28, 28, 28, 28], 45)), 0);
  assert.equal(count(history([28, 28], 10, { predictions: false })), 0);
});
test('las opciones contrarias se excluyen y las de adultos no aparecen a menores', () => {
  let day: CycleDay = { day: TODAY, marks: {}, scales: {} };
  day = toggleMark(toggleMark(day, 'unprotected'), 'protected');
  day = toggleMark(toggleMark(day, 'sticky'), 'eggwhite');
  day = toggleMark(toggleMark(day, 'cramps', 2), 'cramps', 3);
  assert.deepEqual(day.marks, { protected: 1, eggwhite: 1, cramps: 3 });
  assert.deepEqual(toggleMark(day, 'cramps', 3).marks, { protected: 1, eggwhite: 1 });
  assert.ok(!categoriesFor('cycle', false).some((id) => ['sex', 'tests', 'contraception'].includes(id)));
  assert.ok(categoriesFor('perimenopause', true).includes('transition') && !categoriesFor('pregnancy', true).includes('products'));
});
test('VITACOACH sólo recibe lo autorizado y nunca lo íntimo', () => {
  const records = history([28, 28, 28, 28]);
  put(records, TODAY, { note: 'SECRETO', bbt: 36.6, marks: { cramps: 2, unprotected: 1, pregnancy_positive: 1, pill_missed: 1, eggwhite: 1, sad: 1, 'own:x': 3, dryness: 2 }, scales: { energy: 2 } });
  records.settings!.own = [{ id: 'x', name: 'PERSONAL', kind: 'symptom' }];
  assert.deepEqual(cycleCoachLines(records, TODAY), []);
  records.settings!.coach = { status: 'a', symptoms: 'a', mood: 'a', pregnancy: 'a' };
  const text = cycleCoachLines(records, TODAY).join(' ');
  assert.match(text, /Cólicos/); assert.match(text, /Energía 2/);
  assert.doesNotMatch(text, /SECRETO|PERSONAL|protección|Embarazo: positiva|Pastilla|Clara|36\.6|vaginal/);
  records.settings!.coach = { mood: 'a' };
  assert.doesNotMatch(cycleCoachLines(records, TODAY).join(' '), /Cólicos|Día/);
  records.settings!.on = false;
  assert.deepEqual(cycleCoachLines(records, TODAY), []);
});
test('los avisos no dicen de qué tratan, se retiran al cambiar de etapa y no pasan del límite', () => {
  const records = history([28, 28, 28, 28, 28, 28]);
  const now = new Date(2026, 11, 30, 8);
  records.settings!.reminders = [{ id: 'a', kind: 'period', on: true, time: '09:00', before: 2 }, { id: 'b', kind: 'medication', on: true, time: '21:00', title: 'Pastilla' }, { id: 'c', kind: 'weekly', on: true, time: '10:00' }, { id: 'd', kind: 'log', on: false, time: '20:00' }];
  records.events.push({ id: 'e', kind: 'visit', day: '2027-01-08', time: '17:00', title: 'Ginecología', remind: true });
  let notices = planCycleNotices(records, TODAY, now);
  assert.equal(notices.length, 3);
  assert.doesNotMatch(JSON.stringify(notices), /periodo|Pastilla|Ginec|VITACYCLE/i);
  assert.equal(notices.find(({ key }) => key === 'event:e')?.at?.getHours(), 15);
  records.settings!.openNotices = true;
  assert.match(JSON.stringify(planCycleNotices(records, TODAY, now)), /Pastilla/);
  records.settings!.mode = 'pregnancy';
  records.pregnancies.push({ id: 'p', confirmed: TODAY, basis: 'due', due: '2027-07-01' });
  notices = planCycleNotices(records, TODAY, now);
  assert.ok(!notices.some(({ key }) => key.startsWith('a:')) && notices.some(({ key }) => key.startsWith('c:')));
  records.settings!.reminders = Array.from({ length: 9 }, (_, index) => ({ id: `m${index}`, kind: 'medication' as const, on: true, time: '08:00', days: [1, 3, 5] }));
  assert.ok(planCycleNotices(records, TODAY, now).length <= 14);
  records.settings!.on = false;
  assert.deepEqual(planCycleNotices(records, TODAY, now), []);
});
test('el análisis cuenta repeticiones sólo con tres ciclos o más', () => {
  const records = history([28, 28, 28]);
  for (const { start, length } of buildCycle(records, TODAY).cycles) if (length) put(records, shiftDay(start, length - 2), { marks: { cramps: 2, sad: 1 } });
  assert.deepEqual(beforePeriod(records, buildCycle(records, TODAY)).map(({ mark, cycles, of }) => [mark, cycles, of]), [['cramps', 3, 3], ['sad', 3, 3]]);
  assert.deepEqual(topMarks(records, '2026-01-01', TODAY, (mark) => mark === 'cramps'), [{ mark: 'cramps', days: 3, level: 2 }]);
  assert.deepEqual(beforePeriod(history([28, 28]), buildCycle(history([28, 28]), TODAY)), []);
});
test('la validación tira lo desconocido y conserva lo correcto', () => {
  const day = cleanRecord('day', TODAY, { day: 'x', flow: 'medium', marks: { cramps: 2, intruso: 1, unprotected: 9 }, scales: { energy: 7, rest: 3 }, bbt: 90, note: ' a ', otro: 1 });
  assert.deepEqual(day, { day: TODAY, marks: { cramps: 2 }, scales: { rest: 3 }, flow: 'medium', note: 'a' });
  assert.equal(cleanRecord('day', '2026-02-30', {}), null);
  assert.equal(cleanRecord('settings', 'me', { mode: 'cycle' }), null);
  assert.equal(cleanRecord('pregnancy', 'p', { confirmed: TODAY, due: 'mañana', basis: 'due' }), null);
  const { settings } = make();
  assert.deepEqual(cleanRecord('settings', 'me', settings), settings);
  const all = collectRecords([{ kind: 'day', key: TODAY, at: 'a', value: day }, { kind: 'day', key: '2026-12-01', at: 'a', value: null }]);
  assert.equal(all.days.size, 1);
});
test('anotar un periodo pasado conserva lo que ya había', () => {
  const records = put(make(), '2026-12-02', { note: 'n', flow: 'heavy' });
  const days = periodDays(records, '2026-12-01', '2026-12-04');
  assert.deepEqual(days.map(({ flow }) => flow), ['yes', 'heavy', 'yes', 'yes']);
  assert.equal(days[1].note, 'n');
  assert.equal(days[0].start, true);
  assert.equal(periodDays(records, '2026-12-01', '2027-12-01').length, 15);
});
test('fecha probable razonable y resumen para consulta sin diagnósticos', () => {
  assert.equal(dueFromLastPeriod('2026-12-30'), '2027-10-06');
  assert.equal(dueError('2027-10-07', TODAY) !== null, true);
  assert.equal(dueError('2027-06-01', TODAY), null);
  const text = visitSummary(history([28, 29, 28]), TODAY);
  assert.match(text, /no un diagnóstico/);
});
test('Apple Health sólo llena huecos, no duplica y no repite lo que se quitó', () => {
  const records = put(make(), '2026-12-02', { flow: 'heavy' });
  const samples = [{ type: 'flow' as const, day: '2026-12-01', value: 3, start: true }, { type: 'spotting' as const, day: '2026-12-01', value: 0 }, { type: 'flow' as const, day: '2026-12-02', value: 2 }, { type: 'flow' as const, day: '2026-12-03', value: 5 }, { type: 'flow' as const, day: '2026-12-04', value: 3, own: true }, { type: 'mucus' as const, day: '2026-12-10', value: 5 }, { type: 'pregnancy' as const, day: '2026-12-11', value: 2 }];
  const changed = mergeHealth(records, samples, true);
  assert.deepEqual(changed.map(({ day }) => day).sort(), ['2026-12-01', '2026-12-10', '2026-12-11']);
  assert.equal(changed.find(({ day }) => day === '2026-12-01')?.flow, 'medium');
  for (const day of changed) records.days.set(day.day, cleanRecord('day', day.day, day) as CycleDay);
  assert.deepEqual(mergeHealth(records, samples, true), [], 'leer otra vez no cambia nada');
  assert.deepEqual(healthWrites(records, '2026-01-01').map(({ day }) => day), ['2026-12-02'], 'no se devuelve a Salud lo que vino de ahí');
  const before = records.days.get('2026-12-01')!;
  const { flow: _flow, start: _start, ...without } = before;
  records.days.set('2026-12-01', editedByHand(before, without));
  assert.deepEqual(records.days.get('2026-12-01')?.skip, ['flow']);
  assert.deepEqual(mergeHealth(records, samples, true), []);
  assert.ok(!mergeHealth(make(), samples, false).some(({ day }) => day === '2026-12-11'), 'las pruebas no aparecen a menores');
});
test('marcar el inicio un día después de empezar a anotar no crea un ciclo de un día', () => {
  const records = bleed(make(), '2026-11-01');
  put(records, '2026-11-29', { flow: 'light' }); put(records, '2026-11-30', { flow: 'medium', start: true }); put(records, '2026-12-01', { flow: 'medium' });
  const view = buildCycle(records, TODAY);
  assert.deepEqual(view.periods.map(({ start, end }) => [start, end]), [['2026-11-01', '2026-11-05'], ['2026-11-30', '2026-12-01']], 'vale el día que ella dijo');
  assert.equal(view.stats.average, 29);
  // Dos inicios seguidos (por ejemplo, de dos apps en Salud) son el mismo periodo.
  put(records, '2026-11-29', { start: true });
  assert.deepEqual(buildCycle(records, TODAY).periods.map(({ start }) => start), ['2026-11-01', '2026-11-29']);
  // Agregar un periodo que se encima con otro lo une.
  for (const day of periodDays(records, '2026-12-01', '2026-12-04')) records.days.set(day.day, day);
  assert.deepEqual(buildCycle(records, TODAY).periods.map(({ start, end }) => [start, end]).at(-1), ['2026-11-29', '2026-12-04']);
});
test('con permiso sólo de síntomas, VITACOACH no puede deducir un embarazo', () => {
  const records = put(make({ coach: { symptoms: 'x' } }), TODAY, { marks: { tightening: 3, afterpains: 3, scar: 2, heartburn: 2, cramps: 1 } });
  assert.deepEqual(cycleCoachLines(records, TODAY), ['Síntomas en 14 días (autorizado): Cólicos 1 d, intensidad 1/3.']);
});
