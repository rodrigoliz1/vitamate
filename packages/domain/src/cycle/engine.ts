import { CYCLIC_HORMONES, daysBetween, isHormonal, shiftDay, STEADY_HORMONES, type Contraceptive, type CycleDay, type CycleRecords, type Flow } from './model.js';

/**
 * Motor de seguimiento. Determinista: los mismos registros dan siempre el mismo resultado.
 * Fuentes, supuestos y límites: docs/product/VITACYCLE.md. No está validado clínicamente.
 */
export const ENGINE_VERSION = 'ciclo-1.2.0';

/** Punto de partida mientras no se sabe cuánto dura su ciclo ni su sangrado. La pantalla siempre dice que es un supuesto. */
export const TYPICAL_CYCLE = 28;
/** Duración media por edad, en días completos: Apple Women's Health Study (Li 2023, 165,668 ciclos). */
export const typicalCycle = (age: number | null | undefined): number => !age || age < 10 || age > 60 ? TYPICAL_CYCLE : age < 30 || age >= 50 ? 30 : age < 40 ? 29 : 28;
const TYPICAL_PERIOD = 5;
/** Días entre la ovulación y el siguiente periodo: 12.4 ± 2.4 en Bull 2019. */
const LUTEAL = 13;

const PERIOD_FLOW: Flow[] = ['light', 'medium', 'heavy', 'yes'];
/** Hasta dos días sin anotar en medio siguen siendo el mismo periodo. */
const PERIOD_GAP = 3;
/** Un sangrado antes de esto es «entre periodos», salvo que la persona diga que empezó otro. */
const SHORTEST_CYCLE = 15;
/** Más de esto casi siempre es un periodo que no se anotó. No entra en promedios. */
const LONGEST_CYCLE = 90;
/** Ciclos recientes que cuentan para estimar: el cuerpo cambia con los años. */
const RECENT = 12;

export interface Period { start: string; end: string; days: number; /** Sigue abierto: hoy o ayer hubo sangrado y no se marcó el final. */ open: boolean }
export type Excluded = 'person' | 'pregnancy' | 'gap' | null;
export interface Cycle { start: string; /** Nulo en el ciclo en curso. */ length: number | null; period: Period; hormonal: boolean; excluded: Excluded }
export type Confidence = 'good' | 'fair' | 'low';
/** `from`–`to`: entre qué días empezaría. `expected` es el centro, no una promesa. */
export interface Forecast { expected: string; from: string; to: string; days: number | null; confidence: Confidence }
/** Por qué no hay estimación. */
export type NoForecast = 'off' | 'no_data' | 'pregnancy' | 'postpartum' | 'no_period' | 'hormones' | 'irregular' | 'stale';
export interface CycleStats { cycles: number; average: number | null; shortest: number | null; longest: number | null; /** Diferencia entre el más largo y el más corto. */ variation: number | null; periodAverage: number | null }
export interface CycleView {
  version: string; today: string; periods: Period[]; cycles: Cycle[];
  /** Día del ciclo de hoy, si hay de dónde contarlo. */ day: number | null;
  stats: CycleStats; forecasts: Forecast[]; why: NoForecast | null;
  /** Días que han pasado desde el último día del rango estimado. */ late: number;
  /** No hay duración propia: se partió de la duración típica. */ assumed: boolean;
  /** Con un supuesto, ya pasó al menos un periodo estimado que no se anotó. */ skipped: boolean;
  /** Días de ciclo con que se calcula, y cuántos ciclos propios lo respaldan. */ length: number | null; own: number;
  /** Días entre su ovulación y el periodo que sigue. */ luteal: number;
  /** Ovulación de este ciclo según su prueba o su temperatura. */ observed: string | null;
  /** El sangrado estimado viene del descanso del anticonceptivo. */ scheduled: boolean;
  /** Días sin sangrado desde el último periodo. */ quiet: number | null;
}

const bleeds = (day: CycleDay | undefined): boolean => Boolean(day?.flow && PERIOD_FLOW.includes(day.flow));
const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b); const half = sorted.length >> 1; return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2; };
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const spread = (values: number[]) => { const center = mean(values); return Math.sqrt(values.reduce((sum, value) => sum + (value - center) ** 2, 0) / Math.max(1, values.length - 1)); };

/** Intervalos de embarazo: del inicio gestacional a su final (o a hoy). */
const pregnancySpans = ({ pregnancies }: CycleRecords, today: string) => pregnancies.map(({ due, endedAt }) => ({ from: shiftDay(due, -280), to: endedAt ?? today }));
const birthDays = ({ pregnancies }: CycleRecords) => pregnancies.flatMap(({ endedAt, ending }) => endedAt && ending === 'birth' ? [endedAt] : []);
export function methodOn({ settings }: Pick<CycleRecords, 'settings'>, day: string): Contraceptive {
  return settings?.methods.filter(({ from, to }) => from <= day && (!to || to >= day)).sort((a, b) => b.from.localeCompare(a.from))[0]?.method ?? 'none';
}

/** Junta los días de sangrado en periodos. El manchado no abre ni alarga un periodo. */
export function findPeriods(records: CycleRecords, today: string): Period[] {
  const spans = pregnancySpans(records, today);
  const births = birthDays(records);
  const keys = [...records.days.values()].filter((day) => day.day <= today && (bleeds(day) || day.start)).map(({ day }) => day).sort();
  const periods: Period[] = [];
  for (const key of keys) {
    const day = records.days.get(key)!;
    const last = periods[periods.length - 1];
    const closed = last && records.days.get(last.end)?.end;
    if (!day.start) {
      // En el embarazo, y en las ocho semanas tras el parto, sangrar no es un periodo a menos que ella lo diga.
      if (spans.some(({ from, to }) => key > shiftDay(from, 10) && key <= to) || births.some((birth) => key >= birth && daysBetween(birth, key) <= 56)) continue;
      if (last && !closed && daysBetween(last.end, key) <= PERIOD_GAP) { last.end = key; last.days = daysBetween(last.start, key) + 1; continue; }
      if (last && daysBetween(last.start, key) < SHORTEST_CYCLE) continue;
    } else if (last && !closed && daysBetween(last.end, key) <= PERIOD_GAP) {
      // Marcó el inicio cuando ya venía anotando: es el mismo sangrado y vale el día que ella dijo.
      const move = !records.days.get(last.start)?.start && daysBetween(last.start, key) <= PERIOD_GAP;
      if (move) last.start = key;
      last.end = key; last.days = daysBetween(last.start, key) + 1; continue;
    }
    periods.push({ start: key, end: key, days: 1, open: false });
  }
  const last = periods[periods.length - 1];
  if (last && daysBetween(last.end, today) <= 1 && !records.days.get(last.end)?.end) last.open = true;
  return periods;
}

export function findCycles(records: CycleRecords, today: string, periods = findPeriods(records, today)): Cycle[] {
  const spans = pregnancySpans(records, today);
  return periods.map((period, index) => {
    const next = periods[index + 1]?.start ?? null;
    const length = next ? daysBetween(period.start, next) : null;
    const until = next ?? today;
    const excluded: Excluded = records.fixes.find(({ start }) => start === period.start)?.excluded ? 'person'
      : spans.some(({ from, to }) => to > period.start && from < until) ? 'pregnancy'
      : length !== null && length > LONGEST_CYCLE ? 'gap' : null;
    return { start: period.start, length, period, hormonal: isHormonal(methodOn(records, period.start)), excluded };
  });
}

const round = (value: number) => Math.round(value * 10) / 10;
export function cycleStats(cycles: Cycle[]): CycleStats {
  const valid = cycles.filter(({ length, excluded }) => length !== null && !excluded).slice(-RECENT);
  const lengths = valid.map(({ length }) => length!);
  const periods = cycles.filter(({ period, excluded }) => !period.open && excluded !== 'person' && excluded !== 'pregnancy').slice(-RECENT).map(({ period }) => period.days);
  return {
    cycles: lengths.length, average: lengths.length ? round(mean(lengths)) : null, shortest: lengths.length ? Math.min(...lengths) : null, longest: lengths.length ? Math.max(...lengths) : null,
    variation: lengths.length > 1 ? Math.max(...lengths) - Math.min(...lengths) : null, periodAverage: periods.length ? round(mean(periods)) : null,
  };
}

/**
 * Cuánto dura su ciclo. Pesan más los recientes, y uno muy distinto a los demás casi no mueve el resultado.
 * Con menos de tres, ayuda lo que ella dijo o, si no lo dijo, lo típico a su edad.
 */
function usualLength(lengths: number[], said: number | null, typical: number): number {
  const recent = lengths.slice(-6);
  const center = recent.length ? median(recent) : 0;
  const parts = recent.map((value, index) => ({ value, weight: .8 ** (recent.length - 1 - index) * (recent.length > 2 && Math.abs(value - center) > 7 ? .15 : 1) }));
  if (recent.length < 3) parts.push(said !== null ? { value: said, weight: 1 } : { value: typical, weight: .5 });
  return Math.round(parts.reduce((sum, { value, weight }) => sum + value * weight, 0) / parts.reduce((sum, { weight }) => sum + weight, 0));
}

/** Una subida de 0.2 °C sostenida tres días sobre los seis anteriores: la ovulación fue justo antes (regla de los tres sobre seis). */
function warmShift(records: CycleRecords, from: string, to: string): string | null {
  const temps = [...records.days.values()].filter(({ day, bbt }) => bbt !== undefined && day >= from && day <= to).sort((a, b) => a.day.localeCompare(b.day));
  for (let index = 6; index + 2 < temps.length; index += 1) {
    const top = Math.max(...temps.slice(index - 6, index).map(({ bbt }) => bbt!));
    const high = temps.slice(index, index + 3);
    if (daysBetween(temps[index - 6].day, high[2].day) <= 12 && high.every(({ bbt }) => bbt! > top) && high[2].bbt! >= top + .2) return shiftDay(high[0].day, -1);
  }
  return null;
}
/** Ovulación que ella observó en un ciclo: su temperatura la ubica mejor; si no, un día después de la primera prueba positiva. */
function seenOvulation(records: CycleRecords, start: string, until: string): string | null {
  const from = shiftDay(start, 6);
  const test = [...records.days.values()].filter(({ day, marks }) => marks.lh_positive && day >= from && day <= until).map(({ day }) => day).sort();
  // Una positiva nueva después de varios días manda sobre la anterior: el primer intento pudo no terminar en ovulación.
  const first = test.filter((day, index) => !index || daysBetween(test[index - 1], day) > 3).at(-1);
  return warmShift(records, shiftDay(start, 0), until) ?? (first ? shiftDay(first, 1) : null);
}
/** De la ovulación al periodo, según sus propios ciclos observados; si no hay dos, el promedio publicado. */
function usualLuteal(records: CycleRecords, cycles: Cycle[]): number {
  const seen = cycles.flatMap(({ start, length, excluded, hormonal }) => { const day = length !== null && !excluded && !hormonal ? seenOvulation(records, start, shiftDay(start, length - 1)) : null; const days = day ? length! - daysBetween(start, day) : 0; return days >= 9 && days <= 17 ? [days] : []; }).slice(-6);
  return seen.length >= 2 ? Math.round(median(seen)) : LUTEAL;
}

/** Cuánto puede moverse el siguiente inicio, en días hacia cada lado. Con pocos datos, el margen es amplio a propósito. */
function margin(lengths: number[], irregular: boolean): number {
  if (!lengths.length) return irregular ? 8 : 5;
  if (lengths.length < 3) return irregular ? 6 : 4;
  return Math.max(2, Math.ceil(1.28 * spread(lengths)));
}

export function buildCycle(records: CycleRecords, today: string): CycleView {
  const { settings } = records;
  const periods = findPeriods(records, today);
  const cycles = findCycles(records, today, periods);
  const last = cycles[cycles.length - 1] ?? null;
  const since = last ? daysBetween(last.start, today) : null;
  const mode = settings?.mode ?? 'cycle';
  const method = methodOn(records, today);
  const pregnant = records.pregnancies.some(({ endedAt }) => !endedAt);
  const lastEnd = records.pregnancies.map(({ endedAt }) => endedAt ?? '').sort().at(-1) ?? '';
  const view: CycleView = {
    version: ENGINE_VERSION, today, periods, cycles, stats: cycleStats(cycles), forecasts: [], why: null, late: 0, assumed: false, skipped: false, length: null, own: 0, luteal: LUTEAL, observed: null, scheduled: CYCLIC_HORMONES.includes(method), quiet: last ? daysBetween(last.period.end, today) : null,
    day: since !== null && since < LONGEST_CYCLE && !pregnant && mode !== 'pregnancy' && mode !== 'no_period' && last!.start > lastEnd ? since + 1 : null,
  };
  const stop = (why: NoForecast): CycleView => ({ ...view, why });
  if (pregnant || mode === 'pregnancy') return stop('pregnancy');
  if (mode === 'no_period') return stop('no_period');
  // Tras un parto o el final de un embarazo, se espera al primer periodo que ella registre.
  if (lastEnd && (!last || last.start <= lastEnd)) return stop('postpartum');
  if (mode === 'postpartum' && !last) return stop('postpartum');
  if (!settings?.predictions) return stop('off');
  if (STEADY_HORMONES.includes(method)) return stop('hormones');
  if (!last) return stop('no_data');
  if (since! >= LONGEST_CYCLE) return stop('stale');

  // Sólo se comparan ciclos en condiciones parecidas: con y sin hormonas no se mezclan.
  const hormonal = isHormonal(method);
  const same = cycles.filter(({ length, excluded, hormonal: was, start }) => length !== null && !excluded && was === hormonal && start > lastEnd).slice(-RECENT);
  const lengths = same.map(({ length }) => length!);
  view.assumed = !lengths.length && settings.cycleDays === null;
  const variation = lengths.length ? Math.max(...lengths) - Math.min(...lengths) : 0;
  if (lengths.length >= 3 && variation > 20) return stop('irregular');
  const length = usualLength(lengths, settings.cycleDays, typicalCycle(records.age));
  Object.assign(view, { length, own: lengths.length });
  const half = Math.max(view.assumed ? 7 : 0, margin(lengths, settings.regularity === 'irregular' || mode === 'perimenopause'));
  const confidence: Confidence = mode === 'perimenopause' ? 'low' : lengths.length >= 6 && variation <= 7 ? 'good' : lengths.length >= 3 && variation <= 9 ? 'fair' : 'low';
  const days = view.stats.periodAverage !== null && view.stats.cycles ? Math.round(view.stats.periodAverage) : settings.periodDays;
  // Una ovulación que ella observó dice más que cualquier promedio: de ahí cuenta el siguiente periodo.
  view.luteal = hormonal ? LUTEAL : usualLuteal(records, cycles);
  view.observed = hormonal ? null : seenOvulation(records, last.start, today);
  const first = view.observed ? shiftDay(view.observed, view.luteal) : shiftDay(last.start, length);
  // Sin duración propia no se le puede decir que va tarde: se supone que faltó anotar uno y se sigue la cuenta.
  let skip = 0;
  if (view.assumed && !view.observed) while (shiftDay(first, length * skip + half) < today) skip += 1;
  view.skipped = skip > 0;
  const count = confidence === 'good' ? 12 : 6;
  for (let turn = 1; turn <= count; turn += 1) {
    // Cada ciclo suma su propia variación: el margen crece con la raíz del número de ciclos.
    const wide = Math.ceil((view.observed && turn === 1 ? Math.min(3, half) : half) * Math.sqrt(turn + skip));
    const expected = shiftDay(first, length * (turn - 1 + skip));
    view.forecasts.push({ expected, from: shiftDay(expected, -wide), to: shiftDay(expected, wide), days, confidence: turn > 3 && confidence === 'good' ? 'fair' : confidence });
  }
  view.late = Math.max(0, daysBetween(view.forecasts[0].to, today));
  // Si ya se pasó del rango, las fechas siguientes no tienen de dónde salir.
  if (view.late > 0) view.forecasts.length = 1;
  return view;
}

/** `sure`: anotado. `likely`: dentro de los días esperados. `maybe`: sólo dentro del margen. */
export type PeriodGuess = 'sure' | 'likely' | 'maybe' | null;
export function periodOn(view: CycleView, records: CycleRecords, day: string): PeriodGuess {
  if (view.periods.some(({ start, end }) => day >= start && day <= end)) return bleeds(records.days.get(day)) || records.days.get(day)?.start ? 'sure' : 'likely';
  if (day <= view.today && !(view.forecasts[0] && day === view.today && !view.late)) return null;
  for (const [index, { expected, from, to, days }] of view.forecasts.entries()) {
    const length = Math.max(1, days ?? TYPICAL_PERIOD);
    if (day >= expected && day < shiftDay(expected, length) && !view.late) return 'likely';
    // Más adelante el margen llenaría el mes entero: ahí sólo se marcan los días centrales.
    if ((index === 0 || daysBetween(from, to) <= 14) && day >= from && day < shiftDay(to, length)) return 'maybe';
  }
  return null;
}

export type Phase = 'period' | 'after' | 'before' | 'due';
/** Tramos que se pueden decir sin suponer cuándo hubo ovulación. */
export function phaseOn(view: CycleView, day: string): Phase | null {
  if (view.periods.some(({ start, end }) => day >= start && day <= end)) return 'period';
  const next = view.forecasts[0];
  if (view.day === null || !next || day < view.cycles[view.cycles.length - 1].start) return null;
  if (day >= next.from) return 'due';
  return daysBetween(day, next.expected) <= 7 ? 'before' : 'after';
}

export interface FertileWindow { from: string; to: string; ovulation: string; /** Días que se puede mover hacia cada lado. */ margin: number }
/**
 * Días fértiles por calendario: los seis que terminan en la ovulación (Wilcox 1995), contada hacia atrás desde cada
 * periodo estimado. Es orientación, no un método anticonceptivo: nunca se habla de días seguros.
 * Con hormonas no hay ovulación que estimar, y en la perimenopausia la cuenta deja de servir.
 */
export function fertileWindows(view: CycleView, records: CycleRecords): FertileWindow[] {
  if (view.late > 0 || records.settings?.mode === 'perimenopause' || isHormonal(methodOn(records, view.today))) return [];
  return view.forecasts.map(({ expected, from }) => {
    const ovulation = shiftDay(expected, -view.luteal);
    return { from: shiftDay(ovulation, -5), to: ovulation, ovulation, margin: daysBetween(from, expected) };
  });
}
export const fertileOn = (windows: FertileWindow[], day: string): 'ovulation' | 'fertile' | null =>
  windows.some(({ ovulation }) => ovulation === day) ? 'ovulation' : windows.some(({ from, to }) => day >= from && day <= to) ? 'fertile' : null;

/** Cambia el sangrado de un tramo de días de una sola vez: sirve para anotar periodos pasados. */
export function periodDays(records: CycleRecords, from: string, to: string, flow: Flow = 'yes'): CycleDay[] {
  const count = Math.min(15, Math.max(1, daysBetween(from, to) + 1));
  return Array.from({ length: count }, (_, index) => {
    const key = shiftDay(from, index);
    const day = records.days.get(key) ?? { day: key, marks: {}, scales: {} };
    const next: CycleDay = { ...day, flow: day.flow && day.flow !== 'spotting' ? day.flow : flow };
    delete next.start; delete next.end;
    if (index === 0) next.start = true;
    return next;
  });
}
