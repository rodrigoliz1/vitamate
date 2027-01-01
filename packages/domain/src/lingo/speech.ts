/** Compara por sonido lo que se va oyendo con la frase: el reconocimiento no escribe siempre lo mismo que se dijo. */
import type { LingoLang } from './course.js';

const JOINED = /[\u3040-\u30ff\u3400-\u9fff]/;
/** Escritura aproximada del sonido: lo que suena igual queda igual. */
const SOUND: Partial<Record<LingoLang, Array<[RegExp, string]>>> = {
  fr: [[/eaux?|aux?|ot$|os$|ô/g, 'o'], [/ph/g, 'f'], [/qu|k|c(?=[aou]|$)/g, 'k'], [/ç|c(?=[eiy])|sc(?=[ei])/g, 's'], [/ain|ein|in(?![aeiouyn])|un(?![aeiouyn])/g, '1'], [/en(?![aeiouyn])|an(?![aeiouyn])|em(?=[bp])|am(?=[bp])/g, '2'], [/ais|ait|aient|ai|ei|ez$|er$|est$|et$|es$/g, 'e'], [/oi/g, 'wa'], [/ou/g, 'u'], [/(ent|e|s|t|x|d|p|z)+$/g, '']],
  en: [[/ph/g, 'f'], [/gh/g, ''], [/ck|k|q|c(?=[aou]|$)/g, 'k'], [/c(?=[eiy])/g, 's'], [/wh/g, 'w'], [/kn/g, 'n'], [/wr/g, 'r'], [/ee|ea|ie|y$/g, 'i'], [/oo|ou|ew/g, 'u'], [/e$/g, '']],
  es: [[/h/g, ''], [/v/g, 'b'], [/z|c(?=[ei])/g, 's'], [/qu|k|c/g, 'k'], [/ll/g, 'y'], [/g(?=[ei])/g, 'j'], [/gu(?=[ei])/g, 'g']],
  pt: [[/h/g, ''], [/ç|c(?=[ei])|z|ss/g, 's'], [/qu|k|c/g, 'k'], [/o$/g, 'u'], [/e$/g, 'i'], [/os$/g, 'us'], [/m$/g, 'n']],
  it: [[/ch/g, 'k'], [/qu|k|c(?=[aou])/g, 'k'], [/gh/g, 'g'], [/h/g, '']],
  de: [[/ä/g, 'e'], [/ß|z|s/g, 's'], [/ie|ih/g, 'i'], [/v|ph/g, 'f'], [/ck|k|c(?!h)/g, 'k'], [/dt|d$/g, 't'], [/h(?=[^aeiou]|$)/g, '']],
  nl: [[/ij|ei/g, 'y'], [/au|ou/g, 'o'], [/ch|g/g, 'x'], [/d$/g, 't'], [/z/g, 's'], [/v/g, 'f'], [/n$/g, '']],
  ru: [[/ё/g, 'е'], [/о/g, 'а'], [/[ьъ]/g, ''], [/тся|ться/g, 'ца']],
};
function fold(word: string, lang: LingoLang): string {
  // El coreano se compara por letras, no por sílabas completas.
  let text = word.toLowerCase().replace(/[’‘']/g, '');
  if (lang === 'ko') return text.normalize('NFD');
  for (const [from, into] of SOUND[lang] ?? []) text = text.replace(from, into);
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/(.)\1+/g, '$1');
}
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const near = (a: string, b: string) => a === b ? 1 : 1 - distance(a, b) / Math.max(1, a.length, b.length);
const NUMERALS = '零一二三四五六七八九十百';
/** «20» puede ser la palabra «vingt»: un número oído vale por la palabra que toca. */
const sounds = (said: string, wanted: string, lang: LingoLang, joined: boolean) => {
  if (said === wanted) return true;
  if (/^\d+$/.test(said)) return !joined || NUMERALS.includes(wanted);
  if (joined) return false;
  const a = fold(said, lang), b = fold(wanted, lang);
  // Las palabras cortas («le» y «la») se distinguen muy mal: basta con que empiecen igual.
  return near(a, b) >= (b.length <= 3 ? .5 : .62) || (wanted.length <= 3 && said.length <= 3 && said[0] === wanted[0]);
};

export interface LingoHeard { /** Palabras de la frase que ya se oyeron, en orden. */ hits: boolean[]; score: number; passed: boolean }
export const LINGO_SPEECH_PASS = .6;
/** `words` es la frase ya separada en palabras, como se ve en la pantalla. */
export function lingoHear(heard: string, words: string[], lang: LingoLang): LingoHeard {
  const joined = words.some((word) => JOINED.test(word));
  const clean = (text: string) => text.replace(/[^\p{L}\p{N}\p{M}'’‘-]+/gu, ' ').trim();
  const said = joined ? [...clean(heard).replace(/\s+/g, '')] : clean(heard).split(' ').filter(Boolean);
  // En chino y japonés se compara signo por signo; una palabra cuenta si se oyó la mitad de los suyos.
  const wanted = joined ? words.flatMap((word, owner) => [...word].map((text) => ({ text, owner }))) : words.map((text, owner) => ({ text, owner }));
  const weigh = (text: string) => joined ? 1 : Math.min(6, Math.max(2, text.length));
  const best = Array.from({ length: wanted.length + 1 }, () => new Array<number>(said.length + 1).fill(0));
  const match = wanted.map(({ text }) => said.map((part) => sounds(part.toLowerCase(), text.toLowerCase(), lang, joined)));
  for (let i = wanted.length - 1; i >= 0; i -= 1) for (let j = said.length - 1; j >= 0; j -= 1)
    best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], match[i][j] ? best[i + 1][j + 1] + weigh(wanted[i].text) : 0);
  const heardOf = words.map(() => 0);
  for (let i = 0, j = 0; i < wanted.length && j < said.length;) {
    if (match[i][j] && best[i][j] === best[i + 1][j + 1] + weigh(wanted[i].text)) { heardOf[wanted[i].owner] += 1; i += 1; j += 1; }
    else if (best[i][j] === best[i + 1][j]) i += 1; else j += 1;
  }
  const hits = words.map((word, index) => heardOf[index] >= (joined ? Math.ceil([...word].length / 2) : 1));
  const total = wanted.reduce((sum, { text }) => sum + weigh(text), 0);
  let score = total ? best[0][0] / total : 0;
  // A veces junta o parte palabras: entonces se compara la frase de corrido.
  if (!joined && said.length) {
    const whole = near(fold(said.join(''), lang), fold(words.join(''), lang));
    if (whole >= .75 && whole > score) { score = whole; hits.fill(true); }
  }
  return { hits, score, passed: score >= LINGO_SPEECH_PASS };
}
