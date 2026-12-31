import { useEffect, useState, type FormEvent } from 'react';
import { IonIcon } from '@ionic/react';
import { checkmarkCircle } from 'ionicons/icons';
import { activePregnancy, CYCLE_MODES, CYCLE_REMINDERS, daysBetween, dueError, dueFromLastPeriod, EVENT_KINDS, gestation, isDayKey, periodDays, shiftDay, t, type CycleEvent, type CycleMode, type CycleReminder, type EventKind, type Pregnancy, type ReminderKind } from '@vitamate/domain';
import { newId } from '../care/actions';
import { DayPicker } from '../care/HabitForm';
import { Switch } from '../components/RoutineEditor';
import { notificationPermission } from '../services/reminders';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { daysText, fullDay } from './format';

type Props = { cycle: CycleAccess; onClose(): void };
export const modesFor = (adult: boolean) => (Object.keys(CYCLE_MODES) as CycleMode[]).filter((mode) => adult || mode !== 'conceive');

/** Anota de una vez un periodo que ya pasó, o corrige uno que quedó mal. */
export function PeriodForm({ cycle, start, onClose }: Props & { start?: string }) {
  const period = cycle.view.periods.find((item) => item.start === start);
  const [from, setFrom] = useState(period?.start ?? '');
  const [to, setTo] = useState(period?.end ?? '');
  const [error, setError] = useState('');
  const { records, today } = cycle;
  const clear = () => period ? Array.from({ length: daysBetween(period.start, period.end) + 1 }, (_, index) => records.days.get(shiftDay(period.start, index))).flatMap((day) => { if (!day) return []; const { flow: _flow, start: _start, end: _end, ...rest } = day; return [rest]; }) : [];
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!isDayKey(from) || !isDayKey(to)) return setError('Elige cuándo empezó y cuándo terminó.');
    if (from > to) return setError('El final va después del inicio.');
    if (to > today) return setError('Sólo se anotan días que ya pasaron.');
    if (daysBetween(from, to) > 14) return setError('Son más de 15 días. Anótalos por día, y si pasó así, coméntalo con tu médico.');
    const days = new Map(clear().map((day) => [day.day, day]));
    // Los días que siguen dentro conservan su intensidad.
    for (const day of periodDays(records, from, to)) days.set(day.day, day);
    cycle.saveDays([...days.values()]); workoutHaptics.done(); return onClose();
  };
  return <SheetFrame title={period ? 'Corregir periodo' : 'Agregar periodo'} onClose={onClose}><form onSubmit={save} className="cyc-form">
    <div className="cyc-two"><label className="field"><span>Primer día</span><input type="date" max={today} value={from} onChange={(event) => { setFrom(event.target.value); if (!to) setTo(event.target.value > today ? '' : [shiftDay(event.target.value || today, 4), today].sort()[0]); }} /></label><label className="field"><span>Último día</span><input type="date" max={today} value={to} onChange={(event) => setTo(event.target.value)} /></label></div>
    <p className="social-note">Si no recuerdas exactamente, pon lo más cercano. Después puedes detallar cada día.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide">Guardar</button>
    {period && <button type="button" className="text-button is-danger" onClick={() => { cycle.saveDays(clear()); onClose(); }}>Quitar este periodo</button>}</form></SheetFrame>;
}

export function EventForm({ cycle, event, day, onClose }: Props & { event?: CycleEvent; day?: string }) {
  const [draft, setDraft] = useState<CycleEvent>(event ?? { id: newId(), kind: 'visit', day: day ?? cycle.today, title: '', remind: true });
  const [error, setError] = useState('');
  const change = (changes: Partial<CycleEvent>) => { setError(''); setDraft((now) => ({ ...now, ...changes })); };
  const save = async (submit: FormEvent) => { submit.preventDefault(); if (!isDayKey(draft.day)) return setError('Elige la fecha.'); if (draft.remind && draft.day >= cycle.today) await notificationPermission(true).catch(() => 'denied'); cycle.save('event', draft.id, { ...draft, time: draft.time || undefined }); return onClose(); };
  return <SheetFrame title={event ? 'Editar cita o estudio' : 'Agregar cita o estudio'} onClose={onClose}><form onSubmit={(submit) => void save(submit)} className="cyc-form">
    <div className="cyc-chips" role="radiogroup" aria-label="Tipo">{(Object.keys(EVENT_KINDS) as EventKind[]).map((kind) => <button type="button" role="radio" className="cyc-chip" key={kind} aria-checked={draft.kind === kind} aria-pressed={draft.kind === kind} onClick={() => change({ kind })}>{EVENT_KINDS[kind]}</button>)}</div>
    <label className="field"><span>Nombre</span><input maxLength={80} placeholder="Ginecología" value={draft.title} onChange={(input) => change({ title: input.target.value })} /></label>
    <div className="cyc-two"><label className="field"><span>Fecha</span><input type="date" value={draft.day} onChange={(input) => change({ day: input.target.value })} /></label><label className="field"><span>Hora</span><input type="time" value={draft.time ?? ''} onChange={(input) => change({ time: input.target.value })} /></label></div>
    <label className="field"><span>Notas</span><textarea rows={3} maxLength={1_000} placeholder="Preguntas, indicaciones o resultados" value={draft.note ?? ''} onChange={(input) => change({ note: input.target.value })} /></label>
    <div className="settings-group"><div className="settings-row"><span className="settings-label">Recordármelo<small>Dos horas antes, o a las 9:00 si no tiene hora</small></span><Switch checked={draft.remind} label="Recordármelo" onChange={(remind) => change({ remind })} /></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide">Guardar</button>
    {event && <button type="button" className="text-button is-danger" onClick={() => { cycle.save('event', event.id, null); onClose(); }}>Eliminar</button>}</form></SheetFrame>;
}

/** Confirmación explícita y fecha. También sirve para corregirla después de un ultrasonido. */
export function PregnancyForm({ cycle, pregnancy, onClose }: Props & { pregnancy?: Pregnancy | null }) {
  const lastStart = cycle.view.periods.at(-1)?.start;
  const [basis, setBasis] = useState<Pregnancy['basis']>(pregnancy ? 'care' : 'lmp');
  const [date, setDate] = useState(pregnancy?.due ?? (lastStart && daysBetween(lastStart, cycle.today) <= 300 ? lastStart : ''));
  const [error, setError] = useState('');
  const due = isDayKey(date) ? basis === 'lmp' ? dueFromLastPeriod(date) : date : null;
  const wrong = due && dueError(due, cycle.today);
  const choose = (next: Pregnancy['basis']) => { setBasis(next); setError(''); if ((next === 'lmp') !== (basis === 'lmp')) setDate(next === 'lmp' ? lastStart ?? '' : pregnancy?.due ?? ''); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!due) return setError('Elige una fecha.');
    if (wrong) return setError(wrong);
    cycle.save('pregnancy', pregnancy?.id ?? newId(), { ...(pregnancy ?? { confirmed: cycle.today }), basis, due });
    cycle.setMode('pregnancy'); workoutHaptics.done(); return onClose();
  };
  const week = due && !wrong ? gestation({ due }, cycle.today) : null;
  return <SheetFrame title={pregnancy ? 'Corregir la fecha' : 'Seguir un embarazo'} onClose={onClose}><form onSubmit={save} className="cyc-form">
    {!pregnancy && <p>Úsalo cuando ya lo confirmaste. Las estimaciones de periodo se pausan y tu historial se queda como está.</p>}
    <div className="cyc-options" role="radiogroup" aria-label="Cómo calcularlo">{([['lmp', 'Por mi última menstruación', 'El primer día del último periodo'], ['due', 'Ya tengo fecha probable', 'La que me dieron o calculé'], ['care', 'Me la dio un ultrasonido', 'Suele ser la más exacta']] as const).map(([value, name, hint]) => <button type="button" role="radio" key={value} aria-checked={basis === value} onClick={() => choose(value)}><span><strong>{name}</strong><small>{hint}</small></span><IonIcon icon={checkmarkCircle} /></button>)}</div>
    <label className="field"><span>{basis === 'lmp' ? 'Primer día de tu última menstruación' : 'Fecha probable de parto'}</span><input type="date" value={date} onChange={(event) => { setDate(event.target.value); setError(''); }} /></label>
    {week && due && <p className="cyc-result">{t`Hoy serían ${week.week} semanas y ${daysText(week.day)}. Fecha probable: ${fullDay(due)}.`}</p>}
    {basis === 'lmp' && <p className="social-note">Es un cálculo de 280 días pensado para ciclos de 28. Si tu médico te da otra fecha, usa esa.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide">{pregnancy ? 'Guardar' : 'Confirmar y empezar'}</button></form></SheetFrame>;
}

/** Terminar el seguimiento sin explicar por qué. Ningún camino da por hecho cómo se siente la persona. */
export function PregnancyEnd({ cycle, onClose }: Props) {
  const pregnancy = activePregnancy(cycle.records);
  const [day, setDay] = useState(cycle.today);
  if (!pregnancy) return null;
  const finish = (ending: Pregnancy['ending'], mode: CycleMode) => { cycle.save('pregnancy', pregnancy.id, { ...pregnancy, endedAt: isDayKey(day) && day <= cycle.today && day >= shiftDay(pregnancy.due, -280) ? day : cycle.today, ending }); cycle.setMode(mode); onClose(); };
  return <SheetFrame title="Terminar el seguimiento" onClose={onClose}><div className="cyc-form">
    <p>Se detienen las semanas, los avisos y los textos de embarazo. Lo que anotaste se queda guardado y sólo tú lo ves. No necesitas explicar nada.</p>
    <label className="field"><span>¿Desde qué día?</span><input type="date" max={cycle.today} value={day} onChange={(event) => setDay(event.target.value)} /></label>
    <button type="button" className="pill-button is-wide" onClick={() => finish('birth', 'postpartum')}>Nació mi bebé: pasar a posparto</button>
    <button type="button" className="pill-button is-wide" onClick={() => finish(null, 'cycle')}>Terminar y volver a mi ciclo</button>
    <button type="button" className="pill-button is-wide" onClick={() => finish(null, 'no_period')}>Terminar y seguir sólo mi bienestar</button>
    <p className="social-note">Si estás pasando por un momento difícil, no tienes que llevarlo a solas: tu médico o alguien de confianza puede acompañarte. Si tienes sangrado abundante, fiebre o dolor fuerte, busca atención hoy.</p></div></SheetFrame>;
}

export function ModeSheet({ cycle, onPregnancy, onEnd, onClose }: Props & { onPregnancy(): void; onEnd(): void }) {
  const { settings, records, adult } = cycle;
  const pregnant = activePregnancy(records);
  const choose = (mode: CycleMode) => {
    workoutHaptics.tap();
    if (mode === settings!.mode) return onClose();
    if (mode === 'pregnancy') return onPregnancy();
    // Salir de un embarazo siempre pasa por la misma pantalla.
    if (pregnant) return onEnd();
    cycle.setMode(mode); return onClose();
  };
  return <SheetFrame title="¿Qué quieres seguir ahora?" onClose={onClose}><div className="cyc-form"><div className="cyc-options" role="radiogroup" aria-label="Modalidad">{modesFor(adult).map((mode) => <button type="button" role="radio" key={mode} aria-checked={settings!.mode === mode} onClick={() => choose(mode)}><span><strong>{CYCLE_MODES[mode].name}</strong><small>{CYCLE_MODES[mode].hint}</small></span><IonIcon icon={checkmarkCircle} /></button>)}</div>
    <p className="social-note">Cambiar no borra nada. Cada etapa queda separada en tu historial para que no altere tus promedios.</p></div></SheetFrame>;
}

export function ReminderForm({ cycle, reminder, kind: first, onClose }: Props & { reminder?: CycleReminder; kind?: ReminderKind }) {
  const [draft, setDraft] = useState<CycleReminder>(reminder ?? { id: newId(), kind: first ?? 'log', on: true, time: first === 'medication' ? '21:00' : first === 'log' ? '20:30' : '09:00', ...(first === 'period' ? { before: 2 } : {}) });
  const [error, setError] = useState('');
  const { kind } = draft;
  const change = (changes: Partial<CycleReminder>) => { setError(''); setDraft((now) => ({ ...now, ...changes })); };
  const list = cycle.settings!.reminders;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.time) return setError('Elige la hora.');
    if (await notificationPermission(true).catch(() => 'denied') !== 'granted') return setError('Los avisos están apagados. Actívalos en Configuración del iPhone, en Notificaciones, VITAMATE.');
    cycle.set({ reminders: reminder ? list.map((item) => item.id === reminder.id ? draft : item) : [...list, draft] }); return onClose();
  };
  return <SheetFrame title={CYCLE_REMINDERS[kind]} onClose={onClose}><form onSubmit={(event) => void save(event)} className="cyc-form">
    {(kind === 'medication' || kind === 'custom') && <label className="field"><span>Nombre</span><input maxLength={60} placeholder={kind === 'medication' ? 'Pastilla' : 'Prueba, consulta o lo que necesites'} value={draft.title ?? ''} onChange={(event) => change({ title: event.target.value })} /></label>}
    <label className="field"><span>Hora</span><input type="time" value={draft.time} onChange={(event) => change({ time: event.target.value })} /></label>
    {kind === 'period' && <label className="field"><span>¿Cuántos días antes?</span><select value={draft.before ?? 2} onChange={(event) => change({ before: Number(event.target.value) })}>{[0, 1, 2, 3, 5, 7].map((days) => <option key={days} value={days}>{days === 0 ? 'El mismo día' : days === 1 ? '1 día antes' : t`${days} días antes`}</option>)}</select></label>}
    {kind === 'custom' && <label className="field"><span>Fecha (vacía se repite)</span><input type="date" min={cycle.today} value={draft.date ?? ''} onChange={(event) => change({ date: event.target.value || undefined })} /></label>}
    {(kind === 'log' || kind === 'medication' || (kind === 'custom' && !draft.date)) && <><h3>¿Qué días?</h3><DayPicker value={draft.days?.length ? draft.days : [0, 1, 2, 3, 4, 5, 6]} onChange={(days) => change({ days })} /></>}
    {kind === 'medication' && <p className="social-note">Es sólo un recordatorio. Si olvidas una toma, sigue el instructivo o pregunta a tu médico.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide">Guardar</button>
    {reminder && <button type="button" className="text-button is-danger" onClick={() => { cycle.set({ reminders: list.filter((item) => item.id !== reminder.id) }); onClose(); }}>Eliminar</button>}</form></SheetFrame>;
}

/** Cuenta movimientos sin interpretarlos: no hay un número «bueno». */
export function KickForm({ cycle, onClose }: Props) {
  const [started, setStarted] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (!started) return undefined; const timer = window.setInterval(() => setNow(Date.now()), 1_000); return () => window.clearInterval(timer); }, [started]);
  const seconds = started ? Math.max(0, Math.floor((now - started) / 1_000)) : 0;
  const save = () => { if (started && count) cycle.save('kick', newId(), { at: new Date(started).toISOString(), minutes: Math.max(1, Math.round(seconds / 60)), count }); onClose(); };
  return <SheetFrame title="Movimientos" onClose={onClose}><div className="cyc-form cyc-kicks">
    <button type="button" onClick={() => { workoutHaptics.tap(); setStarted((time) => time ?? Date.now()); setNow(Date.now()); setCount((value) => value + 1); }}><b>{count}</b><span>{count ? 'Toca con cada movimiento' : 'Toca cuando se mueva'}</span></button>
    <p aria-live="off">{started ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'El tiempo empieza con el primero'}</p>
    <p className="cyc-alert">No hay un número correcto: lo que importa es su patrón. Si se mueve menos o distinto a lo habitual, llama de inmediato a tu médico o a tu hospital, a cualquier hora.</p>
    <button type="button" className="pill-button is-primary is-wide" disabled={!count} onClick={save}>Guardar</button></div></SheetFrame>;
}
