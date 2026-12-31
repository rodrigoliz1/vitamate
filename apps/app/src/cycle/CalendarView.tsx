import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IonIcon } from '@ionic/react';
import { addOutline, calendarClearOutline, chevronBack, chevronForward, createOutline } from 'ionicons/icons';
import { activePregnancy, dayHasLog, daysBetween, fertileOn, fertileWindows, gestation, monthGrid, periodOn, phaseOn, shiftDay, t, translate, type CycleEvent, type PeriodGuess } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { Segments } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { basisText, daySummary, eventTitle, longDay, monthName, rangeText, shortDay, weekdayOf } from './format';
import { WHY } from './Today';

const GUESS: Record<NonNullable<PeriodGuess>, string> = { sure: 'Periodo anotado', likely: 'Periodo estimado', maybe: 'Podría ser periodo' };
const FERTILE = { fertile: 'Día fértil estimado', ovulation: 'Ovulación estimada' } as const;
const fertileOf = ({ adult, view, records }: CycleAccess) => adult ? fertileWindows(view, records) : [];
const PHASES = { period: 'Periodo', after: 'Después del periodo', before: 'Días antes del periodo estimado', due: 'Dentro del rango estimado' } as const;
const addMonths = (month: string, count: number) => { const [year, number] = month.split('-').map(Number); const total = year * 12 + number - 1 + count; return `${Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, '0')}`; };

export function CalendarView({ cycle, onLog, onEvent, onPeriod }: { cycle: CycleAccess; onLog(day: string): void; onEvent(event?: CycleEvent, day?: string): void; onPeriod(start?: string): void }) {
  const { records, view, today, settings, adult } = cycle;
  const [span, setSpan] = useState<'month' | 'week'>('month');
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const events = useMemo(() => new Map(records.events.map((event) => [event.day, true])), [records.events]);
  const fertile = useMemo(() => adult ? fertileWindows(view, records) : [], [adult, view, records]);
  const monday = shiftDay(day, -((new Date(`${day}T12:00:00`).getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, index) => shiftDay(monday, index));
  const go = (key: string) => { workoutHaptics.tap(); setDay(key); setMonth(key.slice(0, 7)); };
  const move = (step: number) => { if (span === 'week') go(shiftDay(day, step * 7)); else { workoutHaptics.tap(); setMonth(addMonths(month, step)); } };
  const [year, number] = month.split('-').map(Number);

  const cell = (key: string) => {
    const guess = periodOn(view, records, key);
    const entry = records.days.get(key);
    // Sangrado que no cuenta como periodo: manchado, embarazo o posparto.
    const spotting = Boolean(entry?.flow) && guess !== 'sure';
    const inside = guess ? null : fertileOn(fertile, key);
    const label = [longDay(key), guess ? translate(GUESS[guess]) : '', inside ? translate(FERTILE[inside]) : '', spotting ? translate(entry!.flow === 'spotting' ? 'Manchado' : 'Sangrado') : '', dayHasLog(entry) ? translate('Con registros') : '', events.has(key) ? translate('Con cita') : ''].filter(Boolean).join(', ');
    return <button type="button" key={key} className={`${guess ? `is-${guess}` : ''}${key === today ? ' is-today' : ''}${key === day ? ' is-chosen' : ''}${inside ? ` is-${inside}` : ''}`} aria-label={label} aria-pressed={key === day} onClick={() => go(key)}><time dateTime={key}>{Number(key.slice(8))}</time><span aria-hidden="true">{spotting && <i className="cyc-dot is-spotting" />}{dayHasLog(entry) && <i className="cyc-dot is-log" />}{events.has(key) && <i className="cyc-dot is-event" />}</span></button>;
  };
  return <>
    <Segments value={span} label="Vista" options={[{ value: 'month', label: 'Mes' }, { value: 'week', label: 'Semana' }]} onChange={(next) => { workoutHaptics.tap(); setSpan(next); setMonth(day.slice(0, 7)); }} />
    <section className="calendar-card cyc-calendar">
      <header><button type="button" aria-label={span === 'month' ? 'Mes anterior' : 'Semana anterior'} onClick={() => move(-1)}><IonIcon icon={chevronBack} /></button><h2 aria-live="polite">{monthName(span === 'month' ? month : day.slice(0, 7))}</h2><button type="button" aria-label={span === 'month' ? 'Mes siguiente' : 'Semana siguiente'} onClick={() => move(1)}><IonIcon icon={chevronForward} /></button></header>
      <div className="cyc-grid">{week.map((key) => <b key={key} aria-hidden="true">{weekdayOf(key, 'narrow')}</b>)}{(span === 'month' ? monthGrid(year, number - 1) : week).map((key, index) => key ? cell(key) : <span key={`gap-${index}`} />)}</div>
      <ul className="calendar-legend cyc-legend"><li><i className="is-sure" />Anotado</li><li><i className="is-likely" />Periodo estimado</li><li><i className="is-maybe" />Rango posible</li>{fertile.length > 0 && <><li><i className="is-fertile" />Días fértiles</li><li><i className="is-ovulation" />Ovulación</li></>}<li><i className="cyc-dot is-spotting" />Otro sangrado</li><li><i className="cyc-dot is-log" />Registro</li><li><i className="cyc-dot is-event" />Cita</li></ul>
      {(day !== today || month !== today.slice(0, 7)) && <button type="button" className="text-button" onClick={() => go(today)}>Volver a hoy</button>}
    </section>
    <Ahead cycle={cycle} onDay={go} onPeriod={() => onPeriod()} />
    {span === 'week' ? <section className="cyc-list">{week.map((key) => <DayRow key={key} cycle={cycle} day={key} onOpen={() => key > today ? go(key) : onLog(key)} />)}</section>
      : <DayPanel cycle={cycle} day={day} onLog={onLog} onEvent={onEvent} onPeriod={onPeriod} />}
    <p className="social-note">{view.why === 'pregnancy' || settings!.mode === 'no_period' ? 'En esta modalidad el calendario sólo muestra lo que anotas.' : 'Lo estimado sale de tus propios registros y puede fallar. No lo uses para evitar ni para confirmar un embarazo.'}</p>
  </>;
}

/** Lo que sigue, aunque caiga en otro mes; o por qué no hay estimación y cómo tenerla. */
function Ahead({ cycle, onDay, onPeriod }: { cycle: CycleAccess; onDay(day: string): void; onPeriod(): void }) {
  const { view, today, settings } = cycle;
  if (view.why === 'pregnancy' || settings!.mode === 'no_period') return null;
  const next = view.forecasts[0];
  const settingsLink = (text: string) => <Link className="pill-button" to="/calendario/ciclo/ajustes">{text}</Link>;
  if (!next) return <section className="cyc-card"><strong>{WHY[view.why ?? 'no_data'][0]}</strong><p>{WHY[view.why ?? 'no_data'][1]}</p>{view.why === 'no_data' || view.why === 'stale' ? <button type="button" className="pill-button is-primary" onClick={onPeriod}>Agregar un periodo</button> : view.why === 'off' ? settingsLink('Encender estimaciones') : null}</section>;
  const windows = fertileOf(cycle);
  const fertile = windows.find(({ to }) => to >= today);
  const row = (kind: string, day: string, title: string, detail: string) => <button type="button" className="cyc-row" onClick={() => onDay(day)}><i className={`is-${kind}`}><b>{Number(day.slice(8))}</b></i><span><strong>{title}</strong><small>{detail}</small></span><IonIcon icon={chevronForward} /></button>;
  return <section className="cyc-list"><h3>Lo que sigue</h3>
    {row('likely', next.expected, translate('Próximo periodo'), view.late > 0 ? t`Se estimaba ${rangeText(next)}` : t`Alrededor del ${shortDay(next.expected)}. Podría llegar ${rangeText(next)}`)}
    {fertile && row('fertile', fertile.from > today ? fertile.from : today, translate('Días fértiles'), t`${rangeText(fertile)}. Puede moverse ${fertile.margin} días`)}
    {fertile && row('ovulation', fertile.ovulation, translate('Ovulación'), t`Alrededor del ${shortDay(fertile.ovulation)}`)}
    <div className="cyc-card"><strong>Cómo lo calculamos</strong><p>{basisText(view)}</p>{view.skipped ? <button type="button" className="pill-button" onClick={onPeriod}>Anotar el periodo que falta</button> : view.assumed && settingsLink('Decir cuánto dura mi ciclo')}</div>
    {view.forecasts.length > 1 && <details className="cyc-plan"><summary>{t`Tus próximos ${Math.min(6, view.forecasts.length)} ciclos`}</summary><ol>{view.forecasts.slice(0, 6).map((item, index) => <li key={item.expected}><button type="button" onClick={() => onDay(item.expected)}><strong>{shortDay(item.expected)}</strong><small>{t`Podría llegar ${rangeText(item)}`}</small>{windows[index] && <em>{t`Fértiles: ${rangeText(windows[index])}`}</em>}</button></li>)}</ol></details>}</section>;
}

function DayRow({ cycle, day, onOpen }: { cycle: CycleAccess; day: string; onOpen(): void }) {
  const { records, view, settings, today } = cycle;
  const guess = periodOn(view, records, day);
  const summary = daySummary(records.days.get(day), settings);
  const events = records.events.filter((event) => event.day === day).map(eventTitle);
  const inside = guess ? null : fertileOn(fertileOf(cycle), day);
  return <button type="button" className="cyc-row" onClick={onOpen}><i className={guess ?? inside ? `is-${guess ?? inside}` : ''}><b>{Number(day.slice(8))}</b></i><span><strong>{longDay(day)}</strong><small>{[...events, ...summary].join(' · ') || (guess && guess !== 'sure' ? translate(GUESS[guess]) : inside ? translate(FERTILE[inside]) : translate(day > today ? 'Sin citas' : 'Sin registros'))}</small></span></button>;
}

/** El día elegido: qué se anotó, qué se estima y qué se puede hacer. */
function DayPanel({ cycle, day, onLog, onEvent, onPeriod }: { cycle: CycleAccess; day: string; onLog(day: string): void; onEvent(event?: CycleEvent, day?: string): void; onPeriod(start?: string): void }) {
  const { records, view, settings, today } = cycle;
  const pregnancy = activePregnancy(records);
  const guess = periodOn(view, records, day);
  const phase = phaseOn(view, day);
  const inside = guess ? null : fertileOn(fertileOf(cycle), day);
  const start = view.cycles.filter((item) => item.start <= day).at(-1);
  const inCycle = start && !pregnancy && settings!.mode !== 'no_period' && day <= today && (start.length === null ? view.day !== null : true) && start.excluded !== 'pregnancy' ? daysBetween(start.start, day) + 1 : null;
  const period = view.periods.find((item) => day >= item.start && day <= item.end);
  const summary = daySummary(records.days.get(day), settings);
  const week = pregnancy && day >= pregnancy.confirmed ? gestation(pregnancy, day) : null;
  const facts = [inCycle ? t`Día ${inCycle} del ciclo` : '', week ? t`Semana ${week.week} de embarazo` : '', guess && guess !== 'sure' ? translate(GUESS[guess]) : inside ? translate(FERTILE[inside]) : phase && phase !== 'period' && phase !== 'due' ? translate(PHASES[phase]) : ''].filter(Boolean);
  return <section className="cyc-panel" aria-live="polite"><h3>{day === today ? t`Hoy, ${longDay(day).toLowerCase()}` : longDay(day)}</h3>
    {facts.length > 0 && <p className="is-muted">{facts.join(' · ')}</p>}
    {summary.length > 0 && <p>{summary.join(' · ')}</p>}
    {records.days.get(day)?.note && <blockquote>{records.days.get(day)!.note}</blockquote>}
    {!summary.length && day <= today && <p className="is-muted">Sin registros este día.</p>}
    {records.events.filter((event) => event.day === day).map((event) => <button type="button" className="cyc-row" key={event.id} onClick={() => onEvent(event)}><i><IonIcon icon={calendarClearOutline} /></i><span><strong>{eventTitle(event)}</strong><small>{[event.time ?? '', event.note ?? ''].filter(Boolean).join(' · ')}</small></span><IonIcon icon={chevronForward} /></button>)}
    <div className="day-actions">{day <= today && <button type="button" className="pill-button is-primary" onClick={() => onLog(day)}><IonIcon icon={summary.length ? createOutline : addOutline} />{summary.length ? 'Editar' : 'Registrar'}</button>}{period && <button type="button" className="pill-button" onClick={() => onPeriod(period.start)}>Corregir periodo</button>}<button type="button" className="pill-button" onClick={() => onEvent(undefined, day)}><IonIcon icon={addOutline} />Cita</button></div></section>;
}
