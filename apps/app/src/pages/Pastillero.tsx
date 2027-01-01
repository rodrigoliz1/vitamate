import { useEffect, useState, type FormEvent } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonModal, IonPage, useIonViewWillEnter } from '@ionic/react';
import { addOutline, arrowUndoOutline, checkmark, checkmarkCircle, chevronForward, closeOutline, medicalOutline, notificationsOutline, removeCircleOutline } from 'ionicons/icons';
import { dateText, localDateKey, parseDecimal, t, translate, weekdayLetter } from '@vitamate/domain';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import { amountText, atTime, dayMark, dosesOf, isPill, PILL_UNITS, unitText, type Dose, type PillUnit } from '../models/pills';
import type { WellnessReminder } from '../models/reminders';
import { errorText } from '../services/errorText';
import { pillBoxReady } from '../services/pills';
import { notificationPermission } from '../services/reminders';
import { workoutHaptics } from '../services/workoutActivity';
import { NavBar, useToast } from '../social/page';
import { burst, centerOf, SheetFrame, useSubmit } from '../social/ui';
import { useToday } from '../state/today';

type SaveReminder = (input: Omit<WellnessReminder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => unknown;
export interface PillActions { saveReminder: SaveReminder; deleteReminder(id: string): void; logDose(id: string, time: string, day: string, outcome: 'completed' | 'skipped' | null): void; savePreferences(changes: Partial<AppPreferences>): void; enableNotifications(): Promise<unknown> }
const clock = (iso: string) => dateText(new Date(iso), { timeStyle: 'short' });
const hour = (time: string) => dateText(atTime('2026-01-01', time), { timeStyle: 'short' });
const ALL = [0, 1, 2, 3, 4, 5, 6];
const MARKS = { none: 'Sin dosis', done: 'Completo', part: 'Faltó alguna', missed: 'Sin registrar', open: 'En curso' } as const;
/** Se mira la hora cada medio minuto: una dosis pasa de «después» a «ahora» sola. */
function useNow(): Date { const [now, setNow] = useState(() => new Date()); useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(timer); }, []); return now; }

const PastilleroPage = ({ snapshot, actions }: { snapshot: VitamateSnapshot; actions: PillActions }) => {
  const today = useToday();
  const now = useNow();
  const [say, toast] = useToast();
  const [picked, setPicked] = useState<string | null>(null);
  const [form, setForm] = useState<{ item: WellnessReminder | null } | null>(null);
  const [removing, setRemoving] = useState<WellnessReminder | null>(null);
  const [allowed, setAllowed] = useState(true);
  const { busy, error, submit } = useSubmit();
  const check = () => void notificationPermission().then((value) => setAllowed(value === 'granted'));
  useEffect(check, []);
  useIonViewWillEnter(() => { check(); setPicked(null); });
  const pills = snapshot.reminders.filter(isPill);
  const day = picked ?? today;
  const week = Array.from({ length: 7 }, (_, index) => { const date = atTime(today, '12:00'); date.setDate(date.getDate() - 6 + index); return localDateKey(date); });
  const of = (key: string) => dosesOf(pills, snapshot.reminderLogs, key, now);
  const doses = of(day);
  const taken = doses.filter(({ state }) => state === 'taken').length;
  const times = [...new Set(doses.map(({ time }) => time))];
  const answer = (dose: Dose, outcome: 'completed' | 'skipped' | null, target?: Element) => {
    if (outcome === 'completed') { workoutHaptics.done(); if (target) burst(centerOf(target), checkmark, '#afd83a'); } else workoutHaptics.tap();
    actions.logDose(dose.reminder.id, dose.time, dose.day, outcome);
  };
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page pill-page">
    <NavBar title="Pastillero" back="/recordatorios"><button type="button" aria-label="Agregar medicamento" onClick={() => setForm({ item: null })}><IonIcon icon={addOutline} /></button></NavBar>
    {pills.length === 0 ? <section className="care-empty"><i className="habit-icon tone-0"><IonIcon icon={medicalOutline} /></i><h2>Que no se te pase ninguna</h2><p>Anota qué tomas, cuánto y a qué hora. Te avisamos y, si no contestas, volvemos a preguntarte cada 10 minutos durante una hora.</p><button type="button" className="pill-button is-primary" onClick={() => setForm({ item: null })}>Agregar lo que tomo</button></section> : <>
      {!allowed && <section className="pill-alert"><IonIcon icon={notificationsOutline} /><span><strong>Los avisos están apagados</strong><small>Sin ellos no podemos recordarte tus dosis.</small></span><button type="button" className="pill-button is-primary" disabled={busy} onClick={() => void submit(async () => { await actions.enableNotifications(); setAllowed(true); })}>Activar</button>{error && <p className="form-error" role="alert">{error}</p>}</section>}
      <div className="pill-week" role="group" aria-label="Últimos 7 días">{week.map((key) => { const mark = dayMark(of(key)), date = atTime(key, '12:00'); return <button type="button" key={key} className={`is-${mark}${key === day ? ' is-picked' : ''}`} aria-pressed={key === day} aria-label={`${dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })}. ${translate(MARKS[mark])}`} onClick={() => setPicked(key === today ? null : key)}><small>{weekdayLetter(date.getDay())}</small><i>{mark === 'done' ? <IonIcon icon={checkmark} /> : date.getDate()}</i></button>; })}</div>
      <section className="pill-day"><header><h2>{day === today ? 'Hoy' : dateText(atTime(day, '12:00'), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>{doses.length > 0 && <span>{t`${taken} de ${doses.length} tomadas`}</span>}</header>
        {times.length ? times.map((time) => { const list = doses.filter((dose) => dose.time === time), open = list.filter(({ state }) => state !== 'taken' && state !== 'skipped'); return <article key={time} className="pill-slot"><header><time>{hour(time)}</time>{open.length > 1 && <button type="button" className="text-button" onClick={(event) => { const { currentTarget } = event; open.forEach((dose) => answer(dose, 'completed', currentTarget)); }}>Ya las tomé todas</button>}</header>
          {list.map((dose) => { const { reminder, state, at } = dose, amount = amountText(reminder); return <div key={reminder.id} className={`pill-dose is-${state}`}><span><strong translate="no">{reminder.title}</strong><small>{[amount, reminder.details].filter(Boolean).join(' · ')}</small><em>{state === 'taken' ? day === today && at ? t`Tomada a las ${clock(at)}` : 'Tomada' : state === 'skipped' ? 'No la tomaste ese día' : state === 'late' ? 'Sin confirmar' : state === 'now' ? 'Te toca ahora' : 'Más tarde'}</em></span>
            {state === 'taken' || state === 'skipped' ? <><IonIcon className="pill-state" icon={state === 'taken' ? checkmarkCircle : removeCircleOutline} aria-hidden="true" /><button type="button" className="icon-button" aria-label={t`Corregir ${reminder.title}`} onClick={() => answer(dose, null)}><IonIcon icon={arrowUndoOutline} /></button></>
              : <div className="pill-answer"><button type="button" className="pill-button is-primary" onClick={(event) => answer(dose, 'completed', event.currentTarget)}>{day === today ? 'Ya la tomé' : 'Sí la tomé'}</button><button type="button" className="text-button" onClick={() => answer(dose, 'skipped')}>{day === today ? 'Hoy no' : 'No la tomé'}</button></div>}</div>; })}</article>; })
          : <p className="social-note">{day === today ? 'Hoy no te toca nada.' : 'Ese día no había nada que tomar.'}</p>}</section>
      <section><h2>Lo que tomas</h2><div className="settings-group pill-list">{pills.map((item) => <div className="settings-row" key={item.id}><button type="button" className="social-open settings-label" onClick={() => setForm({ item })}><span translate="no">{item.title}</span><small>{[amountText(item), item.times.map(hour).join(', '), item.weekdays.length === 7 ? translate('Todos los días') : item.weekdays.map(weekdayLetter).join(' ')].filter(Boolean).join(' · ')}</small></button><button type="button" role="switch" className="switch" aria-checked={item.enabled} aria-label={t`Avisos de ${item.title}`} onClick={() => actions.saveReminder({ ...item, enabled: !item.enabled })}><i /></button></div>)}
        <button type="button" className="settings-row settings-row--action" onClick={() => setForm({ item: null })}><IonIcon icon={addOutline} />Agregar otro</button></div></section>
      {pillBoxReady && <section><h2>Privacidad</h2><div className="settings-group"><div className="settings-row"><span className="settings-label">Ocultar los nombres en los avisos<small>La pantalla bloqueada sólo dirá que te toca algo.</small></span><button type="button" role="switch" className="switch" aria-checked={Boolean(snapshot.preferences.discreetPills)} aria-label="Ocultar los nombres en los avisos" onClick={() => actions.savePreferences({ discreetPills: !snapshot.preferences.discreetPills })}><i /></button></div></div></section>}
      <p className="social-note">{pillBoxReady ? 'Mantén presionado el aviso para contestar sin abrir la app. Si no contestas, te preguntamos otra vez cada 10 minutos durante una hora.' : 'En la web, los avisos llegan mientras VITAMATE está abierto. En el iPhone llegan siempre.'} VITAMATE no indica dosis: sigue siempre lo que te recetaron.</p></>}
  </main></IonContent>
    <IonModal isOpen={Boolean(form)} onDidDismiss={() => setForm(null)}>{form && <PillForm item={form.item} onClose={() => setForm(null)} onRemove={() => { const { item } = form; setForm(null); window.setTimeout(() => setRemoving(item), 250); }} onSave={(input) => { actions.saveReminder(input); setForm(null); say(form.item ? 'Cambios guardados.' : 'Listo. Te avisaremos a la hora.'); if (!allowed) void actions.enableNotifications().then(() => setAllowed(true), (reason) => say(errorText(reason))); }} />}</IonModal>
    <IonActionSheet isOpen={Boolean(removing)} header="¿Quitarlo del pastillero?" subHeader="También se quitan sus avisos. Si sólo lo suspendes, apaga su interruptor." onDidDismiss={() => setRemoving(null)} buttons={[{ text: 'Quitar', role: 'destructive', handler: () => { if (removing) actions.deleteReminder(removing.id); } }, { text: 'Cancelar', role: 'cancel' }]} />
    {toast}</IonPage>;
};
export default PastilleroPage;

function PillForm({ item, onClose, onSave, onRemove }: { item: WellnessReminder | null; onClose(): void; onRemove(): void; onSave(input: Parameters<SaveReminder>[0]): void }) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [amount, setAmount] = useState(String(item?.amount ?? 1));
  const [unit, setUnit] = useState<PillUnit>(item?.unit ?? 'pastilla');
  const [details, setDetails] = useState(item?.details ?? '');
  const [times, setTimes] = useState(item ? [...item.times].sort() : ['08:00']);
  const [weekdays, setWeekdays] = useState(item?.weekdays ?? ALL);
  const [error, setError] = useState('');
  const count = parseDecimal(amount);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return setError('Escribe qué tomas.');
    if (count === null || !Number.isFinite(count) || count <= 0 || count > 999) return setError('Revisa la cantidad.');
    if (!times.length || !times.every((time) => /^\d{2}:\d{2}$/.test(time))) return setError('Revisa las horas.');
    if (!weekdays.length) return setError('Elige al menos un día.');
    return onSave({ ...(item ? { id: item.id } : {}), kind: 'medication', title: title.trim(), details: details.trim(), amount: count, unit, times: [...new Set(times)].sort(), weekdays: [...weekdays].sort(), enabled: item?.enabled ?? true });
  };
  // La siguiente toma se propone repartida en el día.
  const more = () => setTimes((current) => { const [hours, minutes] = (current.at(-1) || '08:00').split(':').map(Number); for (let step = 8; step < 32; step += 1) { const next = `${String((hours + step) % 24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`; if (!current.includes(next)) return [...current, next]; } return current; });
  return <SheetFrame title={item ? 'Editar' : 'Agregar al pastillero'} onClose={onClose}><form className="pill-form" onSubmit={save}>
    <label className="field"><span>¿Qué tomas?</span><input value={title} maxLength={80} placeholder="Nombre como viene en la caja" onChange={(event) => setTitle(event.target.value)} /></label>
    <div className="form-grid"><label className="field"><span>¿Cuánto cada vez?</span><input inputMode="decimal" value={amount} maxLength={6} onChange={(event) => setAmount(event.target.value)} /></label><label className="field"><span>Presentación</span><select value={unit} onChange={(event) => setUnit(event.target.value as PillUnit)}>{PILL_UNITS.map((value) => <option key={value} value={value}>{unitText(value)}</option>)}</select></label></div>
    <div className="field"><span>¿A qué hora?</span><div className="time-list">{times.map((time, index) => <span key={index}><input type="time" aria-label="Hora" value={time} onChange={(event) => setTimes((current) => current.map((value, place) => place === index ? event.target.value : value))} />{times.length > 1 && <button type="button" aria-label="Quitar hora" onClick={() => setTimes((current) => current.filter((_, place) => place !== index))}><IonIcon icon={closeOutline} /></button>}</span>)}{times.length < 8 && <button type="button" className="time-add" onClick={more}><IonIcon icon={addOutline} />Agregar hora</button>}</div></div>
    <div className="field"><span>¿Qué días?</span><div className="weekday-picker">{ALL.map((value) => <button type="button" key={value} className={weekdays.includes(value) ? 'is-active' : ''} aria-pressed={weekdays.includes(value)} aria-label={dateText(new Date(2026, 1, 1 + value), { weekday: 'long' })} onClick={() => setWeekdays((current) => current.includes(value) ? current.filter((other) => other !== value) : [...current, value])}>{weekdayLetter(value)}</button>)}</div></div>
    <label className="field"><span>Nota (opcional)</span><input value={details} maxLength={120} placeholder="Ej. con el desayuno" onChange={(event) => setDetails(event.target.value)} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide">Guardar</button>
    {item && <button type="button" className="text-button is-danger" onClick={onRemove}>Quitar del pastillero</button>}</form></SheetFrame>;
}

/** En Hoy: lo que toca ahora o sigue. Sin pastillero no aparece. */
export function PillDoor({ snapshot, onOpen, logDose }: { snapshot: VitamateSnapshot; onOpen(): void; logDose: PillActions['logDose'] }) {
  const today = useToday();
  const now = useNow();
  const doses = dosesOf(snapshot.reminders, snapshot.reminderLogs, today, now);
  if (!doses.length) return null;
  const open = doses.filter(({ state }) => state !== 'taken' && state !== 'skipped');
  const due = open.filter(({ state }) => state !== 'later'), time = (due[0] ?? open[0])?.time;
  const next = (due.length ? due : open).filter((dose) => dose.time === time);
  return <section className={`pill-door${due.length ? ' is-due' : ''}`} aria-label="Pastillero"><button type="button" className="social-open" onClick={onOpen}><i className="habit-icon tone-0"><IonIcon icon={open.length ? medicalOutline : checkmark} /></i><span><strong>{!open.length ? 'Pastillero al día' : next.length === 1 ? <span translate="no">{next[0].reminder.title}</span> : t`${next.length} por tomar`}</strong><small>{!open.length ? t`${doses.length} de ${doses.length} contestadas` : due.length ? t`Te tocaba a las ${hour(time!)}` : t`Sigue a las ${hour(time!)}`}</small></span>{!due.length && <IonIcon icon={chevronForward} />}</button>
    {due.length > 0 && <button type="button" className="pill-button is-primary" onClick={(event) => { workoutHaptics.done(); burst(centerOf(event.currentTarget), checkmark, '#afd83a'); next.forEach((dose) => logDose(dose.reminder.id, dose.time, dose.day, 'completed')); }}>{next.length === 1 ? 'Ya la tomé' : 'Ya las tomé'}</button>}</section>;
}
