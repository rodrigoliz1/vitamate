import { CATEGORIES, dayIsEmpty, emptyDay, type CycleDay, type CycleRecords, type Flow, type HealthPart } from './model.js';

/** Una muestra de Apple Health ya pasada a día local. `own`: la escribió VITAMATE; no se vuelve a leer. */
export interface HealthSampleDay { type: 'flow' | 'spotting' | 'bbt' | 'mucus' | 'ovulation' | 'pregnancy'; day: string; value: number; start?: boolean; own?: boolean }
// Valores de HealthKit. «Ninguno» (5) no es un registro de sangrado.
const FLOW: Record<number, Flow> = { 1: 'yes', 2: 'light', 3: 'medium', 4: 'heavy' };
const MUCUS: Record<number, string> = { 1: 'dry', 2: 'sticky', 3: 'creamy', 4: 'watery', 5: 'eggwhite' };
const OVULATION: Record<number, string> = { 1: 'lh_negative', 2: 'lh_positive' };
const PREGNANCY: Record<number, string> = { 1: 'pregnancy_negative', 2: 'pregnancy_positive' };
const TESTS = Object.keys(CATEGORIES.tests.options);
const DISCHARGE = Object.keys(CATEGORIES.discharge.options);

const has = (day: CycleDay, part: HealthPart) => part === 'flow' ? Boolean(day.flow) : part === 'bbt' ? day.bbt !== undefined : (part === 'tests' ? TESTS : DISCHARGE).some((mark) => day.marks[mark]);
/** Lo escrito a mano manda. Salud sólo llena huecos o actualiza lo que ella misma trajo. */
const free = (day: CycleDay, part: HealthPart) => !day.skip?.includes(part) && (!has(day, part) || Boolean(day.health?.includes(part)));

/** Devuelve sólo los días que cambian. Leer dos veces lo mismo no cambia nada. */
export function mergeHealth(records: CycleRecords, samples: HealthSampleDay[], adult: boolean): CycleDay[] {
  const days = new Map<string, CycleDay>();
  const touch = (key: string, part: HealthPart, change: (day: CycleDay) => CycleDay) => {
    const original = records.days.get(key) ?? emptyDay(key);
    const day = days.get(key) ?? original;
    if (!free(original, part)) return;
    days.set(key, { ...change(day), health: [...new Set([...(day.health ?? []), part])] });
  };
  // El manchado va primero para que un sangrado del mismo día lo reemplace.
  for (const sample of [...samples].sort((a, b) => Number(b.type === 'spotting') - Number(a.type === 'spotting') || a.value - b.value)) {
    if (sample.own) continue;
    const { type, day: key, value } = sample;
    const mark = (part: HealthPart, name: string | undefined, group: string[]) => name && touch(key, part, (day) => ({ ...day, marks: { ...Object.fromEntries(Object.entries(day.marks).filter(([item]) => !group.includes(item))), [name]: 1 } }));
    if (type === 'flow' && FLOW[value]) touch(key, 'flow', (day) => ({ ...day, flow: FLOW[value], ...(sample.start ? { start: true } : {}) }));
    else if (type === 'spotting') touch(key, 'flow', (day) => ({ ...day, flow: 'spotting' }));
    else if (type === 'bbt' && value >= 34 && value <= 42) touch(key, 'bbt', (day) => ({ ...day, bbt: Math.round(value * 100) / 100 }));
    else if (type === 'mucus') mark('discharge', MUCUS[value], DISCHARGE);
    else if (type === 'ovulation' && adult) mark('tests', OVULATION[value], ['lh_negative', 'lh_positive']);
    else if (type === 'pregnancy' && adult) mark('tests', PREGNANCY[value], ['pregnancy_negative', 'pregnancy_positive']);
  }
  return [...days.values()].filter((day) => JSON.stringify(ordered(day)) !== JSON.stringify(ordered(records.days.get(day.day) ?? emptyDay(day.day))));
}
const ordered = (day: CycleDay) => ({ ...Object.fromEntries(Object.entries(day).sort(([a], [b]) => a.localeCompare(b))), marks: Object.entries(day.marks).sort(([a], [b]) => a.localeCompare(b)), health: [...(day.health ?? [])].sort() });

/** Al editar a mano, esa parte deja de ser de Salud; y si se quitó, no se vuelve a traer. */
export function editedByHand(before: CycleDay | undefined, after: CycleDay): CycleDay {
  if (!before?.health?.length) return after;
  const changed = before.health.filter((part) => part === 'flow' ? before.flow !== after.flow || before.start !== after.start : part === 'bbt' ? before.bbt !== after.bbt : (part === 'tests' ? TESTS : DISCHARGE).some((mark) => before.marks[mark] !== after.marks[mark]));
  const next: CycleDay = { ...after };
  const health = before.health.filter((part) => !changed.includes(part));
  const skip = [...new Set([...(after.skip ?? []), ...changed.filter((part) => !has(after, part))])];
  if (health.length) next.health = health; else delete next.health;
  if (skip.length) next.skip = skip; else delete next.skip;
  return next;
}

/** Sangrado escrito a mano que se puede compartir con Salud. Nunca predicciones, ni lo que vino de Salud. */
export const healthWrites = (records: CycleRecords, from: string): Array<{ day: string; flow: Flow; start: boolean }> => [...records.days.values()]
  .filter(({ day, flow, health }) => flow && day >= from && !health?.includes('flow')).map(({ day, flow, start }) => ({ day, flow: flow!, start: Boolean(start) })).sort((a, b) => a.day.localeCompare(b.day));
export const dayHasLog = (day: CycleDay | undefined): boolean => Boolean(day && !dayIsEmpty(day));
