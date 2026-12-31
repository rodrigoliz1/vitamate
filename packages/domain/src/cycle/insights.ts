import { t, translate } from '../i18n.js';
import { buildCycle, phaseOn, type CycleView } from './engine.js';
import { activePregnancy, gestation } from './pregnancy.js';
import { CATEGORIES, categoryOf, CYCLE_MODES, MARK_NAMES, SCALES, shiftDay, type CycleDay, type CycleRecords, type CycleSettings, type Scale } from './model.js';

export const markName = (mark: string, settings: Pick<CycleSettings, 'own'> | null): string => mark.startsWith('own:') ? settings?.own.find(({ id }) => `own:${id}` === mark)?.name ?? 'Personalizado' : MARK_NAMES[mark] ?? mark;
/** Dolor, cuerpo, etapa y lo personalizado: lo que tiene intensidad. */
export const isSymptom = (mark: string, settings: Pick<CycleSettings, 'own'> | null = null): boolean => mark.startsWith('own:') ? settings?.own.find(({ id }) => `own:${id}` === mark)?.kind !== 'medication' : CATEGORIES[categoryOf(mark) ?? 'products'].kind === 'level';

const between = (records: CycleRecords, from: string, to: string): CycleDay[] => [...records.days.values()].filter(({ day }) => day >= from && day <= to).sort((a, b) => a.day.localeCompare(b.day));
const mean = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : null;

export interface MarkCount { mark: string; days: number; level: number }
/** Cuántos días se anotó cada síntoma y con qué intensidad promedio. */
export function topMarks(records: CycleRecords, from: string, to: string, pick: (mark: string) => boolean): MarkCount[] {
  const found = new Map<string, number[]>();
  for (const { marks } of between(records, from, to)) for (const [mark, level] of Object.entries(marks)) if (pick(mark)) found.set(mark, [...(found.get(mark) ?? []), level]);
  return [...found].map(([mark, levels]) => ({ mark, days: levels.length, level: mean(levels)! })).sort((a, b) => b.days - a.days || b.level - a.level || a.mark.localeCompare(b.mark));
}

export interface ScalePoint { day: string; value: number }
export const scaleLine = (records: CycleRecords, scale: Scale, from: string, to: string): ScalePoint[] => between(records, from, to).flatMap(({ day, scales }) => scales[scale] ? [{ day, value: scales[scale]! }] : []);

export interface Repeat { mark: string; cycles: number; of: number }
/**
 * Síntomas que se repiten en los cinco días antes del periodo. Sólo cuenta en cuántos ciclos coincidió:
 * no dice que uno cause al otro. Hacen falta tres ciclos con algo anotado en esos días.
 */
export function beforePeriod(records: CycleRecords, view: CycleView): Repeat[] {
  const windows = view.cycles.filter(({ length, excluded }) => length !== null && !excluded).slice(-6).map(({ start, length }) => between(records, shiftDay(start, length! - 5), shiftDay(start, length! - 1))).filter((days) => days.some(({ marks }) => Object.keys(marks).length));
  if (windows.length < 3) return [];
  const counts = new Map<string, number>();
  for (const days of windows) for (const mark of new Set(days.flatMap(({ marks }) => Object.keys(marks).filter((item) => isSymptom(item, records.settings) || categoryOf(item) === 'mood')))) counts.set(mark, (counts.get(mark) ?? 0) + 1);
  return [...counts].filter(([, cycles]) => cycles >= Math.ceil(windows.length * .6)).map(([mark, cycles]) => ({ mark, cycles, of: windows.length })).sort((a, b) => b.cycles - a.cycles).slice(0, 5);
}

/**
 * Lo único que VITACOACH recibe, y sólo de lo autorizado. Nunca incluye vida sexual, pruebas,
 * anticoncepción, flujo, temperatura, notas, síntomas que delaten un embarazo o un parto, ni los nombres de medicamentos o síntomas personalizados.
 */
export function cycleCoachLines(records: CycleRecords, today: string): string[] {
  const { settings } = records;
  if (!settings?.on) return [];
  const { coach } = settings;
  const lines: string[] = [];
  const pregnancy = activePregnancy(records);
  if (coach.pregnancy && pregnancy) lines.push(`Salud femenina (autorizado): embarazo, semana ${gestation(pregnancy, today).week}. Sin déficit calórico ni ejercicio nuevo intenso; todo cambio, con su médico.`);
  if (coach.status && !pregnancy) {
    const view = buildCycle(records, today);
    const next = view.forecasts[0];
    lines.push(`Salud femenina (autorizado): modalidad «${CYCLE_MODES[settings.mode === 'pregnancy' ? 'cycle' : settings.mode].name}».${view.day ? ` Día ${view.day} del ciclo.` : ''}${phaseOn(view, today) === 'period' ? ' Hoy está en su periodo.' : ''}${next && !view.late && !view.assumed ? ` Próximo periodo estimado entre ${next.from} y ${next.to}; es una estimación, no un dato.` : ''}`);
  }
  if (coach.symptoms) {
    const top = topMarks(records, shiftDay(today, -13), today, (mark) => !mark.startsWith('own:') && isSymptom(mark) && !['dryness', 'urinary'].includes(mark) && !['pregnancy', 'recovery'].includes(categoryOf(mark)!)).slice(0, 5);
    if (top.length) lines.push(`Síntomas en 14 días (autorizado): ${top.map(({ mark, days, level }) => `${MARK_NAMES[mark]} ${days} d, intensidad ${level}/3`).join('; ')}.`);
  }
  if (coach.mood) {
    const from = shiftDay(today, -6);
    const scales = (Object.keys(SCALES) as Scale[]).flatMap((scale) => { const average = mean(scaleLine(records, scale, from, today).map(({ value }) => value)); return average === null ? [] : [`${SCALES[scale].name} ${average}/5`]; });
    const moods = topMarks(records, from, today, (mark) => categoryOf(mark) === 'mood').slice(0, 3).map(({ mark, days }) => `${MARK_NAMES[mark]} ${days} d`);
    if (scales.length || moods.length) lines.push(`Cómo se ha sentido en 7 días (autorizado): ${[...scales, ...moods].join('; ')}.`);
  }
  return lines.map((line) => line.slice(0, 600));
}

/** Texto para llevar a consulta. Lo arma el teléfono: no pasa por ninguna inteligencia artificial. */
export function visitSummary(records: CycleRecords, today: string, months = 6): string {
  const view = buildCycle(records, today);
  const from = shiftDay(today, -Math.round(months * 30.4));
  const { stats } = view;
  const lines = [t`Resumen de VITACYCLE del ${from} al ${today}`, ''];
  const pregnancy = activePregnancy(records);
  if (pregnancy) { const { week, day } = gestation(pregnancy, today); lines.push(t`Embarazo: semana ${week} con ${day} días. Fecha probable: ${pregnancy.due}.`); }
  const last = view.periods.at(-1);
  if (last) lines.push(t`Último periodo: empezó el ${last.start} y duró ${last.days} días.`);
  if (stats.average !== null) lines.push(t`Duración de los ciclos: ${stats.average} días en promedio, de ${stats.shortest!} a ${stats.longest!} (${stats.cycles} ciclos).`);
  if (stats.periodAverage !== null) lines.push(t`Duración del sangrado: ${stats.periodAverage} días en promedio.`);
  const starts = view.periods.filter(({ start }) => start >= from).map(({ start, days }) => `${start} (${days})`);
  if (starts.length) lines.push(t`Periodos: ${starts.join(', ')}.`);
  const spots = between(records, from, today).filter(({ flow }) => flow === 'spotting').length;
  if (spots) lines.push(t`Días con manchado: ${spots}.`);
  const top = topMarks(records, from, today, (mark) => isSymptom(mark, records.settings)).slice(0, 8);
  if (top.length) lines.push('', translate('Síntomas más frecuentes:'), ...top.map(({ mark, days, level }) => t`- ${translate(markName(mark, records.settings))}: ${days} días, intensidad ${level} de 3`));
  lines.push('', translate('Son registros personales, no un diagnóstico.'));
  return lines.join('\n');
}

