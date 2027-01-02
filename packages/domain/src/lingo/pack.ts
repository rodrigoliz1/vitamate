/** Edición 2: el contenido va en paquetes, fuera del código. Aquí está su forma y lo que se le exige a cada unidad. */
import { LINGO_LANG_IDS, lingoTokens, type LingoLang, type LingoLevel } from './course.js';
import { LINGO2 } from './progress.js';

export type LingoUse = 'picture' | 'meaning' | 'match' | 'bank' | 'unbank' | 'listen' | 'write' | 'dictation' | 'blank' | 'speak' | 'record' | 'grammar' | 'read' | 'hear' | 'compose';
export type LingoLessonKind = 'context' | 'words' | 'discover' | 'grammar' | 'listening' | 'reading' | 'speaking' | 'writing' | 'mission';
export const LINGO_LESSON_KINDS: readonly LingoLessonKind[] = ['context', 'words', 'discover', 'grammar', 'listening', 'reading', 'speaking', 'writing', 'mission'];
export interface PackWord { id: string; text: string; kind: string; /** Se produce; si no, sólo se reconoce. */ active: boolean; forms?: string[]; icon?: string; rank?: number; ipa?: string; example: string; audio?: string }
export interface PackSentence { id: string; text: string; /** Fichas, sólo si el idioma no separa con espacios. */ cut?: string[]; new: string[]; reuses: string[]; grammar: string[]; /** Nombres propios y cifras: no cuentan como vocabulario. */ names?: string[]; accept?: string[]; audio?: string }
export interface PackQuestion { id: string; text: string; options: string[]; answer: number }
export interface PackText { id: string; kind: 'dialogue' | 'text'; lines: Array<{ who?: string; text: string }>; /** Nombres, cifras y palabras explicadas al margen. */ gloss?: string[]; questions: PackQuestion[]; audio?: string }
/** Escritura guiada: se revisa con criterios que cualquiera puede comprobar. */
export interface PackTask { id: string; min: number; must: string[][] }
export interface PackUnit {
  schema: 1; edition: 2; lang: LingoLang; id: string; level: LingoLevel; order: number; function: string; grammar: string[];
  words: PackWord[]; sentences: PackSentence[]; texts: PackText[]; tasks: PackTask[];
  lessons: Array<{ n: number; kind: LingoLessonKind; steps: Array<{ use: LingoUse; of: string }> }>;
  source: Array<{ what: string; from: string; license: string }>; review: { auto: 'pending' | 'pass'; second: 'pending' | 'pass'; native: 'pending' | 'pass' };
}
/** Lo que depende del idioma que ya se sabe: significados, respuestas aceptadas y explicaciones. */
export interface PackNotes { schema: 1; unit: string; from: LingoLang; title: string; words: Record<string, string[]>; sentences: Record<string, string[]>; grammar: Record<string, { title: string; text: string; examples: string[] }>; tasks: Record<string, string> }
export interface LingoPackFile { schema: 1; edition: 2; lang: LingoLang; from: LingoLang; level: LingoLevel; version: number; units: PackUnit[]; notes: PackNotes[] }
/** Renglón del catálogo del servidor. */
export interface LingoPackEntry { id: string; level: LingoLevel; version: number; bytes: number; sha256: string; url: string }

const ids = { u: /^[a-z]{2}2\.u\d{3}$/, w: /^[a-z]{2}2\.w\d{5}$/, s: /^[a-z]{2}2\.s\d{5}$/, t: /^[a-z]{2}2\.t\d{5}$/, q: /^[a-z]{2}2\.q\d{5}$/, g: /^[a-z]{2}2\.g\d{5}$/, k: /^[a-z]{2}2\.k\d{5}$/ };
/** Palabras que debe tener cada texto según su nivel. */
export const LINGO_TEXT_LENGTH: Record<LingoLevel, [least: number, most: number]> = { A1: [40, 120], A2: [100, 200], B1: [200, 400], B2: [350, 650], C1: [600, 1_000], C2: [850, 1_400] };
const NEEDS: Partial<Record<LingoUse, keyof typeof ids>> = { picture: 'w', grammar: 'g', read: 't', hear: 't', compose: 'k', bank: 's', unbank: 's', listen: 's', blank: 's' };
const spaceless = (lang: LingoLang) => lang === 'ja' || lang === 'zh';
const plain = (text: string) => lingoTokens(text.replace(/[’‘]/g, "'")).join(' ').toLowerCase();

/** Lo ya visto en unidades anteriores. Se va llenando al revisar en orden. */
export interface LingoKnown { words: Map<string, PackWord>; grammar: Set<string>; ids: Set<string>; texts: Set<string> }
export const lingoKnown = (): LingoKnown => ({ words: new Map(), grammar: new Set(), ids: new Set(), texts: new Set() });
/** Fichas de una frase que no corresponden a ninguna palabra presentada. */
export function lingoUnseen(sentence: PackSentence, words: Iterable<PackWord>, lang: LingoLang): string[] {
  const forms = [...words].flatMap((word) => [word.text, ...word.forms ?? []]).concat(sentence.names ?? []).map(plain).filter(Boolean).sort((a, b) => b.length - a.length);
  const tokens = (spaceless(lang) ? sentence.cut ?? [] : lingoTokens(sentence.text.replace(/[’‘]/g, "'"))).map((token) => token.toLowerCase());
  const have = new Set(forms), longest = Math.max(1, ...forms.map((form) => form.split(' ').length)), lost: string[] = [];
  for (let at = 0; at < tokens.length;) {
    let size = Math.min(longest, tokens.length - at);
    while (size > 0 && !have.has(tokens.slice(at, at + size).join(' '))) size -= 1;
    if (!size) { lost.push(tokens[at]!); size = 1; }
    at += size;
  }
  return lost;
}

/** Revisión automática de una unidad. Sin errores devuelve una lista vacía y añade lo suyo a `known`. */
export function checkLingoUnit(unit: PackUnit, notes: PackNotes, known: LingoKnown = lingoKnown()): string[] {
  const wrong: string[] = [], say = (test: unknown, text: string) => { if (!test) wrong.push(`${unit.id}: ${text}`); };
  say(unit.schema === 1 && unit.edition === 2 && LINGO_LANG_IDS.includes(unit.lang), 'esquema desconocido');
  say(ids.u.test(unit.id) && unit.id.slice(0, 2) === unit.lang && Number(unit.id.slice(5)) === unit.order && unit.order >= 1 && unit.order <= LINGO2.units, 'el identificador no coincide con su idioma y su orden');
  say(notes.schema === 1 && notes.unit === unit.id && notes.from !== unit.lang, 'las notas son de otra unidad');
  const own = new Set<string>(), add = (id: string, kind: keyof typeof ids) => { say(ids[kind].test(id) && id.slice(0, 2) === unit.lang, `identificador inválido ${id}`); say(!own.has(id) && !known.ids.has(id), `identificador repetido ${id}`); own.add(id); };
  const fresh = new Map(unit.words.map((word) => [word.id, word])), sentences = new Map(unit.sentences.map((sentence) => [sentence.id, sentence]));
  const vocabulary = new Map([...known.words, ...fresh]), grammar = new Set([...known.grammar, ...unit.grammar]), simple = unit.level === 'A1' || unit.level === 'A2';
  const taught = new Set([...known.words.values()].map((word) => `${plain(word.text)}|${word.kind}`));
  for (const word of unit.words) {
    add(word.id, 'w'); say(word.text.trim() && word.text === word.text.trim(), `palabra vacía o con espacios ${word.id}`);
    say(!taught.has(`${plain(word.text)}|${word.kind}`), `«${word.text}» ya se había enseñado`); taught.add(`${plain(word.text)}|${word.kind}`);
    say(notes.words[word.id]?.length && notes.words[word.id]!.every((text) => text.trim()), `falta el significado de «${word.text}»`);
    const example = sentences.get(word.example); say(example?.new.includes(word.id), `el ejemplo de «${word.text}» no la presenta`);
  }
  for (const id of unit.grammar) { if (!known.grammar.has(id)) add(id, 'g'); const note = notes.grammar[id]; say(note?.title.trim() && note.text.trim() && note.examples.length >= 2 && note.examples.every((example) => sentences.has(example)), `la gramática ${id} no tiene explicación y dos ejemplos`); }
  const lines = new Set<string>();
  for (const sentence of unit.sentences) {
    add(sentence.id, 's');
    say(!known.texts.has(plain(sentence.text)) && !lines.has(plain(sentence.text)), `frase repetida «${sentence.text}»`); lines.add(plain(sentence.text));
    say(notes.sentences[sentence.id]?.length && notes.sentences[sentence.id]!.every((text) => text.trim()), `falta la traducción de «${sentence.text}»`);
    say(sentence.new.length <= (simple ? 2 : 4), `«${sentence.text}» presenta ${sentence.new.length} palabras nuevas`);
    say([...sentence.new, ...sentence.reuses].every((id) => vocabulary.has(id)) && sentence.new.every((id) => fresh.has(id)), `«${sentence.text}» cita palabras que no existen`);
    say(sentence.grammar.every((id) => grammar.has(id)), `«${sentence.text}» usa gramática no presentada`);
    say(!spaceless(unit.lang) || sentence.cut?.join('') === sentence.text.replace(/[\p{P}\s]/gu, ''), `las fichas de «${sentence.text}» no la forman`);
    const lost = lingoUnseen(sentence, [...sentence.new, ...sentence.reuses].flatMap((id) => vocabulary.get(id) ?? []), unit.lang);
    say(!lost.length, `«${sentence.text}» tiene vocabulario sin declarar: ${lost.join(', ')}`);
  }
  for (const text of unit.texts) {
    add(text.id, 't');
    const size = text.lines.reduce((total, line) => total + (spaceless(unit.lang) ? Math.round(line.text.length / 1.6) : lingoTokens(line.text).length), 0), [least, most] = LINGO_TEXT_LENGTH[unit.level];
    say(size >= least && size <= most, `el texto ${text.id} tiene ${size} palabras y su nivel pide de ${least} a ${most}`);
    // Para entender un texto sin diccionario hay que conocer al menos 95 de cada 100 palabras.
    const strange = spaceless(unit.lang) ? [] : text.lines.flatMap((line) => lingoUnseen({ id: text.id, text: line.text, new: [], reuses: [], grammar: [], names: text.gloss }, vocabulary.values(), unit.lang));
    say(strange.length <= size * .05, `el texto ${text.id} tiene demasiadas palabras desconocidas: ${[...new Set(strange)].join(', ')}`);
    say(text.questions.length >= 2, `el texto ${text.id} tiene menos de dos preguntas`);
    for (const question of text.questions) { add(question.id, 'q'); say(question.options.length >= 3 && new Set(question.options.map(plain)).size === question.options.length, `opciones repetidas o insuficientes en ${question.id}`); say(question.options[question.answer] !== undefined, `sin respuesta correcta en ${question.id}`); }
  }
  for (const task of unit.tasks) { add(task.id, 'k'); say(task.min > 0 && task.must.length && task.must.every((group) => group.length), `la tarea ${task.id} no tiene criterios`); say(notes.tasks[task.id]?.trim(), `falta la consigna de ${task.id}`); }
  say(unit.lessons.length === LINGO2.lessons && unit.lessons.every((lesson, index) => lesson.n === index && lesson.kind === LINGO_LESSON_KINDS[index]), `tiene ${unit.lessons.length} lecciones y deben ser las nueve, en orden`);
  const met = new Set<string>();
  for (const lesson of unit.lessons) {
    say(lesson.steps.length >= 4, `la lección ${lesson.n + 1} tiene menos de cuatro pasos`);
    for (const step of lesson.steps) {
      const kind = step.of.slice(4, 5) as keyof typeof ids, old = known.ids.has(step.of);
      say(own.has(step.of) || old, `la lección ${lesson.n + 1} usa ${step.of}, que no existe`);
      const needs = NEEDS[step.use]; say(needs ? kind === needs : kind === 'w' || kind === 's', `«${step.use}» no sirve para ${step.of}`);
      if (step.use === 'match') say(kind === 'w', '«match» necesita palabras');
      if (kind === 'w') {
        // Nunca se pide escribir o decir una palabra antes de haberla mostrado, ni producir una que sólo se reconoce.
        const word = vocabulary.get(step.of), produces = step.use === 'write' || step.use === 'dictation' || step.use === 'speak' || step.use === 'record';
        say(!produces || old || met.has(step.of), `la lección ${lesson.n + 1} pide «${word?.text}» antes de presentarla`); say(!produces || step.use === 'record' || word?.active, `«${word?.text}» es de reconocimiento y se pide producirla`); met.add(step.of);
      }
      if (kind === 's') sentences.get(step.of)?.new.forEach((id) => met.add(id));
    }
  }
  for (const word of unit.words) say(met.has(word.id), `ninguna lección presenta «${word.text}»`);
  say(unit.source.length && unit.source.every((entry) => entry.what && entry.from && entry.license), 'falta el origen o la licencia');
  if (!wrong.length) { fresh.forEach((word, id) => known.words.set(id, word)); unit.grammar.forEach((id) => known.grammar.add(id)); own.forEach((id) => known.ids.add(id)); lines.forEach((text) => known.texts.add(text)); }
  return wrong;
}
/** Veces que cada palabra vuelve a aparecer en frases posteriores a la que la presentó. La meta es seis. */
export function lingoEncounters(units: PackUnit[]): Map<string, number> {
  const seen = new Map(units.flatMap((unit) => unit.words.map((word) => [word.id, 0] as [string, number])));
  for (const unit of units) for (const sentence of unit.sentences) for (const id of new Set(sentence.reuses)) if (seen.has(id)) seen.set(id, seen.get(id)! + 1);
  return seen;
}
/** Lo mínimo para abrir un paquete descargado sin que rompa la app. La revisión completa se hizo antes de publicarlo. */
export function readLingoPack(text: string): LingoPackFile {
  const pack = JSON.parse(text) as LingoPackFile;
  if (pack?.schema !== 1 || pack.edition !== 2 || !Array.isArray(pack.units) || !Array.isArray(pack.notes) || pack.units.some((unit) => unit.lang !== pack.lang || unit.level !== pack.level || !pack.notes.some((notes) => notes.unit === unit.id && notes.from === pack.from))) throw new Error('LINGO_PACK');
  return pack;
}
