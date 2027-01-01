import { errorText } from '../services/errorText';
import { t, weekdayLetter } from '@vitamate/domain';
import { useMemo, useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { IonButton, IonContent, IonIcon, IonModal, IonPage, IonToast, useIonRouter } from '@ionic/react';
import { Link } from 'react-router-dom';
import { addOutline, alarmOutline, barbellOutline, checkmarkCircleOutline, chevronBack, closeOutline, notificationsOutline, restaurantOutline, waterOutline, medicalOutline, chatbubbleEllipsesOutline, trashOutline } from 'ionicons/icons';
import { WaterCard, type WaterActions } from '../components/Water';
import { BrandMark } from '../components/BrandMark';
import type { VitamateSnapshot } from '../data/localRepository';
import { GLASS, isPill } from '../models/pills';
import { completedTimes, REMINDER_KIND_LABELS, type ReminderKind, type WellnessReminder } from '../models/reminders';

/** La hora siguiente propone un hueco nuevo, nunca una repetida. */
const nextTime = (times: string[]): string => {
  const [hour, minute] = (times.at(-1) ?? '08:00').split(':').map(Number);
  for (let step = 1; step < 24; step += 1) {
    const next = `${String(((hour || 0) + step) % 24).padStart(2, '0')}:${String(minute || 0).padStart(2, '0')}`;
    if (!times.includes(next)) return next;
  }
  return '09:00';
};

interface Props {
  snapshot: VitamateSnapshot;
  onSave(input: Omit<WellnessReminder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): void;
  onDelete(id: string): void;
  onComplete(id: string, time: string): void;
  onEnableNotifications(): Promise<unknown>;
  actions: WaterActions;
}

const allDays = [0, 1, 2, 3, 4, 5, 6];
const kindIcons: Record<ReminderKind, string> = { water: waterOutline, medication: medicalOutline, meal: restaurantOutline, workout: barbellOutline, vitacoach: chatbubbleEllipsesOutline, custom: alarmOutline };

const Recordatorios = ({ snapshot, onSave, onDelete, onComplete, onEnableNotifications, actions }: Props) => {
  const router = useIonRouter();
  const [editing, setEditing] = useState<WellnessReminder | null | 'new'>(null);
  const [kind, setKind] = useState<ReminderKind>('water');
  const [title, setTitle] = useState('Tomar agua');
  const [details, setDetails] = useState('Un vaso ahora suma a tu energía y recuperación.');
  const [times, setTimes] = useState(['09:00']);
  const [weekdays, setWeekdays] = useState<number[]>(allDays);
  const [message, setMessage] = useState('');
  const [permissionBusy, setPermissionBusy] = useState(false);
  const today = new Date().getDay();
  const activeToday = useMemo(() => snapshot.reminders.filter((reminder) => reminder.enabled && reminder.weekdays.includes(today)).flatMap((reminder) => {
    const done = completedTimes(reminder, snapshot.reminderLogs);
    return reminder.times.map((time) => ({ reminder, time, done: done.has(time) }));
  }).sort((a, b) => a.time.localeCompare(b.time)), [snapshot.reminders, snapshot.reminderLogs, today]);
  const doneToday = activeToday.filter(({ done }) => done).length;

  const openNew = (preset?: Partial<Pick<WellnessReminder, 'kind' | 'title' | 'details' | 'times' | 'weekdays'>>) => {
    setEditing('new');
    setKind(preset?.kind ?? 'custom');
    setTitle(preset?.title ?? '');
    setDetails(preset?.details ?? '');
    setTimes(preset?.times ?? ['09:00']);
    setWeekdays(preset?.weekdays ?? allDays);
  };
  const openEdit = (reminder: WellnessReminder) => {
    if (isPill(reminder)) { router.push('/pastillero'); return; }
    setEditing(reminder); setKind(reminder.kind); setTitle(reminder.title); setDetails(reminder.details); setTimes([...reminder.times].sort()); setWeekdays(reminder.weekdays);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !times.every((time) => /^\d{2}:\d{2}$/.test(time)) || !weekdays.length) return setMessage('Completa el nombre, horario y al menos un día.');
    onSave({ id: editing && editing !== 'new' ? editing.id : undefined, kind, title: title.trim(), details: details.trim(), times: [...new Set(times)].sort(), weekdays: [...weekdays].sort(), enabled: editing && editing !== 'new' ? editing.enabled : true });
    setEditing(null); setMessage(Capacitor.isNativePlatform() ? 'Recordatorio guardado. Activa las notificaciones para recibirlo aunque VITAMATE esté cerrado.' : 'Recordatorio guardado. En la web te avisa mientras VITAMATE esté abierto; en iPhone, siempre.');
  };
  const enable = async () => {
    setPermissionBusy(true);
    try { await onEnableNotifications(); setMessage('Notificaciones activadas. VITAMATE respetará los horarios que elegiste.'); }
    catch (error) { setMessage(errorText(error, 'No pudimos activar las notificaciones.')); }
    finally { setPermissionBusy(false); }
  };

  const createHydrationPlan = () => {
    // Un solo recordatorio con sus siete horas: se edita, se pausa y se borra junto.
    const existing = snapshot.reminders.find(({ kind, title }) => kind === 'water' && title === 'Momento de hidratarte');
    onSave({ ...(existing ? { id: existing.id } : {}), kind: 'water', title: 'Momento de hidratarte', details: 'Toma agua con calma. Regístralo cuando termines.', times: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], weekdays: allDays, enabled: true });
    setMessage('Plan de hidratación creado · cada 2 horas de 08:00 a 20:00');
  };

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell reminders-shell">
    <header className="app-header"><BrandMark compact /><Link to="/hoy" className="reminders-back"><IonIcon icon={chevronBack} /> Hoy</Link></header>
    <section className="page-title page-title--action"><div><p className="eyebrow">Rutinas de bienestar</p><h1>Recordatorios</h1><p>Agua, medicamentos, comidas y entrenamientos, a la hora que tú digas.</p></div><IonButton className="primary-button" onClick={() => openNew()}><IonIcon slot="start" icon={addOutline} />Nuevo</IonButton></section>

    <section className="notification-permission-card"><span><IonIcon icon={notificationsOutline} /></span><div><strong>Notificaciones</strong><p>VITAMATE sólo te avisará de lo que tú programes. Puedes cambiarlo o pausarlo en cualquier momento.</p></div><IonButton fill="outline" disabled={permissionBusy} onClick={() => void enable()}>{permissionBusy ? 'Activando…' : 'Activar avisos'}</IonButton></section>

    <WaterCard snapshot={snapshot} actions={actions} />

    <section className="reminder-presets"><button onClick={createHydrationPlan}><IonIcon icon={waterOutline} /><span><strong>Hidratación cada 2 horas</strong><small>08:00 a 20:00 · todos los días</small></span></button><button onClick={() => router.push('/pastillero')}><IonIcon icon={medicalOutline} /><span><strong>Pastillero</strong><small>Qué tomas, cuánto, cuándo y si ya lo tomaste</small></span></button><button onClick={() => openNew({ kind: 'workout', title: 'Entrenamiento programado', details: 'Tu sesión está lista. Abre VITAMATE para comenzar.', times: ['18:00'], weekdays: [1, 3, 5] })}><IonIcon icon={barbellOutline} /><span><strong>Programar entrenamiento</strong><small>Elige días y hora</small></span></button></section>

    <section className="today-reminders"><header><div><p className="eyebrow">Hoy</p><h2>{activeToday.length ? t`${activeToday.length} recordatorios programados` : 'Tu día está libre'}</h2></div>{activeToday.length > 0 && <span>{doneToday} completados</span>}</header>{activeToday.length ? <div className="reminder-timeline">{activeToday.map(({ reminder, time: scheduledTime, done }) => <article key={`${reminder.id}-${scheduledTime}`} className={done ? 'is-complete' : ''}><time>{scheduledTime}</time><span className={`reminder-icon reminder-icon--${reminder.kind}`}><IonIcon icon={kindIcons[reminder.kind]} /></span><button className="reminder-description" onClick={() => openEdit(reminder)}><strong>{reminder.title}</strong><small>{reminder.details || REMINDER_KIND_LABELS[reminder.kind]}</small></button><button className="reminder-done" aria-label={t`Marcar ${reminder.title} como completado`} disabled={done} onClick={() => { onComplete(reminder.id, scheduledTime); if (reminder.kind === 'water') actions.addWater(GLASS); setMessage(reminder.kind === 'water' ? 'Sumamos un vaso de 250 ml.' : 'Listo. Tu constancia quedó registrada.'); }}><IonIcon icon={checkmarkCircleOutline} /></button></article>)}</div> : <div className="empty-state"><span><IonIcon icon={alarmOutline} /></span><h2>Sin recordatorios para hoy</h2><p>Crea uno desde las opciones superiores. Puedes mantenerlo diario o elegir días específicos.</p></div>}</section>

    {snapshot.reminders.length > 0 && <section className="all-reminders"><h2>Todos tus recordatorios</h2>{snapshot.reminders.map((reminder) => <article key={reminder.id}><button className="reminder-toggle" aria-label={reminder.enabled ? 'Pausar recordatorio' : 'Activar recordatorio'} aria-pressed={reminder.enabled} onClick={() => onSave({ ...reminder, enabled: !reminder.enabled })}><i /></button><button className="reminder-summary" onClick={() => openEdit(reminder)}><strong>{reminder.title}</strong><small>{reminder.times.join(', ')} · {reminder.weekdays.length === 7 ? 'todos los días' : t`${reminder.weekdays.length} días/semana`}</small></button><button className="icon-button" aria-label="Eliminar recordatorio" onClick={() => onDelete(reminder.id)}><IonIcon icon={trashOutline} /></button></article>)}</section>}
  </main></IonContent>
  <IonModal isOpen={Boolean(editing)} onDidDismiss={() => setEditing(null)} className="reminder-modal"><form className="reminder-form" onSubmit={submit}><button type="button" className="subscription-close" aria-label="Cerrar" onClick={() => setEditing(null)}><IonIcon icon={closeOutline} /></button><p className="eyebrow">Recordatorio</p><h2>{editing === 'new' ? 'Crear una rutina' : 'Editar rutina'}</h2><label className="field"><span>Tipo</span><select value={kind} onChange={(event) => setKind(event.target.value as ReminderKind)}>{Object.entries(REMINDER_KIND_LABELS).filter(([value]) => value !== 'medication').map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="field"><span>Nombre</span><input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} placeholder="Ej. Vitamina D" /></label><label className="field"><span>Nota o dosis</span><input value={details} maxLength={180} onChange={(event) => setDetails(event.target.value)} placeholder="Ej. 1 cápsula con el desayuno" /></label><div className="field"><span>{times.length > 1 ? 'Horas' : 'Hora'}</span><div className="time-list">{times.map((time, index) => <span key={index}><input type="time" aria-label="Hora" value={time} onChange={(event) => setTimes((current) => current.map((item, position) => position === index ? event.target.value : item))} />{times.length > 1 && <button type="button" aria-label="Quitar hora" onClick={() => setTimes((current) => current.filter((_, position) => position !== index))}><IonIcon icon={closeOutline} /></button>}</span>)}{times.length < 8 && <button type="button" className="time-add" onClick={() => setTimes((current) => [...current, nextTime(current)])}><IonIcon icon={addOutline} />Agregar hora</button>}</div></div><fieldset><legend>Días</legend><div className="weekday-picker">{[0, 1, 2, 3, 4, 5, 6].map((day) => <button key={day} type="button" className={weekdays.includes(day) ? 'is-active' : ''} aria-pressed={weekdays.includes(day)} onClick={() => setWeekdays((current) => current.includes(day) ? current.filter((item) => item !== day) : [...current, day])}>{weekdayLetter(day)}</button>)}</div></fieldset><IonButton type="submit" expand="block" className="primary-button">Guardar recordatorio</IonButton></form></IonModal><IonToast isOpen={Boolean(message)} message={message} duration={3500} onDidDismiss={() => setMessage('')} /></IonPage>;
};

export default Recordatorios;
