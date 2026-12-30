import { useState, type FormEvent } from 'react';
import { IonIcon } from '@ionic/react';
import { HABIT_ICONS, HABIT_IDEAS, translate, uiLocale, type Habit, type HabitIdea } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import { HABIT_ART, newId } from './actions';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const dayName = (day: number, style: 'narrow' | 'long') => new Intl.DateTimeFormat(uiLocale(), { weekday: style }).format(new Date(2026, 0, 4 + day));

export function DayPicker({ value, onChange }: { value: number[]; onChange(days: number[]): void }) {
  return <div className="care-days" role="group" aria-label="Días">{WEEK.map((day) => <button type="button" key={day} aria-pressed={value.includes(day)} aria-label={dayName(day, 'long')} onClick={() => { workoutHaptics.tap(); onChange(value.includes(day) ? value.filter((item) => item !== day) : [...value, day].sort()); }}>{dayName(day, 'narrow').toUpperCase()}</button>)}</div>;
}

/** Tres decisiones: qué, después de qué y cuál es la versión para un mal día. */
export function HabitForm({ habit, onSave, onDelete, onClose }: { habit: Habit | null; onSave(habit: Habit): void; onDelete?(): void; onClose(): void }) {
  const [draft, setDraft] = useState<Omit<Habit, 'id' | 'createdAt'> | null>(habit);
  const [error, setError] = useState('');
  const set = (change: Partial<Habit>) => { setError(''); setDraft((current) => current && { ...current, ...change }); };
  const start = (idea: HabitIdea | null) => { workoutHaptics.tap(); setDraft({ name: idea ? translate(idea.name) : '', icon: idea?.icon ?? 'sparkles', tone: HABIT_ICONS.indexOf(idea?.icon ?? 'sparkles') % 6, cue: idea ? translate(idea.cue) : '', tiny: idea ? translate(idea.tiny) : '', full: idea ? translate(idea.full) : '', days: idea?.days ?? [0, 1, 2, 3, 4, 5, 6], time: idea?.time ?? null }); };
  if (!draft) return <SheetFrame title="Nuevo hábito" onClose={onClose}>
    <p>Empieza con uno. Cuando salga solo, agregas otro.</p>
    <div className="settings-group">{HABIT_IDEAS.map((idea) => <button type="button" className="settings-row social-row" key={idea.name} onClick={() => start(idea)}><i className={`habit-icon tone-${HABIT_ICONS.indexOf(idea.icon) % 6}`}><IonIcon icon={HABIT_ART[idea.icon]} /></i><span><strong>{idea.name}</strong><small>{idea.tiny}</small></span></button>)}</div>
    <button type="button" className="pill-button is-primary is-wide" onClick={() => start(null)}>Crear el mío</button></SheetFrame>;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) return setError('Ponle nombre a tu hábito.');
    if (!draft.tiny.trim()) return setError('Escribe la versión para un mal día: es la que te sostiene.');
    if (!draft.days.length) return setError('Elige al menos un día.');
    return onSave({ ...draft, id: habit?.id ?? newId(), createdAt: habit?.createdAt ?? new Date().toISOString(), name: draft.name.trim(), cue: draft.cue.trim(), tiny: draft.tiny.trim(), full: draft.full.trim() || draft.name.trim() });
  };
  return <SheetFrame title={habit ? 'Editar hábito' : 'Nuevo hábito'} onClose={onClose}><form onSubmit={save}>
    <label className="field"><span>¿Qué quieres hacer?</span><input value={draft.name} maxLength={60} placeholder="Leer" onChange={(event) => set({ name: event.target.value })} /></label>
    <div className="habit-icons" role="radiogroup" aria-label="Icono">{HABIT_ICONS.map((icon, index) => <button type="button" role="radio" aria-checked={draft.icon === icon} aria-label={icon} key={icon} onClick={() => { workoutHaptics.tap(); set({ icon, tone: index % 6 }); }}><i className={`habit-icon tone-${index % 6}`}><IonIcon icon={HABIT_ART[icon]} /></i></button>)}</div>
    <label className="field"><span>Lo haré después de que…</span><input value={draft.cue} maxLength={90} placeholder="me lave los dientes" onChange={(event) => set({ cue: event.target.value })} /></label>
    <label className="field"><span>En un mal día, basta con…</span><input value={draft.tiny} maxLength={90} placeholder="Una página" onChange={(event) => set({ tiny: event.target.value })} /><small>Tan pequeño que no puedas decir que no. También cuenta.</small></label>
    <label className="field"><span>En un buen día…</span><input value={draft.full} maxLength={90} placeholder="Diez páginas" onChange={(event) => set({ full: event.target.value })} /></label>
    <h3>¿Qué días?</h3><DayPicker value={draft.days} onChange={(days) => set({ days })} />
    <div className="settings-group care-time"><div className="settings-row"><span className="social-setting"><strong>Recordármelo</strong><small>{draft.time ? 'Sólo si no lo has marcado.' : 'Sin aviso.'}</small></span>{draft.time && <input type="time" aria-label="Hora del aviso" value={draft.time} onChange={(event) => set({ time: event.target.value || null })} />}<button type="button" role="switch" aria-checked={Boolean(draft.time)} aria-label="Recordármelo" className="switch" onClick={() => set({ time: draft.time ? null : '20:00' })}><i /></button></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide">{habit ? 'Guardar' : 'Empezar hoy'}</button>
    {onDelete && <button type="button" className="text-button is-danger" onClick={onDelete}>Eliminar hábito</button>}</form></SheetFrame>;
}
