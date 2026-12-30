import { useState, type FormEvent } from 'react';
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { checkmarkCircle, lockClosed, medkitOutline } from 'ionicons/icons';
import { COMFORTS, FINISHES, intimacyAdvice, intimacyKcal, NEXT_STEPS, PROTECTIONS, t, translate, uiLocale, type Comfort, type EffortLevel, type Finish, type IntimacyEntry, type NextStep, type Protection, type SocialPerson } from '@vitamate/domain';
import { Switch } from '../components/RoutineEditor';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import { dateError, EffortPicker, MinutesField, startAt, toLocalInput } from '../social/ActivityForm';
import { SheetFrame, useSubmit } from '../social/ui';
import type { PrivateLog } from '../state/usePrivate';

function Pick<K extends string>({ label, options, value, onChange }: { label: string; options: Record<K, string>; value: K | null; onChange(value: K | null): void }) {
  return <fieldset><legend>{label}</legend><div className="care-chips" role="group" aria-label={label}>{(Object.keys(options) as K[]).map((key) => <button type="button" key={key} aria-pressed={value === key} onClick={() => { workoutHaptics.tap(); onChange(value === key ? null : key); }}>{options[key]}</button>)}</div></fieldset>;
}

/** Registro íntimo. Sólo tiempo e intensidad son obligatorios; lo demás es para quien quiera llevarlo. */
export function IntimacyForm({ log, entry, day, partner, onClose, onSaved }: { log: PrivateLog; entry?: IntimacyEntry; day?: string; /** Desde un chat: se le comparte a esta persona. */ partner?: Pick<SocialPerson, 'id' | 'name'>; onClose(): void; onSaved?(entry: IntimacyEntry): void }) {
  const [id] = useState(() => entry?.id ?? crypto.randomUUID());
  const [at, setAt] = useState(() => entry ? toLocalInput(new Date(entry.at)) : startAt(day));
  const [minutes, setMinutes] = useState(entry ? String(entry.minutes) : '');
  const [intensity, setIntensity] = useState<EffortLevel | null>(entry?.intensity ?? null);
  const [safe, setSafe] = useState<boolean | null>(entry?.protected ?? null);
  const [methods, setMethods] = useState<Protection[]>(entry?.methods ?? []);
  const [finish, setFinish] = useState<Finish | null>(entry?.finish ?? null);
  const [next, setNext] = useState<NextStep | null>(entry?.next ?? null);
  const [comfort, setComfort] = useState<Comfort | null>(entry?.comfort ?? null);
  const [note, setNote] = useState(entry?.note ?? '');
  const [shareWith, setShareWith] = useState<string | null>(partner?.id ?? null);
  const [saved, setSaved] = useState<IntimacyEntry | null>(null);
  const { busy, error, setError, submit } = useSubmit();
  const count = Number(minutes);
  const kcal = intensity && count ? intimacyKcal(intensity, log.weightKg, count) : 0;
  const people = partner ? [partner] : entry ? [] : log.couples;
  const other = people.find((person) => person.id === shareWith);

  if (saved) {
    const advice = intimacyAdvice(saved);
    return <SheetFrame title="Guardado" onClose={onClose}><div className="activity-form">
      <p className="intimate-saved"><IonIcon icon={checkmarkCircle} /><span><strong>{t`${saved.minutes} min · ${saved.kcal} kcal`}</strong><small>{saved.shared ? t`Quedó en tu calendario. ${saved.shared.name} ve sólo la fecha, el tiempo y la intensidad.` : 'Quedó en tu calendario. Sólo lo ves tú.'}</small></span></p>
      {advice.length > 0 && <section className="intimate-advice"><h3><IonIcon icon={medkitOutline} />Bueno saberlo</h3>{advice.map((line) => <p key={line}>{line}</p>)}<small>Información general, no sustituye una consulta. Anticoncepción de emergencia según la <a href="https://www.who.int/news-room/fact-sheets/detail/emergency-contraception" target="_blank" rel="noopener noreferrer">OMS</a>.</small></section>}
      <IonButton expand="block" className="primary-button" onClick={onClose}>Listo</IonButton></div></SheetFrame>;
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!count) return setError('Escribe cuántos minutos duró.');
    if (!intensity) return setError('Elige la intensidad para calcular bien.');
    const wrong = dateError(at);
    if (wrong) return setError(wrong);
    const when = new Date(at).toISOString();
    if (other && Date.now() - Date.parse(when) > 60 * 86_400_000) return setError('Sólo se puede compartir lo de los últimos dos meses.');
    const item: IntimacyEntry = { id, at: when, minutes: count, intensity, kcal, protected: safe, methods: safe ? methods : [], finish: safe === false ? finish : null, next: safe === false ? next : null, comfort, note: note.trim(),
      ...(other ? { shared: { id, name: other.name } } : entry?.shared ? { shared: entry.shared } : {}), createdAt: entry?.createdAt ?? new Date().toISOString() };
    return void submit(async () => {
      if (other) await networkApi.sharePrivate(other.id, { id, at: when, minutes: count, intensity });
      if (!log.settings.on) log.set({ on: true });
      log.save(item);
      workoutHaptics.done();
      onSaved?.(item);
      setSaved(item);
    });
  };
  return <SheetFrame title={entry ? 'Editar registro' : 'Registro íntimo'} onClose={onClose}><form className="activity-form" onSubmit={save}>
    <p className="private-note"><IonIcon icon={lockClosed} />Es privado. No aparece en Amigos, rachas ni widgets, y VITACOACH no lo ve.</p>
    <MinutesField value={minutes} max={600} onChange={(value) => { setError(''); setMinutes(value); }} />
    <EffortPicker label="Intensidad" value={intensity} onChange={(value) => { setError(''); setIntensity(value); }} />
    {kcal > 0 && <p className="activity-estimate"><strong>{t`${kcal.toLocaleString(uiLocale())} kcal`}</strong><span>Estimación con tu peso, sin contar lo que gastas en reposo.</span></p>}
    <label className="field"><span>¿Cuándo?</span><input type="datetime-local" value={at} max={toLocalInput(new Date())} onChange={(event) => { setError(''); setAt(event.target.value); }} /></label>
    <fieldset><legend>¿Usaron anticonceptivo o protección?</legend><div className="segmented" role="group" aria-label="Anticonceptivo o protección">{([true, false, null] as const).map((value) => <button type="button" key={String(value)} className={safe === value ? 'is-active' : ''} aria-pressed={safe === value} onClick={() => setSafe(value)}>{value === null ? 'Sin anotar' : value ? 'Sí' : 'No'}</button>)}</div></fieldset>
    {safe && <fieldset><legend>¿Cuál?</legend><div className="care-chips" role="group" aria-label="Método">{(Object.keys(PROTECTIONS) as Protection[]).map((key) => <button type="button" key={key} aria-pressed={methods.includes(key)} onClick={() => setMethods(methods.includes(key) ? methods.filter((item) => item !== key) : [...methods, key])}>{PROTECTIONS[key]}</button>)}</div></fieldset>}
    {safe === false && <><Pick label="¿Dónde terminó?" options={FINISHES} value={finish} onChange={setFinish} /><Pick label="¿Qué sigue?" options={NEXT_STEPS} value={next} onChange={setNext} /></>}
    <Pick label="¿Cómo te sentiste?" options={COMFORTS} value={comfort} onChange={setComfort} />
    <label className="field"><span>Nota</span><textarea rows={2} maxLength={300} value={note} placeholder="Opcional" onChange={(event) => setNote(event.target.value)} /></label>
    {partner ? <p className="social-note">{log.couples.some((person) => person.id === partner.id) ? t`A ${partner.name} le llega sólo la fecha, el tiempo y la intensidad.` : t`${partner.name} tiene que aceptarlo. Le llega sólo la fecha, el tiempo y la intensidad.`}</p>
      : people.map((person) => <div key={person.id} className="settings-group"><div className="settings-row"><span className="settings-label">{t`Compartir con ${person.name}`}<small>Sólo fecha, tiempo e intensidad</small></span><Switch checked={shareWith === person.id} label={t`Compartir con ${person.name}`} onChange={(on) => setShareWith(on ? person.id : null)} /></div></div>)}
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton type="submit" expand="block" className="primary-button" disabled={busy}>{busy ? <IonSpinner /> : partner ? 'Guardar y compartir' : 'Guardar'}</IonButton>
    <p className="intimate-help">Si algo pasó sin tu consentimiento, no fue tu culpa. En una emergencia llama al 911; un centro de salud puede atenderte en los primeros días.</p>
  </form></SheetFrame>;
}

export const intimacySummary = (entry: IntimacyEntry): string => [entry.protected === null ? '' : entry.protected ? entry.methods.map((key) => translate(PROTECTIONS[key])).join(', ') || translate('Con protección') : [translate('Sin protección'), entry.finish && translate(FINISHES[entry.finish])].filter(Boolean).join(', '), entry.next && translate(NEXT_STEPS[entry.next]), entry.comfort && translate(COMFORTS[entry.comfort])].filter(Boolean).join(' · ');
