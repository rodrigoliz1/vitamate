import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage } from '@ionic/react';
import { Link } from 'react-router-dom';
import { chevronBack, chevronForward, notificationsOutline } from 'ionicons/icons';
import { isTime, METRIC_UNITS, routineFor, type MeasurementUnits, type RoutineSchedule } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import { Segmented } from '../components/MeasureInputs';
import { RoutineEditor, Switch } from '../components/RoutineEditor';
import type { ThemePreference } from '../config/appFeatures';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import type { LanguagePreference } from '../state/language';
import { notificationPermission } from '../services/reminders';

interface Props {
  snapshot: VitamateSnapshot;
  theme: ThemePreference;
  onSetTheme(theme: ThemePreference): void;
  language: LanguagePreference;
  onSetLanguage(language: LanguagePreference): void;
  onSaveRoutine(routine: RoutineSchedule): void;
  onSaveMeasurement(units: MeasurementUnits): void;
  onSavePreferences(changes: Partial<AppPreferences>): void;
  onEnableNotifications(): Promise<unknown>;
}

const NOTICES: Array<[Exclude<keyof RoutineSchedule['notices'], 'motivationTime'>, string, string]> = [
  ['meals', 'Comidas', 'A la hora de cada una, si aún no la registras'],
  ['training', 'Entrenamiento', 'A tu hora y una vez más si no has empezado'],
  ['motivation', 'Frase del día', 'Un empujón para arrancar'],
  ['followUp', 'Seguimiento', 'Cierre del día, racha en juego y si dejas de entrar'],
];

const Ajustes = ({ snapshot, theme, onSetTheme, language, onSetLanguage, onSaveRoutine, onSaveMeasurement, onSavePreferences, onEnableNotifications }: Props) => {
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
    catch (error) { setMessage(error instanceof Error ? error.message : 'No pudimos activar los avisos.'); }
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
        <Link className="settings-row settings-row--link" to="/recordatorios"><span className="settings-label">Agua, medicamentos y otros</span><IonIcon icon={chevronForward} /></Link>
      </div>
    </section>

    <section><h2>Entrenamiento</h2>
      <div className="settings-group"><div className="settings-row"><span className="settings-label">Contar cada repetición<small>Apagado, marcas la serie completa con un toque</small></span><Switch checked={snapshot.preferences.countEveryRep} label="Contar cada repetición" onChange={(countEveryRep) => onSavePreferences({ countEveryRep })} /></div></div>
    </section>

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

    <section><h2>Apariencia</h2><Segmented label="Tema" value={theme} options={[['system', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']]} onChange={onSetTheme} /><p className="settings-note">Automático sigue el modo de tu iPhone.</p></section>
  </main></IonContent></IonPage>;
};

export default Ajustes;
