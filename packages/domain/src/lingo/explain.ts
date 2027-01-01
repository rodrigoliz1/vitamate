/** Por qué no era: compara las dos respuestas palabra por palabra, sin conexión. */
import { lingoTokens } from './course.js';

export type LingoReason = { kind: 'order' } | { kind: 'missing' | 'extra'; words: string[] } | { kind: 'swap'; given: string; wanted: string } | { kind: 'accent' | 'typo'; given: string; wanted: string } | { kind: 'other' };
const low = (text: string) => text.toLowerCase();
const bare = (text: string) => low(text).normalize('NFD').replace(/\p{M}/gu, '');
/** `accept` puede traer varias formas válidas: se explica la que más se parece. */
export function lingoReasons(given: string[], accept: string[][]): LingoReason[] {
  const mine = given.flatMap(lingoTokens);
  const options = accept.map((words) => words.flatMap(lingoTokens));
  const shared = (words: string[]) => { const left = mine.map(low); return words.filter((word) => { const at = left.indexOf(low(word)); if (at < 0) return false; left.splice(at, 1); return true; }).length; };
  const wanted = options.reduce((best, words) => shared(words) / words.length > shared(best) / best.length ? words : best, options[0] ?? []);
  if (!mine.length || !wanted.length) return [{ kind: 'other' }];
  const extra = [...mine], missing: string[] = [];
  for (const word of wanted) { const at = extra.findIndex((other) => low(other) === low(word)); if (at < 0) missing.push(word); else extra.splice(at, 1); }
  if (!extra.length && !missing.length) return [{ kind: 'order' }];
  const reasons: LingoReason[] = [];
  for (const word of [...missing]) {
    const at = extra.findIndex((other) => bare(other) === bare(word));
    if (at >= 0) { reasons.push({ kind: 'accent', given: extra[at], wanted: word }); extra.splice(at, 1); missing.splice(missing.indexOf(word), 1); }
  }
  // Una palabra en lugar de otra, en la misma posición.
  for (const word of [...missing]) {
    const other = mine[wanted.indexOf(word)];
    if (other && extra.includes(other)) { reasons.push({ kind: 'swap', given: other, wanted: word }); extra.splice(extra.indexOf(other), 1); missing.splice(missing.indexOf(word), 1); }
  }
  if (missing.length) reasons.push({ kind: 'missing', words: missing });
  if (extra.length) reasons.push({ kind: 'extra', words: extra });
  return reasons.slice(0, 3);
}
