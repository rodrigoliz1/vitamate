/**
 * El español es el idioma de origen y de los datos guardados: planes, ejercicios y
 * alimentos nunca cambian de texto. Solo se traduce al mostrar.
 */
export type UiLanguage = 'es' | 'en';
export type Dictionary = Readonly<Record<string, string>>;

let language: UiLanguage = 'es';
let dictionary: Dictionary = {};
let lowercase = new Map<string, string>();
let patterns: Array<{ test: RegExp; order: number[]; text: string }> = [];
const composed = new Map<string, string>();

export function setUiLanguage(next: UiLanguage, entries: Dictionary = dictionary): void {
  language = next;
  if (entries !== dictionary) {
    dictionary = entries;
    lowercase = new Map(Object.entries(entries).map(([key, value]) => [key.toLowerCase(), value]));
    patterns = Object.entries(entries)
      // Con muy poco texto fijo, una frase cualquiera coincidiría por accidente.
      .filter(([key]) => key.includes('{0}') && key.replace(/\{\d\}|[^\p{L}]/gu, '').length >= 6)
      .map(([key, text]) => ({
        test: new RegExp(`^${key.split(/\{\d\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`),
        order: [...key.matchAll(/\{(\d)\}/g)].map((match) => Number(match[1])),
        text,
      }));
  }
  composed.clear();
}

export const uiLanguage = (): UiLanguage => language;
/** Inicial del día (0 = domingo). Va aparte porque una letra suelta no se puede traducir. */
export const weekdayLetter = (day: number): string => (language === 'en' ? 'SMTWTFS' : 'DLMXJVS')[day];
export const uiLocale = (): 'es-MX' | 'en-US' => (language === 'en' ? 'en-US' : 'es-MX');

const dateFormats = new Map<string, Intl.DateTimeFormat>();
/** Fecha escrita en el idioma de la app. Preparar cada formato es lento, y un calendario escribe cientos: se guardan. */
export function dateText(date: Date, options: Intl.DateTimeFormatOptions, locale: string = uiLocale()): string {
  const key = locale + JSON.stringify(options);
  let format = dateFormats.get(key);
  if (!format) { format = new Intl.DateTimeFormat(locale, options); dateFormats.set(key, format); }
  return format.format(date);
}

const fill = (text: string, values: readonly string[]) =>
  text.replace(/\{(\d)\}/g, (_match, index: string) => values[Number(index)] ?? '');

/** Traduce un texto ya armado. Lo que no está en el diccionario (nombres, notas) queda igual. */
export function translate(value: string): string {
  if (language === 'es' || !/\p{L}/u.test(value)) return value;
  const text = value.replace(/\s+/g, ' ').trim();
  const found = lookup(text);
  if (found === undefined) return value;
  return `${/^\s/.test(value) ? ' ' : ''}${found}${/\s$/.test(value) ? ' ' : ''}`;
}

function lookup(text: string): string | undefined {
  if (Object.hasOwn(dictionary, text)) return dictionary[text];
  const other = lowercase.get(text.toLowerCase());
  if (other !== undefined) return text === text.toLowerCase() ? other.toLowerCase() : text === text.toUpperCase() ? other.toUpperCase() : other;
  if (text.length > 400) return undefined;
  const known = composed.get(text);
  if (known !== undefined) return known || undefined;
  let result = bySentence(text);
  for (const { test, order, text: template } of patterns) {
    if (result !== undefined) break;
    const match = test.exec(text);
    if (!match) continue;
    const values: string[] = [];
    order.forEach((index, position) => { values[index] = translate(match[position + 1]); });
    result = fill(template, values);
  }
  if (composed.size > 500) composed.clear();
  composed.set(text, result ?? '');
  return result;
}

/** Varias frases conocidas unidas en un párrafo. Si una sola no se reconoce, no es texto nuestro. */
function bySentence(text: string): string | undefined {
  const sentences = text.split(/(?<=[.!?…]) (?=[\p{Lu}¿¡\d])/u);
  if (sentences.length < 2) return undefined;
  const translated = sentences.map(lookup);
  return translated.every((sentence) => sentence !== undefined) ? translated.join(' ') : undefined;
}

/** Para frases con variables: t`Llevas ${minutos} min`. Las variables también se traducen. */
export function t(parts: TemplateStringsArray, ...values: unknown[]): string {
  const texts = values.map((value) => (language === 'es' ? String(value) : translate(String(value))));
  const source = parts.reduce((key, part, index) => `${key}{${index - 1}}${part}`);
  if (language === 'en') {
    const key = source.replace(/\s+/g, ' ').trim();
    const found = Object.hasOwn(dictionary, key) ? dictionary[key] : undefined;
    if (found !== undefined) return `${/^\s/.test(source) ? ' ' : ''}${fill(found, texts)}${/\s$/.test(source) ? ' ' : ''}`;
  }
  return fill(source, texts);
}
