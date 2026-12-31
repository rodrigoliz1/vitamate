/** Cursos, ejercicios y calificación de VitaLingo. Todo sale del temario y de una semilla. */
import { LINGO_UNITS as BASICS } from './content.js';
import { LINGO_ADVANCED } from './advanced.js';

export const LINGO_LEVELS = [
  { id: 'A1', es: 'Principiante', en: 'Beginner' }, { id: 'A2', es: 'Básico', en: 'Elementary' }, { id: 'B1', es: 'Intermedio', en: 'Intermediate' },
  { id: 'B2', es: 'Intermedio alto', en: 'Upper intermediate' }, { id: 'C1', es: 'Avanzado', en: 'Advanced' }, { id: 'C2', es: 'Maestría', en: 'Mastery' },
] as const;
export type LingoLevel = typeof LINGO_LEVELS[number]['id'];
const SOURCES = [...BASICS.map((unit) => ({ ...unit, level: 'A1' as LingoLevel })), ...LINGO_ADVANCED];

export type LingoLang = 'es' | 'en' | 'fr' | 'it' | 'pt' | 'de';
export const LINGO_LANGS: Record<LingoLang, { es: string; en: string; flag: string; voice: string }> = {
  es: { es: 'Español', en: 'Spanish', flag: '🇲🇽', voice: 'es-MX' },
  en: { es: 'Inglés', en: 'English', flag: '🇺🇸', voice: 'en-US' },
  fr: { es: 'Francés', en: 'French', flag: '🇫🇷', voice: 'fr-FR' },
  it: { es: 'Italiano', en: 'Italian', flag: '🇮🇹', voice: 'it-IT' },
  pt: { es: 'Portugués', en: 'Portuguese', flag: '🇧🇷', voice: 'pt-BR' },
  de: { es: 'Alemán', en: 'German', flag: '🇩🇪', voice: 'de-DE' },
};
export const LINGO_COURSES = ['es-en', 'es-fr', 'es-it', 'es-pt', 'es-de', 'en-es'] as const;
export type LingoCourseId = typeof LINGO_COURSES[number];
export const courseLangs = (course: LingoCourseId) => { const [from, to] = course.split('-') as [LingoLang, LingoLang]; return { from, to }; };

/** Un renglón del temario visto desde un curso: lo que se sabe (from) y lo que se aprende (to). */
export interface LingoItem { id: string; from: string[]; to: string[]; icon: string }
export interface LingoUnit { id: string; level: LingoLevel; title: [string, string]; icon: string; tip: string; words: LingoItem[]; phrases: LingoItem[] }

const COLUMNS: LingoLang[] = ['es', 'en', 'fr', 'it', 'pt', 'de'];
const rows = (block: string) => block.trim().split('\n').map((line) => line.split('|'));
const cache = new Map<LingoCourseId, LingoUnit[]>();
export function lingoUnits(course: LingoCourseId): LingoUnit[] {
  let units = cache.get(course);
  if (units) return units;
  const { from, to } = courseLangs(course);
  const item = (unit: string, kind: 'w' | 's') => (cells: string[], index: number): LingoItem => ({
    id: `${unit}:${kind}${index}`, icon: cells[6] ?? '',
    from: cells[COLUMNS.indexOf(from)].split('/'), to: cells[COLUMNS.indexOf(to)].split('/'),
  });
  units = SOURCES.map((unit) => ({ id: unit.id, level: unit.level, title: unit.title, icon: unit.icon, tip: unit.tips[COLUMNS.indexOf(to)], words: rows(unit.words).map(item(unit.id, 'w')), phrases: rows(unit.phrases).map(item(unit.id, 's')) }));
  cache.set(course, units);
  return units;
}

/** Los cinco niveles de cada unidad. */
export const LINGO_NODES = [
  { es: 'Primeras palabras', en: 'First words' },
  { es: 'Más palabras', en: 'More words' },
  { es: 'Frases', en: 'Phrases' },
  { es: 'Escucha y habla', en: 'Listen and speak' },
  { es: 'Reto de unidad', en: 'Unit challenge' },
] as const;

export type LingoExercise =
  | { type: 'picture' | 'meaning'; item: string; prompt: string; options: string[]; icons?: string[]; answer: number; say?: string }
  | { type: 'match'; item: string; items: string[]; left: string[]; right: string[] }
  | { type: 'bank' | 'listen'; item: string; prompt: string; say?: string; chips: string[]; accept: string[]; toTarget: boolean }
  | { type: 'write' | 'dictation'; item: string; prompt: string; say?: string; accept: string[]; toTarget: boolean }
  | { type: 'blank'; item: string; prompt: string; hint: string; options: string[]; answer: number; say: string }
  | { type: 'speak'; item: string; prompt: string; say: string; accept: string[] };

export function lingoRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296; };
}
export function lingoShuffle<T>(list: readonly T[], random: () => number): T[] {
  const next = [...list];
  for (let index = next.length - 1; index > 0; index -= 1) { const other = Math.floor(random() * (index + 1)); [next[index], next[other]] = [next[other], next[index]]; }
  return next;
}

const PUNCTUATION = /[.,!?¿¡;:…«»"()]/g;
export const lingoTokens = (text: string): string[] => text.replace(PUNCTUATION, ' ').split(/\s+/).filter(Boolean);
/** «I'm» y «I am» son lo mismo; «yo», «io» y «eu» se pueden omitir. */
const open = (text: string) => text.replace(/\bwon't\b/g, 'will not').replace(/\bcan't\b|\bcannot\b/g, 'can not').replace(/n't\b/g, ' not').replace(/(\w)'m\b/g, '$1 am').replace(/(\w)'re\b/g, '$1 are')
  .replace(/(\w)'ve\b/g, '$1 have').replace(/(\w)'ll\b/g, '$1 will').replace(/\b(he|she|it|that|what|there|where|who)'s\b/g, '$1 is').replace(/^(yo|io|eu) /, '');
const plain = (text: string) => open(lingoTokens(text.replace(/[’‘]/g, "'")).join(' ').toLowerCase());
const bare = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0; while (start < a.length && a[start] === b[start]) start += 1;
  let endA = a.length; let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; }
  return Math.max(endA - start, endB - start) <= 1;
}

export type LingoVerdict = 'right' | 'accent' | 'typo' | 'wrong';
/** Perdona mayúsculas y puntuación; avisa de acentos y de un dedazo en una palabra larga. */
export function gradeText(answer: string, accept: string[]): LingoVerdict {
  const given = plain(answer);
  if (!given) return 'wrong';
  if (accept.some((option) => plain(option) === given)) return 'right';
  if (accept.some((option) => bare(plain(option)) === bare(given))) return 'accent';
  const mine = bare(given).split(' ');
  const typo = accept.some((option) => {
    const theirs = bare(plain(option)).split(' ');
    if (theirs.length !== mine.length) return false;
    const off = theirs.map((word, index) => [word, mine[index]]).filter(([a, b]) => a !== b);
    return off.length === 1 && off[0][0].length >= 5 && oneEdit(off[0][0], off[0][1]);
  });
  return typo ? 'typo' : 'wrong';
}
/** Para lo que se dijo en voz alta basta con reconocer la mayoría de las palabras. */
export function gradeSpeech(heard: string, accept: string[]): boolean {
  const said = new Set(bare(plain(heard)).split(' '));
  return accept.some((option) => { const wanted = bare(plain(option)).split(' '); return wanted.filter((word) => said.has(word)).length / wanted.length >= 0.7; });
}

export function gradeLingo(exercise: LingoExercise, answer: number | string | number[]): LingoVerdict {
  switch (exercise.type) {
    case 'picture': case 'meaning': case 'blank': return answer === exercise.answer ? 'right' : 'wrong';
    case 'match': return Array.isArray(answer) && answer.length === exercise.left.length && answer.every((chosen, index) => exercise.right[chosen] === exercise.right[index]) ? 'right' : 'wrong';
    case 'speak': return typeof answer === 'string' && gradeSpeech(answer, exercise.accept) ? 'right' : 'wrong';
    default: return gradeText(String(answer), exercise.accept);
  }
}

interface Options { speak?: boolean; audio?: boolean }
/** Arma un ejercicio de cada tipo a partir de un renglón. `pool` sólo aporta opciones falsas. */
function builder(course: LingoCourseId, random: () => number, level: LingoLevel = 'A1') {
  const units = lingoUnits(course);
  // Las fichas falsas salen de frases hasta este nivel.
  const near = units.filter((unit) => unit.level <= level).flatMap((unit) => unit.phrases);
  const allWords = units.flatMap((unit) => unit.words);
  const allPhrases = units.flatMap((unit) => unit.phrases);
  const others = (item: LingoItem, side: 'from' | 'to', count: number) => {
    const same = units.find((unit) => item.id.startsWith(`${unit.id}:`))!.words;
    const taken = new Set([item[side][0].toLowerCase()]);
    return [...lingoShuffle(same, random), ...lingoShuffle(allWords, random)].filter((other) => {
      const text = other[side][0].toLowerCase();
      // Ni repetidas ni sinónimas en el otro idioma: «hola» y «buenos días» pueden ser «bonjour».
      if (taken.has(text) || other.to.some((word) => item.to.includes(word)) || other.from.some((word) => item.from.includes(word))) return false;
      taken.add(text); return true;
    }).slice(0, count);
  };
  const choice = (item: LingoItem, side: 'from' | 'to') => {
    const list = lingoShuffle([item, ...others(item, side, 2)], random);
    return { options: list.map((entry) => entry[side][0]), icons: list.map((entry) => entry.icon), answer: list.indexOf(item) };
  };
  const bank = (item: LingoItem, toTarget: boolean, type: 'bank' | 'listen'): LingoExercise => {
    const side = toTarget ? 'to' : 'from';
    const right = lingoTokens(item[side][0]);
    const have = new Set(right.map((word) => word.toLowerCase()));
    const extra = lingoShuffle(near.flatMap((other) => lingoTokens(other[side][0])), random).filter((word) => !have.has(word.toLowerCase()) && Boolean(have.add(word.toLowerCase()))).slice(0, Math.max(2, 6 - right.length));
    return { type, item: item.id, prompt: item[toTarget ? 'from' : 'to'][0], say: type === 'listen' || !toTarget ? item.to[0] : undefined, chips: lingoShuffle([...right, ...extra], random), accept: item[side], toTarget };
  };
  return {
    picture: (item: LingoItem): LingoExercise => ({ type: 'picture', item: item.id, prompt: item.from[0], ...choice(item, 'to') }),
    meaning: (item: LingoItem): LingoExercise => { const { options, answer } = choice(item, 'from'); return { type: 'meaning', item: item.id, prompt: item.to[0], options, answer, say: item.to[0] }; },
    match: (list: LingoItem[]): LingoExercise => {
      const seen = new Set<string>();
      const five = list.filter((item) => !seen.has(item.from[0]) && !seen.has(`>${item.to[0]}`) && Boolean(seen.add(item.from[0]).add(`>${item.to[0]}`))).slice(0, 5);
      return { type: 'match', item: five[0].id, items: five.map((item) => item.id), left: five.map((item) => item.from[0]), right: five.map((item) => item.to[0]) };
    },
    bank: (item: LingoItem, toTarget: boolean) => bank(item, toTarget, 'bank'),
    listen: (item: LingoItem) => bank(item, true, 'listen'),
    write: (item: LingoItem, toTarget: boolean): LingoExercise => ({ type: 'write', item: item.id, prompt: item[toTarget ? 'from' : 'to'][0], say: toTarget ? undefined : item.to[0], accept: item[toTarget ? 'to' : 'from'], toTarget }),
    dictation: (item: LingoItem): LingoExercise => ({ type: 'dictation', item: item.id, prompt: '', say: item.to[0], accept: item.to, toTarget: true }),
    speak: (item: LingoItem): LingoExercise => ({ type: 'speak', item: item.id, prompt: item.to[0], say: item.to[0], accept: item.to }),
    blank: (item: LingoItem): LingoExercise => {
      const parts = lingoTokens(item.to[0]);
      const longest = parts.reduce((best, word, index) => word.length > parts[best].length ? index : best, 0);
      const right = parts[longest];
      const wrong = lingoShuffle(allPhrases.flatMap((other) => lingoTokens(other.to[0])).filter((word) => word.length > 2 && word.toLowerCase() !== right.toLowerCase()), random);
      const options = lingoShuffle([right, ...[...new Set(wrong)].slice(0, 2)], random);
      return { type: 'blank', item: item.id, prompt: item.to[0].replace(new RegExp(`(?<![\\p{L}])${right.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u'), '_____'), hint: item.from[0], options, answer: options.indexOf(right), say: item.to[0] };
    },
  };
}

export function lessonExercises(course: LingoCourseId, unitId: string, node: number, seed: number, options: Options = {}): LingoExercise[] {
  const unit = lingoUnits(course).find(({ id }) => id === unitId);
  if (!unit || node < 0 || node >= LINGO_NODES.length) return [];
  const random = lingoRandom(seed);
  const make = builder(course, random, unit.level);
  const audio = options.audio !== false;
  // Desde B1 se produce más y se adivina menos con dibujos.
  const upper = unit.level >= 'B1';
  const see = (item: LingoItem) => upper ? make.meaning(item) : make.picture(item);
  const listen = (item: LingoItem) => audio ? make.listen(item) : make.bank(item, true);
  const say = (item: LingoItem) => options.speak ? make.speak(item) : make.blank(item);
  if (node < 2) {
    const five = unit.words.slice(node * 5, node * 5 + 5);
    const [a, b, c, d, e] = lingoShuffle(five, random);
    const phrase = unit.phrases[node];
    return [see(a), see(b), upper ? make.write(a, false) : make.meaning(a), see(c), make.meaning(b), make.match([...lingoShuffle(five, random), ...unit.words]), see(d), upper ? make.write(c, true) : make.meaning(c), see(e), make.bank(phrase, false), make.write(upper ? d : a, true)];
  }
  if (node < 4) {
    const three = unit.phrases.slice((node - 2) * 3, (node - 2) * 3 + 3);
    const [a, b, c] = lingoShuffle(three, random);
    const extra = lingoShuffle(unit.words, random);
    return node === 2
      ? [make.bank(a, false), make.meaning(extra[0]), make.bank(b, false), make.blank(a), make.bank(c, false), make.match(extra.slice(1)), make.bank(a, true), make.blank(b), make.bank(b, true), make.bank(c, true)]
      : [listen(a), make.bank(a, false), say(a), listen(b), make.blank(c), say(b), audio ? make.dictation(c) : make.write(c, true), make.bank(b, true), listen(c), say(c)];
  }
  const phrases = lingoShuffle(unit.phrases, random);
  const some = lingoShuffle(unit.words, random);
  return [make.write(some[0], true), make.bank(phrases[0], true), listen(phrases[1]), make.write(some[1], true), make.blank(phrases[2]), make.match(some.slice(2)), say(phrases[3]), make.write(some[7], false), make.bank(phrases[4], true), audio ? make.dictation(some[8]) : make.write(some[8], true), make.write(phrases[5], false), make.write(some[9], true)];
}

/** Repaso de lo que peor se sabe: un ejercicio por renglón, del más fácil al más difícil. */
export function reviewExercises(course: LingoCourseId, ids: string[], seed: number, options: Options = {}): LingoExercise[] {
  const random = lingoRandom(seed);
  const make = builder(course, random, 'C2');
  const all = new Map(lingoUnits(course).flatMap((unit) => [...unit.words, ...unit.phrases]).map((item) => [item.id, item]));
  return ids.flatMap((id, index) => {
    const item = all.get(id);
    if (!item) return [];
    const phrase = id.includes(':s');
    const turn = index % 3;
    if (phrase) return [turn === 0 ? make.bank(item, false) : turn === 1 && options.audio !== false ? make.listen(item) : make.bank(item, true)];
    return [turn === 0 ? make.meaning(item) : turn === 1 ? make.picture(item) : make.write(item, true)];
  });
}

/** «Saltar unidad»: un examen corto con lo más difícil. */
export function jumpExercises(course: LingoCourseId, unitId: string, seed: number): LingoExercise[] {
  return lessonExercises(course, unitId, 4, seed, { audio: true });
}

/** El nivel dorado: todo de memoria, sin fichas ni opciones. */
export function legendExercises(course: LingoCourseId, unitId: string, seed: number): LingoExercise[] {
  const unit = lingoUnits(course).find(({ id }) => id === unitId);
  if (!unit) return [];
  const random = lingoRandom(seed);
  const make = builder(course, random, unit.level);
  const phrases = lingoShuffle(unit.phrases, random);
  const words = lingoShuffle(unit.words, random);
  return [make.write(words[0], true), make.write(phrases[0], true), make.dictation(phrases[1]), make.write(words[1], true), make.write(phrases[2], true), make.write(phrases[3], false), make.dictation(phrases[4]), make.write(words[2], true), make.write(phrases[5], true), make.write(words[3], true)];
}

/** Examen de ubicación: tres preguntas por nivel, de A1 a C1. Cada tanda se aprueba con dos. */
export const PLACEMENT_PASS = 2;
export function placementExercises(course: LingoCourseId, level: number, seed: number): LingoExercise[] {
  const units = lingoUnits(course).filter((unit) => unit.level === LINGO_LEVELS[level]?.id);
  if (!units.length) return [];
  const random = lingoRandom(seed + level);
  const make = builder(course, random, units[0].level);
  const phrases = lingoShuffle(units.flatMap((unit) => unit.phrases), random);
  return [make.bank(phrases[0], false), make.blank(phrases[1]), make.bank(phrases[2], true)];
}
