import assert from 'node:assert/strict';
import test from 'node:test';
import { activeDayKeys, habitAdvice, habitLogId, habitStatus, habitStrength, helpRegion, localDateKey, planNotices, quitCheckId, quitStats, safeLink, splitLinks, type EngagementHistory, type Habit, type HabitLog, type HabitSize, type Quit, type QuitEvent } from '../src/index.js';

const NOW = new Date(2026, 11, 30, 12, 0);
const before = (days: number, hour = 9) => new Date(2026, 11, 30 - days, hour);
const habit = (days: number, change: Partial<Habit> = {}): Habit => ({ id: 'h', name: 'Leer', icon: 'book', tone: 0, cue: '', tiny: 'Una página', full: 'Diez', days: [0, 1, 2, 3, 4, 5, 6], time: '20:00', createdAt: before(days).toISOString(), ...change });
const log = (back: number, size: HabitSize = 'full'): HabitLog => { const day = localDateKey(before(back)); return { id: habitLogId('h', day), habitId: 'h', day, size, at: before(back).toISOString() }; };
const range = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, index) => from - index);

test('el arraigo llega a 95 con 66 días y un día perdido no lo borra', () => {
  assert.equal(habitStrength(habit(65), range(65, 0).map((day) => log(day)), NOW), 95);
  const steady = habitStrength(habit(40), range(40, 0).map((day) => log(day)), NOW);
  const once = habitStrength(habit(40), range(40, 0).filter((day) => day !== 5).map((day) => log(day)), NOW);
  const twice = habitStrength(habit(40), range(40, 0).filter((day) => day !== 5 && day !== 4).map((day) => log(day)), NOW);
  assert.ok(once < steady && steady - once < 5 && twice < once && twice > steady * .8);
});
test('la versión pequeña suma, la pausa no resta y hoy no cuenta como falta', () => {
  assert.ok(habitStrength(habit(10), range(10, 0).map((day) => log(day, 'tiny')), NOW) > 25);
  const logs = range(10, 1).map((day) => log(day, day === 3 ? 'rest' : 'full'));
  assert.equal(habitStrength(habit(10), logs, NOW), habitStrength(habit(9), range(9, 1).map((day) => log(day)), NOW));
  assert.equal(habitStatus(habit(10), logs, NOW).comeback, false);
  assert.equal(habitStatus(habit(10), logs.filter(({ day }) => day !== localDateKey(before(1))), NOW).comeback, true);
  assert.equal(habitStatus(habit(10, { days: [0] }), [], NOW).due, false);
});
test('a las dos semanas propone achicar o crecer, una sola vez', () => {
  assert.equal(habitAdvice(habit(5), [], NOW), null);
  assert.equal(habitAdvice(habit(20), [log(2), log(5)], NOW), 'shrink');
  assert.equal(habitAdvice(habit(20), range(20, 1).map((day) => log(day)), NOW), 'grow');
  assert.equal(habitAdvice(habit(20, { reviewedOn: localDateKey(before(1)) }), [], NOW), null);
});

const quit = (days: number, change: Partial<Quit> = {}): Quit => ({ id: 'q', kind: 'cigarettes', name: '', mode: 'quit', startAt: before(days).toISOString(), createdAt: before(days).toISOString(), usualPerDay: 10, limitPerDay: null, costPerDay: 80, reasons: [], plans: [{ trigger: 'Café', action: 'Caminar' }], supportName: '', supportPhone: '', checkInTime: '21:00', openNotices: false, shareWithCoach: false, ...change });
const event = (id: string, type: QuitEvent['type'], at: Date, change: Partial<QuitEvent> = {}): QuitEvent => ({ id, quitId: 'q', type, at: at.toISOString(), ...change });

test('un tropiezo reinicia la racha, no los días a favor', () => {
  const clean = quitStats(quit(20), [], NOW);
  assert.deepEqual([clean.days, clean.goodDays, clean.totalDays, clean.best, clean.saved], [20, 21, 21, 20, 1_600]);
  const slipped = quitStats(quit(20), [event('a', 'slip', before(6, 10)), event('b', 'slip', before(6, 23))], NOW);
  assert.deepEqual([slipped.days, slipped.goodDays, slipped.totalDays, slipped.saved], [5, 20, 21, 1_520]);
  assert.equal(slipped.best, 14);
  assert.equal(slipped.nextMilestone, 7);
});
test('reducir compara con el límite y el inicio puede ser futuro', () => {
  const reduce = quit(4, { mode: 'reduce', limitPerDay: 5 });
  const stats = quitStats(reduce, [event(quitCheckId('q', 'x'), 'check', before(2, 21), { amount: 8 }), event('ok', 'check', before(1, 21), { amount: 5 }), event('s', 'slip', before(1, 20))], NOW);
  assert.deepEqual([stats.goodDays, stats.totalDays], [4, 5]);
  const future = quitStats(quit(-3), [], NOW);
  assert.deepEqual([future.started, future.days, future.totalDays, future.goodDays, future.best, future.saved], [false, 0, 0, 0, 0, 0]);
});
test('aprende la hora difícil sólo con suficientes marcas', () => {
  const few = [1, 2].map((day) => event(`u${day}`, 'urge', before(day, 17)));
  assert.equal(quitStats(quit(20), few, NOW).riskHour, null);
  const many = [1, 2, 3, 4, 5].map((day) => event(`u${day}`, 'urge', before(day, 17), { trigger: 'Café', helped: 'Caminar' }));
  const stats = quitStats(quit(20), many, NOW);
  assert.ok(Math.abs(stats.riskHour! - 17) <= 1);
  assert.deepEqual([stats.topTrigger, stats.topHelp, stats.resisted], ['Café', 'Caminar', 5]);
});

const history = (change: Partial<EngagementHistory>): EngagementHistory => ({ profile: { preferredName: 'Ana', coachStyle: 'balanced', weeklyTrainingDays: 3 } as EngagementHistory['profile'], nutritionTarget: null, meals: [], workoutSessions: [], weightEntries: [], sleepEntries: [], ...change });
const routine = { meals: [], trainingDays: [], trainingTime: '18:00', notices: { meals: false, training: false, motivation: false, motivationTime: '08:00', followUp: false } } as unknown as Parameters<typeof planNotices>[1];
test('los avisos son discretos, respetan lo ya hecho y se adelantan a la hora difícil', () => {
  const events = [1, 2, 3, 4, 5].map((day) => event(`u${day}`, 'urge', before(day, 17)));
  const planned = planNotices(history({ habits: [habit(10)], habitLogs: [log(0)], quits: [quit(20)], quitEvents: events }), routine, NOW);
  const today = localDateKey(NOW);
  assert.equal(planned.some(({ kind, at }) => kind === 'habit' && localDateKey(at) === today), false);
  assert.equal(planned.some(({ kind }) => kind === 'habit'), true);
  const care = planned.filter(({ kind }) => kind === 'quit');
  assert.ok(care.some(({ key, at }) => key.includes(':risk:') && at.getMinutes() === 30));
  assert.ok(care.some(({ key }) => key.includes(':check:')));
  for (const { title, body } of care) assert.doesNotMatch(`${title} ${body}`, /cigarro|fumar|ganas/i);
  assert.ok(planNotices(history({ quits: [quit(20, { openNotices: true })], quitEvents: events }), routine, NOW).some(({ body }) => /Cigarro|cigarettes/i.test(body)));
  assert.equal(planNotices(history({ quits: [quit(20, { endedAt: NOW.toISOString() })] }), routine, NOW).length, 0);
});
test('un hábito cumplido mantiene la racha; una pausa no', () => {
  assert.deepEqual([...activeDayKeys(history({ habitLogs: [log(1), log(2, 'rest')] }), NOW)], [localDateKey(before(1))]);
});
test('la ayuda depende del país y no inventa números', () => {
  assert.deepEqual(['America/Hermosillo', 'America/Los_Angeles', 'Pacific/Honolulu', 'Europe/Madrid', 'America/Bogota'].map((zone) => helpRegion(zone)), ['MX', 'US', 'US', null, null]);
});
test('sólo se enlaza a sitios web de verdad', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pass@banco.mx', 'ftp://x.mx']) assert.equal(safeLink(bad), null, bad);
  assert.equal(safeLink('https://www.who.int/es')?.hostname, 'www.who.int');
  assert.deepEqual(splitLinks('Mira https://a.mx/b, y ya.').map(({ text, url }) => [text, url?.href]), [['Mira ', undefined], ['https://a.mx/b', 'https://a.mx/b'], [', y ya.', undefined]]);
});
