import { errorText } from '../services/errorText';
import { useEffect, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage } from '@ionic/react';
import { Link } from 'react-router-dom';
import { chevronBack, chevronForward, notificationsOutline } from 'ionicons/icons';
import { isTime, METRIC_UNITS, nudgeLevel, routineFor, type MeasurementUnits, type RoutineSchedule } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import { Segmented } from '../components/MeasureInputs';
import { PermissionSettings } from '../components/Permissions';
import { RoutineEditor, Switch } from '../components/RoutineEditor';
import type { ThemePreference } from '../config/appFeatures';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import type { LanguagePreference } from '../state/language';
import type { CycleAccess } from '../state/useCycle';
import type { PrivateLog } from '../state/usePrivate';
import { canLock, unlock } from '../services/deviceLock';
import { notificationPermission } from '../services/reminders';
import { phraseOn, setPhraseOn } from '../components/DailyPhrase';

interface Props {
  log: PrivateLog;
  cycle: CycleAccess;
  snapshot: VitamateSnapshot;
  theme: ThemePreference;
  onSetTheme(theme: ThemePreference): void;
  language: LanguagePreference;
  onSetLanguage(language: LanguagePreference): void;
  onSaveRoutine(routine: RoutineSchedule): void;
  onSaveMeasurement(units: MeasurementUnits): void;
  onSavePreferences(changes: Partial<AppPreferences>): void;
  onEnableNotifications(): Promise<unknown>;
  onConnectHealth(): Promise<unknown>;
  onTour(): void;
}

const NOTICES: Array<[Exclude<keyof RoutineSchedule['notices'], 'motivationTime' | 'nudges'>, string, string]> = [
  ['meals', 'Comidas', 'A la hora de cada una, si aún no la registras'],
  ['training', 'Entrenamiento', 'A tu hora y una vez más si no has empezado'],
  ['motivation', 'Frase del día', 'Un empujón para arrancar'],
  ['followUp', 'Seguimiento', 'Cierre del día, racha en juego y si dejas de entrar'],
];
/** Cuánto insiste el servidor. El orden es el nivel que se guarda. */
const NUDGES: Array<[string, string]> = [
  ['No', 'Sólo llegan tus recordatorios, mensajes y llamadas'],
  ['Suave', 'Uno al día como mucho'],
  ['Activo', 'Hasta tres al día: tu racha, tu turno y lo que dejaste a medias'],
  ['Constante', 'Hasta cinco al día. Pico no se rinde'],
];

const Ajustes = ({ snapshot, log, cycle, theme, onSetTheme, language, onSetLanguage, onSaveRoutine, onSaveMeasurement, onSavePreferences, onEnableNotifications, onConnectHealth, onTour }: Props) => {
  const [phrase, setPhrase] = useState(phraseOn);
  const profile = snapshot.profile!;
  const routine = routineFor(profile);
  const units = profile.measurement ?? METRIC_UNITS;
  const [permission, setPermission] = useState<'granted' | 'denied' | 'prompt' | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const check = () => void notificationPermission().then(setPermission).catch(() => undefined);
    check();
    window.addEventListener('vitamate:native-resume', check);
    return () => window.removeEventListener('vitamate:native-resume', check);
  }, []);
  // Entrar a verlo ya cuenta como revisado, aunque el horario sugerido le quede bien.
  useEffect(() => {
    if (!snapshot.preferences.routineReviewed) onSaveRoutine(routine);
    // Dependencias a propósito: solo al abrir.
  }, []);

  const enable = async () => {
    try { await onEnableNotifications(); setMessage(''); }
    catch (error) { setMessage(errorText(error, 'No pudimos activar los avisos.')); }
    setPermission(await notificationPermission().catch(() => 'denied' as const));
  };
  const setUnit = <K extends keyof MeasurementUnits>(key: K, value: MeasurementUnits[K]) => onSaveMeasurement({ ...units, [key]: value });
  const setNotice = (changes: Partial<RoutineSchedule['notices']>) => onSaveRoutine({ ...routine, notices: { ...routine.notices, ...changes } });

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell settings-page">
    <header className="app-header"><BrandMark compact /><Link to="/hoy" className="back-link"><IonIcon icon={chevronBack} />Hoy</Link></header>
    <section className="page-title"><h1>Ajustes</h1></section>

    <section><h2>Tus horarios</h2><RoutineEditor value={routine} onChange={onSaveRoutine} /></section>

    <section><h2>Avisos</h2>
      {permission !== null && permission !== 'granted' && <div className="settings-permission"><IonIcon icon={notificationsOutline} /><div><strong>Los avisos están apagados</strong><p>{permission === 'denied' ? 'Actívalos en Configuración del iPhone, en Notificaciones, VITAMATE.' : 'Sin permiso no podemos recordarte tus horarios.'}</p></div>{permission === 'prompt' && <button type="button" onClick={() => void enable()}>Activar</button>}</div>}
      {message && <p className="form-error" role="alert">{message}</p>}
      <div className="settings-group">
        {NOTICES.map(([key, label, hint]) => <div className="settings-row" key={key}><span className="settings-label">{label}<small>{hint}</small></span><Switch checked={routine.notices[key]} label={label} onChange={(value) => setNotice({ [key]: value })} /></div>)}
        {routine.notices.motivation && <div className="settings-row"><span className="settings-label">Hora de la frase</span><input type="time" aria-label="Hora de la frase del día" value={routine.notices.motivationTime} onChange={(event) => { if (isTime(event.target.value)) setNotice({ motivationTime: event.target.value }); }} /></div>}
        <div className="settings-row settings-row--stack nudge-setting"><span className="settings-label">Avisos de Pico y VITAMATE<small>{NUDGES[nudgeLevel(routine)][1]}</small></span><Segmented label="Avisos de Pico y VITAMATE" value={String(nudgeLevel(routine))} options={NUDGES.map(([name], level): [string, string] => [String(level), name])} onChange={(value) => setNotice({ nudges: Number(value) as 0 | 1 | 2 | 3 })} /></div>
        <Link className="settings-row settings-row--link" to="/recordatorios"><span className="settings-label">Agua, medicamentos y otros</span><IonIcon icon={chevronForward} /></Link>
      </div>
    </section>

    <section><h2>Entrenamiento</h2>
      <div className="settings-group"><div className="settings-row"><span className="settings-label">Contar cada repetición<small>Apagado, marcas la serie completa con un toque</small></span><Switch checked={snapshot.preferences.countEveryRep} label="Contar cada repetición" onChange={(countEveryRep) => onSavePreferences({ countEveryRep })} /></div></div>
    </section>

    <PermissionSettings onNotifications={onEnableNotifications} onHealth={onConnectHealth} />

    {log.adult && <PrivateSettings log={log} />}

    <section><h2>VITACYCLE</h2><div className="settings-group"><Link className="settings-row settings-row--link" to="/calendario/ciclo"><span className="settings-label">{cycle.settings?.on ? 'Abrir VITACYCLE' : 'Ciclo, embarazo y menopausia'}<small>{cycle.settings?.on ? 'Está activo' : 'Privado y opcional, para quien lo necesite'}</small></span><IonIcon icon={chevronForward} /></Link></div></section>

    <section><h2>Unidades</h2>
      <div className="settings-group">
        <div className="settings-row"><span className="settings-label">Peso y cargas</span><Segmented label="Peso y cargas" value={units.weight} options={[['kg', 'kg'], ['lb', 'lb']]} onChange={(value) => setUnit('weight', value)} /></div>
        <div className="settings-row"><span className="settings-label">Alimentos</span><Segmented label="Alimentos" value={units.food} options={[['g', 'g'], ['oz', 'oz']]} onChange={(value) => setUnit('food', value)} /></div>
        <div className="settings-row"><span className="settings-label">Líquidos</span><Segmented label="Líquidos" value={units.volume} options={[['ml', 'ml'], ['floz', 'fl oz']]} onChange={(value) => setUnit('volume', value)} /></div>
        <div className="settings-row"><span className="settings-label">Estatura</span><Segmented label="Estatura" value={units.height} options={[['cm', 'cm'], ['ft', 'ft']]} onChange={(value) => setUnit('height', value)} /></div>
      </div>
      <p className="settings-note">Tu historial se convierte solo, sin perder precisión. La proteína, los carbohidratos y la grasa siguen en gramos, como en las etiquetas.</p>
    </section>

    <section><h2>Idioma</h2><Segmented label="Idioma" value={language} options={[['system', 'Automático'], ['es', 'Español'], ['en', 'English']]} onChange={onSetLanguage} /><p className="settings-note">Automático usa el idioma de tu iPhone. Tus registros se conservan al cambiar.</p></section>

    <section><h2>Apariencia</h2><Segmented label="Tema" value={theme} options={[['system', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']]} onChange={onSetTheme} /><p className="settings-note">Automático sigue el modo de tu iPhone.</p>
      <div className="settings-group"><div className="settings-row"><span className="settings-label">Frase del día<small>Aparece la primera vez que entras cada día</small></span><Switch checked={phrase} label="Frase del día" onChange={(on) => { setPhraseOn(on); setPhrase(on); }} /></div></div></section>

    <section><h2>Ayuda</h2><div className="settings-group"><button type="button" className="settings-row settings-row--link" onClick={onTour}><span className="settings-label">Ver el recorrido<small>Conoce todo lo que puedes hacer</small></span><IonIcon icon={chevronForward} /></button></div></section>
  </main></IonContent></IonPage>;
};

function PrivateSettings({ log }: { log: PrivateLog }) {
  const { settings, entries } = log;
  const [lockable, setLockable] = useState(false);
  const [erasing, setErasing] = useState(false);
  useEffect(() => { void canLock().then(setLockable); }, []);
  // Quitar el candado o apagarlo todo también pide desbloquear.
  const change = async (changes: Partial<typeof settings>) => { if ((!settings.lock && !changes.lock) || await unlock('Cambiar la protección de tu registro privado')) log.set(changes); };
  return <section><h2>Registro íntimo</h2>
    <div className="settings-group">
      <div className="settings-row"><span className="settings-label">Llevar registro<small>Relaciones sexuales como actividad física y salud</small></span><Switch checked={settings.on} label="Llevar registro íntimo" onChange={(on) => void change({ on })} /></div>
      {settings.on && <div className="settings-row"><span className="settings-label">Flama en el calendario<small>Apágala si alguien más ve tu teléfono</small></span><Switch checked={settings.flame} label="Flama en el calendario" onChange={(flame) => void change({ flame })} /></div>}
      {settings.on && lockable && <div className="settings-row"><span className="settings-label">Pedir Face ID o código<small>Para ver o quitar lo registrado</small></span><Switch checked={settings.lock} label="Pedir Face ID o código" onChange={(lock) => void change({ lock })} /></div>}
      {entries.length > 0 && <button type="button" className="settings-row settings-row--link is-danger" onClick={() => void (async () => { if (!settings.lock || await unlock('Borrar tu registro privado')) setErasing(true); })()}><span className="settings-label">Borrar todo el registro</span></button>}
    </div>
    <p className="settings-note">Sólo lo ves tú y se guarda en tu cuenta. No cuenta en rachas, trofeos ni widgets, y VITACOACH no lo ve. Al apagarlo, tus registros se conservan hasta que los borres.</p>
    <IonAlert isOpen={erasing} onDidDismiss={() => setErasing(false)} header="¿Borrar todo el registro íntimo?" message="No se puede recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar todo', role: 'destructive', handler: () => { log.remove(null); } }]} /></section>;
}

export default Ajustes;
