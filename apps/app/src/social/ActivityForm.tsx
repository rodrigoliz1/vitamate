import { useState, type FormEvent } from 'react';
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { checkmarkCircle, chevronForward, flame, lockClosed } from 'ionicons/icons';
import { EFFORT_LEVELS, SPORT_GROUPS, SPORTS, sportKcal, sportOf, t, uiLocale, type EffortLevel, type Outcome, type SharedWorkout, type SocialPerson, type SportGroup, type SportKey, type WorkoutSession } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import { sportArt } from './sports';
import { Avatar, SheetFrame, useSubmit } from './ui';

export interface NewActivity { title: string; activityType: WorkoutSession['activityType']; completedAt: string; durationMinutes: number; caloriesBurned: number; perceivedEffort: number; sport: string; shared?: WorkoutSession['shared'] }

export const toLocalInput = (date: Date): string => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
/** Hoy, la hora actual; otro día, a mediodía. */
export function startAt(day?: string): string {
  const now = toLocalInput(new Date());
  return !day || now.startsWith(day) ? now : `${day}T12:00`;
}
export function dateError(value: string): string {
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return 'Elige la fecha y la hora.';
  return at > Date.now() + 5 * 60_000 ? 'Elige una fecha que ya haya pasado.' : '';
}

export function EffortPicker({ value, onChange, label }: { value: EffortLevel | null; onChange(value: EffortLevel): void; label: string }) {
  return <fieldset className="effort-picker"><legend>{label}</legend><div role="group" aria-label={label}>{([1, 2, 3] as const).map((level) => <button type="button" key={level} aria-pressed={value === level} onClick={() => { workoutHaptics.tap(); onChange(level); }}><i aria-hidden="true" data-level={level}><b /><b /><b /></i><strong>{EFFORT_LEVELS[level].name}</strong><small>{EFFORT_LEVELS[level].hint}</small></button>)}</div></fieldset>;
}

export function MinutesField({ value, max, onChange }: { value: string; max: number; onChange(value: string): void }) {
  return <fieldset className="minutes-field"><legend>¿Cuánto duró?</legend><div><label className="field"><span className="sr-only">Minutos</span><input inputMode="numeric" value={value} placeholder="0" onChange={(event) => { const digits = event.target.value.replace(/\D/g, '').slice(0, 4); onChange(Number(digits) > max ? String(max) : digits); }} /><b>min</b></label>{[15, 30, 60, 90].map((minutes) => <button type="button" key={minutes} aria-label={t`${minutes} minutos`} aria-pressed={value === String(minutes)} onClick={() => onChange(String(minutes))}>{minutes}</button>)}</div></fieldset>;
}

const RESULT: Record<Outcome, [string, string]> = { won: ['Gané', 'Ganamos'], lost: ['Perdí', 'Perdimos'], draw: ['Empate', 'Empate'] };

/** Cualquier deporte, a solas o con amistades. A cada quien le llega para confirmarlo y se le calcula con su propio peso. */
export function ActivityForm({ weightKg, friends, initialFriend, day, onSave, onIntimate, onClose }: { weightKg: number; friends: SocialPerson[]; initialFriend?: string; day?: string; onSave(activity: NewActivity, shared: number): void; onIntimate?(): void; onClose(): void }) {
  const [sport, setSport] = useState<SportKey | null>(null);
  const [name, setName] = useState('');
  const [at, setAt] = useState(() => startAt(day));
  const [minutes, setMinutes] = useState('60');
  const [effort, setEffort] = useState<EffortLevel>(2);
  const [people, setPeople] = useState<string[]>(initialFriend ? [initialFriend] : []);
  const [together, setTogether] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [score, setScore] = useState('');
  // El mismo id al reintentar: el servidor no lo manda dos veces.
  const [id] = useState(() => crypto.randomUUID());
  const { busy, error, setError, submit } = useSubmit();

  if (!sport) return <SheetFrame title="¿Qué hicieron?" onClose={onClose}><div className="sport-picker">
    {(Object.keys(SPORT_GROUPS) as SportGroup[]).map((group) => <section key={group}><h3>{SPORT_GROUPS[group]}</h3><div>{(Object.keys(SPORTS) as SportKey[]).filter((key) => SPORTS[key].group === group).map((key) => <button type="button" key={key} onClick={() => { workoutHaptics.tap(); setSport(key); }}><IonIcon icon={sportArt(key)} />{SPORTS[key].name}</button>)}</div></section>)}
    {onIntimate && <button type="button" className="settings-group settings-row intimate-link" onClick={onIntimate}><IonIcon icon={flame} /><span className="settings-label">Relaciones sexuales<small><IonIcon icon={lockClosed} />Privado, sólo lo ves tú</small></span><IonIcon icon={chevronForward} /></button>}
  </div></SheetFrame>;

  const info = sportOf(sport);
  const count = Number(minutes);
  const kcal = sportKcal(sport, effort, weightKg, count);
  const chosen = friends.filter((person) => people.includes(person.id));
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!count) return setError('Escribe cuántos minutos duró.');
    const wrong = dateError(at);
    if (wrong) return setError(wrong);
    const completedAt = new Date(at).toISOString();
    if (chosen.length && Date.now() - Date.parse(completedAt) > 60 * 86_400_000) return setError('Con amigos se pueden registrar los últimos dos meses.');
    const result = info.match ? { outcome, score: score.trim() } : { outcome: null, score: '' };
    const side = info.match ? together : true;
    return void submit(async () => {
      if (chosen.length) await networkApi.shareWorkout({ id, sport, minutes: count, at: completedAt, together: side, ...result, people });
      workoutHaptics.done();
      onSave({ title: sport === 'other' && name.trim() ? name.trim() : info.name, activityType: info.type, completedAt, durationMinutes: count, caloriesBurned: kcal, perceivedEffort: EFFORT_LEVELS[effort].perceived, sport,
        ...(chosen.length || result.outcome || result.score ? { shared: { id, with: chosen.map((person) => person.name), together: side, ...result } } : {}) }, chosen.length);
    });
  };
  return <SheetFrame title={info.name} onClose={onClose}><form className="activity-form" onSubmit={save}>
    <button type="button" className="activity-sport" onClick={() => setSport(null)}><IonIcon icon={sportArt(sport)} /><span>Cambiar actividad</span></button>
    {sport === 'other' && <label className="field"><span>¿Qué hicieron?</span><input value={name} maxLength={40} placeholder="Ej. Escalada en bloque" onChange={(event) => setName(event.target.value)} /></label>}
    <MinutesField value={minutes} max={1_440} onChange={(value) => { setError(''); setMinutes(value); }} />
    <EffortPicker label="¿Qué tan intenso fue para ti?" value={effort} onChange={setEffort} />
    <label className="field"><span>¿Cuándo?</span><input type="datetime-local" value={at} max={toLocalInput(new Date())} onChange={(event) => { setError(''); setAt(event.target.value); }} /></label>
    {friends.length > 0 && <fieldset><legend>¿Con quién?</legend><div className="friend-chips">{friends.map((person) => { const on = people.includes(person.id); return <button type="button" key={person.id} aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => { setError(''); setPeople((current) => on ? current.filter((item) => item !== person.id) : current.length < 9 ? [...current, person.id] : current); }}><Avatar person={person} /><span translate="no">{person.name}</span></button>; })}</div></fieldset>}
    {info.match && <fieldset><legend>Resultado, si quieren guardarlo</legend>
      {chosen.length > 0 && <div className="segmented" role="group" aria-label="Cómo jugaron">{([false, true] as const).map((team) => <button type="button" key={String(team)} className={together === team ? 'is-active' : ''} aria-pressed={together === team} onClick={() => setTogether(team)}>{team ? 'Mismo equipo' : 'En contra'}</button>)}</div>}
      <div className="care-chips">{(Object.keys(RESULT) as Outcome[]).map((key) => <button type="button" key={key} aria-pressed={outcome === key} onClick={() => setOutcome(outcome === key ? null : key)}>{RESULT[key][chosen.length && together ? 1 : 0]}</button>)}</div>
      <label className="field"><span className="sr-only">Resultado del partido</span><input value={score} maxLength={60} placeholder="Marcador, ej. 6-4, 3-6, 7-5" autoComplete="off" onChange={(event) => setScore(event.target.value)} /></label></fieldset>}
    <p className="activity-estimate"><strong>{t`${kcal.toLocaleString(uiLocale())} kcal`}</strong><span>Estimación con tu peso, sin contar lo que gastas en reposo.</span></p>
    {chosen.length > 0 && <p className="social-note">Le llega por mensaje para que lo confirme. Tu peso y tus calorías no se comparten.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton type="submit" expand="block" className="primary-button" disabled={busy}>{busy ? <IonSpinner /> : chosen.length ? 'Guardar y mandar' : 'Guardar'}</IonButton>
  </form></SheetFrame>;
}

/** Lo que ve en el chat quien lo mandó y quien lo recibe. */
export function WorkoutCard({ workout, mine, saved, onAccept, onDecline }: { workout: SharedWorkout | null; mine: boolean; /** Ya está en el historial de este teléfono. */ saved: boolean; onAccept?(): void; onDecline?(): void }) {
  if (!workout) return <span className="bubble-quote"><small>Esta actividad ya no está disponible.</small></span>;
  const info = sportOf(workout.sport);
  const when = new Date(workout.at).toLocaleString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const result = Boolean(workout.outcome || workout.score);
  const waiting = workout.people.filter(({ status }) => status === 'invited').length;
  return <div className="move-card"><header><i aria-hidden="true"><IonIcon icon={sportArt(workout.sport)} /></i><span><strong>{info.name}</strong><small>{when}</small></span></header>
    <p className="move-card-facts"><b>{t`${workout.minutes} min`}</b>{workout.outcome && <span className={`is-${workout.outcome}`}>{RESULT[workout.outcome][workout.together ? 1 : 0]}</span>}{workout.score && <span translate="no">{workout.score}</span>}{!result && <span>{workout.people.length > 1 ? t`${workout.people.length + 1} personas` : 'Juntos'}</span>}</p>
    {!mine && workout.status === 'invited' ? <div className="card-choice"><button type="button" onClick={onDecline}>No fue así</button><button type="button" className="is-primary" onClick={onAccept}>Agregar</button></div>
      : !mine && workout.status === 'accepted' && !saved ? <button type="button" className="card-action" onClick={onAccept}>Agregar a mi historial</button>
      : <p className="card-state">{mine ? waiting ? waiting === 1 ? 'Falta que lo confirme' : t`Faltan ${waiting} por confirmar` : workout.people.length > 0 && workout.people.every(({ status }) => status === 'declined') ? 'No lo confirmó' : <><IonIcon icon={checkmarkCircle} />Confirmado</> : workout.status === 'accepted' ? <><IonIcon icon={checkmarkCircle} />En tu historial</> : 'No lo agregaste'}</p>}</div>;
}

/** Quien acepta sólo dice qué tanto le costó: lo demás ya viene escrito. */
export function AcceptWorkout({ workout, weightKg, myId, onSave, onClose }: { workout: SharedWorkout; weightKg: number; myId: string; onSave(activity: NewActivity): void; onClose(): void }) {
  const [effort, setEffort] = useState<EffortLevel>(2);
  const { busy, error, submit } = useSubmit();
  const info = sportOf(workout.sport);
  const kcal = sportKcal(workout.sport, effort, weightKg, workout.minutes);
  return <SheetFrame title={info.name} onClose={onClose}><div className="activity-form">
    <EffortPicker label="¿Qué tan intenso fue para ti?" value={effort} onChange={setEffort} />
    <p className="activity-estimate"><strong>{t`${kcal.toLocaleString(uiLocale())} kcal`}</strong><span>{t`${workout.minutes} min, con tu peso. Nadie más ve este dato.`}</span></p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="primary-button" disabled={busy} onClick={() => void submit(async () => {
      const fresh = workout.status === 'accepted' ? workout : await networkApi.answerWorkout(workout.id, true);
      workoutHaptics.done();
      onSave({ title: info.name, activityType: info.type, completedAt: fresh.at, durationMinutes: fresh.minutes, caloriesBurned: kcal, perceivedEffort: EFFORT_LEVELS[effort].perceived, sport: fresh.sport, shared: { id: fresh.id, with: fresh.people.filter((person) => person.id !== myId && person.status !== 'declined').map((person) => person.name), outcome: fresh.outcome, score: fresh.score, together: fresh.together } });
    })}>{busy ? <IonSpinner /> : 'Agregar a mi historial'}</IonButton></div></SheetFrame>;
}
