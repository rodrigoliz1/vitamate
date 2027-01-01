import { errorText } from '../services/errorText';
import { useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { analyticsOutline, documentTextOutline } from 'ionicons/icons';
import { beforePeriod, categoryOf, daysBetween, isSymptom, isTrainingSession, localDateKey, markName, scaleLine, SCALES, shiftDay, t, topMarks, translate, visitSummary, type Cycle, type Scale } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { shareFile } from '../services/share';
import { workoutHaptics } from '../services/workoutActivity';
import { Segments } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { daysText, longDay, shortDay } from './format';

type Span = '3' | '6' | '12';
type Series = Scale | 'sleep';
const EXCLUDED = { person: 'No cuenta en tus promedios', pregnancy: 'Embarazo: no cuenta en tus promedios', gap: 'Quizá faltó anotar un periodo: no cuenta en tus promedios' } as const;

export function Analysis({ cycle, snapshot, onPeriod, onError }: { cycle: CycleAccess; snapshot: VitamateSnapshot; onPeriod(start?: string): void; onError(text: string): void }) {
  const { records, view, today, settings } = cycle;
  const [span, setSpan] = useState<Span>('6');
  const [open, setOpen] = useState<string | null>(null);
  const from = shiftDay(today, -Math.round(Number(span) * 30.4));
  const cycles = view.cycles.filter(({ start }) => start >= shiftDay(from, -45)).reverse();
  const symptoms = useMemo(() => topMarks(records, from, today, (mark) => isSymptom(mark, settings)).slice(0, 8), [records, from, today, settings]);
  const moods = useMemo(() => topMarks(records, from, today, (mark) => categoryOf(mark) === 'mood').slice(0, 6), [records, from, today]);
  const repeats = useMemo(() => beforePeriod(records, view), [records, view]);
  const { stats } = view;
  const share = () => void shareFile('vitacycle-resumen.txt', visitSummary(records, today, Number(span))).catch((reason: unknown) => onError(errorText(reason, 'No se pudo. Inténtalo de nuevo.')));
  if (!records.days.size) return <section className="empty-state"><IonIcon icon={analyticsOutline} /><h2>Aquí verás tus patrones</h2><p>Con unos días de registro aparecen tus síntomas y tu ánimo. Con dos periodos, la duración de tus ciclos.</p><button type="button" className="pill-button is-primary" onClick={() => onPeriod()}>Agregar un periodo</button></section>;
  return <>
    <Segments value={span} label="Periodo a revisar" options={[{ value: '3', label: '3 meses' }, { value: '6', label: '6 meses' }, { value: '12', label: '1 año' }]} onChange={(next) => { workoutHaptics.tap(); setSpan(next); }} />
    {view.cycles.length > 0 && <section className="cyc-chart"><h3>Tus ciclos</h3>
      <p className="is-muted">{stats.average === null ? 'Hace falta otro periodo para medir el primero.' : stats.variation === null ? t`Tu primer ciclo medido duró ${daysText(stats.shortest!)}.` : t`${stats.average} días en promedio. Entre el más corto y el más largo hay ${daysText(stats.variation)}.`}</p>
      <ul className="cyc-bars">{cycles.map((item) => <CycleBar key={item.start} item={item} today={today} max={Math.max(35, ...cycles.map(({ start, length }) => Math.min(90, length ?? daysBetween(start, today) + 1)))} open={open === item.start} onToggle={() => { workoutHaptics.tap(); setOpen(open === item.start ? null : item.start); }} cycle={cycle} snapshot={snapshot} onPeriod={onPeriod} />)}</ul>
      <ul className="calendar-legend cyc-legend"><li><i className="is-sure" />Sangrado</li><li><i className="is-rest" />Resto del ciclo</li></ul>
      {stats.variation !== null && stats.variation > 9 && <p className="social-note">Que varíen más de una semana es común al empezar a menstruar, cerca de la menopausia o tras un cambio de método. Si es nuevo para ti, coméntalo en tu consulta.</p>}
      <button type="button" className="text-button" onClick={() => onPeriod()}>Agregar un periodo anterior</button></section>}
    <Counts title="Síntomas" empty="Cuando anotes dolor o síntomas, aquí verás cuáles se repiten." rows={symptoms.map(({ mark, days, level }) => ({ id: mark, name: markName(mark, settings), days, detail: t`Intensidad ${level} de 3` }))} />
    <Counts title="Ánimo" empty="Anota cómo te sientes para ver qué predomina." rows={moods.map(({ mark, days }) => ({ id: mark, name: markName(mark, settings), days }))} />
    <Trend cycle={cycle} snapshot={snapshot} from={from} />
    {(repeats.length > 0 || (settings && ['cycle', 'conceive', 'perimenopause'].includes(settings.mode))) && <section className="cyc-chart"><h3>Antes de tu periodo</h3>{repeats.length ? <><ul className="cyc-repeat">{repeats.map(({ mark, cycles: count, of }) => <li key={mark}><strong>{translate(markName(mark, settings))}</strong><span>{t`en ${count} de ${of} ciclos`}</span></li>)}</ul><p className="social-note">Aparecieron en los cinco días previos. Coincidir no quiere decir que el ciclo los cause.</p></> : <p className="is-muted">Con tres ciclos anotados sabremos si algo se repite en los días previos.</p>}</section>}
    <section className="cyc-card"><strong>Para tu consulta</strong><p>Un resumen con fechas, promedios y síntomas. No incluye notas, vida sexual ni pruebas.</p><button type="button" className="pill-button" onClick={share}><IonIcon icon={documentTextOutline} />Descargar resumen</button></section>
  </>;
}

function CycleBar({ item, today, max, open, onToggle, cycle, snapshot, onPeriod }: { item: Cycle; today: string; max: number; open: boolean; onToggle(): void; cycle: CycleAccess; snapshot: VitamateSnapshot; onPeriod(start?: string): void }) {
  const { records, settings } = cycle;
  const length = item.length ?? daysBetween(item.start, today) + 1;
  const last = shiftDay(item.start, length - 1);
  const width = (days: number) => `${Math.min(100, days / max * 100)}%`;
  const bleeding = Math.min(item.period.days, length);
  const inside = (iso: string) => { const key = localDateKey(new Date(iso)); return key >= item.start && key <= last; };
  const nights = snapshot.sleepEntries.filter(({ endedAt }) => inside(endedAt));
  const symptomDays = [...records.days.values()].filter(({ day, marks }) => day >= item.start && day <= last && Object.keys(marks).some((mark) => isSymptom(mark, settings))).length;
  return <li className={item.excluded ? 'is-out' : ''}><button type="button" aria-expanded={open} onClick={onToggle} aria-label={t`Ciclo del ${longDay(item.start)}: ${daysText(length)}, ${daysText(bleeding)} de sangrado`}><span>{shortDay(item.start)}</span><i aria-hidden="true"><b className="is-sure" style={{ width: width(bleeding) }} /><b className={`is-rest${item.length === null ? ' is-open' : ''}`} style={{ width: width(length - bleeding) }} /></i><em>{length}</em></button>
    {open && <div><p>{[item.length === null ? translate('En curso') : '', t`Sangrado: ${daysText(item.period.days)}`, t`Con síntomas: ${daysText(symptomDays)}`, t`Entrenamientos: ${snapshot.workoutSessions.filter((session) => isTrainingSession(session) && inside(session.completedAt)).length}`, nights.length ? t`Sueño: ${(nights.reduce((sum, night) => sum + night.durationMinutes, 0) / nights.length / 60).toFixed(1)} h por noche` : ''].filter(Boolean).join(' · ')}</p>
      {item.excluded && <p className="is-muted">{EXCLUDED[item.excluded]}</p>}
      <div className="cyc-links"><button type="button" className="text-button" onClick={() => onPeriod(item.start)}>Corregir periodo</button>{item.length !== null && (item.excluded === null || item.excluded === 'person') && <button type="button" className="text-button" onClick={() => cycle.save('fix', item.start, { excluded: item.excluded === null })}>{item.excluded ? 'Volver a contarlo' : 'No contar este ciclo'}</button>}</div></div>}</li>;
}

function Counts({ title, empty, rows }: { title: string; empty: string; rows: Array<{ id: string; name: string; days: number; detail?: string }> }) {
  const most = Math.max(1, ...rows.map(({ days }) => days));
  return <section className="cyc-chart"><h3>{title}</h3>{rows.length ? <ul className="cyc-counts">{rows.map(({ id, name, days, detail }) => <li key={id}><span><strong>{name}</strong>{detail && <small>{detail}</small>}</span><i aria-hidden="true"><b style={{ width: `${days / most * 100}%` }} /></i><em>{daysText(days)}</em></li>)}</ul> : <p className="is-muted">{empty}</p>}</section>;
}

/** Una serie a la vez, con los días de periodo marcados detrás. Tocar un punto dice su valor. */
function Trend({ cycle, snapshot, from }: { cycle: CycleAccess; snapshot: VitamateSnapshot; from: string }) {
  const { records, view, today } = cycle;
  const [series, setSeries] = useState<Series>('energy');
  const [point, setPoint] = useState<number | null>(null);
  const points = useMemo(() => series === 'sleep'
    ? [...new Map(snapshot.sleepEntries.map((night) => [localDateKey(new Date(night.endedAt)), Math.round(night.durationMinutes / 6) / 10] as const)).entries()].filter(([day]) => day >= from && day <= today).map(([day, value]) => ({ day, value })).sort((a, b) => a.day.localeCompare(b.day))
    : scaleLine(records, series, from, today), [series, snapshot.sleepEntries, records, from, today]);
  const sleep = series === 'sleep';
  const width = 320, height = 132, left = 22, bottom = 18;
  const first = points[0]?.day ?? from;
  const total = Math.max(1, daysBetween(first, today));
  const [low, high] = sleep ? [0, Math.max(10, ...points.map(({ value }) => value))] : [1, 5];
  const x = (day: string) => left + daysBetween(first, day) / total * (width - left - 8);
  const y = (value: number) => 8 + (1 - (value - low) / (high - low)) * (height - bottom - 8);
  const chosen = point === null ? points.at(-1) : points[point];
  const pick = (clientX: number, box: DOMRect) => { const at = (clientX - box.left) / box.width * width; let best = 0; points.forEach((item, index) => { if (Math.abs(x(item.day) - at) < Math.abs(x(points[best].day) - at)) best = index; }); setPoint(best); };
  const unit = (value: number) => sleep ? `${value} h` : `${value}/5`;
  return <section className="cyc-chart"><h3>Cómo cambia</h3>
    <div className="cyc-chips cyc-scroll" role="radiogroup" aria-label="Qué ver">{([...Object.keys(SCALES), 'sleep'] as Series[]).map((item) => <button type="button" role="radio" className="cyc-chip" key={item} aria-checked={series === item} aria-pressed={series === item} onClick={() => { workoutHaptics.tap(); setSeries(item); setPoint(null); }}>{item === 'sleep' ? 'Horas de sueño' : SCALES[item].name}</button>)}</div>
    {points.length < 3 ? <p className="is-muted">{sleep ? 'Con tres noches registradas en VITAMATE aparece la gráfica.' : 'Con tres días anotados aparece la gráfica.'}</p> : <>
      <p className="cyc-reading"><strong>{unit(chosen!.value)}</strong> {longDay(chosen!.day)}</p>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t`${points.length} registros, del ${shortDay(first)} a hoy. El último: ${unit(points.at(-1)!.value)}.`} onPointerDown={(event) => pick(event.clientX, event.currentTarget.getBoundingClientRect())} onPointerMove={(event) => { if (event.buttons || event.pointerType === 'mouse') pick(event.clientX, event.currentTarget.getBoundingClientRect()); }}>
        {view.periods.filter(({ end }) => end >= first).map(({ start, end }) => { const begin = x(start < first ? first : start); return <rect key={start} className="is-band" x={begin} y={4} width={Math.max(3, x(end) - begin + 3)} height={height - bottom - 4} rx={2} />; })}
        {(sleep ? [0, 5, 10] : [1, 3, 5]).map((tick) => <g key={tick}><line x1={left} x2={width - 8} y1={y(tick)} y2={y(tick)} /><text x={left - 6} y={y(tick) + 3.5} textAnchor="end">{tick}</text></g>)}
        <text x={left} y={height - 3}>{shortDay(first)}</text><text x={width - 8} y={height - 3} textAnchor="end">{translate('Hoy')}</text>
        <polyline points={points.map(({ day, value }) => `${x(day)},${y(value)}`).join(' ')} />
        <circle cx={x(chosen!.day)} cy={y(chosen!.value)} r={5} />
      </svg>
      <ul className="calendar-legend cyc-legend"><li><i className="is-band" />Días de periodo</li></ul>
      <details className="cyc-table"><summary>Ver como lista</summary><ul>{[...points].reverse().slice(0, 60).map(({ day, value }) => <li key={day}><span>{longDay(day)}</span><b>{unit(value)}</b></li>)}</ul></details></>}
  </section>;
}
