import assert from 'node:assert/strict';
import test from 'node:test';
import type { ReminderLog, WellnessReminder } from '../src/models/reminders.ts';
import { appModules } from './helpers/modules.ts';

const app = await appModules();
test.after(() => app.close());
const pills = await app.load<typeof import('../src/models/pills.ts')>('/src/models/pills.ts');

const all = [0, 1, 2, 3, 4, 5, 6];
const pill = (extra: Partial<WellnessReminder> = {}) => ({ id: 'a', kind: 'medication', title: 'Vitamina D', details: '', times: ['08:00', '20:00'], weekdays: all, enabled: true, amount: 1, unit: 'pastilla', createdAt: new Date(2027, 0, 1, 0, 0).toISOString(), updatedAt: new Date(2027, 0, 1, 0, 0).toISOString(), ...extra }) as WellnessReminder;
const log = (time: string, outcome: 'completed' | 'skipped', at: Date, day = '2027-01-02') => ({ id: `${time}${at.getTime()}`, reminderId: 'a', outcome, completedAt: at.toISOString(), time, day }) as ReminderLog;
const now = new Date(2027, 0, 2, 8, 30);

test('cada dosis dice si toca, si falta o si ya se tomó', () => {
  const states = (logs: ReminderLog[], at = now) => pills.dosesOf([pill()], logs, '2027-01-02', at).map(({ state }) => state);
  assert.deepEqual(states([]), ['now', 'later']);
  assert.deepEqual(states([], new Date(2027, 0, 2, 9, 30)), ['late', 'later']);
  assert.deepEqual(states([log('08:00', 'completed', now)]), ['taken', 'later']);
  // Corregir una respuesta: cuenta la más nueva, que va primero.
  assert.deepEqual(states([log('08:00', 'skipped', now), log('08:00', 'completed', new Date(2027, 0, 2, 8, 5))]), ['skipped', 'later']);
});

test('no inventa olvidos de antes de darla de alta ni de lo apagado', () => {
  assert.equal(pills.dosesOf([pill({ createdAt: new Date(2027, 0, 2, 12).toISOString() })], [], '2027-01-02', now).length, 1);
  assert.equal(pills.dosesOf([pill({ enabled: false })], [], '2027-01-02', now).length, 0);
  assert.equal(pills.dosesOf([pill({ weekdays: [0] })], [], '2027-01-02', now).length, 0);
});

test('el día queda completo aunque se haya decidido no tomar una', () => {
  const night = new Date(2027, 0, 2, 23);
  const mark = (logs: ReminderLog[], at = night) => pills.dayMark(pills.dosesOf([pill()], logs, '2027-01-02', at));
  assert.equal(mark([log('08:00', 'completed', now), log('20:00', 'skipped', night)]), 'done');
  assert.equal(mark([log('08:00', 'completed', now)]), 'part');
  assert.equal(mark([]), 'missed');
  assert.equal(mark([], now), 'open');
  assert.equal(pills.dayMark([]), 'none');
});

test('con los nombres ocultos, el aviso no dice qué se toma', () => {
  const plan = pills.pillPlan('yo', [pill({ title: 'Secreto', details: '' })], [log('08:00', 'completed', now)], true, now);
  assert.ok(!JSON.stringify(plan).includes('Secreto'));
  assert.deepEqual(plan.answered, ['a|08:00|2027-01-02']);
});

test('las cantidades y el agua se leen como se dicen', () => {
  assert.equal(pills.amountText({ amount: .5, unit: 'pastilla' }), '½ pastilla');
  assert.equal(pills.amountText({ amount: 1.5, unit: 'tableta' }), '1½ tabletas');
  assert.equal(pills.amountText({ amount: undefined, unit: 'ml' }), '');
  assert.equal(pills.litres(1_250), '1.25 L');
  const logs = [{ id: '1', at: now.toISOString(), ml: 250 }, { id: '2', at: now.toISOString(), ml: 500 }, { id: '3', at: new Date(2027, 0, 1, 12).toISOString(), ml: 900 }];
  assert.equal(pills.waterTotal(pills.waterOf(logs, '2027-01-02')), 750);
});
