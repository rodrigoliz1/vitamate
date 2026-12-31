import { CYCLIC_HORMONES, daysBetween, isHormonal, shiftDay, STEADY_HORMONES, type Contraceptive, type CycleDay, type CycleRecords, type Flow } from './model.js';

/**
 * Motor de seguimiento. Determinista: los mismos registros dan siempre el mismo resultado.
 * Fuentes, supuestos y límites: docs/product/VITACYCLE.md. No está validado clínicamente.
 */
export const ENGINE_VERSION = 'ciclo-1.0.1';

/**
 * Ventana fértil y ovulación por calendario. El método está escrito y probado, pero apagado hasta que
 * lo revise personal médico: dos de cada tres ventanas fértiles reales caen fuera de lo que sugiere un calendario.
 */
export const FERTILITY_REVIEWED = false;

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
export type NoForecast = 'off' | 'no_data' | 'no_length' | 'pregnancy' | 'postpartum' | 'no_period' | 'hormones' | 'irregular' | 'stale';
export interface CycleStats { cycles: number; average: number | null; shortest: number | null; longest: number | null; /** Diferencia entre el más largo y el más corto. */ variation: number | null; periodAverage: number | null }
export interface CycleView {
  version: string; today: string; periods: Period[]; cycles: Cycle[];
  /** Día del ciclo de hoy, si hay de dónde contarlo. */ day: number | null;
  stats: CycleStats; forecasts: Forecast[]; why: NoForecast | null;
  /** Días que han pasado desde el último día del rango estimado. */ late: number;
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
    version: ENGINE_VERSION, today, periods, cycles, stats: cycleStats(cycles), forecasts: [], why: null, late: 0, scheduled: CYCLIC_HORMONES.includes(method), quiet: last ? daysBetween(last.period.end, today) : null,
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
  if (!lengths.length && settings.cycleDays === null) return stop('no_length');
  const variation = lengths.length ? Math.max(...lengths) - Math.min(...lengths) : 0;
  if (lengths.length >= 3 && variation > 20) return stop('irregular');
  // Con uno o dos ciclos, lo que ella sabe de su cuerpo pesa como un ciclo más.
  const basis = lengths.length < 3 && settings.cycleDays !== null ? [...lengths, settings.cycleDays] : lengths.slice(-6);
  const length = Math.round(median(basis));
  const half = margin(lengths, settings.regularity === 'irregular' || mode === 'perimenopause');
  const confidence: Confidence = mode === 'perimenopause' ? 'low' : lengths.length >= 6 && variation <= 7 ? 'good' : lengths.length >= 3 && variation <= 9 ? 'fair' : 'low';
  const days = view.stats.periodAverage !== null && view.stats.cycles ? Math.round(view.stats.periodAverage) : settings.periodDays;
  const count = confidence === 'good' ? 6 : confidence === 'fair' ? 3 : 1;
  for (let turn = 1; turn <= count; turn += 1) {
    // Cada ciclo suma su propia variación: el margen crece con la raíz del número de ciclos.
    const wide = Math.ceil(half * Math.sqrt(turn));
    if (turn > 1 && wide > 7) break;
    const expected = shiftDay(last.start, length * turn);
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
  for (const { expected, from, to, days } of view.forecasts) {
    const length = Math.max(1, days ?? 1);
    if (day >= expected && day < shiftDay(expected, length) && !view.late) return 'likely';
    if (day >= from && day < shiftDay(to, length)) return 'maybe';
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

export interface FertileWindow { from: string; to: string; ovulationFrom: string; ovulationTo: string }
/**
 * Seis días que terminan en la ovulación (Wilcox 1995), contando una fase lútea de 10 a 15 días
 * (12.4 ± 2.4 en Bull 2019) hacia atrás desde el rango del siguiente periodo. Sin hormonas y con tres ciclos parecidos.
 */
export function fertileWindow(view: CycleView, records: CycleRecords, reviewed = FERTILITY_REVIEWED): FertileWindow | null {
  const next = view.forecasts[0];
  if (!reviewed || !next || view.late > 0 || next.confidence === 'low' || isHormonal(methodOn(records, view.today))) return null;
  const ovulationFrom = shiftDay(next.from, -15);
  const ovulationTo = shiftDay(next.to, -10);
  return { from: shiftDay(ovulationFrom, -5), to: ovulationTo, ovulationFrom, ovulationTo };
}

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
