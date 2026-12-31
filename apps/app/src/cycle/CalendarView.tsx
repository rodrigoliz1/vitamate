import { useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, calendarClearOutline, chevronBack, chevronForward, createOutline } from 'ionicons/icons';
import { activePregnancy, dayHasLog, daysBetween, fertileWindow, FERTILITY_REVIEWED, gestation, monthGrid, periodOn, phaseOn, shiftDay, t, translate, type CycleEvent, type PeriodGuess } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { Segments } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { daySummary, eventTitle, longDay, monthName, weekdayOf } from './format';

const GUESS: Record<NonNullable<PeriodGuess>, string> = { sure: 'Periodo anotado', likely: 'Periodo estimado', maybe: 'Podría ser periodo' };
const PHASES = { period: 'Periodo', after: 'Después del periodo', before: 'Días antes del periodo estimado', due: 'Dentro del rango estimado' } as const;
const addMonths = (month: string, count: number) => { const [year, number] = month.split('-').map(Number); const total = year * 12 + number - 1 + count; return `${Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, '0')}`; };

export function CalendarView({ cycle, onLog, onEvent, onPeriod }: { cycle: CycleAccess; onLog(day: string): void; onEvent(event?: CycleEvent, day?: string): void; onPeriod(start?: string): void }) {
  const { records, view, today, settings } = cycle;
  const [span, setSpan] = useState<'month' | 'week'>('month');
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const events = useMemo(() => new Map(records.events.map((event) => [event.day, true])), [records.events]);
  const fertile = fertileWindow(view, records);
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
    const inside = fertile && key >= fertile.from && key <= fertile.to;
    const label = [longDay(key), guess ? translate(GUESS[guess]) : '', spotting ? translate(entry!.flow === 'spotting' ? 'Manchado' : 'Sangrado') : '', dayHasLog(entry) ? translate('Con registros') : '', events.has(key) ? translate('Con cita') : ''].filter(Boolean).join(', ');
    return <button type="button" key={key} className={`${guess ? `is-${guess}` : ''}${key === today ? ' is-today' : ''}${key === day ? ' is-chosen' : ''}${inside ? ' is-fertile' : ''}`} aria-label={label} aria-pressed={key === day} onClick={() => go(key)}><time dateTime={key}>{Number(key.slice(8))}</time><span aria-hidden="true">{spotting && <i className="cyc-dot is-spotting" />}{dayHasLog(entry) && <i className="cyc-dot is-log" />}{events.has(key) && <i className="cyc-dot is-event" />}</span></button>;
  };
  return <>
    <Segments value={span} label="Vista" options={[{ value: 'month', label: 'Mes' }, { value: 'week', label: 'Semana' }]} onChange={(next) => { workoutHaptics.tap(); setSpan(next); setMonth(day.slice(0, 7)); }} />
    <section className="calendar-card cyc-calendar">
      <header><button type="button" aria-label={span === 'month' ? 'Mes anterior' : 'Semana anterior'} onClick={() => move(-1)}><IonIcon icon={chevronBack} /></button><h2 aria-live="polite">{monthName(span === 'month' ? month : day.slice(0, 7))}</h2><button type="button" aria-label={span === 'month' ? 'Mes siguiente' : 'Semana siguiente'} onClick={() => move(1)}><IonIcon icon={chevronForward} /></button></header>
      <div className="cyc-grid">{week.map((key) => <b key={key} aria-hidden="true">{weekdayOf(key, 'narrow')}</b>)}{(span === 'month' ? monthGrid(year, number - 1) : week).map((key, index) => key ? cell(key) : <span key={`gap-${index}`} />)}</div>
      <ul className="calendar-legend cyc-legend"><li><i className="is-sure" />Anotado</li><li><i className="is-likely" />Estimado</li><li><i className="is-maybe" />Rango posible</li><li><i className="cyc-dot is-spotting" />Otro sangrado</li><li><i className="cyc-dot is-log" />Registro</li><li><i className="cyc-dot is-event" />Cita</li></ul>
      {(day !== today || month !== today.slice(0, 7)) && <button type="button" className="text-button" onClick={() => go(today)}>Volver a hoy</button>}
    </section>
    {span === 'week' ? <section className="cyc-list">{week.map((key) => <DayRow key={key} cycle={cycle} day={key} onOpen={() => key > today ? go(key) : onLog(key)} />)}</section>
      : <DayPanel cycle={cycle} day={day} onLog={onLog} onEvent={onEvent} onPeriod={onPeriod} />}
    <p className="social-note">{view.why === 'pregnancy' || settings!.mode === 'no_period' ? 'En esta modalidad el calendario sólo muestra lo que anotas.' : 'Lo estimado sale de tus propios registros y puede fallar. No lo uses para evitar ni para confirmar un embarazo.'}{!FERTILITY_REVIEWED && settings!.mode === 'conceive' ? ' La ventana fértil por calendario sigue apagada hasta que la revise personal médico.' : ''}</p>
  </>;
}

function DayRow({ cycle, day, onOpen }: { cycle: CycleAccess; day: string; onOpen(): void }) {
  const { records, view, settings, today } = cycle;
  const guess = periodOn(view, records, day);
  const summary = daySummary(records.days.get(day), settings);
  const events = records.events.filter((event) => event.day === day).map(eventTitle);
  return <button type="button" className="cyc-row" onClick={onOpen}><i className={guess ? `is-${guess}` : ''}><b>{Number(day.slice(8))}</b></i><span><strong>{longDay(day)}</strong><small>{[...events, ...summary].join(' · ') || (guess && guess !== 'sure' ? translate(GUESS[guess]) : translate(day > today ? 'Sin citas' : 'Sin registros'))}</small></span></button>;
}

/** El día elegido: qué se anotó, qué se estima y qué se puede hacer. */
function DayPanel({ cycle, day, onLog, onEvent, onPeriod }: { cycle: CycleAccess; day: string; onLog(day: string): void; onEvent(event?: CycleEvent, day?: string): void; onPeriod(start?: string): void }) {
  const { records, view, settings, today } = cycle;
  const pregnancy = activePregnancy(records);
  const guess = periodOn(view, records, day);
  const phase = phaseOn(view, day);
  const start = view.cycles.filter((item) => item.start <= day).at(-1);
  const inCycle = start && !pregnancy && settings!.mode !== 'no_period' && day <= today && (start.length === null ? view.day !== null : true) && start.excluded !== 'pregnancy' ? daysBetween(start.start, day) + 1 : null;
  const period = view.periods.find((item) => day >= item.start && day <= item.end);
  const summary = daySummary(records.days.get(day), settings);
  const week = pregnancy && day >= pregnancy.confirmed ? gestation(pregnancy, day) : null;
  const facts = [inCycle ? t`Día ${inCycle} del ciclo` : '', week ? t`Semana ${week.week} de embarazo` : '', guess && guess !== 'sure' ? translate(GUESS[guess]) : phase && phase !== 'period' && phase !== 'due' ? translate(PHASES[phase]) : ''].filter(Boolean);
  return <section className="cyc-panel" aria-live="polite"><h3>{day === today ? t`Hoy, ${longDay(day).toLowerCase()}` : longDay(day)}</h3>
    {facts.length > 0 && <p className="is-muted">{facts.join(' · ')}</p>}
    {summary.length > 0 && <p>{summary.join(' · ')}</p>}
    {records.days.get(day)?.note && <blockquote>{records.days.get(day)!.note}</blockquote>}
    {!summary.length && day <= today && <p className="is-muted">Sin registros este día.</p>}
    {records.events.filter((event) => event.day === day).map((event) => <button type="button" className="cyc-row" key={event.id} onClick={() => onEvent(event)}><i><IonIcon icon={calendarClearOutline} /></i><span><strong>{eventTitle(event)}</strong><small>{[event.time ?? '', event.note ?? ''].filter(Boolean).join(' · ')}</small></span><IonIcon icon={chevronForward} /></button>)}
    <div className="day-actions">{day <= today && <button type="button" className="pill-button is-primary" onClick={() => onLog(day)}><IonIcon icon={summary.length ? createOutline : addOutline} />{summary.length ? 'Editar' : 'Registrar'}</button>}{period && <button type="button" className="pill-button" onClick={() => onPeriod(period.start)}>Corregir periodo</button>}<button type="button" className="pill-button" onClick={() => onEvent(undefined, day)}><IonIcon icon={addOutline} />Cita</button></div></section>;
}
