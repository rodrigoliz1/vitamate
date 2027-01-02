import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCompose, checkLingoUnit, drawExam, EXAM_RULES, gradeExam, gradeLingo, lesson2Steps, lingoEncounters, lingoKnown, lingoMarks, LINGO_LESSON_KINDS, mergeLingoMarks, nextExam, readLingoMark, readLingoPack, review2Steps, type ExamPaper, type PackNotes, type PackUnit } from '../src/lingo/index.js';

/** Unidad de mentira, sólo para probar el motor. No es contenido del curso. */
const WORDS = [['tea', 'té'], ['milk', 'leche'], ['bread', 'pan'], ['water', 'agua'], ['rice', 'arroz'], ['I', 'yo'], ['want', 'quiero'], ['and', 'y'], ['like', 'me gusta'], ['hot', 'caliente']] as const;
const w = (index: number) => `en2.w${String(index + 1).padStart(5, '0')}`, s = (index: number) => `en2.s${String(index + 1).padStart(5, '0')}`;
const LINES: Array<[string, string, number[], number[]]> = [
  ['I want tea.', 'Quiero té.', [5, 6], [0]], ['Hot tea.', 'Té caliente.', [9, 0], []], ['I like milk.', 'Me gusta la leche.', [8, 1], [5]], ['I want bread and tea.', 'Quiero pan y té.', [2, 7], [5, 6, 0]], ['I want water.', 'Quiero agua.', [3], [5, 6]], ['I like rice.', 'Me gusta el arroz.', [4], [5, 8]], ['I like hot water.', 'Me gusta el agua caliente.', [], [5, 8, 9, 3]],
];
const FIRST: Record<number, number> = { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 0, 6: 0, 7: 3, 8: 2, 9: 1 };
function sample(): { unit: PackUnit; notes: PackNotes } {
  const steps = (uses: Array<[PackUnit['lessons'][number]['steps'][number]['use'], string]>) => uses.map(([use, of]) => ({ use, of }));
  const lessons = [
    steps([['picture', w(0)], ['meaning', w(1)], ['picture', w(2)], ['meaning', w(3)], ['match', w(4)]]), steps([['meaning', w(5)], ['meaning', w(6)], ['meaning', w(7)], ['meaning', w(8)], ['meaning', w(9)], ['write', w(0)]]),
    steps([['grammar', 'en2.g00001'], ['unbank', s(0)], ['unbank', s(1)], ['blank', s(3)]]), steps([['grammar', 'en2.g00001'], ['bank', s(0)], ['bank', s(2)], ['blank', s(4)]]),
    steps([['listen', s(0)], ['listen', s(2)], ['hear', 'en2.t00001'], ['dictation', w(1)]]), steps([['read', 'en2.t00001'], ['unbank', s(5)], ['unbank', s(6)], ['meaning', w(4)]]),
    steps([['record', s(0)], ['speak', s(0)], ['speak', w(0)], ['speak', s(3)]]), steps([['write', s(4)], ['write', w(3)], ['write', s(5)], ['compose', 'en2.k00001']]), steps([['hear', 'en2.t00001'], ['bank', s(6)], ['write', s(3)], ['speak', s(5)], ['compose', 'en2.k00001']]),
  ];
  const unit: PackUnit = {
    schema: 1, edition: 2, lang: 'en', id: 'en2.u001', level: 'A1', order: 1, function: 'Pedir', grammar: ['en2.g00001'],
    words: WORDS.map(([text], index) => ({ id: w(index), text, kind: index < 5 ? 'noun' : index === 7 ? 'link' : 'other', active: index !== 9, icon: index < 5 ? '🫖' : undefined, example: s(FIRST[index]!) })),
    sentences: LINES.map(([text, , fresh, old], index) => ({ id: s(index), text, new: fresh.map(w), reuses: old.map(w), grammar: index === 0 ? ['en2.g00001'] : [] })),
    texts: [{ id: 'en2.t00001', kind: 'dialogue', gloss: ['Ana'], lines: Array.from({ length: 8 }, (_, index) => ({ who: index % 2 ? 'B' : 'A', text: index ? 'I want hot tea and bread.' : 'I like milk, Ana.' })), questions: [{ id: 'en2.q00001', text: 'What does Ana like?', options: ['milk', 'rice', 'water'], answer: 0 }, { id: 'en2.q00002', text: 'What do they want?', options: ['rice', 'tea', 'milk'], answer: 1 }] }],
    tasks: [{ id: 'en2.k00001', min: 5, must: [['I want', "I'd like"], ['and']] }],
    lessons: lessons.map((list, n) => ({ n, kind: LINGO_LESSON_KINDS[n]!, steps: list })), source: [{ what: 'prueba', from: 'propio', license: 'propia' }], review: { auto: 'pending', second: 'pending', native: 'pending' },
  };
  const notes: PackNotes = { schema: 1, unit: unit.id, from: 'es', title: 'Pedir', words: Object.fromEntries(WORDS.map(([, text], index) => [w(index), [text]])), sentences: Object.fromEntries(LINES.map(([, text], index) => [s(index), [text]])), grammar: { 'en2.g00001': { title: 'I want', text: 'Se usa para pedir.', examples: [s(0), s(3)] } }, tasks: { 'en2.k00001': 'Pide dos cosas.' } };
  return { unit, notes };
}

test('una unidad completa pasa la revisión y cada defecto se nombra', () => {
  const { unit, notes } = sample(), known = lingoKnown();
  assert.deepEqual(checkLingoUnit(unit, notes, known), []);
  assert.equal(known.words.size, 10); assert.ok(checkLingoUnit(unit, notes, known).length > 0, 'la misma unidad dos veces no vale');
  const breaks: Array<[string, (unit: PackUnit, notes: PackNotes) => void, RegExp]> = [
    ['id', (one) => { one.words[0]!.id = 'en2.w1'; }, /identificador inválido/], ['orden', (one) => { one.order = 2; }, /no coincide/], ['traducción', (_, two) => { delete two.sentences[s(0)]; }, /falta la traducción/],
    ['vocabulario', (one) => { one.sentences[0]!.text = 'I want green tea.'; }, /sin declarar: green/], ['opciones', (one) => { one.texts[0]!.questions[0]!.options = ['milk', 'Milk', 'rice']; }, /opciones repetidas/], ['respuesta', (one) => { one.texts[0]!.questions[0]!.answer = 7; }, /sin respuesta correcta/],
    ['largo', (one) => { one.texts[0]!.lines.length = 2; }, /su nivel pide/], ['texto difícil', (one) => { one.texts[0]!.lines[1]!.text = 'Nevertheless whoever wandered downtown regretted everything.'; }, /palabras desconocidas/], ['lección', (one) => { one.lessons.pop(); }, /deben ser las nueve/],
    ['licencia', (one) => { one.source = []; }, /licencia/], ['antes de tiempo', (one) => { one.lessons[0]!.steps.unshift({ use: 'write', of: w(0) }); }, /antes de presentarla/], ['pasiva', (one) => { one.lessons[8]!.steps.push({ use: 'write', of: w(9) }); }, /de reconocimiento/],
    ['repetida', (one) => { one.sentences[1]!.text = 'I want tea!'; }, /frase repetida/], ['gramática', (_, two) => { two.grammar['en2.g00001']!.examples = []; }, /dos ejemplos/], ['uso', (one) => { one.lessons[5]!.steps[0] = { use: 'read', of: w(0) }; }, /no sirve/],
  ];
  for (const [name, spoil, expected] of breaks) { const bad = sample(); spoil(bad.unit, bad.notes); const wrong = checkLingoUnit(bad.unit, bad.notes); assert.ok(wrong.some((text) => expected.test(text)), `${name}: ${wrong.join(' / ')}`); }
  assert.equal(lingoEncounters([unit]).get(w(5)), 5); assert.equal(lingoEncounters([unit]).get(w(4)), 0);
});

test('las nueve lecciones se arman, no tienen dos respuestas buenas y dicen qué se recordó', () => {
  const { unit, notes } = sample(), shelf = { units: [unit], notes: [notes] };
  for (let seed = 0; seed < 60; seed += 1) for (let n = 0; n < 9; n += 1) {
    const steps = lesson2Steps(shelf, unit.id, n, seed); assert.equal(steps.length, unit.lessons[n]!.steps.length);
    for (const step of steps) {
      if (step.type === 'picture' || step.type === 'meaning' || step.type === 'blank') { assert.equal(new Set(step.options.map((text) => text.toLowerCase())).size, step.options.length); assert.ok(step.options.length >= 2); assert.equal(gradeLingo(step, step.answer), 'right'); }
      if (step.type === 'blank') assert.ok(step.prompt.includes('_____'), step.prompt);
      if (step.type === 'bank' || step.type === 'listen' || step.type === 'write' || step.type === 'dictation') assert.equal(gradeLingo(step, step.accept[0]!), 'right');
      if (step.type === 'read' || step.type === 'hear') assert.equal(step.questions[0]!.options[step.questions[0]!.answer], 'milk');
      for (const verdict of ['right', 'typo', 'wrong'] as const) for (const mark of lingoMarks(shelf, step, verdict)) assert.ok(readLingoMark(mark), mark);
    }
  }
  const write = lesson2Steps(shelf, unit.id, 7, 1)[0]!, of = (verdict: 'right' | 'wrong') => lingoMarks(shelf, write, verdict);
  assert.deepEqual(of('wrong'), ['en2.w00004:p1'], 'fallar no culpa a las palabras de paso'); assert.deepEqual(of('right'), ['en2.w00004:p3', 'en2.w00006:p3', 'en2.w00007:p3']);
  assert.deepEqual(mergeLingoMarks(['en2.w00001:p3', 'en2.w00001:p1h', 'en2.w00001:r3']), ['en2.w00001:p1h', 'en2.w00001:r3']);
});

test('el repaso vuelve por donde se falló', () => {
  const { unit, notes } = sample(), shelf = { units: [unit], notes: [notes] };
  for (let seed = 0; seed < 30; seed += 1) {
    assert.equal(review2Steps(shelf, [{ id: w(0), skill: 'p', weak: 'h' }], seed)[0]!.type, 'dictation'); assert.equal(review2Steps(shelf, [{ id: w(0), skill: 'p', weak: 'v' }], seed, { speak: true })[0]!.type, 'speak');
    assert.equal(review2Steps(shelf, [{ id: w(0), skill: 'r', weak: 'h' }], seed)[0]!.type, 'listen'); assert.ok(!review2Steps(shelf, unit.words.map(({ id }) => ({ id, skill: 'r' as const })), seed, { audio: false }).some((step) => step.type === 'listen'));
    assert.equal(review2Steps(shelf, [{ id: 'en2.g00001', skill: 'p' }], seed).length, 1);
  }
});

test('la escritura guiada se revisa con criterios que se pueden comprobar', () => {
  const task = { min: 5, must: [['I want', "I'd like"], ['and']] };
  assert.ok(checkCompose('I’d like tea and bread, please.', task).passed); assert.deepEqual(checkCompose('I want tea', task), { length: 3, enough: false, must: [true, false], passed: false }); assert.equal(checkCompose('and and and and and', task).passed, false); assert.equal(checkCompose('', task).length, 0);
});

test('el paquete se abre sólo si es coherente', () => {
  const { unit, notes } = sample(), pack = { schema: 1, edition: 2, lang: 'en', from: 'es', level: 'A1', version: 1, units: [unit], notes: [notes] };
  assert.equal(readLingoPack(JSON.stringify(pack)).units.length, 1);
  for (const change of [{ edition: 1 }, { level: 'B1' }, { notes: [] }, { from: 'fr' }, { units: null }]) assert.throws(() => readLingoPack(JSON.stringify({ ...pack, ...change })));
});

const paper: ExamPaper = { schema: 1, exam: 'en2.e001', lang: 'en', level: 'A1', kind: 'control', version: 1, items: [
  ...Array.from({ length: 5 }, (_, index) => ({ id: `r${index}`, skill: 'read' as const, type: 'choice' as const, prompt: '', options: ['a', 'b', 'c'], points: 1 })), ...Array.from({ length: 5 }, (_, index) => ({ id: `l${index}`, skill: 'listen' as const, type: 'text' as const, prompt: '', points: 1 })),
  ...Array.from({ length: 5 }, (_, index) => ({ id: `s${index}`, skill: 'speak' as const, type: 'say' as const, prompt: '', points: 1 })), ...Array.from({ length: 5 }, (_, index) => ({ id: `w${index}`, skill: 'write' as const, type: 'text' as const, prompt: '', points: 1 })) ] };
const key = Object.fromEntries(paper.items.map((item) => [item.id, item.type === 'choice' ? { answer: 1 } : { accept: ['I want a cup of coffee'] }]));
const perfect = Object.fromEntries(paper.items.map((item) => [item.id, item.type === 'choice' ? 1 : 'i want a cup of coffee']));
test('se aprueba con 80 % y al menos 70 % en cada habilidad', () => {
  assert.deepEqual(gradeExam(paper, key, perfect), { total: 1, skills: { read: 1, listen: 1, speak: 1, write: 1 }, pending: [], passed: true });
  const without = (...ids: string[]) => gradeExam(paper, key, Object.fromEntries(Object.entries(perfect).filter(([id]) => !ids.includes(id))));
  assert.equal(without('r0', 'l0', 's0', 'w0').passed, true, 'justo 80 %'); assert.equal(without('r0', 'r1').passed, false, 'lectura en 60 %'); assert.equal(without('r0', 'l0', 's0', 'w0', 'w1').passed, false); assert.equal(gradeExam(paper, key, {}).passed, false);
  assert.equal(gradeExam(paper, key, { ...perfect, r0: '1' }).skills.read, .8, 'otro tipo de dato no cuenta');
  const silent = gradeExam(paper, key, perfect, ['speak']); assert.equal(silent.passed, true); assert.deepEqual(Object.keys(silent.skills), ['read', 'listen', 'write']);
  assert.equal(gradeExam(paper, key, perfect, ['read', 'listen', 'speak', 'write']).passed, false, 'sin evaluar nada no se aprueba');
  const open: ExamPaper = { ...paper, items: [...paper.items, { id: 'x', skill: 'write', type: 'open', prompt: '', points: 5 }] };
  assert.equal(gradeExam(open, key, { ...perfect, x: 'texto' }).passed, null); assert.equal(gradeExam(open, key, { ...perfect, x: 'texto' }, [], { x: 1 }).passed, true); assert.equal(gradeExam(open, key, perfect).passed, false, 'dejarla en blanco sí decide');
});
test('otra versión cada vez y tres días de espera al reprobar', () => {
  const now = Date.parse('2027-03-10T12:00:00Z'), go = (version: number, started: string, passed: boolean | null = false) => ({ version, started, submitted: passed === null ? null : started, passed });
  assert.deepEqual(nextExam([1, 2, 3, 4], [], now), { version: 1 }); assert.deepEqual(nextExam([1, 2], [go(1, '2027-03-09T12:00:00.000Z')], now), { wait: '2027-03-12T12:00:00.000Z' });
  assert.deepEqual(nextExam([1, 2], [go(1, '2027-03-01T12:00:00.000Z')], now), { version: 2 }); assert.deepEqual(nextExam([1, 2], [go(1, '2027-02-01T12:00:00.000Z'), go(2, '2027-03-01T12:00:00.000Z')], now), { version: 1 });
  assert.deepEqual(nextExam([1, 2], [go(1, '2027-03-10T11:00:00.000Z', null)], now), { version: 2 }, 'abandonado también se vio'); assert.equal(nextExam([], [], now), null);
  const bank = Array.from({ length: 12 }, (_, index) => ({ id: `b${index}`, skill: 'read' as const, type: 'choice' as const, prompt: '', points: 1 })), once = drawExam(bank, { read: 4 }, new Set(), 1), twice = drawExam(bank, { read: 4 }, new Set(once.map(({ id }) => id)), 1);
  assert.equal(once.length, 4); assert.ok(!twice.some(({ id }) => once.some((one) => one.id === id))); assert.equal(EXAM_RULES.total, .8);
});
