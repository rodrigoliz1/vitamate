import assert from 'node:assert/strict';
import test from 'node:test';
import { ACADEMIES, COURSES } from '../src/learn/content/index.js';
import { achievementsOf, DEFAULT_LEARN_PROFILE, examOf, leagueOf, library, levelOf, progressOf, recommend, reviewSet, streakOf } from '../src/learn/engine.js';
import { grade, learnOrder, SIMULATIONS } from '../src/learn/grade.js';
import { parseCourse, validateCourse } from '../src/learn/parse.js';
import type { Answer, Exercise, LearnEvent } from '../src/learn/types.js';

const lib = library(COURSES);
const right = (exercise: Exercise): Answer => {
  switch (exercise.type) {
    case 'choice': case 'case': case 'fix': case 'fill': case 'chart': case 'truefalse': case 'hotspot': return exercise.answer;
    case 'match': return exercise.pairs.map((_, index) => index);
    case 'order': return exercise.steps.map((_, index) => index);
    case 'classify': return exercise.items.map((item) => item.category);
    case 'short': return exercise.keywords.map((group) => group[0]).join(' ');
    case 'sim': {
      const { inputs, run } = SIMULATIONS[exercise.sim];
      const values = inputs.map((input) => Array.from({ length: Math.floor((input.max - input.min) / input.step) + 1 }, (_, index) => input.min + index * input.step));
      for (const a of values[0]) for (const b of values[1]) for (const c of values[2] ?? [undefined]) {
        const set = c === undefined ? [a, b] : [a, b, c];
        const result = run(set);
        if (result >= exercise.min && result <= exercise.max) return set;
      }
      return [];
    }
  }
};
let serial = 0;
const at = (day: string) => `${day}T12:00:${String(serial % 60).padStart(2, '0')}.000Z`;
const lesson = (id: string, day: string, wrong = 0): LearnEvent => ({ id: `e${serial += 1}`, type: 'lesson', ref: id, at: at(day), day, seconds: 200, answers: lib.lessons.get(id)!.lesson.exercises.map((exercise, index) => ({ x: exercise.id, r: index < wrong ? 'mal' : right(exercise) })) });

test('el contenido inicial está completo: 3 cursos, 12 unidades, 40 lecciones y 200 ejercicios', () => {
  for (const course of COURSES) assert.deepEqual(validateCourse(course), [], course.id);
  assert.equal(ACADEMIES.length, 7);
  assert.equal(COURSES.length, 3);
  assert.equal(COURSES.flatMap((course) => course.units).length, 12);
  assert.equal(lib.lessons.size, 40);
  assert.equal(lib.exercises.size, 200);
});
test('cada modalidad de ejercicio se puede resolver y una respuesta equivocada no pasa', () => {
  const types = new Set<string>();
  for (const { exercise } of lib.exercises.values()) {
    types.add(exercise.type);
    assert.ok(grade(exercise, right(exercise)), exercise.id);
    assert.equal(grade(exercise, undefined), false);
    assert.equal(grade(exercise, 'nada que ver'), false, exercise.id);
  }
  assert.equal(types.size, 12);
  for (let length = 2; length < 8; length += 1) assert.notDeepEqual(learnOrder('a', length), [...Array(length).keys()]);
});
test('no se publica contenido incompleto', () => {
  assert.ok(validateCourse(parseCourse('id: x\ntitle: y')).length > 3);
  const broken = parseCourse('id: prueba\nacademy: mind\ntitle: A\ndescription: B\n%% u1 | U\n@@ l1 | L | 3\n= o\ntexto\n$ c | C | d\n?choice otro ¿?\n+ a\n~ a');
  const errors = validateCourse(broken).join(' ');
  assert.match(errors, /fuente/);
  assert.match(errors, /repetidas/);
  assert.match(errors, /inexistente/);
});
test('el XP se gana una sola vez aunque se repita el envío o la lección', () => {
  const event = lesson('nu-energia', '2026-12-01');
  assert.equal(progressOf(lib, [event]).xp, 15);
  assert.equal(progressOf(lib, [event, event]).xp, 15);
  assert.equal(progressOf(lib, [event, lesson('nu-energia', '2026-12-02')]).xp, 15);
  assert.equal(progressOf(lib, [lesson('nu-energia', '2026-12-01', 1)]).xp, 10);
  // Con respuestas de menos no cuenta como terminada.
  assert.equal(progressOf(lib, [{ ...event, id: 'corta', answers: event.answers.slice(1) } as LearnEvent]).xp, 0);
});
test('unidad, evaluación y curso completos', () => {
  const course = COURSES[0];
  const events = course.units.flatMap((unit) => unit.lessons.map((item) => lesson(item.id, '2026-12-03')));
  const exam: LearnEvent = { id: 'final', type: 'exam', scope: 'course', ref: course.id, at: at('2026-12-04'), day: '2026-12-04', seconds: 300, answers: examOf(lib, 'course', course.id).map((exercise) => ({ x: exercise.id, r: right(exercise) })) };
  assert.equal(exam.answers.length, 15);
  const state = progressOf(lib, [...events, exam]);
  assert.equal(state.units.size, 4);
  assert.equal(state.courses.get(course.id), '2026-12-04');
  assert.equal(state.xp, 14 * 15 + 4 * 30 + 20 + 100);
  assert.ok(achievementsOf(lib, state, '2026-12-04').find(({ id }) => id === 'first-academy')!.earned);
  // Reprobar no quita nada.
  const failed = progressOf(lib, [...events, { ...exam, id: 'mal', answers: exam.answers.map(({ x }) => ({ x, r: 'mal' })) }]);
  assert.equal(failed.courses.size, 0);
  assert.equal(failed.lessons.size, 14);
});
test('el repaso espaciado sube con aciertos a su tiempo y regresa con fallos', () => {
  const first = lesson('nu-fibra', '2026-12-01');
  assert.equal(progressOf(lib, [first]).mastery.get('fibra')!.box, 1);
  assert.equal(progressOf(lib, [first]).mastery.get('fibra')!.due, '2026-12-02');
  // Repetir el mismo día no adelanta.
  assert.equal(progressOf(lib, [first, lesson('nu-fibra', '2026-12-01')]).mastery.get('fibra')!.box, 1);
  assert.equal(progressOf(lib, [first, lesson('nu-fibra', '2026-12-02')]).mastery.get('fibra')!.due, '2026-12-05');
  const failed = progressOf(lib, [first, lesson('nu-fibra', '2026-12-02', 5)]).mastery.get('fibra')!;
  assert.deepEqual([failed.box, failed.due], [0, '2026-12-02']);
  const set = reviewSet(lib, progressOf(lib, [first]), '2026-12-09');
  assert.equal(set[0].concept, 'fibra');
});
test('rachas, comodines y cambios de fecha', () => {
  const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => `2026-12-${String(from + index).padStart(2, '0')}`);
  assert.equal(streakOf(['2026-12-01', '2026-12-02'], '2026-12-03').current, 2);
  assert.equal(streakOf(['2026-12-01', '2026-12-02'], '2026-12-04').current, 0);
  assert.deepEqual([streakOf(days(1, 7), '2026-12-09').current, streakOf(days(1, 7), '2026-12-09').freezes], [7, 1]);
  assert.equal(streakOf([...days(1, 7), '2026-12-09'], '2026-12-09').current, 8);
  assert.equal(streakOf(days(1, 7), '2026-12-12').current, 0);
  assert.equal(streakOf(days(1, 7), '2026-12-12').best, 7);
  // Un viaje puede dejar el «hoy» antes del último día registrado: no suma dos veces.
  assert.equal(streakOf(['2026-12-02', '2026-12-02'], '2026-12-02').current, 1);
  assert.equal(streakOf(['2026-12-31', '2027-01-01'], '2027-01-01').current, 2);
});
test('ligas, niveles y recomendaciones', () => {
  assert.equal(leagueOf(new Map(), '2026-12-31').tier, 0);
  assert.equal(leagueOf(new Map([['2026-12-07', 80], ['2026-12-14', 120]]), '2026-12-21').tier, 2);
  assert.equal(leagueOf(new Map([['2026-12-07', 80]]), '2026-12-28').tier, 0);
  assert.equal(levelOf(0).name, 'Explorador');
  assert.equal(levelOf(1600).next, null);
  const list = recommend(lib, progressOf(lib, []), { ...DEFAULT_LEARN_PROFILE, interests: ['body'] }, '2026-12-31');
  assert.deepEqual(list[0], { kind: 'lesson', ref: 'bo-niveles' });
});
