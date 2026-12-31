import { useState, type ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { checkmarkCircle, cloudOutline, eyeOffOutline, lockClosedOutline, trashOutline } from 'ionicons/icons';
import { CATEGORIES, categoriesFor, CONSENT_VERSION, CONTRACEPTIVES, CYCLE_MODES, defaultSettings, isDayKey, periodDays, shiftDay, t, type CategoryId, type Contraceptive, type CycleMode, type CycleReminder, type Regularity } from '@vitamate/domain';
import { newId } from '../care/actions';
import { Switch } from '../components/RoutineEditor';
import { notificationPermission } from '../services/reminders';
import { workoutHaptics } from '../services/workoutActivity';
import type { CycleAccess } from '../state/useCycle';
import { CycleHealth, healthSupported } from './health';
import { modesFor, PregnancyForm } from './Forms';
import { SheetFrame } from '../social/ui';

export function Intro({ again, onStart, onHide }: { again: boolean; onStart(): void; onHide?(): void }) {
  return <section className="cyc-intro">
    <div className="cyc-mark" aria-hidden="true">{[3, 5, 4, 2, 1, 1, 1, 2, 1, 1, 2, 1, 1, 2, 3, 5, 4].map((size, index) => <i key={index} style={{ height: `${20 + size * 12}%` }} className={index < 3 ? 'is-sure' : index > 13 ? 'is-likely' : ''} />)}</div>
    <h2>{again ? 'Tu historial sigue aquí' : 'Entiende tu cuerpo, a tu ritmo'}</h2>
    <p>{again ? 'Lo apagaste, pero no se borró nada. Actívalo y continúa donde lo dejaste.' : 'Sigue tu ciclo, un embarazo, el posparto o la menopausia. Tú decides qué anotar y qué no.'}</p>
    <ul><li><IonIcon icon={lockClosedOutline} />Sólo lo ves tú. No aparece en Social, rachas, trofeos ni widgets.</li><li><IonIcon icon={eyeOffOutline} />No se usa para anuncios, y VITACOACH no lo ve si no se lo permites.</li><li><IonIcon icon={trashOutline} />Puedes descargarlo o borrarlo todo cuando quieras.</li></ul>
    <button type="button" className="pill-button is-primary is-wide" onClick={onStart}>{again ? 'Volver a activar' : 'Conocer VITACYCLE'}</button>
    {onHide && <button type="button" className="text-button" onClick={onHide}>Ahora no</button>}
    <p className="social-note">Es una herramienta de registro. No diagnostica, no sustituye una consulta y no sirve como método anticonceptivo.</p></section>;
}

type Step = 'consent' | 'goal' | 'last' | 'length' | 'method' | 'birth' | 'track' | 'extras';
const LENGTHS = [21, 23, 25, 26, 27, 28, 29, 30, 31, 32, 34, 36, 40, 45];

/** Una pregunta por pantalla, y todas se pueden saltar menos la autorización. */
export function Setup({ cycle, onClose }: { cycle: CycleAccess; onClose(): void }) {
  const { adult, today } = cycle;
  const [mode, setMode] = useState<CycleMode>('cycle');
  const [step, setStep] = useState<Step>('consent');
  const [last, setLast] = useState('');
  const [periodLength, setPeriodLength] = useState<number | null>(null);
  const [length, setLength] = useState<number | null>(null);
  const [regularity, setRegularity] = useState<Regularity>('unknown');
  const [method, setMethod] = useState<Contraceptive | null>(null);
  const [birth, setBirth] = useState('');
  const [feeding, setFeeding] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState<CategoryId[]>([]);
  const [remind, setRemind] = useState({ period: false, log: false });
  const [health, setHealth] = useState(false);
  const [error, setError] = useState('');
  const cyclic = mode === 'cycle' || mode === 'conceive' || mode === 'perimenopause';
  const steps: Step[] = ['consent', 'goal', ...(cyclic ? ['last', 'length'] as Step[] : []), ...(mode === 'postpartum' ? ['birth'] as Step[] : []), ...(adult && CATEGORIES.contraception.modes!.includes(mode) ? ['method'] as Step[] : []), 'track', 'extras'];
  const index = steps.indexOf(step);
  const next = () => { workoutHaptics.tap(); setError(''); setStep(steps[index + 1]); };

  const finish = async () => {
    const wants = (['period', 'log'] as const).filter((kind) => remind[kind] && (kind !== 'period' || cyclic));
    const allowed = wants.length > 0 && await notificationPermission(true).catch(() => 'denied') === 'granted';
    const reminders: CycleReminder[] = allowed ? wants.map((kind) => ({ id: newId(), kind, on: true, time: kind === 'period' ? '09:00' : '20:30', ...(kind === 'period' ? { before: 2 } : {}) })) : [];
    let reads = false;
    if (health) { reads = await CycleHealth.authorize({ read: true, write: false }).then(({ asked }) => asked, () => false); if (reads) cycle.consent('health_read', true); }
    cycle.consent('storage', true);
    cycle.set({ ...defaultSettings(today), consent: { at: new Date().toISOString(), version: CONSENT_VERSION }, cycleDays: length, periodDays: periodLength, regularity, methods: method && method !== 'none' ? [{ method, from: today }] : [], hidden: [...hidden, ...(feeding === false ? ['feeding' as const] : [])], reminders, health: { read: reads, write: false } });
    if (cyclic && isDayKey(last) && last <= today) cycle.saveDays(periodDays(cycle.records, last, [shiftDay(last, (periodLength ?? 1) - 1), today].sort()[0]));
    if (mode === 'postpartum' && isDayKey(birth) && birth <= today) cycle.save('pregnancy', newId(), { confirmed: birth, basis: 'due', due: birth, endedAt: birth, ending: 'birth' });
    workoutHaptics.done();
    // El embarazo se confirma aparte, con su fecha.
    if (mode === 'pregnancy') { cycle.setMode('cycle'); setPregnancy(true); } else { cycle.setMode(mode); onClose(); }
  };
  const [pregnancy, setPregnancy] = useState(false);
  if (pregnancy) return <PregnancyForm cycle={cycle} onClose={onClose} />;

  const body: Record<Step, ReactNode> = {
    consent: <><h3>Antes de empezar</h3>
      <p>Vas a anotar datos de salud muy personales. Para guardarlos necesitamos tu permiso:</p>
      <ul className="cyc-terms"><li><IonIcon icon={lockClosedOutline} /><span><strong>Qué guardamos</strong>Lo que tú registres: ciclo, síntomas, ánimo, vida sexual, embarazo, medicamentos y notas.</span></li><li><IonIcon icon={cloudOutline} /><span><strong>Dónde</strong>En este dispositivo y, cifrado, en tu cuenta para que no se pierda. En iPhone no entra a iCloud.</span></li><li><IonIcon icon={eyeOffOutline} /><span><strong>Para qué</strong>Sólo para mostrarte tu calendario, estimaciones y análisis. VITACOACH y Apple Health se autorizan aparte.</span></li><li><IonIcon icon={trashOutline} /><span><strong>Cuándo se borra</strong>Cuando tú quieras, desde los ajustes de VITACYCLE, o al eliminar tu cuenta.</span></li></ul></>,
    goal: <><h3>¿Qué quieres seguir?</h3><div className="cyc-options" role="radiogroup" aria-label="Modalidad">{modesFor(adult).map((item) => <button type="button" role="radio" key={item} aria-checked={mode === item} onClick={() => { workoutHaptics.tap(); setMode(item); }}><span><strong>{CYCLE_MODES[item].name}</strong><small>{CYCLE_MODES[item].hint}</small></span><IonIcon icon={checkmarkCircle} /></button>)}</div><p className="social-note">Lo puedes cambiar después sin perder nada.</p></>,
    last: <><h3>¿Cuándo empezó tu último periodo?</h3><label className="field"><span>Primer día</span><input type="date" max={today} min={shiftDay(today, -400)} value={last} onChange={(event) => setLast(event.target.value)} /></label>
      <h3>¿Cuántos días te dura?</h3><div className="cyc-chips" role="radiogroup" aria-label="Duración del periodo">{[2, 3, 4, 5, 6, 7, 8].map((days) => <button type="button" role="radio" className="cyc-chip" key={days} aria-checked={periodLength === days} aria-pressed={periodLength === days} onClick={() => setPeriodLength(periodLength === days ? null : days)}>{t`${days} días`}</button>)}</div></>,
    length: <><h3>¿Cada cuánto te baja?</h3><p>Del primer día de un periodo al primer día del siguiente. Si no lo sabes, lo iremos aprendiendo.</p><div className="cyc-chips" role="radiogroup" aria-label="Duración del ciclo">{LENGTHS.map((days) => <button type="button" role="radio" className="cyc-chip" key={days} aria-checked={length === days} aria-pressed={length === days} onClick={() => setLength(length === days ? null : days)}>{days}</button>)}</div>
      <h3>¿Suele ser parecido cada mes?</h3><div className="cyc-chips" role="radiogroup" aria-label="Regularidad">{([['regular', 'Sí, casi igual'], ['irregular', 'No, cambia mucho'], ['unknown', 'No lo sé']] as const).map(([value, name]) => <button type="button" role="radio" className="cyc-chip" key={value} aria-checked={regularity === value} aria-pressed={regularity === value} onClick={() => setRegularity(value)}>{name}</button>)}</div></>,
    method: <><h3>¿Usas algún anticonceptivo?</h3><p>Las hormonas cambian el sangrado y lo que se puede estimar.</p><div className="cyc-chips" role="radiogroup" aria-label="Anticonceptivo">{(Object.keys(CONTRACEPTIVES) as Contraceptive[]).map((item) => <button type="button" role="radio" className="cyc-chip" key={item} aria-checked={method === item} aria-pressed={method === item} onClick={() => setMethod(method === item ? null : item)}>{CONTRACEPTIVES[item]}</button>)}</div></>,
    birth: <><h3>¿Cuándo nació tu bebé?</h3><label className="field"><span>Fecha</span><input type="date" max={today} value={birth} onChange={(event) => setBirth(event.target.value)} /></label><h3>¿Estás dando pecho?</h3><div className="cyc-chips" role="radiogroup" aria-label="Lactancia">{([[true, 'Sí'], [false, 'No']] as const).map(([value, name]) => <button type="button" role="radio" className="cyc-chip" key={name} aria-checked={feeding === value} aria-pressed={feeding === value} onClick={() => setFeeding(value)}>{name}</button>)}</div></>,
    track: <><h3>¿Qué quieres ver al registrar?</h3><p>Quita lo que no te interese. Lo cambias cuando quieras.</p><div className="cyc-chips">{categoriesFor(mode, adult).map((id) => <button type="button" className="cyc-chip" key={id} aria-pressed={!hidden.includes(id)} onClick={() => setHidden(hidden.includes(id) ? hidden.filter((item) => item !== id) : [...hidden, id])}>{CATEGORIES[id].name}</button>)}</div></>,
    extras: <><h3>Últimos detalles</h3><div className="settings-group">
      {cyclic && <div className="settings-row"><span className="settings-label">Avisarme del periodo estimado<small>Dos días antes</small></span><Switch checked={remind.period} label="Avisarme del periodo estimado" onChange={(period) => setRemind({ ...remind, period })} /></div>}
      <div className="settings-row"><span className="settings-label">Recordarme registrar<small>Cada noche, a las 8:30</small></span><Switch checked={remind.log} label="Recordarme registrar" onChange={(log) => setRemind({ ...remind, log })} /></div>
      {healthSupported && <div className="settings-row"><span className="settings-label">Traer datos de Apple Health<small>Ciclo, temperatura, flujo y pruebas que autorices</small></span><Switch checked={health} label="Traer datos de Apple Health" onChange={setHealth} /></div>}</div>
      <p className="social-note">Los avisos no dicen de qué tratan en la pantalla bloqueada. VITACOACH empieza sin acceso; lo decides en los ajustes de VITACYCLE.</p></>,
  };
  const check = () => { if (step === 'last' && last && (!isDayKey(last) || last > today)) return setError('Esa fecha todavía no llega.'); if (step === 'birth' && birth && birth > today) return setError('Esa fecha todavía no llega.'); if (index === steps.length - 1) return void finish(); return next(); };
  return <SheetFrame title="VITACYCLE" onClose={onClose}><div className="cyc-form cyc-setup" key={step}>
    <div className="cyc-steps" role="progressbar" aria-label="Avance" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1}>{steps.map((item, place) => <i key={item} className={place <= index ? 'is-on' : ''} />)}</div>
    {body[step]}{error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-primary is-wide" onClick={check}>{step === 'consent' ? 'Acepto y continúo' : index === steps.length - 1 ? 'Empezar' : 'Continuar'}</button>
    {step !== 'consent' && step !== 'goal' && index < steps.length - 1 && <button type="button" className="text-button" onClick={() => { if (step === 'last') { setLast(''); setPeriodLength(null); } if (step === 'length') { setLength(null); setRegularity('unknown'); } if (step === 'method') setMethod(null); if (step === 'birth') { setBirth(''); setFeeding(null); } next(); }}>{step === 'track' ? 'Omitir' : 'No lo sé o prefiero no decirlo'}</button>}
    {index > 0 && <button type="button" className="text-button" onClick={() => setStep(steps[index - 1])}>Atrás</button>}
  </div></SheetFrame>;
}
