import { IonIcon } from '@ionic/react';
import { Link } from 'react-router-dom';
import { addOutline, alertCircleOutline, calendarClearOutline, chevronForward, footstepsOutline, medkitOutline, notificationsOutline, sparklesOutline, waterOutline } from 'ionicons/icons';
import { activePregnancy, CYCLE_MODES, daysBetween, dayHasLog, developmentOf, EVENT_KINDS, fertileWindows, gestation, lastBirth, localDateKey, periodOn, phaseOn, shiftDay, t, translate, TRIMESTER_NOTES, URGENT_SIGNS, type CycleEvent, type NoForecast } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import type { CycleAccess } from '../state/useCycle';
import { basisText, CONFIDENCE, daysText, daySummary, eventTitle, longDay, rangeText, shortDay } from './format';
import { Ribbon } from './Ribbon';

export interface TodayActions { onLog(day: string): void; onPeriod(start?: string): void; onEvent(event?: CycleEvent): void; onKicks(): void; onMode(): void; onPregnancy(): void; onEnd(): void; onSettings(): void; onPlan?(): void }
export const WHY: Record<NoForecast, [string, string]> = {
  off: ['Estimaciones apagadas', 'Las puedes encender en los ajustes de VITACYCLE.'],
  no_data: ['Anota tu primer periodo', 'Con eso empezamos a contar los días de tu ciclo.'],
  pregnancy: ['Estimaciones en pausa', 'Durante el embarazo no se estiman periodos.'],
  postpartum: ['Tu periodo puede tardar', 'Depende del cuerpo y de la lactancia. Volveremos a estimar cuando anotes el primero. Puedes ovular antes de que llegue.'],
  no_period: ['Sin estimaciones de periodo', 'En esta modalidad sigues tus síntomas y tu bienestar.'],
  hormones: ['No estimamos con este método', 'El implante, la inyección y el DIU hormonal suelen cambiar o suspender el sangrado.'],
  irregular: ['Tus ciclos varían mucho', 'Una fecha sería inventada. Seguimos registrando y te mostramos tus patrones.'],
  stale: ['Pasó mucho tiempo desde el último', 'Si faltó anotar un periodo, agrégalo. Si llevas más de 90 días sin él y no sabes por qué, consúltalo.'],
};

export function Today({ cycle, actions }: { cycle: CycleAccess; actions: TodayActions }) {
  const { settings, records, view, today } = cycle;
  const mode = settings!.mode;
  const pregnancy = activePregnancy(records);
  const birth = lastBirth(records);
  const entry = records.days.get(today);
  const summary = daySummary(entry, settings);
  const events = records.events.filter((event) => event.day >= today).slice(0, 3);
  const logged = Array.from({ length: 7 }, (_, index) => shiftDay(today, -index)).filter((day) => dayHasLog(records.days.get(day))).length;
  return <>
    {pregnancy ? <PregnancyHero cycle={cycle} /> : mode === 'postpartum' ? <section className="cyc-hero"><small>Posparto</small><h2>{birth ? postpartumAge(daysBetween(birth.endedAt!, today)) : 'Un día a la vez'}</h2><p>{view.why ? translate(WHY[view.why][1]) : view.day ? t`Día ${view.day} de tu ciclo.` : ''}</p></section>
      : mode === 'no_period' ? <section className="cyc-hero"><small>Tu bienestar</small><h2>{logged ? t`Anotaste ${logged} de los últimos 7 días` : 'Empieza por hoy'}</h2><p>Aquí no hay estimaciones: sólo lo que tú registras y sus patrones.</p></section>
      : <CycleHero cycle={cycle} onDay={actions.onLog} onPeriod={() => actions.onPeriod()} />}

    <section className="cyc-now"><header><h3>Hoy</h3>{summary.length > 0 && <button type="button" className="text-button" onClick={() => actions.onLog(today)}>Editar</button>}</header>
      {summary.length > 0 ? <p>{summary.join(' · ')}</p> : <p className="is-muted">Todavía no anotas nada.</p>}
      <div className="cyc-quick">{(['cycle', 'conceive', 'perimenopause'].includes(mode) || (mode === 'postpartum' && (!birth || daysBetween(birth.endedAt!, today) > 42))) && <Bleeding cycle={cycle} />}<button type="button" className="pill-button is-primary" onClick={() => actions.onLog(today)}><IonIcon icon={addOutline} />{summary.length ? 'Agregar más' : 'Registrar mi día'}</button></div></section>

    {pregnancy && <PregnancyCards cycle={cycle} actions={actions} />}
    {(pregnancy || mode === 'postpartum') && actions.onPlan && <section className="cyc-card is-plan"><strong>¿Ajustamos tu comida y ejercicio?</strong><p>VITAMATE deja de proponerte bajar de peso y te sugiere revisar cambios con tu médico. Se guarda en tu perfil, y VITACOACH lo verá.</p><button type="button" className="pill-button" onClick={actions.onPlan}>Ajustar mi plan</button></section>}

    {!pregnancy && mode !== 'no_period' && (mode !== 'postpartum' || view.day) && view.periods.length > 0 && <Facts cycle={cycle} onPeriod={actions.onPeriod} />}

    <section className="cyc-list"><h3>Citas y estudios</h3>
      {events.map((event) => <button type="button" className="cyc-row" key={event.id} onClick={() => actions.onEvent(event)}><i><IonIcon icon={calendarClearOutline} /></i><span><strong>{eventTitle(event)}</strong><small>{[event.title ? EVENT_KINDS[event.kind] : '', longDay(event.day), event.time ?? ''].filter(Boolean).map((part) => translate(part)).join(' · ')}</small></span><IonIcon icon={chevronForward} /></button>)}
      <button type="button" className="cyc-row is-add" onClick={() => actions.onEvent()}><i><IonIcon icon={addOutline} /></i><span><strong>Agregar cita o estudio</strong></span></button></section>

    <div className="settings-group">
      <button type="button" className="settings-row settings-row--link" onClick={actions.onMode}><span className="settings-label">Qué estás siguiendo<small>{CYCLE_MODES[mode].name}</small></span><IonIcon icon={chevronForward} /></button>
      <button type="button" className="settings-row settings-row--link" onClick={actions.onSettings}><span className="settings-label">Recordatorios y privacidad<small>{remindersText(settings!.reminders.filter(({ on }) => on).length)}</small></span><IonIcon icon={notificationsOutline} /></button>
      <Link className="settings-row settings-row--link" to="/coach"><span className="settings-label">Preguntar a VITACOACH<small>{Object.keys(settings!.coach).length ? 'Ve sólo lo que autorizaste' : 'Hoy no ve nada de VITACYCLE'}</small></span><IonIcon icon={sparklesOutline} /></Link></div>

    <details className="cyc-urgent"><summary><IonIcon icon={medkitOutline} />Cuándo buscar atención</summary><ul>{URGENT_SIGNS[pregnancy ? 'pregnancy' : mode === 'postpartum' ? 'postpartum' : 'cycle'].map((sign) => <li key={sign}>{sign}</li>)}</ul><p>{pregnancy || mode === 'postpartum' ? 'Con cualquiera de estas señales no esperes: llama a tu médico o ve a urgencias. En México, marca 911.' : 'Coméntalo con un profesional de salud. Si el sangrado es muy abundante o te sientes mal, ve a urgencias.'}</p></details>
  </>;
}
const remindersText = (count: number) => count === 0 ? 'Sin recordatorios' : count === 1 ? '1 recordatorio activo' : t`${count} recordatorios activos`;
const postpartumAge = (days: number) => days === 0 ? translate('Primer día de posparto') : days < 14 ? t`${daysText(days)} de posparto` : days < 90 ? t`${Math.floor(days / 7)} semanas de posparto` : t`${Math.floor(days / 30.44)} meses de posparto`;

/** Inicio y fin del periodo a un toque. */
function Bleeding({ cycle }: { cycle: CycleAccess }) {
  const { records, view, today } = cycle;
  const last = view.periods.at(-1);
  const entry = records.days.get(today);
  const base = entry ?? { day: today, marks: {}, scales: {} };
  if (last?.open) return entry?.flow && entry.flow !== 'spotting'
    ? <button type="button" className="pill-button is-flow" onClick={() => { workoutHaptics.done(); cycle.saveDays([{ ...base, end: true }]); }}><IonIcon icon={waterOutline} />Terminó hoy</button>
    : <button type="button" className="pill-button is-flow" onClick={() => { workoutHaptics.tap(); cycle.saveDays([{ ...base, flow: 'yes' }]); }}><IonIcon icon={waterOutline} />Sigue mi periodo</button>;
  if (entry?.end || (last && daysBetween(last.start, today) < 10)) return null;
  return <button type="button" className="pill-button is-flow" onClick={() => { workoutHaptics.done(); cycle.saveDays([{ ...base, flow: base.flow && base.flow !== 'spotting' ? base.flow : 'yes', start: true }]); }}><IonIcon icon={waterOutline} />Empezó mi periodo</button>;
}

function CycleHero({ cycle, onDay, onPeriod }: { cycle: CycleAccess; onDay(day: string): void; onPeriod(): void }) {
  const { view, records, today, settings } = cycle;
  const next = view.forecasts[0];
  const last = view.periods.at(-1);
  const fertile = cycle.adult ? fertileWindows(view, records) : [];
  if (!last) return <section className="cyc-hero"><small>Tu ciclo</small><h2>{WHY.no_data[0]}</h2><p>{WHY.no_data[1]}</p><button type="button" className="pill-button" onClick={onPeriod}><IonIcon icon={addOutline} />Agregar un periodo</button></section>;
  const phase = phaseOn(view, today);
  const left = next ? daysBetween(today, next.expected) : 0;
  const bleeding = periodOn(view, records, today) === 'sure';
  const title = bleeding ? t`Día ${daysBetween(last.start, today) + 1} de tu periodo` : view.late > 0 ? t`${daysText(view.late)} después de lo estimado` : phase === 'due' ? 'Podría llegar estos días' : next ? left === 1 ? 'Falta alrededor de 1 día' : t`Faltan alrededor de ${left} días` : view.day ? t`Día ${view.day} de tu ciclo` : WHY[view.why ?? 'no_data'][0];
  const detail = view.late > 0 ? 'Que se mueva es común: el estrés, un viaje, el ejercicio o una enfermedad influyen. Si hay posibilidad de embarazo, una prueba te lo dice mejor que un calendario.'
    : next ? view.scheduled ? t`Tu sangrado por descanso se estima ${rangeText(next)}. Manda el calendario de tu método.` : t`Tu periodo se estima ${rangeText(next)}. Es un cálculo, no una fecha segura.`
    : view.why ? translate(WHY[view.why][1]) : '';
  return <section className="cyc-hero"><small>{view.day && !bleeding && title !== t`Día ${view.day} de tu ciclo` ? t`Día ${view.day} de tu ciclo` : 'Tu ciclo'}</small><h2>{title}</h2><p>{detail}</p>
    <Ribbon view={view} records={records} fertile={fertile} onDay={onDay} />
    {fertile[0] && today <= fertile[0].to && <p>{t`Días fértiles estimados: ${rangeText(fertile[0])}.`}</p>}
    {next && <p className="cyc-hero-note">{basisText(view)}</p>}
    {next && <span className={`cyc-trust is-${next.confidence}`}><i aria-hidden="true"><b /><b /><b /></i>{CONFIDENCE[next.confidence]}</span>}
    {settings!.mode === 'conceive' && <p className="cyc-hero-note">Una prueba de ovulación o la temperatura orientan más que contar días. Anótalas y llévalas a tu consulta. Si llevas 12 meses intentándolo, o 6 si tienes 35 años o más, vale la pena consultar.</p>}
    {settings!.mode === 'perimenopause' && <p className="cyc-hero-note">{view.quiet !== null && view.quiet >= 365 ? 'Llevas más de un año sin sangrado registrado. Si vuelve a aparecer, coméntalo con tu médico.' : 'En esta etapa los ciclos cambian: toma la estimación con más margen.'}</p>}
  </section>;
}

function Facts({ cycle, onPeriod }: { cycle: CycleAccess; onPeriod(start?: string): void }) {
  const { stats, periods } = cycle.view;
  const last = periods.at(-1)!;
  const usual = stats.variation === null ? 'Faltan ciclos por comparar' : stats.variation <= 9 ? 'Ciclos parecidos entre sí' : 'Ciclos que varían';
  return <dl className="cyc-facts"><div><dt>Último periodo</dt><dd><button type="button" onClick={() => onPeriod(last.start)}>{shortDay(last.start)}</button><small>{last.open ? 'En curso' : daysText(last.days)}</small></dd></div>
    <div><dt>Tu ciclo</dt><dd>{stats.average === null ? '—' : daysText(Math.round(stats.average))}<small>{stats.variation ? t`De ${stats.shortest!} a ${stats.longest!} días` : usual}</small></dd></div>
    <div><dt>Sangrado</dt><dd>{stats.periodAverage === null ? '—' : daysText(Math.round(stats.periodAverage))}<small>En promedio</small></dd></div></dl>;
}

function PregnancyHero({ cycle }: { cycle: CycleAccess }) {
  const pregnancy = activePregnancy(cycle.records)!;
  const { week, day, trimester, left, ratio, past } = gestation(pregnancy, cycle.today);
  return <section className="cyc-hero is-pregnancy"><small>{TRIMESTER_NOTES[trimester].title}</small><h2>{day ? t`${week} semanas y ${daysText(day)}` : t`${week} semanas`}</h2>
    <div className="cyc-weeks" role="img" aria-label={t`Semana ${week} de 40`}>{Array.from({ length: 40 }, (_, index) => <i key={index} className={`${index < Math.floor(ratio * 40) ? 'is-done' : index === Math.floor(ratio * 40) ? 'is-now' : ''}${index === 13 || index === 27 ? ' is-edge' : ''}`} />)}</div>
    <p>{left > 0 ? t`Faltan ${daysText(left)} para tu fecha probable, ${shortDay(pregnancy.due)}. Pocos bebés nacen justo ese día.` : left === 0 ? 'Hoy es tu fecha probable. Pocos bebés nacen justo ese día.' : t`Pasaron ${daysText(-left)} de tu fecha probable. Mantén el contacto con tu médico.`}</p>
    {past && <p className="cyc-alert"><IonIcon icon={alertCircleOutline} />Ya son más de 42 semanas. Si no te han revisado, llama hoy. Si ya nació, puedes pasar a posparto.</p>}</section>;
}

function PregnancyCards({ cycle, actions }: { cycle: CycleAccess; actions: TodayActions }) {
  const { week, trimester } = gestation(activePregnancy(cycle.records)!, cycle.today);
  const kicks = cycle.records.kicks.slice(0, 3);
  return <>
    <section className="cyc-card"><small>{t`Semana ${week}`}</small><strong>Qué pasa ahora</strong><p>{developmentOf(week)}</p><p className="cyc-origin">Información general de <a href="https://medlineplus.gov/ency/article/002398.htm" target="_blank" rel="noreferrer">MedlinePlus</a>. Cada embarazo es distinto.</p></section>
    <section className="cyc-card"><strong>Para platicar en tu consulta</strong><ul>{TRIMESTER_NOTES[trimester].items.map((item) => <li key={item}>{item}</li>)}</ul></section>
    {week >= 20 && <section className="cyc-list"><h3>Movimientos</h3>{kicks.map((kick) => <div className="cyc-row" key={kick.id}><i><IonIcon icon={footstepsOutline} /></i><span><strong>{t`${kick.count} en ${kick.minutes} min`}</strong><small>{longDay(localDateKey(new Date(kick.at)))}</small></span></div>)}<button type="button" className="cyc-row is-add" onClick={actions.onKicks}><i><IonIcon icon={addOutline} /></i><span><strong>Contar movimientos</strong></span></button></section>}
    <div className="cyc-links"><button type="button" className="text-button" onClick={actions.onPregnancy}>Corregir la fecha</button><button type="button" className="text-button" onClick={actions.onEnd}>Terminar el seguimiento</button></div></>;
}
