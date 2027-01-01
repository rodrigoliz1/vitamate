/**
 * Cómo suena una palabra, escrita con letras que la persona ya sabe leer. Es una guía aproximada: la voz manda.
 * Inglés, palabra por palabra (su escritura no alcanza para saberlo). Francés, italiano, portugués, alemán,
 * neerlandés y español, con sus reglas de lectura y una lista corta de excepciones.
 */
import { lingoReading, type LingoLang } from './course.js';
import { SOUNDS_EN } from './sounds-en.js';

export type LingoReader = 'es' | 'en';
/** Sonidos intermedios: una letra cada uno. Mayúsculas y signos son los que el español no tiene. */
type Rule = [RegExp, string];
const V = 'aeiouEOyYAQ@';
//  S sh · Z ll suave (jour) · J ñ · C ch · G ll (giorno) · H j suave · X j fuerte · R r gutural · N nasal que cierra la vocal · y ü · Y ö · @ e muda · A an · Q on
const ES: Record<string, string> = { S: 'sh', Z: 'll', J: 'ñ', C: 'ch', G: 'll', H: 'j', X: 'j', R: 'r', N: 'n', y: 'ü', Y: 'ö', '@': 'e', E: 'e', O: 'o', A: 'an', Q: 'on', k: 'k', w: 'u', j: 'i', T: 'ts', z: 's', L: 'li' };
const EN: Record<string, string> = { a: 'ah', e: 'eh', i: 'ee', o: 'oh', u: 'oo', E: 'eh', O: 'aw', S: 'sh', Z: 'zh', J: 'ny', C: 'ch', G: 'j', H: 'h', X: 'kh', R: 'r', N: 'n', y: 'ew', Y: 'uh', '@': 'uh', A: 'ahn', Q: 'ohn', w: 'w', j: 'y', T: 'ts', L: 'ly', 1: 'igh', 2: 'ay', 3: 'oy', 4: 'ow' };
const ACCENT: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };

const apply = (word: string, rules: Rule[]): string => {
  let at = 0, out = '';
  while (at < word.length) {
    let hit = false;
    for (const [pattern, sound] of rules) {
      pattern.lastIndex = at;
      const match = pattern.exec(word);
      if (match && match[0].length) { out += sound; at += match[0].length; hit = true; break; }
    }
    if (!hit) { out += /[a-zñ]/.test(word[at]) ? word[at] : ''; at += 1; }
  }
  return out;
};
const rules = (text: string): Rule[] => text.trim().split(/\s+/).map((line) => { const cut = line.lastIndexOf('='); return [new RegExp(line.slice(0, cut), 'y'), line.slice(cut + 1)]; });

// El orden importa: gana la primera que coincide.
const FR = rules(`
  (?<=^)est$=E (?<=^)et$=e (?<=^)(?:les|des|mes|ses|tes|ces)$=e (?<=^)(?:l|d|j|m|n|s|t|c|qu)'=
  tion(?=s?$)=sjQ tion(?=n)=sjOn sch=S ch(?=r)=k ch=S ph=f th=t gn=J qu=k
  eaux?=o aux?(?=$)=o au=o eau=o
  oient$=wE aient$=E aies?$=E aînée?s?=Ene aill?(?=es?$|$)=aj aille=aj eill?(?=es?$|$)=Ej eill=Ej euill?=Yj œil=Yj ueil=Yj ouill=uj (?<=[^aeou])ill(?=e|a|o|é|i)=ij
  oin(?![aeiouyéèêh])=wEN oy(?=[aeé])=waj oi=wa oî=wa ou(?=[aeiéè])=w où=u oû=u ou=u
  (?<=[iy])en(?=$|s$|t$|ne)(?!ne)=EN ien(?![naeéè])=jEN yen(?![n])=jEN
  (?:ain|aim|ein|eim|în)(?![aeiouyéèêhnm])=EN (?:in|im|yn|ym)(?![aeiouyéèêhnm])=EN (?:un|um)(?![aeiouyéèêhnm])=EN
  emm(?=ent)=am (?:ean)(?![aeiouyéèêhnm])=A (?:en|em)(?=[mn]?(?:m[eè]n|m[ep]|voy|sui|nui|trep|cor|fan|tr))=A (?:an|am|en|em)(?![aeiouyéèêhnm])=A (?:on|om)(?![aeiouyéèêhnm])=Q
  ay(?=[aeé])=Ej ays=ei ai=E aî=E ei=E eû=Y œu=Y eu=Y ée?=e è=E ê=E ë=E à=a â=a ô=o î=i ï=i û=y ù=y ç=s
  e(?=(?:ss|ll|tt|nn|rr|mm|ff|cc))=E er$=e ez$=e e[st]?$= ent$= e(?=[bcdfgklmnprstvxz][bcdfgkmnpqstvxz])=E e(?=[rl][bcdfgkmnpqstvxz])=E e(?=[cflr]$)=E e=@
  ge(?=[aou])=Z gu(?=[eiéèê])=g g(?=[eiyéèê])=Z j=Z cc(?=[eié])=ks c(?=[eiyéèêî])=s cc=k c=k
  (?<=[aeiouyéèê])s(?=[aeiouyéèêh])=z ss=s ill=ij il(?=$)=il ll=l
  (?:ds|ts|ps|cs)$= rs$=R (?<=.)[dtpsxz]$= (?<=^)h= h= x(?=[aeiou])=gz x=ks y=i i(?=[aeoéèêuœ])=j ui=wi u=y r=R rr=R tt=t nn=n mm=m pp=p ff=f bb=b dd=d
  q=k w=w`);
const FR_ODD: Record<string, string> = { femme: 'fam', monsieur: 'm@sjY', fils: 'fis', plus: 'plys', six: 'sis', dix: 'dis', huit: 'wit', cinq: 'sENk', sept: 'sEt', neuf: 'nYf', tous: 'tu', fier: 'fjER', hier: 'jER', mer: 'mER', cher: 'SER', ville: 'vil', mille: 'mil', village: 'vilaZ', août: 'ut', week: 'wik', 'week-end': 'wikEnd', wifi: 'wifi', football: 'futbol', internet: 'ENtERnEt', match: 'matS', parc: 'paRk', parcs: 'paRk', avec: 'avEk', donc: 'dQk', sac: 'sak', chef: 'SEf', bus: 'bys', sens: 'sAs', médium: 'medjOm', album: 'albOm', est: 'E', 'est-ce': 'Es', 'est-il': 'Etil', eu: 'y', dont: 'dQ', qui: 'ki', que: 'k@', quoi: 'kwa', quel: 'kEl', quelle: 'kEl', quelque: 'kElk', "aujourd'": 'oZuRd', hui: 'wi', un: 'EN', une: 'yn', ne: 'n@', le: 'l@', je: 'Z@', me: 'm@', te: 't@', se: 's@', ce: 's@', de: 'd@', y: 'i', et: 'e', film: 'film', films: 'film', but: 'byt', net: 'nEt', scène: 'sEn', automne: 'otOn', compter: 'kQte', comptait: 'kQtE', comptes: 'kQt', examen: 'egzamEN', citoyen: 'sitwajEN', vingt: 'vEN', temps: 'tA', compris: 'kQpRi', sept_: '', pays: 'pei', fête: 'fEt', les: 'le', clé: 'kle', poser: 'poze', hiver: 'ivER', tard: 'taR', tribunal: 'tRibynal', rythme: 'Ritm', julio: 'hulio', pablo: 'pablo', marta: 'maRta', lópez: 'lopes', ana: 'ana', leo: 'leo', clara: 'klaRa', jamais: 'ZamE', mais: 'mE', vais: 'vE', fais: 'fE', fait: 'fE', fruits: 'fRwi', sœur: 'sYR', cœur: 'kYR', œuf: 'Yf', œuvre: 'YvR', question: 'kEstjQ', parapluie: 'paRaplwi', femmes: 'fam', professeur: 'pRofEsYR', gentil: 'ZAti', outil: 'uti', tranquille: 'tRAkil', climat: 'klima', aider: 'Ede', mangent: 'mAZ', changent: 'SAZ', parlent: 'paRl', cessent: 'sEs', habitent: 'abit', peuvent: 'pYv', doivent: 'dwav', arrivent: 'aRiv', vivent: 'viv', écrivent: 'ekRiv', tient: 'tjEN', obtient: 'ObtjEN', billet: 'bijE', billets: 'bijE', juillet: 'ZwijE', 'peut-être': 'pYtEtR', médecin: 'medsEN', solution: 'solysjQ', enfant: 'AfA', emmener: 'Am@ne', e: 'e', à: 'a', ou: 'u', où: 'u', eux: 'Y' };
/** Estas terminan en «-ent» que sí se pronuncia: no son verbos en plural. */
const FR_ENT = /(?:ment|cent|vent|lent|dent|gent|tient|parent|souvent|différent|accident|client|patient|président|urgent|argent|moment|content|évident|talent|présent)s?$/;

const IT = rules(`
  ch=k cqu=kw qu=kw sci(?=[aou])=S sc(?=[ei])=S ci(?=[aou])=C c(?=[eièéì])=C cc(?=[ei])=C gli(?=[aeou])=L gli=Li gn=J ggi(?=[aou])=G gg(?=[ei])=G gi(?=[aou])=G gh=g g(?=[eièéì])=G
  zz=T z=T cc=k ll=l tt=t pp=p ss=s (?<=[aeiou])s(?=[aeiou])=z rr=rr nn=n mm=m ff=f bb=b dd=d vv=v c=k h= à=a è=E é=e ì=i ò=O ù=u i(?=[aeo])=j u(?=[aeio])=w j=j x=ks y=i w=v`);
const PT = rules(`
  ões=oiNs ãos=auNs ão=auN ães=aiNs ãe=aiN õe=oiN ã=aN nh=J lh=L ch=S ss=s ç=s sc(?=[ei])=s qu(?=[eiéê])=k qu=kw gu(?=[eiéê])=g g(?=[eiéê])=Z j=Z c(?=[eiéêí])=s c=k rr=H (?<=^)r=H (?<=[nls])r=H
  di(?![aou])=Gi ti(?![aou])=Ci (?<=[a-zãõáéíóúâêô])de$=Gi (?<=[a-zãõáéíóúâêô])te$=Ci (?<=[a-zãõáéíóúâêô])des$=Gis (?<=[a-zãõáéíóúâêô])tes$=Cis (?<=.)em$=eiN (?<=.)ens$=eiNs (?<=.)am$=auN m(?=[bp])=N m$=N (?<=[aeiouãõáéíóúâêô])s(?=[aeiouãõáéíóúâêô])=z (?<=.)es$=is (?<=.)os$=us (?<=.)e$=i (?<=.)o$=u l(?=$|[bcdfgmnpqstvz])=w
  á=a â=a à=a é=E ê=e í=i ó=O ô=o ú=u ü=w x(?=[aeiou])=S x=s z$=s h= y=i w=w k=k`);
const DE = rules(`
  tsch=C sch=S (?<=^)st=St (?<=^)sp=Sp (?<=^ver|^be|^ge|^ent|^auf|^auf|^vor)st=St (?<=^ver|^be|^ge|^ent|^aus|^vor)sp=Sp chs=ks (?<=[aouAOU])ch=X ch=H ck=k ph=f th=t tz=T dt=t qu=kv pf=pf ng=ng ig$=iH
  äu=Oi eu=Oi ei=ai ai=ai ey=ai (?<=il|in|ur)ie$=i@ tion$=tsion tionen$=tsion@n ie=i ih=i eh=e ah=a oh=o uh=u öh=Y üh=y äh=E aa=a ee=e oo=o au=au ä=E ö=Y ü=y ß=s ss=s
  er$=a e$=@ en$=@n el$=@l b$=p d$=t g$=k (?<=^)s(?=[aeiouäöü])=z (?<=[aeiouäöürln])s(?=[aeiouäöü])=z z=T v=f w=v j=j c=k (?<=^)h=H (?<=[^aeiouäöü])h=H h= ll=l mm=m nn=n tt=t pp=p ff=f rr=r bb=b dd=d gg=g y=y x=ks r=R`);
const NL = rules(`
  sch(?=$)=s sch=sX ch=X ng=ng nk=nk sj=S tj=C ij=ei ei=ei ui=Yi eeuw=eu ieuw=iu uw=yu ouw=au ou=au au=au oe=u eu=Y ie=i aa=a ee=ei oo=ou uu=y
  lijk=l@k ig$=@X en$=@ e$=@ er$=@r el$=@l d$=t b$=p g=X v=f w=v z=z j=j u(?=[bdfgklmnprst](?:[bcdfghjklmnpqrstvwxz]|$))=Y u=y h=H c(?=[eiy])=s c=k ll=l mm=m nn=n tt=t pp=p ss=s kk=k ff=f rr=r bb=b dd=d gg=X x=ks y=i é=e ë=e ï=i`);
const SP = rules(`
  ch=C ll=j rr=rr qu=k gu(?=[eiéí])=g gü=w g(?=[eiéí])=H j=H c(?=[eiéí])=s c=k z=s ñ=J h= v=b y$=i y(?=[^aeiouáéíóú]|$)=i y=j x=ks á=a é=e í=i ó=o ú=u i(?=[aeoáéó])=j u(?=[aeoáéó])=w ü=w w=w`);

const vowels = (sounds: string) => [...sounds].flatMap((sound, index) => V.includes(sound) ? [index] : []);
/** Dónde va el golpe de voz, contando vocales desde el final. Lo escrito con acento manda. */
function stress(lang: LingoLang, word: string, sounds: string): number {
  const at = vowels(sounds);
  if (at.length < 2) return -1;
  // «ei», «au» y parecidos son una sola sílaba.
  const beats = at.filter((index, order) => !(order && at[order - 1] === index - 1 && /[iu]/.test(sounds[index])));
  const last = beats[beats.length - 1], second = beats[beats.length - 2] ?? last;
  if (lang === 'fr') return sounds[last] === '@' ? second : last;
  if (lang === 'de' || lang === 'nl') { const loose = /^(?:be|ge|er|ver|zer|ent|ont|her)(?=[a-zäöü]{3})/.test(word) && beats.length > 1; return word.endsWith('tion') || word.endsWith('tät') || word.endsWith('teit') || word.endsWith('ieren') ? (word.endsWith('ieren') ? second : last) : beats[loose ? 1 : 0]; }
  const marked = [...word.normalize('NFC')].filter((letter) => /[aeiouáéíóúàèìòùâêôãõü]/.test(letter));
  const mark = marked.findIndex((letter) => /[áéíóúàèìòùâêô]/.test(letter));
  if (mark >= 0) { const back = marked.length - 1 - mark; return at[Math.max(0, at.length - 1 - back)] ?? last; }
  if (lang === 'es') return /[aeiouns]$/.test(word) ? second : last;
  if (lang === 'pt') return /(?:ão|ãe|õe|ões|ã|[iulrzx]|im|um|ins|uns)$/.test(word) ? last : second;
  return second;
}
/** Parte en sílabas para quien lee inglés, que necesita verlas separadas. */
function beats(sounds: string): string[] {
  const at = vowels(sounds).filter((index, order, all) => !(order && all[order - 1] === index - 1 && /[iu]/.test(sounds[index])));
  const cuts = at.slice(1).map((index, order) => {
    let start = at[order] + 1;
    while (start < index && /[iuN]/.test(sounds[start]) && start === at[order] + 1) start += 1;
    const between = index - start;
    if (between <= 1) return start;
    const pair = sounds.slice(index - 2, index);
    return /[pbtdkgfv][lrRjw]|[a-zA-Z][jw]/.test(pair) ? index - 2 : index - 1;
  });
  return [0, ...cuts].map((start, order) => sounds.slice(start, cuts[order] ?? sounds.length));
}

function toSounds(lang: LingoLang, word: string): string {
  if (lang === 'fr') {
    if (Object.hasOwn(FR_ODD, word)) return FR_ODD[word];
    if (word.includes('-')) return word.split('-').map((part) => toSounds(lang, part)).join('');
    if (FR_ENT.test(word)) return apply(word.replace(/gents?$/, 'jant').replace(/cents?$/, 'çant').replace(/ents?$/, 'ant'), FR);
    return apply(word, FR);
  }
  const set = { it: IT, pt: PT, de: DE, nl: NL, es: SP }[lang as 'it' | 'pt' | 'de' | 'nl' | 'es'];
  return set ? apply(word, set) : '';
}

let english: Map<string, string> | null = null;
const SKIP = /[^\p{L}'’-]/gu;
function one(lang: LingoLang, token: string, reader: LingoReader): string | undefined {
  const word = token.toLowerCase().normalize('NFC').replace(/’/g, "'").replace(SKIP, '');
  if (!word) return undefined;
  if (lang === 'en') { english ??= new Map(SOUNDS_EN.split('|').map((entry) => entry.split(':') as [string, string])); return english.get(word); }
  if (lang === 'fr' && /^[a-zç]+'./.test(word) && !word.startsWith("aujourd'")) {
    const cut = word.indexOf("'"), tail = one(lang, word.slice(cut + 1), reader);
    const head = { l: 'l', d: 'd', j: reader === 'es' ? 'll' : 'zh', m: 'm', n: 'n', s: 's', t: 't', c: 's', qu: 'k' }[word.slice(0, cut)];
    return tail && head ? head + tail : tail;
  }
  const sounds = toSounds(lang, word);
  if (!sounds) return undefined;
  const beat = stress(lang, word, sounds);
  if (reader === 'en') {
    let from = 0;
    return beats(sounds).map((part) => { const text = part.replace(/ai/g, '1').replace(/[eE]i/g, '2').replace(/[oO]i/g, '3').replace(/[aA]u/g, '4').replace(/ou/g, 'o').replace(/Yi/g, 'Yj').replace(/([aeouE])j$/g, '$1j').replace(/./gu, (sound) => EN[sound] ?? sound); const on = beat >= from && beat < from + part.length; from += part.length; return on ? text.toUpperCase() : text; }).join('-');
  }
  const all = [...sounds];
  return all.map((sound, index) => {
    let text = ES[sound] ?? sound;
    // «gue» y «gui» para que no se lea «je».
    if (sound === 'g' && /[eiE]/.test(all[index + 1] ?? '')) text = 'gu';
    // «y» entre vocales o al empezar; «i» después de otra consonante.
    if (sound === 'j' && (!index || all[index - 1] === 'i' || (V.includes(all[index - 1]) && index + 1 < all.length))) text = 'y';
    return index === beat ? text.replace(/[aeiou]/, (letter) => ACCENT[letter] ?? letter) : text;
  }).join('');
}

/** Cómo se pronuncia una palabra o frase del curso. Sin dato confiable, no se inventa. */
export function lingoSound(lang: LingoLang, text: string, reader: LingoReader): string | undefined {
  const roman = lingoReading(lang, text);
  if (roman) return roman;
  if (lang === 'ja' || lang === 'ko' || lang === 'zh' || lang === 'ru') return undefined;
  const parts = text.split(/\s+/).filter((part) => /\p{L}/u.test(part)).map((part) => one(lang, part, reader));
  return parts.length && parts.every(Boolean) ? parts.join(' ') : undefined;
}
