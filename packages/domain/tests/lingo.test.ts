import assert from 'node:assert/strict';
import test from 'node:test';
import { LINGO_COURSES, LINGO_NODES, gradeLingo, gradeSpeech, gradeText, jumpExercises, lessonExercises, lingoUnits, reviewExercises, type LingoExercise } from '../src/lingo/course.js';
import { LINGO_RULES, lingoDayShift, lingoDue, lingoNext, lingoProgress, type LingoEvent } from '../src/lingo/progress.js';

const solve = (exercise: LingoExercise): number | string | number[] => {
  switch (exercise.type) {
    case 'picture': case 'meaning': case 'blank': return exercise.answer;
    case 'match': return exercise.right.map((_, index) => index);
    case 'speak': return exercise.say;
    default: return exercise.accept[0];
  }
};

test('el temario está completo en los seis idiomas y todo ejercicio se puede resolver', () => {
  for (const course of LINGO_COURSES) {
    const units = lingoUnits(course);
    assert.equal(units.length, 8);
    for (const unit of units) {
      assert.equal(unit.words.length, 10, `${unit.id} palabras`);
      assert.equal(unit.phrases.length, 6, `${unit.id} frases`);
      assert.ok(unit.tip);
      for (const item of [...unit.words, ...unit.phrases]) assert.ok(item.from[0] && item.to[0], `${course} ${item.id}`);
      for (let node = 0; node < LINGO_NODES.length; node += 1) for (const seed of [1, 99, 12345]) {
        const list = lessonExercises(course, unit.id, node, seed, { speak: true });
        assert.ok(list.length >= 10, `${course} ${unit.id} ${node}`);
        for (const exercise of list) {
          assert.equal(gradeLingo(exercise, solve(exercise)), 'right', `${course} ${unit.id} ${node} ${exercise.type}`);
          if ('options' in exercise) { assert.equal(new Set(exercise.options).size, exercise.options.length); assert.ok(exercise.answer >= 0); }
          if (exercise.type === 'match') assert.equal(exercise.left.length, 5);
          if (exercise.type === 'bank' || exercise.type === 'listen') for (const word of exercise.accept[0].replace(/[.,!?¿¡]/g, ' ').split(/\s+/).filter(Boolean)) assert.ok(exercise.chips.includes(word), `${course} ${exercise.item} falta ${word}`);
        }
      }
      assert.equal(jumpExercises(course, unit.id, 7).length, 12);
    }
  }
  assert.equal(reviewExercises('es-fr', ['saludos:w0', 'saludos:s1', 'no-existe'], 3).length, 2);
});

test('la calificación perdona acentos y un dedazo, no otra palabra', () => {
  assert.equal(gradeText('como estas', ['¿Cómo estás?']), 'accent');
  assert.equal(gradeText('Hello, how are you', ['Hello, how are you?']), 'right');
  assert.equal(gradeText('I want watet please', ['I want water, please.']), 'typo');
  assert.equal(gradeText('la maison', ['le maison']), 'wrong');
  assert.equal(gradeText('', ['hola']), 'wrong');
  assert.ok(gradeSpeech('the coffee is hot', ['The coffee is hot.']));
  assert.ok(!gradeSpeech('banana', ['The coffee is hot.']));
});

let count = 0;
const event = (day: string, extra: Partial<LingoEvent> = {}): LingoEvent => ({ id: `00000000-0000-4000-8000-${String(count += 1).padStart(12, '0')}`, at: `${day}T12:00:${String(count % 60).padStart(2, '0')}.000Z`, day, course: 'es-en', kind: 'lesson', unit: 'saludos', node: 0, done: true, correct: 11, mistakes: 0, strong: ['saludos:w0'], weak: [], seconds: 90, ...extra });
const at = (day: string) => Date.parse(`${day}T13:00:00.000Z`);

test('XP, gemas, camino, racha y protector', () => {
  const day = '2026-03-02';
  const one = [event(day)];
  let state = lingoProgress(one, day, at(day));
  assert.equal(state.xp, 15);
  assert.equal(state.streak, 1);
  assert.equal(state.gems, LINGO_RULES.gemsStart + 7 + 10);
  assert.deepEqual(lingoNext('es-en', state), { unit: 'saludos', node: 1 });
  state = lingoProgress([...one, ...one.map((e) => ({ ...e, id: e.id.replace('0000', '1111') }))], day, at(day));
  assert.equal(state.xp, 20, 'repetir un nivel vale menos');

  const gap = [event(day), event(lingoDayShift(day, 2), { node: 1 })];
  assert.equal(lingoProgress(gap, lingoDayShift(day, 2), at(lingoDayShift(day, 2))).streak, 1);
  const frozen = [event(day), event(day, { kind: 'buy', item: 'freeze', done: false }), event(lingoDayShift(day, 2), { node: 1 })];
  // Con 117 gemas todavía no alcanza para el protector.
  assert.equal(lingoProgress(frozen, lingoDayShift(day, 2), at(lingoDayShift(day, 2))).freezes, 0);
  const rich = [0, 1, 2, 3, 4].map((node) => event(day, { node }));
  const protectedRun = [...rich, event(day, { kind: 'buy', item: 'freeze', done: false }), event(lingoDayShift(day, 2), { unit: 'yo' })];
  const after = lingoProgress(protectedRun, lingoDayShift(day, 2), at(lingoDayShift(day, 2)));
  assert.equal(after.streak, 2);
  assert.ok(after.frozen.has(lingoDayShift(day, 1)));
  assert.equal(after.units, 1);
});

test('las vidas bajan con errores, vuelven con el tiempo y con práctica', () => {
  const day = '2026-03-02';
  const lost = event(day, { done: false, mistakes: 5 });
  assert.equal(lingoProgress([lost], day, Date.parse(lost.at) + 1000).hearts, 0);
  assert.equal(lingoProgress([lost], day, Date.parse(lost.at) + 9 * 3_600_000).hearts, 2);
  assert.equal(lingoProgress([lost, event(day, { kind: 'practice' })], day, Date.parse(lost.at) + 60_000).hearts, 1);
});

test('el repaso trae lo fallado y saltar una unidad la completa', () => {
  const day = '2026-03-02';
  const state = lingoProgress([event(day, { kind: 'jump', mistakes: 1, weak: ['saludos:w3'], strong: ['saludos:w4'] })], day, at(day));
  assert.deepEqual(lingoNext('es-en', state), { unit: 'yo', node: 0 });
  assert.deepEqual(lingoDue('es-en', state, day), ['saludos:w3']);
  const failed = lingoProgress([event(day, { kind: 'jump', mistakes: 3 })], day, at(day));
  assert.deepEqual(lingoNext('es-en', failed), { unit: 'saludos', node: 0 });
});
