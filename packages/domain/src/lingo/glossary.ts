/** Qué significa cada palabra al tocarla. El diccionario viaja con la app: no usa conexión. */
import { courseLangs, LINGO_LANGS, lingoTokens, lingoUnits, type LingoCourseId, type LingoItem, type LingoLang } from './course.js';
import { lingoConjugate, type LingoVerb } from './conjugate.js';

const LOAD: Record<LingoLang, () => Promise<string>> = {
  es: () => import('./glossary/es.js').then((file) => file.ES), en: () => import('./glossary/en.js').then((file) => file.EN), fr: () => import('./glossary/fr.js').then((file) => file.FR),
  it: () => import('./glossary/it.js').then((file) => file.IT), pt: () => import('./glossary/pt.js').then((file) => file.PT), de: () => import('./glossary/de.js').then((file) => file.DE),
  nl: () => import('./glossary/nl.js').then((file) => file.NL), ru: () => import('./glossary/ru.js').then((file) => file.RU), ja: () => import('./glossary/ja.js').then((file) => file.JA),
  ko: () => import('./glossary/ko.js').then((file) => file.KO), zh: () => import('./glossary/zh.js').then((file) => file.ZH),
};
interface Entry { es?: string; en?: string; verb?: string }
export type LingoGlossary = { lang: LingoLang; words: Map<string, Entry> };
const loaded = new Map<LingoLang, Promise<LingoGlossary>>();
export function loadLingoGlossary(lang: LingoLang): Promise<LingoGlossary> {
  const ready = loaded.get(lang) ?? LOAD[lang]().then((text) => ({ lang, words: new Map(text.split('|').map((line) => {
    const [cells, verb] = line.split('@'); const [word, first, second] = cells.split(':');
    return [word, lang === 'en' ? { es: first, verb } : lang === 'es' ? { en: first, verb } : { es: first, en: second, verb }];
  })) }));
  loaded.set(lang, ready);
  ready.catch(() => loaded.delete(lang));
  return ready;
}

const ARTICLES: Partial<Record<LingoLang, string[]>> = Object.fromEntries(Object.entries({
  es: 'el la los las un una', en: 'the a an to', fr: "le la les l' un une des du de d'", it: "il lo la i gli le l' un uno una un'", pt: 'o a os as um uma', de: 'der die das den dem ein eine einen', nl: 'de het een',
}).map(([lang, text]) => [lang, text.split(' ')]));
/** «j'ai» y «l'eau» son dos palabras pegadas. */
const split = (lang: LingoLang, token: string) => lang === 'fr' || lang === 'it' ? token.replace(/[’‘]/g, "'").split(/(?<=')/).filter(Boolean) : [token];
const courseWords = new Map<LingoCourseId, Map<string, string>>();
/** Las palabras sueltas del propio curso, sin su artículo. */
function ownWords(course: LingoCourseId): Map<string, string> {
  const ready = courseWords.get(course);
  if (ready) return ready;
  const { to } = courseLangs(course);
  const found = new Map<string, string>();
  for (const item of lingoUnits(course).flatMap((unit) => unit.words)) for (const text of item.to) {
    const parts = lingoTokens(text).flatMap((token) => split(to, token));
    const core = parts.filter((part) => !ARTICLES[to]?.includes(part.toLowerCase()));
    if (core.length === 1 && !found.has(core[0].toLowerCase())) found.set(core[0].toLowerCase(), item.from[0]);
  }
  courseWords.set(course, found);
  return found;
}
export interface LingoMeaning { word: string; meaning: string; verb: LingoVerb | null }
/** Significado de una palabra de la frase. Si el curso no parte del español ni del inglés, se explica en el idioma de la app. */
export function lingoMeaning(course: LingoCourseId, glossary: LingoGlossary, token: string, ui: 'es' | 'en'): LingoMeaning[] {
  const { from, to } = courseLangs(course);
  const read = from === 'es' || from === 'en' ? from : ui;
  return split(to, token).flatMap((part): LingoMeaning[] => {
    const key = part.toLowerCase(), entry = glossary.words.get(key);
    const meaning = entry?.[read] ?? ownWords(course).get(key) ?? entry?.es ?? entry?.en;
    return meaning ? [{ word: part, meaning, verb: entry?.verb ? lingoConjugate(to, entry.verb) : to === 'ja' ? lingoConjugate(to, key) : null }] : [];
  });
}

/** Los verbos de una frase, sin repetir: para conjugarlos sin buscar cuál tocar. */
export function lingoVerbsIn(course: LingoCourseId, glossary: LingoGlossary, tokens: string[], ui: 'es' | 'en'): LingoMeaning[] {
  const seen = new Set<string>();
  return tokens.flatMap((token) => lingoMeaning(course, glossary, token, ui)).filter(({ verb }) => verb && !seen.has(verb.verb) && seen.add(verb.verb));
}
/** Todos los verbos del curso con tabla de conjugación. `word` es la forma que se explica: el infinitivo si el diccionario lo trae. */
export function lingoVerbList(course: LingoCourseId, glossary: LingoGlossary, ui: 'es' | 'en'): LingoMeaning[] {
  const found = new Map<string, LingoMeaning>();
  for (const word of glossary.words.keys()) for (const item of lingoMeaning(course, glossary, word, ui)) {
    if (!item.verb) continue;
    const key = item.verb.tenses[0].rows[0][1];
    if (!found.has(key) || item.word === item.verb.verb) found.set(key, item);
  }
  return [...found.values()].sort((a, b) => a.verb!.verb.localeCompare(b.verb!.verb, glossary.lang));
}

const items = new Map<LingoCourseId, Map<string, LingoItem>>();
export function lingoItem(course: LingoCourseId, id: string): LingoItem | undefined {
  let all = items.get(course);
  if (!all) { all = new Map(lingoUnits(course).flatMap((unit) => [...unit.words, ...unit.phrases]).map((item) => [item.id, item])); items.set(course, all); }
  return all.get(id);
}
/** El texto en pedazos: cada palabra por separado y, entre ellas, los signos y espacios tal como van. */
export function lingoPieces(text: string, tokens: string[] = lingoTokens(text)): Array<{ text: string; word: number }> {
  const pieces: Array<{ text: string; word: number }> = [];
  let at = 0;
  tokens.forEach((token, word) => {
    const start = text.indexOf(token, at);
    if (start < 0) return;
    if (start > at) pieces.push({ text: text.slice(at, start), word: -1 });
    pieces.push({ text: token, word }); at = start + token.length;
  });
  if (at < text.length) pieces.push({ text: text.slice(at), word: -1 });
  return pieces;
}

/** La palabra del día: la misma para todos los que estudian ese curso, y cambia a medianoche. */
export function lingoDailyWord(course: LingoCourseId, day: string): { word: string; meaning: string; icon: string } {
  const words = lingoUnits(course).filter((unit) => unit.level <= 'A2').flatMap((unit) => unit.words);
  const item = words[Math.abs(Math.round(Date.parse(day) / 86_400_000) * 37) % words.length];
  return { word: item.to[0], meaning: item.from[0], icon: item.icon };
}
export const lingoFlag = (course: LingoCourseId) => LINGO_LANGS[courseLangs(course).to].flag;
