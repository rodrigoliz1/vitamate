/** Edición 2: arma los pasos de una lección a partir de un paquete. Igual que antes, todo sale de una semilla y sin conexión. */
import { lingoRandom, lingoShuffle, lingoTokens, type LingoExercise, type LingoVerdict } from './course.js';
import type { LingoSkill } from './memory.js';
import type { LingoUse, PackNotes, PackQuestion, PackSentence, PackText, PackUnit, PackWord } from './pack.js';

export type LingoStep =
  | LingoExercise
  | { type: 'grammar'; item: string; title: string; text: string; examples: Array<{ to: string; from: string }> }
  /** `hear` esconde el texto hasta la segunda escucha. */
  | { type: 'read' | 'hear'; item: string; lines: PackText['lines']; audio?: string; questions: PackQuestion[] }
  | { type: 'compose'; item: string; prompt: string; min: number; must: string[][] }
  | { type: 'record'; item: string; prompt: string; say: string };
export interface LingoShelf { units: PackUnit[]; notes: PackNotes[] }

interface Entry { id: string; to: string[]; from: string[]; cut: { to: string[]; from: string[] }; word?: PackWord; sentence?: PackSentence }
function index({ units, notes }: LingoShelf): Map<string, Entry> {
  const found = new Map<string, Entry>();
  for (const unit of units) {
    const note = notes.find((one) => one.unit === unit.id);
    if (!note) continue;
    for (const word of unit.words) { const from = note.words[word.id] ?? []; found.set(word.id, { id: word.id, to: [word.text], from, cut: { to: lingoTokens(word.text), from: lingoTokens(from[0] ?? '') }, word }); }
    for (const sentence of unit.sentences) { const from = note.sentences[sentence.id] ?? []; found.set(sentence.id, { id: sentence.id, to: [sentence.text, ...sentence.accept ?? []], from, cut: { to: sentence.cut ?? lingoTokens(sentence.text), from: lingoTokens(from[0] ?? '') }, sentence }); }
  }
  return found;
}
const same = (a: string[], b: string[]) => { const mine = new Set(a.map((text) => text.toLowerCase())); return b.some((text) => mine.has(text.toLowerCase())); };

function maker(shelf: LingoShelf, lang: PackUnit['lang'], random: () => number) {
  const entries = index(shelf), all = [...entries.values()], words = all.filter((entry) => entry.word), sentences = all.filter((entry) => entry.sentence);
  const others = (entry: Entry, side: 'to' | 'from', count: number) => {
    const taken = [entry];
    // Las opciones falsas son de la misma clase y nunca comparten significado: no puede haber dos respuestas buenas.
    for (const other of lingoShuffle(entry.word ? words : sentences, random).sort((a, b) => Number(b.word?.kind === entry.word?.kind) - Number(a.word?.kind === entry.word?.kind))) {
      if (taken.length > count) break;
      if (other[side][0] && taken.every((one) => !same(one.to, other.to) && !same(one.from, other.from))) taken.push(other);
    }
    return taken.slice(1);
  };
  const choice = (entry: Entry, side: 'to' | 'from') => { const list = lingoShuffle([entry, ...others(entry, side, 2)], random); return { options: list.map((one) => one[side][0]!), answer: list.indexOf(entry), list }; };
  const bank = (entry: Entry, toTarget: boolean, type: 'bank' | 'listen'): LingoExercise => {
    const side = toTarget ? 'to' : 'from', right = entry.cut[side], have = new Set(right.map((chip) => chip.toLowerCase()));
    const extra = lingoShuffle(sentences.flatMap((other) => other.cut[side]), random).filter((chip) => !have.has(chip.toLowerCase()) && Boolean(have.add(chip.toLowerCase()))).slice(0, Math.max(2, 6 - right.length));
    return { type, item: entry.id, prompt: entry[toTarget ? 'from' : 'to'][0]!, say: type === 'listen' || !toTarget ? entry.to[0] : undefined, chips: lingoShuffle([...right, ...extra], random), accept: entry[side], toTarget };
  };
  return (use: LingoUse, id: string): LingoStep | null => {
    if (use === 'grammar') {
      const note = shelf.notes.find((one) => one.grammar[id])?.grammar[id];
      return note ? { type: 'grammar', item: id, title: note.title, text: note.text, examples: note.examples.flatMap((example) => { const entry = entries.get(example); return entry ? [{ to: entry.to[0]!, from: entry.from[0]! }] : []; }) } : null;
    }
    if (use === 'read' || use === 'hear') {
      const text = shelf.units.flatMap((unit) => unit.texts).find((one) => one.id === id);
      return text ? { type: use, item: id, lines: text.lines, ...(text.audio ? { audio: text.audio } : {}), questions: text.questions.map((question) => { const options = lingoShuffle(question.options, random); return { ...question, options, answer: options.indexOf(question.options[question.answer]!) }; }) } : null;
    }
    if (use === 'compose') {
      const task = shelf.units.flatMap((unit) => unit.tasks).find((one) => one.id === id), prompt = shelf.notes.find((one) => one.tasks[id])?.tasks[id];
      return task && prompt ? { type: 'compose', item: id, prompt, min: task.min, must: task.must } : null;
    }
    const entry = entries.get(id);
    if (!entry?.from[0]) return null;
    const to = entry.to[0]!, from = entry.from[0];
    switch (use) {
      case 'picture': { const { options, answer, list } = choice(entry, 'to'); return entry.word?.icon ? { type: 'picture', item: id, prompt: from, options, answer, icons: list.map((one) => one.word?.icon ?? '') } : { type: 'meaning', item: id, prompt: to, ...pick(choice(entry, 'from')), say: to }; }
      case 'meaning': return { type: 'meaning', item: id, prompt: to, ...pick(choice(entry, 'from')), say: to };
      case 'match': { const five = [entry, ...others(entry, 'to', 4)]; return { type: 'match', item: id, items: five.map((one) => one.id), left: five.map((one) => one.from[0]!), right: five.map((one) => one.to[0]!) }; }
      case 'bank': return bank(entry, true, 'bank');
      case 'unbank': return bank(entry, false, 'bank');
      case 'listen': return bank(entry, true, 'listen');
      case 'write': return { type: 'write', item: id, prompt: from, accept: entry.to, toTarget: true };
      case 'dictation': return { type: 'dictation', item: id, prompt: '', say: to, accept: [to], toTarget: true };
      case 'speak': return { type: 'speak', item: id, prompt: to, say: to, accept: entry.to, lang };
      case 'record': return { type: 'record', item: id, prompt: to, say: to };
      case 'blank': {
        // El hueco es la palabra nueva que enseña la frase; si no presenta ninguna, la ficha más larga.
        const fresh = entry.sentence?.new.flatMap((word) => { const found = entries.get(word)?.word; return found ? [found.text, ...found.forms ?? []] : []; }).map((text) => text.toLowerCase()) ?? [];
        const chips = entry.cut.to, right = chips.find((chip) => fresh.includes(chip.toLowerCase())) ?? [...chips].sort((a, b) => b.length - a.length)[0]!;
        const taken = new Set(chips.map((chip) => chip.toLowerCase()));
        const wrong = lingoShuffle(sentences.flatMap((other) => other.cut.to), random).filter((chip) => chip.length > 1 && !taken.has(chip.toLowerCase()) && Boolean(taken.add(chip.toLowerCase()))).slice(0, 2);
        const options = lingoShuffle([right, ...wrong], random), safe = right.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return { type: 'blank', item: id, prompt: to.replace(entry.sentence?.cut ? new RegExp(safe, 'u') : new RegExp(`(?<![\\p{L}])${safe}(?![\\p{L}])`, 'u'), '_____'), hint: from, options, answer: options.indexOf(right), say: to };
      }
      default: return null;
    }
  };
}
const pick = ({ options, answer }: { options: string[]; answer: number }) => ({ options, answer });

/** `shelf` lleva la unidad y las anteriores que estén descargadas: de ahí salen las opciones falsas y lo que se mezcla. */
export function lesson2Steps(shelf: LingoShelf, unitId: string, n: number, seed: number): LingoStep[] {
  const unit = shelf.units.find(({ id }) => id === unitId), lesson = unit?.lessons[n];
  if (!unit || !lesson) return [];
  const make = maker(shelf, unit.lang, lingoRandom(seed));
  return lesson.steps.flatMap(({ use, of }) => make(use, of) ?? []);
}
/** Repaso: lo que toca hoy, con un ejercicio distinto cada vez y empezando por donde falló (al oír o al decir). */
export function review2Steps(shelf: LingoShelf, due: Array<{ id: string; skill: LingoSkill; weak?: 'h' | 'v' }>, seed: number, options: { speak?: boolean; audio?: boolean } = {}): LingoStep[] {
  const random = lingoRandom(seed), lang = shelf.units[0]?.lang;
  if (!lang) return [];
  const make = maker(shelf, lang, random), sentences = shelf.units.flatMap((unit) => unit.sentences);
  return due.flatMap(({ id, skill, weak }) => {
    if (id.slice(4, 5) === 'g') { const example = lingoShuffle(sentences.filter((sentence) => sentence.grammar.includes(id)), random)[0]; return example ? make(skill === 'r' ? 'blank' : 'bank', example.id) ?? [] : []; }
    const uses: LingoUse[] = skill === 'r' ? ['meaning', ...(options.audio !== false ? ['listen' as const] : ['unbank' as const])] : ['write', ...(options.speak ? ['speak' as const] : []), ...(options.audio !== false ? ['dictation' as const] : [])];
    const wanted = weak === 'h' && options.audio !== false ? (skill === 'r' ? 'listen' : 'dictation') : weak === 'v' && options.speak ? 'speak' : uses[Math.floor(random() * uses.length)]!;
    // Escuchar o armar pide una frase: se busca una que contenga la palabra.
    const inside = wanted === 'listen' || wanted === 'unbank' ? lingoShuffle(sentences.filter((sentence) => sentence.new.includes(id) || sentence.reuses.includes(id)), random)[0]?.id : id;
    return (inside ? make(wanted, inside) : null) ?? make('meaning', id) ?? [];
  });
}

const SKILLS: Partial<Record<LingoStep['type'], [LingoSkill, '' | 'h' | 'v']>> = { picture: ['r', ''], meaning: ['r', ''], match: ['r', ''], blank: ['r', ''], listen: ['r', 'h'], bank: ['p', ''], write: ['p', ''], dictation: ['p', 'h'], speak: ['p', 'v'] };
/** Lo que una respuesta dice de la memoria. Fallar una frase no culpa a las palabras que sólo estaban de paso. */
export function lingoMarks(shelf: LingoShelf, step: LingoStep, verdict: LingoVerdict): string[] {
  const found = SKILLS[step.type];
  if (!found) return [];
  let [skill] = found; const [, via] = found;
  if ((step.type === 'bank' || step.type === 'write') && !step.toTarget) skill = 'r';
  const grade = verdict === 'right' ? 3 : verdict === 'wrong' ? 1 : 2;
  const sentence = step.item.slice(4, 5) === 's' ? shelf.units.flatMap((unit) => unit.sentences).find(({ id }) => id === step.item) : undefined;
  const targets = sentence ? [...sentence.new, ...sentence.grammar, ...(grade > 1 ? sentence.reuses : [])] : step.type === 'match' ? step.items : [step.item];
  const passive = new Set(skill === 'p' ? shelf.units.flatMap((unit) => unit.words).filter((word) => !word.active).map(({ id }) => id) : []);
  return [...new Set(targets)].filter((id) => !passive.has(id)).map((id) => `${id}:${skill}${grade}${via}`);
}
/** Junta lo de toda la lección: por palabra y lado cuenta lo peor que pasó. Lo que no quepa vuelve en el siguiente repaso. */
export function mergeLingoMarks(marks: string[], limit = 60): string[] {
  const worst = new Map<string, string>(), grade = (mark: string) => Number(mark.slice(12, 13));
  for (const mark of marks) { const key = mark.slice(0, 12), before = worst.get(key); if (!before || grade(mark) < grade(before)) worst.set(key, mark); }
  return [...worst.values()].sort((a, b) => grade(a) - grade(b)).slice(0, limit);
}
/** Escritura guiada: qué criterios se cumplieron. Cada grupo de `must` pide al menos una de sus formas. */
export function checkCompose(text: string, step: { min: number; must: string[][] }): { length: number; enough: boolean; must: boolean[]; passed: boolean } {
  const said = ` ${lingoTokens(text.replace(/[’‘]/g, "'")).join(' ').toLowerCase()} `, length = new Set(said.trim().split(' ')).size > 2 ? said.trim().split(' ').length : 0;
  const must = step.must.map((group) => group.some((form) => said.includes(` ${lingoTokens(form.replace(/[’‘]/g, "'")).join(' ').toLowerCase()} `)));
  return { length, enough: length >= step.min, must, passed: length >= step.min && must.every(Boolean) };
}
