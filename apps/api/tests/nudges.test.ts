import assert from 'node:assert/strict';
import test from 'node:test';
import { nudgeTexts, pickNudge, type NudgePerson } from '../src/services/nudges.js';

const person = (changes: Partial<NudgePerson> = {}): NudgePerson => ({ user: 'u', level: 2, today: '2027-01-06', hour: 20, locale: 'es-MX', name: 'Ana Ficticia', away: 0, seenHour: 9, seenAgo: 2, lingo: null, learn: null, turn: null, stories: 0, played: true, ran: true, social: true, sent: [], ...changes });
const study = (changes = {}) => ({ away: 1, streak: 1, hour: 18, reminder: false, league: false, ...changes });
const busy = { lingo: study({ away: 0 }), learn: study({ away: 0 }) };

test('quien ya hizo lo suyo no recibe nada', () => assert.equal(pickNudge(person(busy)), null));
test('la racha en juego gana, dice sus días y sólo sale de noche', () => {
  const nudge = pickNudge(person({ lingo: study({ streak: 12 }) }))!;
  assert.equal(nudge.kind, 'lingo_risk'); assert.match(nudge.title + nudge.body, /12|racha/); assert.equal(nudge.path, '/vitalingo');
  assert.equal(pickNudge(person({ hour: 10, lingo: study({ streak: 12 }) }))?.kind, undefined);
});
test('Pico cambia de tono con la ausencia', () => {
  const at = (away: number) => pickNudge(person({ ...busy, lingo: study({ away }) }))!.variant;
  assert.deepEqual([1, 3, 6, 20].map((away) => Math.floor(at(away) / 10)), [0, 1, 2, 3]);
});
test('una semana insistiendo no repite texto y no pasa de tres meses', () => {
  const sent: NudgePerson['sent'] = [], seen: string[] = [];
  for (let day = 4; day <= 7; day += 1) { sent.forEach((one) => { one.days += 1; }); const nudge = pickNudge(person({ ...busy, lingo: study({ away: day }), sent, today: `2027-01-1${day}` })); if (nudge) { seen.push(nudge.title); sent.unshift({ kind: nudge.kind, variant: nudge.variant, days: 0, opened: true }); } }
  assert.equal(seen.length, 4); assert.equal(new Set(seen).size, 4);
  assert.equal(pickNudge(person({ ...busy, lingo: study({ away: 120 }) })), null);
});
test('lo que nadie abre se espacia; abrirlo lo regresa a su ritmo', () => {
  const past = (opened: boolean) => [1, 2, 3].map((days) => ({ kind: 'lingo', variant: days, days, opened: opened && days === 1 }));
  assert.equal(pickNudge(person({ ...busy, lingo: study({ away: 4 }), sent: past(false) })), null);
  assert.equal(pickNudge(person({ ...busy, lingo: study({ away: 4 }), sent: past(true) }))?.kind, 'lingo');
});
test('no se encima con los avisos del propio teléfono', () => {
  assert.equal(pickNudge(person({ ...busy, away: 5, seenAgo: 120 })), null);
  assert.equal(pickNudge(person({ ...busy, away: 6, seenAgo: 144 }))?.kind, 'comeback');
  assert.equal(pickNudge(person({ ...busy, lingo: study({ away: 2, reminder: true }) })), null);
});
test('en el nivel suave no hay novedades y se insiste la mitad', () => {
  const fresh = { ...busy, hour: 14, played: false };
  assert.equal(pickNudge(person(fresh))?.kind, 'discover'); assert.equal(pickNudge(person({ ...fresh, level: 1 })), null);
});
test('los textos están completos en los dos idiomas, caben y no hablan del cuerpo', () => {
  for (const { es, en } of nudgeTexts()) {
    assert.equal(es.length, en.length);
    for (const [title, body] of [...es, ...en]) { assert.ok(title.length <= 48 && body.length <= 110, `${title}: ${body}`); assert.doesNotMatch(`${title} ${body}`, /\b(peso|calor|dieta|gord|weight|diet|IA|AI)\b/i); }
  }
});
test('sin nombre la frase queda completa', () => {
  for (let day = 10; day < 20; day += 1) for (const away of [1, 2, 6, 15, 40]) { const nudge = pickNudge(person({ ...busy, name: null, away, seenAgo: 99, today: `2027-01-${day}` }))!; assert.doesNotMatch(nudge.title, /\{|^\W*,|, *$/); assert.ok(nudge.title.length > 5, nudge.title); }
});
