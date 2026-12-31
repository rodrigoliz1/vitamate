import { useEffect, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, chevronBack, chevronForward, heartOutline } from 'ionicons/icons';
import { CATEGORIES, categoriesFor, emptyDay, FLOWS, SCALES, shiftDay, t, toggleMark, translate, type CategoryId, type CycleDay, type Flow, type Scale } from '@vitamate/domain';
import { newId } from '../care/actions';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { longDay } from './format';

const LEVELS = ['', 'leve', 'media', 'fuerte'];
/** Un toque: leve, media, fuerte y fuera. Los puntos dicen la intensidad sin depender del color. */
function Chip({ name, level, levels, onClick }: { name: string; level: number; levels: boolean; onClick(): void }) {
  return <button type="button" className="cyc-chip" aria-pressed={level > 0} aria-label={levels && level ? `${translate(name)}, ${translate('intensidad')} ${translate(LEVELS[level])}` : name} onClick={() => { workoutHaptics.tap(); onClick(); }}>{name}{levels && level > 0 && <i aria-hidden="true">{[1, 2, 3].map((step) => <b key={step} className={step <= level ? 'is-on' : ''} />)}</i>}</button>;
}

/** Registro del día. Cada toque se guarda solo; no hay nada que perder al cerrar. */
export function DayLog({ cycle, day, onDay, onClose }: { cycle: CycleAccess; day: string; onDay(day: string): void; onClose(): void }) {
  const settings = cycle.settings!;
  const entry = cycle.records.days.get(day) ?? emptyDay(day);
  const save = (next: CycleDay) => cycle.saveDays([next]);
  const bleeding = ['cycle', 'conceive', 'postpartum', 'perimenopause', 'pregnancy'].includes(settings.mode);
  const setFlow = (flow: Flow) => { workoutHaptics.tap(); const next = { ...entry }; if (entry.flow === flow) { delete next.flow; delete next.start; delete next.end; } else next.flow = flow; save(next); };
  const flag = (name: 'start' | 'end') => { workoutHaptics.tap(); const next = { ...entry }; if (entry[name]) delete next[name]; else { next[name] = true; next.flow ??= 'yes'; } save(next); };
  const categories = categoriesFor(settings.mode, cycle.adult, settings.hidden);
  const flowing = Boolean(entry.flow && entry.flow !== 'spotting');
  return <SheetFrame title={day === cycle.today ? 'Hoy' : longDay(day)} onClose={onClose}>
    <nav className="cyc-days" aria-label="Cambiar de día"><button type="button" aria-label="Día anterior" onClick={() => onDay(shiftDay(day, -1))}><IonIcon icon={chevronBack} /></button><span aria-live="polite">{longDay(day)}</span><button type="button" aria-label="Día siguiente" disabled={day >= cycle.today} onClick={() => onDay(shiftDay(day, 1))}><IonIcon icon={chevronForward} /></button></nav>
    {entry.health && <p className="cyc-source"><IonIcon icon={heartOutline} />Parte de este día vino de Apple Health. Si lo cambias aquí, vale lo tuyo.</p>}
    {bleeding && <section className="cyc-log is-flow"><h3>Sangrado</h3>
      <div className="cyc-chips">{(['spotting', 'light', 'medium', 'heavy', ...(entry.flow === 'yes' ? ['yes'] : [])] as Flow[]).map((flow) => <Chip key={flow} name={FLOWS[flow]} level={entry.flow === flow ? 1 : 0} levels={false} onClick={() => setFlow(flow)} />)}</div>
      {settings.mode !== 'pregnancy' && (flowing || entry.start) && <div className="cyc-chips"><Chip name="Empezó mi periodo" level={entry.start ? 1 : 0} levels={false} onClick={() => flag('start')} /><Chip name="Fue el último día" level={entry.end ? 1 : 0} levels={false} onClick={() => flag('end')} /></div>}
      {settings.mode === 'pregnancy' && entry.flow && <p className="cyc-alert">Cualquier sangrado en el embarazo conviene avisarlo a tu médico hoy mismo. Si es abundante o hay dolor fuerte, ve a urgencias.</p>}
    </section>}
    {categories.filter((id) => (id !== 'products' && id !== 'traits') || flowing).map((id) => <Category key={id} id={id} entry={entry} onChange={save} />)}
    <Own cycle={cycle} entry={entry} onChange={save} />
    <section className="cyc-log"><h3>Cómo estuvo tu día</h3>{(Object.keys(SCALES) as Scale[]).map((scale) => <ScaleRow key={scale} scale={scale} value={entry.scales[scale]} onChange={(value) => { workoutHaptics.tap(); const scales = { ...entry.scales }; if (scales[scale] === value) delete scales[scale]; else scales[scale] = value; save({ ...entry, scales }); }} />)}</section>
    {settings.mode !== 'pregnancy' && settings.mode !== 'postpartum' && <Temperature entry={entry} onChange={save} />}
    <Note key={day} entry={entry} onChange={save} />
    <button type="button" className="pill-button is-primary is-wide" onClick={onClose}>Listo</button>
  </SheetFrame>;
}

function Category({ id, entry, onChange }: { id: CategoryId; entry: CycleDay; onChange(day: CycleDay): void }) {
  const { name, kind, options } = CATEGORIES[id];
  const levels = kind === 'level';
  return <section className="cyc-log"><h3>{name}</h3><div className="cyc-chips">{Object.entries(options).map(([mark, label]) => { const level = entry.marks[mark] ?? 0; return <Chip key={mark} name={label} level={level} levels={levels} onClick={() => onChange(toggleMark(entry, mark, levels && level && level < 3 ? level + 1 : level || 1))} />; })}</div>
    {id === 'pain' && (entry.marks.migraine || entry.marks.pelvic === 3 || entry.marks.cramps === 3) ? <p className="social-note">Si el dolor no te deja hacer tu día o se repite, vale la pena consultarlo.</p> : null}
    {id === 'discharge' && entry.marks.unusual ? <p className="social-note">Un cambio de color u olor, o comezón, conviene revisarlo con un profesional de salud.</p> : null}
    {id === 'tests' && entry.marks.pregnancy_positive ? <p className="social-note">Una prueba casera se confirma en consulta. Si quieres, cambia la modalidad a Embarazo en Ajustes.</p> : null}
    {id === 'contraception' && (entry.marks.pill_missed || entry.marks.emergency) ? <p className="social-note">Qué hacer depende de tu método y de cuánto tiempo pasó: revisa el instructivo o pregunta en una farmacia o a tu médico.</p> : null}
  </section>;
}

function Own({ cycle, entry, onChange }: { cycle: CycleAccess; entry: CycleDay; onChange(day: CycleDay): void }) {
  const [name, setName] = useState<string | null>(null);
  const own = cycle.settings!.own;
  const add = () => { const text = name?.trim(); if (text) { const id = newId(); cycle.set({ own: [...own, { id, name: text, kind: 'symptom' }] }); onChange(toggleMark(entry, `own:${id}`)); } setName(null); };
  return <section className="cyc-log"><h3>Lo tuyo</h3><div className="cyc-chips">{own.map(({ id, name: label, kind }) => { const mark = `own:${id}`; const level = entry.marks[mark] ?? 0; const levels = kind === 'symptom'; return <Chip key={id} name={label} level={level} levels={levels} onClick={() => onChange(toggleMark(entry, mark, levels && level && level < 3 ? level + 1 : level || 1))} />; })}
    {own.length < 30 && name === null && <button type="button" className="cyc-chip is-add" onClick={() => setName('')}><IonIcon icon={addOutline} />Agregar</button>}</div>
    {name !== null && <div className="cyc-add"><input autoFocus aria-label="Nombre de lo que quieres registrar" placeholder="Un síntoma o hábito" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') add(); }} /><button type="button" className="pill-button is-primary" onClick={add}>Agregar</button></div>}</section>;
}

function ScaleRow({ scale, value, onChange }: { scale: Scale; value: number | undefined; onChange(value: number): void }) {
  const { name, low, high } = SCALES[scale];
  return <div className="cyc-scale" role="radiogroup" aria-label={name}><span>{name}</span><small aria-hidden="true">{low}</small><div>{[1, 2, 3, 4, 5].map((step) => <button type="button" key={step} role="radio" aria-checked={value === step} aria-label={`${translate(name)}: ${step}/5`} className={value !== undefined && step <= value ? 'is-on' : ''} onClick={() => onChange(step)}><i /></button>)}</div><small aria-hidden="true">{high}</small></div>;
}

function Temperature({ entry, onChange }: { entry: CycleDay; onChange(day: CycleDay): void }) {
  const [text, setText] = useState(entry.bbt?.toFixed(2) ?? '');
  const [error, setError] = useState('');
  useEffect(() => { setText(entry.bbt?.toFixed(2) ?? ''); setError(''); }, [entry.day, entry.bbt]);
  const commit = () => {
    const next = { ...entry }; const value = Number(text.replace(',', '.'));
    if (!text.trim()) { if (entry.bbt === undefined) return; delete next.bbt; } else if (!(value >= 34 && value <= 42)) { setError('Escribe una temperatura entre 34 y 42 °C.'); return; } else if (value === entry.bbt) return; else next.bbt = value;
    setError(''); onChange(next);
  };
  return <section className="cyc-log"><h3>Temperatura al despertar</h3><label className="cyc-temp"><input inputMode="decimal" placeholder="36.50" aria-label="Temperatura al despertar en grados" value={text} onChange={(event) => setText(event.target.value)} onBlur={commit} /><span>°C</span></label>{error && <p className="form-error" role="alert">{error}</p>}<p className="social-note">Antes de levantarte y a la misma hora. Sola no confirma que ovulaste.</p></section>;
}

function Note({ entry, onChange }: { entry: CycleDay; onChange(day: CycleDay): void }) {
  const [text, setText] = useState(entry.note ?? '');
  const latest = useRef({ text, entry, onChange }); latest.current = { text, entry, onChange };
  const commit = () => { const { text: now, entry: day, onChange: save } = latest.current; const note = now.trim(); if (note === (day.note ?? '')) return; const next = { ...day }; if (note) next.note = note; else delete next.note; save(next); };
  // Cerrar la hoja sin salir del campo también guarda.
  useEffect(() => () => commit(), []);
  return <section className="cyc-log"><h3>Nota privada</h3><textarea rows={3} maxLength={2_000} aria-label="Nota privada" placeholder="Sólo la ves tú" value={text} onChange={(event) => setText(event.target.value)} onBlur={commit} /></section>;
}
