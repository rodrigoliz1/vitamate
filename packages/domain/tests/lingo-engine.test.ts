import assert from 'node:assert/strict';
import test from 'node:test';
import { courseLangs, LINGO_LANG_IDS, lingoConjugate, lingoHear, lingoItem, lingoMeaning, lingoPieces, lingoReasons, lingoTokens, lingoUnits, lingoVerbList, lingoVerbsIn, loadLingoGlossary, LINGO_SCENES, LINGO_SCENE_ROWS, LINGO_STORY_ROWS, lingoScene, lingoStories, lingoStory, type LingoCourseId } from '../src/lingo/index.js';

const into = (to: string) => (to === 'es' ? 'en-es' : `es-${to}`) as LingoCourseId;
test('cada palabra de cada frase tiene significado en los once idiomas', async () => {
  for (const lang of LINGO_LANG_IDS) {
    const course = into(lang), glossary = await loadLingoGlossary(lang);
    const lost = new Set<string>();
    // También las de las conversaciones y las historias.
    const lines = [...LINGO_SCENES.flatMap((scene) => [0, 1, 2, 3, 4, 5].flatMap((seed) => lingoScene(course, scene.id, seed).flatMap((turn) => [turn.pico, ...turn.options]))), ...lingoStories(course).flatMap((story) => lingoStory(course, story.id, 0)!.lines)];
    for (const line of lines) for (const piece of lingoPieces(line.text, line.words)) if (piece.word >= 0 && !lingoMeaning(course, glossary, piece.text, 'es').length) lost.add(piece.text);
    for (const unit of lingoUnits(course)) for (const item of unit.phrases) {
      for (const token of item.cut.to) if (!lingoMeaning(course, glossary, token, 'es').length) lost.add(token);
      assert.equal(lingoPieces(item.to[0], item.cut.to).map((piece) => piece.text).join(''), item.to[0]);
      assert.equal(lingoPieces(item.to[0], item.cut.to).filter((piece) => piece.word >= 0).length, item.cut.to.length, item.to[0]);
    }
    assert.deepEqual([...lost], [], lang);
  }
});
test('un verbo señalado en el diccionario se conjuga o se omite, nunca a medias', async () => {
  for (const lang of LINGO_LANG_IDS) for (const { verb } of (await loadLingoGlossary(lang)).words.values()) {
    const found = verb ? lingoConjugate(lang, verb) : null;
    for (const tense of found?.tenses ?? []) for (const [person, form] of tense.rows) assert.ok(person && form && !/undefined/.test(form), `${lang} ${verb}`);
  }
});
test('las conjugaciones difíciles salen bien', () => {
  const at = (lang: 'es' | 'en' | 'fr' | 'it' | 'pt' | 'de' | 'nl' | 'ja', verb: string, tense: number) => lingoConjugate(lang, verb)!.tenses[tense].rows.map(([, form]) => form).join(' ');
  assert.equal(at('es', 'empezar', 0), 'empiezo empiezas empieza empezamos empiezan'); assert.equal(at('es', 'empezar', 1), 'empecé empezaste empezó empezamos empezaron');
  assert.equal(at('es', 'preferir', 0), 'prefiero prefieres prefiere preferimos prefieren'); assert.equal(at('es', 'poder', 1), 'pude pudiste pudo pudimos pudieron'); assert.equal(at('es', 'repetir', 0), 'repito repites repite repetimos repiten');
  assert.equal(at('en', 'study', 1).split(' ')[0], 'studied'); assert.equal(at('en', 'go', 0), 'go go goes go go');
  assert.equal(at('fr', 'préférer', 0), 'préfère préfères préfère préférons préférez préfèrent'); assert.equal(at('fr', 'manger', 0), 'mange manges mange mangeons mangez mangent');
  assert.equal(at('fr', 'aller', 1), 'suis allé es allé est allé sommes allés êtes allés sont allés'); assert.equal(at('fr', 'commencer', 0), 'commence commences commence commençons commencez commencent');
  assert.equal(at('it', 'mangiare', 0), 'mangio mangi mangia mangiamo mangiate mangiano'); assert.equal(at('it', 'cercare', 2).split(' ')[0], 'cercherò'); assert.equal(at('it', 'mangiare', 2).split(' ')[0], 'mangerò'); assert.equal(at('it', 'studiare', 2).split(' ')[0], 'studierò');
  assert.equal(at('pt', 'começar', 1), 'comecei começou começamos começaram'); assert.equal(at('de', 'arbeiten', 0), 'arbeite arbeitest arbeitet arbeiten arbeitet arbeiten'); assert.equal(at('de', 'funktionieren', 1).split(' ')[1], 'funktioniert');
  assert.equal(at('nl', 'wonen', 0), 'woon woont woont wonen'); assert.equal(at('ja', '食べました', 0), '食べます 食べません');
  assert.equal(lingoConjugate('fr', 'pleuvoir'), null); assert.equal(lingoConjugate('ru', 'хочу'), null);
});
test('hablar se califica por el sonido y marca las palabras que se van oyendo', () => {
  const words = lingoTokens('La nourriture est très bonne.');
  const near = lingoHear('Le nourriture est bonne', words, 'fr');
  assert.deepEqual(near.hits, [true, true, true, false, true]); assert.ok(near.passed);
  assert.deepEqual(lingoHear('la nourriture', words, 'fr').hits, [true, true, false, false, false]); assert.ok(!lingoHear('la nourriture', words, 'fr').passed);
  assert.ok(lingoHear("j'ai 20 ans", lingoTokens("J'ai vingt ans."), 'fr').passed); assert.ok(lingoHear('i want a book', lingoTokens('I want a book'), 'en').passed);
  assert.ok(!lingoHear('je voudrais un chien bleu', words, 'fr').passed); assert.ok(!lingoHear('', words, 'fr').passed);
  const item = lingoItem('es-zh', 'comida:s0')!; assert.ok(lingoHear(item.to[0], item.cut.to, 'zh').passed);
  // Ninguna frase se confunde con otra del mismo idioma.
  for (const lang of LINGO_LANG_IDS) { const all = lingoUnits(into(lang)).flatMap((unit) => unit.phrases); let wrong = 0;
    all.forEach((one, index) => { assert.ok(lingoHear(one.to[0], one.cut.to, courseLangs(into(lang)).to).score > .95, one.to[0]); if (lingoHear(all[(index + 37) % all.length].to[0], one.cut.to, lang).passed) wrong += 1; });
    assert.ok(wrong <= 3, `${lang}: ${wrong}`); }
});
test('explica el error sin conexión', () => {
  assert.deepEqual(lingoReasons(['hot', 'is', 'coffee', 'the'], [['The', 'coffee', 'is', 'hot']]), [{ kind: 'order' }]);
  assert.deepEqual(lingoReasons(['the coffee hot'], [['The', 'coffee', 'is', 'hot']]), [{ kind: 'missing', words: ['is'] }]);
  assert.deepEqual(lingoReasons(['the', 'tea', 'is', 'hot'], [['The', 'coffee', 'is', 'hot']]), [{ kind: 'swap', given: 'tea', wanted: 'coffee' }]);
  assert.deepEqual(lingoReasons(['cafe'], [['café']]), [{ kind: 'accent', given: 'cafe', wanted: 'café' }]);
});
test('las escenas y las historias están completas en los once idiomas', () => {
  for (const { id, rows } of [...LINGO_SCENE_ROWS, ...LINGO_STORY_ROWS]) for (const row of rows.trim().split('\n')) { const cells = row.split('|'); assert.ok(cells.length === 11 && cells.every((cell) => cell.trim()), `${id}: ${row.slice(0, 60)} (${cells.length})`); }
  for (const course of ['es-fr', 'es-ja', 'zh-ko', 'en-es'] as const) {
    for (const { id } of LINGO_SCENES) for (const turn of lingoScene(course, id, 7)) { assert.equal(turn.right.filter(Boolean).length, 2); assert.equal(new Set(turn.options.map((option) => option.text)).size, 3); for (const line of turn.options) assert.equal(lingoPieces(line.text, line.words).filter((piece) => piece.word >= 0).length, line.words.length, line.text); }
    for (const { id } of lingoStories(course)) for (const question of lingoStory(course, id, 3).questions) assert.ok(question.answer >= 0 && new Set(question.options).size === 3);
  }
});

test('los verbos de una frase y del curso se encuentran sin repetir', async () => {
  const glossary = await loadLingoGlossary('en'), all = lingoVerbList('es-en', glossary, 'es');
  assert.ok(all.length > 100); assert.equal(new Set(all.map(({ verb }) => verb!.verb)).size, all.length);
  const unit = lingoUnits('es-en')[0], found = lingoVerbsIn('es-en', glossary, unit.phrases.flatMap((item) => lingoTokens(item.to[0])), 'es');
  assert.ok(found.length > 0); assert.equal(new Set(found.map(({ verb }) => verb!.verb)).size, found.length);
  for (const lang of ['fr', 'it', 'pt', 'de', 'nl', 'ja'] as const) assert.ok(lingoVerbList(`es-${lang}`, await loadLingoGlossary(lang), 'es').length > 10, lang);
  assert.equal(lingoConjugate('fr', 'vivre')!.tenses[0].rows[0][1], 'vis');
});
