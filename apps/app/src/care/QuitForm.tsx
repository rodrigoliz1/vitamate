import { useState, type ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, closeOutline, medkitOutline } from 'ionicons/icons';
import { localDateKey, parseDecimal, QUIT_ACTIONS, QUIT_KINDS, t, translate, type Quit, type QuitKind } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import { newId } from './actions';
import { HelpLines } from './Help';

const KINDS = Object.keys(QUIT_KINDS) as QuitKind[];
const REASONS = ['Mi salud', 'Mi familia', 'Mi dinero', 'Dormir mejor', 'Sentirme libre', 'Mi trabajo o escuela'];

/** Las sugerencias se guardan en español y se muestran en el idioma de la app. */
export function Chips({ options, value, onToggle, label }: { options: string[]; value: string[]; onToggle(option: string): void; label: string }) {
  return <div className="care-chips" role="group" aria-label={label}>{options.map((option) => <button type="button" key={option} aria-pressed={value.includes(option)} onClick={() => { workoutHaptics.tap(); onToggle(option); }}><span translate="no">{translate(option)}</span></button>)}</div>;
}

const blank = (): Quit => ({ id: newId(), kind: 'cigarettes', name: '', mode: 'quit', startAt: new Date().toISOString(), createdAt: new Date().toISOString(), usualPerDay: null, limitPerDay: null, costPerDay: null, reasons: [], plans: [], supportName: '', supportPhone: '', checkInTime: '21:00', openNotices: false, shareWithCoach: false });

/** Un plan corto, una pregunta a la vez. Si dejarlo de golpe es peligroso, primero va la ayuda médica. */
export function QuitForm({ quit, onSave, onClose }: { quit: Quit | null; onSave(quit: Quit): void; onClose(): void }) {
  const [draft, setDraft] = useState<Quit>(() => quit ?? blank());
  const [step, setStep] = useState(quit ? 1 : 0);
  const [answered, setAnswered] = useState<boolean | null>(quit ? Boolean(quit.medical) : null);
  const [reason, setReason] = useState('');
  const [numbers, setNumbers] = useState({ usual: quit?.usualPerDay?.toString() ?? '', limit: quit?.limitPerDay?.toString() ?? '', cost: quit?.costPerDay?.toString() ?? '' });
  const [error, setError] = useState('');
  const info = QUIT_KINDS[draft.kind];
  const set = (change: Partial<Quit>) => { setError(''); setDraft((current) => ({ ...current, ...change })); };
  const go = (next: number) => { setError(''); setStep(next); document.querySelector('.quit-form')?.closest('.modal-card')?.scrollTo({ top: 0 }); };
  const toggleReason = (text: string) => set({ reasons: draft.reasons.includes(text) ? draft.reasons.filter((item) => item !== text) : [...draft.reasons, text].slice(0, 8) });
  const amount = (text: string) => { const value = parseDecimal(text); return value !== null && Number.isFinite(value) && value >= 0 ? value : null; };
  const howMuch = () => {
    const [usualPerDay, limitPerDay, costPerDay] = [amount(numbers.usual), amount(numbers.limit), amount(numbers.cost)];
    if (draft.kind === 'other' && !draft.name.trim()) return setError('Escribe qué quieres dejar.');
    if (info.risky && answered === null) return setError('Responde la pregunta de seguridad. Es importante.');
    if (draft.mode === 'reduce' && limitPerDay === null) return setError('Escribe tu límite por día.');
    if (draft.mode === 'reduce' && usualPerDay !== null && limitPerDay! >= usualPerDay) return setError('Tu límite debe ser menor a lo que consumes hoy.');
    set({ usualPerDay, limitPerDay: draft.mode === 'reduce' ? limitPerDay : null, costPerDay, medical: Boolean(info.risky && answered) });
    return go(2);
  };
  const setPlan = (trigger: string, action: string) => set({ plans: draft.plans.map((plan) => plan.trigger === trigger ? { ...plan, action } : plan) });
  const steps: ReactNode[] = [
    <><p>Todo lo que escribas aquí es privado.</p><div className="quit-kinds">{KINDS.map((kind) => <button type="button" key={kind} onClick={() => { workoutHaptics.tap(); set({ kind, plans: [], name: '' }); setAnswered(null); go(1); }}>{QUIT_KINDS[kind].label}</button>)}</div></>,
    <>
      {draft.kind === 'other' && <label className="field"><span>¿Qué quieres dejar?</span><input value={draft.name} maxLength={50} onChange={(event) => set({ name: event.target.value })} /></label>}
      {info.risky && <section className="care-safety"><h3><IonIcon icon={medkitOutline} />Primero, tu seguridad</h3><p>{draft.kind === 'alcohol' ? '¿Bebes casi todos los días, o te han dado temblores, sudores, confusión o convulsiones al dejar de beber?' : '¿Lo consumes casi todos los días, o te has sentido muy mal al dejarlo?'}</p><div className="care-choice"><button type="button" aria-pressed={answered === true} onClick={() => setAnswered(true)}>Sí</button><button type="button" aria-pressed={answered === false} onClick={() => setAnswered(false)}>No</button></div>
        {answered && <><p><strong>No lo dejes de golpe.</strong> Con algunas sustancias, suspender de un día para otro puede causar convulsiones y poner en riesgo tu vida. Habla antes con personal médico: hay formas seguras de bajarlo. Aquí te acompañamos mientras tanto.</p><HelpLines /></>}</section>}
      <h3>¿Qué quieres lograr?</h3><div className="care-choice"><button type="button" aria-pressed={draft.mode === 'quit'} onClick={() => set({ mode: 'quit' })}>Dejarlo</button><button type="button" aria-pressed={draft.mode === 'reduce'} onClick={() => set({ mode: 'reduce' })}>Reducirlo</button></div>
      <div className="care-pair"><label className="field"><span>{t`Hoy, ${translate(info.unit ?? 'veces')} al día`}</span><input inputMode="decimal" value={numbers.usual} placeholder="Opcional" onChange={(event) => { setError(''); setNumbers({ ...numbers, usual: event.target.value }); }} /></label>
        {draft.mode === 'reduce' ? <label className="field"><span>Mi límite al día</span><input inputMode="decimal" value={numbers.limit} onChange={(event) => { setError(''); setNumbers({ ...numbers, limit: event.target.value }); }} /></label> : <span />}</div>
      <label className="field"><span>¿Cuánto gastas al día?</span><input inputMode="decimal" value={numbers.cost} placeholder="$ (opcional)" onChange={(event) => setNumbers({ ...numbers, cost: event.target.value })} /></label>
      <label className="field"><span>¿Desde cuándo?</span><input type="date" value={localDateKey(new Date(draft.startAt))} max={localDateKey(new Date(Date.now() + 60 * 86_400_000))} onChange={(event) => { const day = event.target.value; if (day) set({ startAt: day === localDateKey() ? new Date().toISOString() : new Date(`${day}T00:00:00`).toISOString() }); }} /><small>Puede ser hoy, una fecha próxima o el día en que ya empezaste.</small></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" className="pill-button is-primary is-wide" onClick={howMuch}>Continuar</button></>,
    <><h3>¿Por qué quieres hacerlo?</h3><p>Te lo recordaremos cuando lleguen las ganas.</p><Chips label="Razones" options={[...REASONS, ...draft.reasons.filter((item) => !REASONS.includes(item))]} value={draft.reasons} onToggle={toggleReason} />
      <div className="link-field"><input value={reason} maxLength={120} aria-label="Otra razón" placeholder="En tus palabras" enterKeyHint="done" onChange={(event) => setReason(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (reason.trim()) { toggleReason(reason.trim()); setReason(''); } } }} /><button type="button" className="media-round" aria-label="Agregar razón" disabled={!reason.trim()} onClick={() => { toggleReason(reason.trim()); setReason(''); }}><IonIcon icon={addOutline} /></button></div>
      <h3>¿Cuándo te dan más ganas?</h3><Chips label="Momentos" options={info.triggers} value={draft.plans.map(({ trigger }) => trigger)} onToggle={(trigger) => set({ plans: draft.plans.some((plan) => plan.trigger === trigger) ? draft.plans.filter((plan) => plan.trigger !== trigger) : [...draft.plans, { trigger, action: '' }].slice(0, 5) })} />
      <button type="button" className="pill-button is-primary is-wide" onClick={() => go(draft.plans.length ? 3 : 4)}>Continuar</button></>,
    <><p>Decidirlo ahora es más fácil que decidirlo con ganas.</p>{draft.plans.map((plan) => <section className="care-plan" key={plan.trigger}><header><h3>{t`Si pasa esto: ${translate(plan.trigger)}`}</h3><button type="button" aria-label={t`Quitar ${translate(plan.trigger)}`} onClick={() => set({ plans: draft.plans.filter((item) => item !== plan) })}><IonIcon icon={closeOutline} /></button></header><Chips label={plan.trigger} options={QUIT_ACTIONS.slice(0, 6)} value={[plan.action]} onToggle={(action) => setPlan(plan.trigger, action)} /><input aria-label="Lo que haré" value={translate(plan.action)} maxLength={90} placeholder="Entonces yo…" onChange={(event) => setPlan(plan.trigger, event.target.value)} /></section>)}
      <button type="button" className="pill-button is-primary is-wide" onClick={() => { set({ plans: draft.plans.filter(({ action }) => action.trim()) }); go(4); }}>Continuar</button></>,
    <><h3>¿A quién puedes llamar?</h3><p>Una persona de confianza. No le avisamos nada: sólo tendrás su número a la mano.</p>
      <div className="care-pair"><label className="field"><span>Nombre</span><input value={draft.supportName} maxLength={50} autoComplete="off" onChange={(event) => set({ supportName: event.target.value })} /></label><label className="field"><span>Teléfono</span><input type="tel" inputMode="tel" value={draft.supportPhone} maxLength={24} autoComplete="off" onChange={(event) => set({ supportPhone: event.target.value })} /></label></div>
      <div className="settings-group"><div className="settings-row"><span className="social-setting"><strong>Preguntarme cada noche</strong><small>Un toque para cerrar el día.</small></span>{draft.checkInTime && <input type="time" aria-label="Hora de la pregunta" value={draft.checkInTime} onChange={(event) => set({ checkInTime: event.target.value || null })} />}<button type="button" role="switch" aria-checked={Boolean(draft.checkInTime)} aria-label="Preguntarme cada noche" className="switch" onClick={() => set({ checkInTime: draft.checkInTime ? null : '21:00' })}><i /></button></div>
        <div className="settings-row"><span className="social-setting"><strong>Mostrar de qué se trata</strong><small>{draft.openNotices ? 'Los avisos y el inicio dicen el nombre.' : 'Los avisos y el inicio no dicen qué estás dejando.'}</small></span><button type="button" role="switch" aria-checked={draft.openNotices} aria-label="Mostrar de qué se trata" className="switch" onClick={() => set({ openNotices: !draft.openNotices })}><i /></button></div>
        <div className="settings-row"><span className="social-setting"><strong>Contarle a VITACOACH</strong><small>Para que te acompañe con tu plan. Apagado, no lo sabe.</small></span><button type="button" role="switch" aria-checked={draft.shareWithCoach} aria-label="Contarle a VITACOACH" className="switch" onClick={() => set({ shareWithCoach: !draft.shareWithCoach })}><i /></button></div></div>
      <button type="button" className="pill-button is-primary is-wide" onClick={() => onSave(draft)}>{quit ? 'Guardar' : 'Empezar'}</button></>,
  ];
  const titles = ['¿Qué quieres dejar?', translate(info.label), 'Tus razones', 'Tu plan', 'Tu apoyo'];
  return <SheetFrame title={titles[step]} onClose={onClose}><div className="quit-form"><div className="care-steps" aria-hidden="true">{titles.map((title, index) => <i key={title} className={index <= step ? 'is-on' : ''} />)}</div>{steps[step]}
    {step > (quit ? 1 : 0) && <button type="button" className="text-button" onClick={() => go(step === 4 && !draft.plans.length ? 2 : step - 1)}>Regresar</button>}</div></SheetFrame>;
}
