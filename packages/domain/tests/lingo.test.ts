import assert from 'node:assert/strict';
import test from 'node:test';
import { LINGO_COURSES, LINGO_NODES, gradeLingo, gradeSpeech, gradeText, jumpExercises, lessonExercises, lingoUnits, reviewExercises, legendExercises, placementExercises, lingoReading, type LingoExercise } from '../src/lingo/course.js';
import { LINGO_RULES, lingoDayShift, lingoAchievements, lingoDue, lingoNewAwards, lingoNext, lingoProgress, type LingoEvent } from '../src/lingo/progress.js';

const solve = (exercise: LingoExercise): number | string | number[] => {
  switch (exercise.type) {
    case 'picture': case 'meaning': case 'blank': return exercise.answer;
    case 'match': return exercise.right.map((_, index) => index);
    case 'speak': return exercise.say;
    default: return exercise.accept[0];
  }
};

/** Cada idioma como destino y como origen desde el español, más algunas parejas sin español. */
const SAMPLE = LINGO_COURSES.filter((course) => course.startsWith('es-') || course.endsWith('-es')).concat(['zh-ko', 'ja-ru', 'ko-ja', 'ru-zh', 'en-ja', 'nl-zh', 'zh-ja']);
const rebuilds = (answer: string, chips: string[]) => {
  let rest = answer.replace(/[.,!?¿¡;:«»"()。、？！「」『』・，：；（）—\s]/g, '');
  const pool = [...chips];
  const walk = (): boolean => !rest || pool.some((chip, index) => {
    if (!rest.startsWith(chip.replace(/\s/g, ''))) return false;
    const before = rest; rest = rest.slice(chip.length); pool.splice(index, 1);
    if (walk()) return true;
    rest = before; pool.splice(index, 0, chip); return false;
  });
  return walk();
};

test('hay un curso por cada pareja de idiomas y todos arman lecciones', () => {
  assert.equal(LINGO_COURSES.length, 110);
  for (const course of LINGO_COURSES) for (const node of [0, 2, 3]) for (const exercise of lessonExercises(course, 'saludos', node, 5)) assert.equal(gradeLingo(exercise, solve(exercise)), 'right', `${course} ${node} ${exercise.type}`);
});

test('el temario está completo en los once idiomas y todo ejercicio se puede resolver', () => {
  for (const course of SAMPLE) {
    const units = lingoUnits(course);
    assert.equal(units.length, 40);
    for (const unit of units) {
      assert.equal(unit.words.length, 10, `${unit.id} palabras`);
      assert.equal(unit.phrases.length, 6, `${unit.id} frases`);
      assert.ok(unit.tip[0] && unit.tip[1], `${course} ${unit.id} consejo`);
      for (const item of [...unit.words, ...unit.phrases]) assert.ok(item.from[0] && item.to[0], `${course} ${item.id}`);
      for (let node = 0; node < LINGO_NODES.length; node += 1) for (const seed of [1, 12345]) {
        const list = lessonExercises(course, unit.id, node, seed, { speak: true });
        assert.ok(list.length >= 10, `${course} ${unit.id} ${node}`);
        for (const exercise of list) {
          assert.equal(gradeLingo(exercise, solve(exercise)), 'right', `${course} ${unit.id} ${node} ${exercise.type}`);
          if ('options' in exercise) { assert.equal(new Set(exercise.options).size, exercise.options.length); assert.ok(exercise.answer >= 0); }
          if (exercise.type === 'match') assert.equal(exercise.left.length, 5);
          if (exercise.type === 'bank' || exercise.type === 'listen') assert.ok(rebuilds(exercise.accept[0], exercise.chips), `${course} ${exercise.item} no se arma`);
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
  assert.ok(gradeSpeech('the coffee is hot', ['The coffee is hot.'], 'en'));
  assert.ok(!gradeSpeech('banana', ['The coffee is hot.'], 'en'));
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
  assert.equal(state.gems, LINGO_RULES.gemsStart + 7 + 10 + LINGO_RULES.awardGems[0], 'lección, misión y medalla de lección perfecta');
  assert.deepEqual(lingoNext('es-en', state), { unit: 'saludos', node: 1 });
  state = lingoProgress([...one, ...one.map((e) => ({ ...e, id: e.id.replace('0000', '1111') }))], day, at(day));
  assert.equal(state.xp, 20, 'repetir un nivel vale menos');

  const gap = [event(day), event(lingoDayShift(day, 2), { node: 1 })];
  assert.equal(lingoProgress(gap, lingoDayShift(day, 2), at(lingoDayShift(day, 2))).streak, 1);
  const frozen = [event(day), event(day, { kind: 'buy', item: 'freeze', done: false }), event(lingoDayShift(day, 2), { node: 1 })];
  // Con 127 gemas todavía no alcanza para el protector.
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

test('el temario completo tiene sus seis columnas y sube de A1 a C2', () => {
  const units = lingoUnits('es-de');
  assert.equal(units.length, 40);
  assert.equal(new Set(units.map((unit) => unit.id)).size, 40);
  assert.deepEqual([...new Set(units.map((unit) => unit.level))], ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
  for (const course of SAMPLE) for (const unit of lingoUnits(course)) {
    assert.match(unit.id, /^[a-z]{2,20}$/);
    assert.equal(unit.words.length, 10, unit.id);
    assert.equal(unit.phrases.length, 6, unit.id);
    assert.ok(unit.tip[0], unit.id);
    for (const item of [...unit.words, ...unit.phrases]) assert.ok(item.from[0] && item.to[0], `${course} ${item.id}`);
    for (const word of unit.words) assert.ok(word.icon, word.id);
    for (let node = 0; node < 5; node += 1) for (const exercise of lessonExercises(course, unit.id, node, 7, { speak: true })) {
      if (exercise.type === 'picture' || exercise.type === 'meaning' || exercise.type === 'blank') assert.ok(exercise.answer >= 0 && exercise.options.length >= 2, `${course} ${unit.id} ${node}`);
      if (exercise.type === 'blank') assert.ok(exercise.prompt.includes('_____'), exercise.prompt);
      if (exercise.type === 'bank' || exercise.type === 'listen') assert.equal(gradeText(exercise.accept[0], exercise.accept), 'right');
    }
    assert.equal(legendExercises(course, unit.id, 3).length, 10);
  }
  for (let level = 0; level < 5; level += 1) assert.equal(placementExercises('es-fr', level, 1).length, 5);
});

test('cada error cuesta su vida al momento, sin cobrarla dos veces, y la seguidilla devuelve una', () => {
  const at = (minute: number) => `2026-12-31T10:${String(minute).padStart(2, '0')}:00.000Z`;
  const base = { day: '2026-12-31', course: 'es-en' as const, strong: [], weak: [], seconds: 10, correct: 12, mistakes: 0 };
  const miss = (minute: number) => ({ ...base, id: `m${minute}`, at: at(minute), kind: 'miss' as const, done: false, correct: 0, mistakes: 1 });
  const lesson = { ...base, id: 'l', at: at(9), kind: 'lesson' as const, unit: 'saludos', node: 0, done: true, mistakes: 2, charged: true };
  const now = Date.parse(at(10));
  assert.equal(lingoProgress([miss(1), miss(2)], '2026-12-31', now).hearts, 3);
  assert.equal(lingoProgress([miss(1), miss(2), lesson], '2026-12-31', now).hearts, 3);
  assert.equal(lingoProgress([miss(1), miss(2), { ...lesson, combo: 10 }], '2026-12-31', now).hearts, 4);
  const placed = lingoProgress([{ ...base, id: 'p', at: at(1), kind: 'jump', unit: 'direcciones', through: true, done: true }], '2026-12-31', now);
  assert.equal(placed.hearts, 5);
  assert.ok(placed.courses.get('es-en')!.done.has('saludos:4') && placed.courses.get('es-en')!.done.has('direcciones:0'));
  assert.equal(gradeText("I'm a student", ['I am a student.']), 'right');
  assert.equal(gradeText('soy estudiante', ['Yo soy estudiante.']), 'right');
});

test('otros alfabetos: sin espacios, con lectura y aceptando letras latinas', () => {
  const [hello] = lingoUnits('es-ja')[0].phrases;
  assert.equal(hello.to[0], 'こんにちは、お元気ですか？');
  assert.equal(gradeText(hello.cut.to.join(' '), hello.to), 'right');
  assert.equal(lingoReading('ja', hello.to[0]), 'konnichiwa ogenki desu ka');
  assert.equal(lingoReading('zh', '再见'), 'zàijiàn');
  assert.equal(lingoReading('es', 'hola'), undefined);
  const written = legendExercises('es-zh', 'saludos', 3)[0];
  assert.ok(written.type === 'write' && written.accept.length > 1);
  assert.notEqual(gradeText(written.accept[1].normalize('NFD').replace(/\p{M}/gu, ''), written.accept), 'wrong');
  assert.equal(gradeText('мои', ['мой']), 'wrong');
  assert.equal(gradeText('еще', ['ещё']), 'accent');
  assert.equal(gradeText('我喜欢夏大', ['我喜欢夏天。']), 'wrong');
  assert.ok(gradeSpeech('我喜欢夏天', ['我喜欢夏天。'], 'zh') && !gradeSpeech('', ['我喜欢夏天。'], 'zh'));
});

test('las medallas pagan una sola vez y sólo se anuncia lo nuevo', () => {
  const day = '2026-03-02';
  const before = lingoProgress([event(day)], day, at(day));
  const events = [event(day), event(day, { node: 1, combo: 10 })];
  const after = lingoProgress(events, day, at(day));
  const fresh = lingoNewAwards(before, after);
  assert.deepEqual(fresh.map(({ id, level }) => [id, level]), [['combo', 2]]);
  assert.deepEqual(lingoNewAwards(after, after), []);
  // Repetir la misma seguidilla no vuelve a pagar: sólo cambia lo de la lección repetida.
  const again = lingoProgress([...events, event(day, { node: 1, combo: 10 })], day, at(day));
  assert.equal(again.gems, after.gems);
  for (const award of lingoAchievements(after)) { assert.ok(award.steps.length <= 7); assert.ok(award.steps.every((step, index) => !index || step > award.steps[index - 1]!)); }
  // Abrir niveles con el examen de ubicación no regala medallas de explorador.
  const placed = lingoProgress([event(day, { kind: 'jump', unit: lingoUnits('es-en')[9]!.id, through: true })], day, at(day));
  assert.equal(lingoAchievements(placed).find(({ id }) => id === 'units')!.level, 0);
});
