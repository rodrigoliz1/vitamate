import { errorText } from '../services/errorText';
import { useMemo, useState, type FormEvent } from 'react';
import { IonButton, IonContent, IonIcon, IonModal, IonPage, IonSpinner, IonToast } from '@ionic/react';
import { Link } from 'react-router-dom';
import { analyticsOutline, calendarOutline, chevronBack, chevronForward, closeOutline, cloudDoneOutline, cloudOfflineOutline, heartOutline, logOutOutline, mailOutline, moonOutline, refreshOutline, scaleOutline, syncOutline, trashOutline, trendingDownOutline, trendingUpOutline, trophyOutline, walkOutline } from 'ionicons/icons';
import { formatWeight, sessionsThisWeek, weightFromKg, type SleepEntry, type UserProfile, t, dateText, uiLocale } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import { WeightField } from '../components/MeasureInputs';
import { ProfileEditor } from '../components/ProfileEditor';
import type { VitamateSnapshot } from '../data/localRepository';
import { useUnits } from '../state/units';
import type { NativeHealthSummary } from '../services/nativeHealth';

interface Props {
  snapshot: VitamateSnapshot;
  onAddWeight(weight: number): void;
  onAddSleep(entry: Omit<SleepEntry, 'id' | 'createdAt'>): string;
  onDeleteSleep(id: string): void;
  onUpdateProfile(profile: UserProfile): void;
  cloud: { configured: boolean; email: string | null; busy: boolean; message: string };
  health: { supported: boolean; summary: NativeHealthSummary | null; busy: boolean; message: string; connect(): Promise<NativeHealthSummary>; refresh(): Promise<NativeHealthSummary> };
  onRequestMagicLink(email: string): Promise<void>;
  onSyncCloud(): Promise<void>;
  onSignOutCloud(): Promise<void>;
}

function dateTimeInputValue(date: Date): string {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

const Progreso = ({ snapshot, onAddWeight, onAddSleep, onDeleteSleep, onUpdateProfile, health, cloud, onRequestMagicLink, onSyncCloud, onSignOutCloud }: Props) => {
  const units = useUnits();
  const [weight, setWeight] = useState<number | null>(null);
  const [weightKey, setWeightKey] = useState(0);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [sleepStart, setSleepStart] = useState(() => dateTimeInputValue(new Date(Date.now() - 8 * 3_600_000)));
  const [sleepEnd, setSleepEnd] = useState(() => dateTimeInputValue(new Date()));
  const [sleepQuality, setSleepQuality] = useState(3);
  // La app puede llevar días abierta: el formulario parte siempre de hoy.
  const openSleep = () => { setSleepStart(dateTimeInputValue(new Date(Date.now() - 8 * 3_600_000))); setSleepEnd(dateTimeInputValue(new Date())); setSleepOpen(true); };
  const entries = snapshot.weightEntries;
  const weekly = sessionsThisWeek(snapshot.workoutSessions);
  const change = useMemo(() => entries.length > 1 ? entries[0].weightKg - entries[entries.length - 1].weightKg : 0, [entries]);
  const recentSleep = snapshot.sleepEntries.slice(0, 7);
  const averageSleep = recentSleep.length ? Math.round(recentSleep.reduce((sum, entry) => sum + entry.durationMinutes, 0) / recentSleep.length) : 0;

  const submitWeight = (event: FormEvent) => {
    event.preventDefault();
    if (weight === null || weight < 30 || weight > 350) return setMessage(t`Ingresa un peso válido entre ${formatWeight(30, units.weight)} y ${formatWeight(350, units.weight)}.`);
    onAddWeight(weight); setWeight(null); setWeightKey((key) => key + 1); setMessage('Peso registrado. Mira la tendencia, no un solo día.');
  };
  const submitEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMessage('Ingresa un correo válido.');
    try { await onRequestMagicLink(email.trim()); }
    catch (error) { setMessage(errorText(error, 'No pudimos enviar el enlace.')); }
  };
  const submitSleep = (event: FormEvent) => {
    event.preventDefault();
    const startedAt = new Date(sleepStart);
    const endedAt = new Date(sleepEnd);
    const durationMinutes = Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000);
    if (!Number.isFinite(durationMinutes) || durationMinutes < 30 || durationMinutes > 1_440) return setMessage('Revisa las horas: el descanso debe durar entre 30 minutos y 24 horas.');
    onAddSleep({ startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(), durationMinutes, quality: sleepQuality as SleepEntry['quality'], source: 'manual' });
    setSleepOpen(false); setMessage('Sueño registrado. VITACOACH ya puede tomarlo en cuenta.');
  };
  const runCloud = async (action: () => Promise<unknown>) => {
    try { await action(); }
    catch (error) { setMessage(errorText(error, 'No pudimos completar la sincronización.')); }
  };

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell">
    <header className="app-header"><BrandMark compact /><Link to="/hoy" className="back-link"><IonIcon icon={chevronBack} />Hoy</Link></header>
    <section className="page-title"><p className="eyebrow">Progreso</p><h1>Tu progreso</h1><p>Las tendencias semanales cuentan más que una medición aislada.</p></section>
    <Link to="/logros" className="account-settings-link progress-achievements"><IonIcon icon={trophyOutline} /><span><strong>Racha, metas y trofeos</strong><small>Mira lo que llevas ganado y ponte la siguiente.</small></span><IonIcon icon={chevronForward} /></Link>
    <Link to="/calendario" className="account-settings-link progress-achievements"><IonIcon icon={calendarOutline} /><span><strong>Calendario y fotos</strong><small>Tus días cumplidos y cómo has cambiado.</small></span><IonIcon icon={chevronForward} /></Link>
    <section className="stats-grid"><article><span><IonIcon icon={scaleOutline} /></span><small>Peso actual</small><strong>{entries[0] ? weightFromKg(entries[0].weightKg, units.weight).toFixed(1) : '—'} <b>{units.weight}</b></strong></article><article><span><IonIcon icon={change <= 0 ? trendingDownOutline : trendingUpOutline} /></span><small>Cambio total</small><strong>{change > 0 ? '+' : ''}{weightFromKg(change, units.weight).toFixed(1)} <b>{units.weight}</b></strong></article><article><span><IonIcon icon={analyticsOutline} /></span><small>Sesiones esta semana</small><strong>{weekly.length}</strong></article></section>
    <div className="progress-layout"><section className="weight-form-card"><h2>Registrar peso</h2><p>Procura medirlo en condiciones parecidas para una tendencia más útil.</p><form onSubmit={submitWeight}><WeightField key={weightKey} label="Peso" kg={weight} unit={units.weight} placeholder={weightFromKg(entries[0]?.weightKg ?? 70, units.weight).toFixed(1)} onChange={setWeight} /><IonButton type="submit" expand="block" className="primary-button">Guardar medición</IonButton></form></section><section className="weight-history"><h2>Mediciones recientes</h2>{entries.slice(0, 8).map((entry, index) => <article key={entry.id}><span>{dateText(new Date(entry.recordedAt), { day: 'numeric', month: 'short' })}</span><strong>{weightFromKg(entry.weightKg, units.weight).toFixed(1)} {units.weight}</strong>{index < entries.length - 1 ? <small>{weightFromKg(entry.weightKg - entries[index + 1].weightKg, units.weight).toFixed(1)} {units.weight}</small> : <small>Inicio</small>}</article>)}</section></div>
    <section className="sleep-card"><header><span><IonIcon icon={moonOutline} /></span><div><p className="eyebrow">Sueño y recuperación</p><h2>{recentSleep.length ? t`${Math.floor(averageSleep / 60)} h ${averageSleep % 60} min en promedio` : 'Empieza a monitorear tu descanso'}</h2><p>Regístralo manualmente, impórtalo de Apple Health o cuéntaselo a VITACOACH.</p></div><IonButton fill="outline" onClick={() => openSleep()}>Registrar sueño</IonButton></header>{recentSleep.length > 0 && <div className="sleep-week" aria-label="Sueño reciente">{recentSleep.map((entry) => <article key={entry.id}><div className="sleep-bar"><i style={{ height: `${Math.max(18, Math.min(100, entry.durationMinutes / 540 * 100))}%` }} /></div><strong>{Math.floor(entry.durationMinutes / 60)}h {entry.durationMinutes % 60}m</strong><small>{dateText(new Date(entry.endedAt), { weekday: 'short' })}</small><span>{entry.source === 'apple_health' ? 'Salud' : entry.source === 'vitacoach' ? 'VC' : 'Manual'}</span><button type="button" aria-label="Eliminar registro de sueño" onClick={() => onDeleteSleep(entry.id)}><IonIcon icon={trashOutline} /></button></article>)}</div>}</section>
    <section className="profile-retake-card"><div><p className="eyebrow">Metas y preferencias</p><h2>Tu plan cambia contigo</h2><p>Modifica tu objetivo, actividad, comidas, gustos, alergias, tiempo de cocina o estilo de VITACOACH. Recalcularemos tus planes al guardar.</p></div><IonButton fill="outline" onClick={() => setEditingProfile(true)}><IonIcon slot="start" icon={refreshOutline} />Actualizar mis respuestas</IonButton></section>
    {health.supported && <section className="healthkit-card"><header><span><IonIcon icon={heartOutline} /></span><div><p className="eyebrow">Apple Health</p><h2>{health.summary ? 'Tu actividad y descanso, con más contexto' : 'Conecta la app Salud del iPhone'}</h2></div></header>{health.summary ? <div className="healthkit-stats"><article><IonIcon icon={walkOutline} /><small>Pasos hoy</small><strong>{health.summary.stepsToday?.toLocaleString(uiLocale()) ?? '—'}</strong></article><article><IonIcon icon={analyticsOutline} /><small>Calorías activas</small><strong>{health.summary.activeCaloriesToday ?? '—'} <b>kcal</b></strong></article><article><IonIcon icon={heartOutline} /><small>Frecuencia en reposo</small><strong>{health.summary.restingHeartRate ?? '—'} <b>lpm</b></strong></article><article><IonIcon icon={moonOutline} /><small>Último sueño</small><strong>{health.summary.sleepEntries[0] ? `${Math.floor(health.summary.sleepEntries[0].durationMinutes / 60)}h ${health.summary.sleepEntries[0].durationMinutes % 60}m` : '—'}</strong></article></div> : <p>VITAMATE solicita permisos separados para pasos, entrenamientos, energía activa, frecuencia en reposo y sueño. Si omites uno, los demás siguen funcionando.</p>}<IonButton fill={health.summary ? 'outline' : 'solid'} className={health.summary ? undefined : 'primary-button'} disabled={health.busy} onClick={() => runCloud(health.summary?.workoutsRequested ? health.refresh : health.connect)}>{health.busy ? <IonSpinner /> : <><IonIcon slot="start" icon={health.summary ? syncOutline : heartOutline} />{health.summary ? 'Actualizar desde Salud' : 'Conectar Apple Health'}</>}</IonButton>{health.message && <p className="cloud-message">{health.message}</p>}</section>}
    <section className="cloud-card"><header><span><IonIcon icon={cloud.email ? cloudDoneOutline : cloudOfflineOutline} /></span><div><p className="eyebrow">Cuenta y respaldo</p><h2>{cloud.email ? 'Tus datos están respaldados' : 'Protege tu historial en la nube'}</h2></div></header>{!cloud.configured ? <div className="cloud-warning"><strong>Respaldo no disponible</strong><p>Tus registros siguen guardados en este dispositivo.</p></div> : cloud.email ? <div className="cloud-session"><p>Sesión iniciada como <strong>{cloud.email}</strong>.</p><div><IonButton className="primary-button" disabled={cloud.busy} onClick={() => runCloud(onSyncCloud)}>{cloud.busy ? <IonSpinner /> : <><IonIcon slot="start" icon={syncOutline} />Sincronizar ahora</>}</IonButton><IonButton fill="clear" color="medium" disabled={cloud.busy} onClick={() => runCloud(onSignOutCloud)}><IonIcon slot="start" icon={logOutOutline} />Cerrar sesión</IonButton></div></div> : <form className="cloud-login" onSubmit={submitEmail}><p>Recibirás un enlace seguro por correo; no necesitas contraseña.</p><label className="field"><span>Correo electrónico</span><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@correo.com" /></label><IonButton type="submit" className="primary-button" disabled={cloud.busy}>{cloud.busy ? <IonSpinner /> : <><IonIcon slot="start" icon={mailOutline} />Enviar enlace</>}</IonButton></form>}{cloud.message && <p className="cloud-message">{cloud.message}</p>}</section>
  </main></IonContent><IonModal isOpen={sleepOpen} onDidDismiss={() => setSleepOpen(false)} className="sleep-modal"><form className="modal-card sleep-form" onSubmit={submitSleep}><header><div><p className="eyebrow">Registro manual</p><h2>¿Cómo dormiste?</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setSleepOpen(false)}><IonIcon icon={closeOutline} /></button></header><label className="field"><span>Hora de dormir</span><input type="datetime-local" value={sleepStart} onChange={(event) => setSleepStart(event.target.value)} required /></label><label className="field"><span>Hora de despertar</span><input type="datetime-local" value={sleepEnd} onChange={(event) => setSleepEnd(event.target.value)} required /></label><label className="field"><span>Calidad percibida · {sleepQuality}/5</span><input type="range" min="1" max="5" step="1" value={sleepQuality} onChange={(event) => setSleepQuality(Number(event.target.value))} /></label><IonButton type="submit" expand="block" className="primary-button">Guardar descanso</IonButton></form></IonModal><IonModal isOpen={editingProfile} onDidDismiss={() => setEditingProfile(false)}>{snapshot.profile && <ProfileEditor profile={snapshot.profile} onSave={(profile) => { onUpdateProfile(profile); setMessage('Perfil actualizado y planes recalculados.'); }} onClose={() => setEditingProfile(false)} />}</IonModal><IonToast isOpen={Boolean(message)} message={message} duration={3000} onDidDismiss={() => setMessage('')} /></IonPage>;
};
export default Progreso;
