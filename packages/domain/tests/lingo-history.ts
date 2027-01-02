import { LINGO_NODES, lingoDayShift, lingoRandom, lingoUnits, type LingoEvent } from '../src/lingo/index.js';

/** Un historial inventado pero posible: lecciones, errores, compras, saltos, pausas y las dos ediciones. */
export function lingoHistory(seed: number, count: number, { second = true, start = '2026-01-05', perDay = 8 } = {}): LingoEvent[] {
  const random = lingoRandom(seed), pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const courses = ['es-en', 'es-ja', 'en-es'] as const;
  const units = lingoUnits('es-en');
  const events: LingoEvent[] = [];
  let day = start, left = perDay, minute = 0;
  for (let index = 0; index < count; index += 1) {
    if (left-- <= 0) { day = lingoDayShift(day, random() < .9 ? 1 : 1 + Math.floor(random() * 6)); left = 1 + Math.floor(random() * perDay * 2); minute = 0; }
    minute = Math.min(1_380, minute + Math.floor(random() * 60));
    const at = new Date(Date.parse(`${day}T00:00:00.000Z`) + minute * 60_000 + Math.floor(random() * 3) * 1_000).toISOString();
    const id = `${Math.floor(random() * 0xffffffff).toString(16).padStart(8, '0')}-0000-4000-8000-${String(index).padStart(12, '0')}`;
    const mistakes = random() < .4 ? 0 : Math.floor(random() * 5), two = second && random() < .4, roll = random(), course = two ? 'es-en' as const : pick(courses);
    const unit = Math.min(units.length - 1, Math.floor(index / count * units.length * random() * 1.3));
    const items = Array.from({ length: 6 }, () => `${units[Math.floor(random() * (unit + 1))]!.id}:${random() < .6 ? 'w' : 's'}${Math.floor(random() * 6)}`);
    const base = { id, at, day, course, done: random() < .93, correct: 8 + Math.floor(random() * 8), mistakes, strong: two ? [] : items.slice(0, 4), weak: two ? [] : items.slice(4), seconds: 90, ...(two ? { edition: 2 as const, marks: Array.from({ length: 5 }, () => `en2.w${String(Math.floor(random() * 300)).padStart(5, '0')}:${pick(['r', 'p'])}${pick([1, 2, 3, 3, 3, 4])}${pick(['', 'h', 'v'])}`) } : {}) };
    const name = two ? `en2.u${String(1 + unit).padStart(3, '0')}` : units[unit]!.id;
    if (roll < .1) events.push({ ...base, kind: 'buy', done: false, marks: undefined, item: pick(['hearts', 'freeze', 'boost'] as const), strong: [], weak: [] });
    else if (roll < .25) events.push({ ...base, kind: 'miss', done: false, correct: 0, mistakes: 1 });
    else if (roll < .35) events.push({ ...base, kind: 'practice', ...(two ? { unit: name } : {}) });
    else if (roll < .38) events.push({ ...base, kind: 'jump', unit: name, ...(random() < .3 ? { through: true } : {}) });
    else if (roll < .42) events.push(two ? { ...base, kind: 'exam', exam: `en2.e${String(unit).padStart(3, '0')}` } : { ...base, kind: 'legend', unit: name });
    else events.push({ ...base, kind: 'lesson', unit: name, node: Math.floor(random() * (two ? 9 : LINGO_NODES.length)), combo: Math.floor(random() * 14), ...(random() < .8 ? { charged: true } : {}) });
  }
  return JSON.parse(JSON.stringify(events)) as LingoEvent[];
}
