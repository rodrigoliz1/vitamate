import { dayHasLog, daysBetween, periodOn, fertileOn, shiftDay, t, type CycleRecords, type CycleView, type FertileWindow } from '@vitamate/domain';
import { daysText, rangeText, shortDay } from './format';

/**
 * El ciclo como una línea de días. Lo lleno está anotado; lo rayado es estimado. El margen se ve
 * tan ancho como es: nunca se dibuja un solo día como si fuera seguro.
 */
export function Ribbon({ view, records, fertile, onDay }: { view: CycleView; records: CycleRecords; fertile: FertileWindow[]; onDay(day: string): void }) {
  const cycle = view.cycles.at(-1);
  if (!cycle) return null;
  const next = view.forecasts[0];
  const end = next ? shiftDay(next.to, Math.max(0, (next.days ?? 1) - 1)) : view.today;
  const last = end > view.today ? end : view.today;
  const from = daysBetween(cycle.start, last) > 62 ? shiftDay(last, -62) : cycle.start;
  const days = Array.from({ length: daysBetween(from, last) + 1 }, (_, index) => shiftDay(from, index));
  const label = [view.day ? t`Hoy es el día ${view.day} de tu ciclo.` : '', t`Tu periodo empezó el ${shortDay(cycle.start)} y duró ${daysText(cycle.period.days)}.`, next ? t`El siguiente se estima ${rangeText(next)}.` : ''].join(' ');
  return <div className="cyc-ribbon" role="img" aria-label={label} onClick={(event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const day = days[Math.min(days.length - 1, Math.max(0, Math.floor((event.clientX - box.left) / box.width * days.length)))];
    if (day <= view.today) onDay(day);
  }}>
    <div aria-hidden="true">{days.map((day) => { const guess = periodOn(view, records, day) ?? fertileOn(fertile, day); return <i key={day} className={`${guess ? `is-${guess}` : ''}${day === view.today ? ' is-today' : ''}${day > view.today ? ' is-ahead' : ''}${dayHasLog(records.days.get(day)) ? ' has-log' : ''}`} />; })}</div>
    <p aria-hidden="true"><span>{shortDay(from)}</span>{next && <span>{shortDay(last)}</span>}</p>
  </div>;
}
