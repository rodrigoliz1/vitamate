import assert from 'node:assert/strict';
import test from 'node:test';
import { isSocialPath, localDateKey, momentAt, momentLate } from '../src/index';

const days = Array.from({ length: 400 }, (_, index) => new Date(2026, 0, 1 + index, 3, 30));

test('el momento cae entre 10:00 y 20:00, es igual todo el día y cambia de un día a otro', () => {
  for (const day of days) {
    const at = momentAt(day);
    assert.equal(localDateKey(at), localDateKey(day));
    assert.ok(at.getHours() >= 10 && at.getHours() < 20, String(at));
    assert.equal(+momentAt(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59)), +at);
  }
  const minutes = days.map((day) => momentAt(day).getHours() * 60 + momentAt(day).getMinutes());
  assert.ok(new Set(minutes).size > 200);
  // Repartido en todo el rango: sin esto podría caer siempre en la mañana.
  assert.ok(minutes.filter((minute) => minute < 900).length > 140 && minutes.filter((minute) => minute >= 900).length > 140);
});
test('antes de la hora y hasta cinco minutos después va a tiempo', () => {
  const at = +momentAt(days[10]);
  for (const [minutes, late] of [[-60, null], [0, null], [5, null], [6, 6], [90, 90]] as const) assert.equal(momentLate(new Date(at + minutes * 60_000)), late);
});
test('los avisos abren el archivo y la cámara del momento', () => {
  for (const path of ['/social/archivo', '/social/momentos', '/social/momentos?tomar=1']) assert.ok(isSocialPath(path), path);
  for (const path of ['/social/momentos?tomar=2', '/social/archivo/../x', '//social/archivo']) assert.equal(isSocialPath(path), false, path);
});
