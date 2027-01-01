import { useCallback, useEffect, useState } from 'react';
import { IonAlert, IonIcon } from '@ionic/react';
import { createOutline, lockClosedOutline, star, starOutline, trashOutline } from 'ionicons/icons';
import { useLocation } from 'react-router-dom';
import { localDateKey, t } from '@vitamate/domain';
import { PROMPTS, type NoteKind, type SoulNote, type SoulVault } from '@vitamate/domain/soul';
import { canLock, isUnlocked, onLockChange, unlock } from '../services/deviceLock';
import { soul } from './store';
import { longDay, pick, Shell, type SoulProps } from './shell';

export const KINDS: Record<NoteKind, string> = { gratitud: 'Gratitud', intencion: 'Intención', reflexion: 'Reflexión', oracion: 'Oración', libre: 'Nota libre' };
export const MOODS = [['😞', 'Muy bajo'], ['🙁', 'Bajo'], ['😐', 'Regular'], ['🙂', 'Bien'], ['😄', 'Excelente']] as const;

export function DiaryPage({ userId }: SoulProps) {
  return <Shell title="Mi diario" userId={userId}>{(vault) => <Guarded vault={vault} />}</Shell>;
}
function Guarded({ vault }: { vault: SoulVault }) {
  const [passed, setPassed] = useState(isUnlocked);
  const [error, setError] = useState('');
  useEffect(() => onLockChange(() => setPassed(isUnlocked())), []);
  const open = useCallback(async () => { if (await unlock('Abrir tu diario')) setPassed(true); else if (!await canLock()) setError('Pon un código en este iPhone para abrirlo.'); }, []);
  const closed = Boolean(vault.locked) && !passed;
  useEffect(() => { if (closed) void open(); }, [closed, open]);
  if (closed) return <section className="empty-state"><IonIcon icon={lockClosedOutline} /><h2>Tu diario está bloqueado</h2><p>Usa Face ID o el código de tu iPhone.</p>{error && <p className="form-error" role="alert">{error}</p>}<button type="button" className="pill-button is-primary" onClick={() => void open()}>Abrir mi diario</button></section>;
  return <Diary vault={vault} />;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function Diary({ vault }: { vault: SoulVault }) {
  const wanted = new URLSearchParams(useLocation().search).get('nueva');
  const kinds = (Object.keys(KINDS) as NoteKind[]).filter((kind) => kind !== 'oracion' || vault.path !== 'secular' || vault.notes.some((note) => note.kind === 'oracion'));
  const [kind, setKind] = useState<NoteKind>(kinds.includes(wanted as NoteKind) ? wanted as NoteKind : 'gratitud');
  const [hint, setHint] = useState(0);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<NoteKind | 'favoritas' | null>(null);
  const [search, setSearch] = useState('');
  const [erasing, setErasing] = useState<SoulNote | null>(null);
  const prompts = PROMPTS[kind];
  const shown = vault.notes.filter((note) => (!filter || (filter === 'favoritas' ? note.favorite : note.kind === filter)) && (!search || fold(note.text).includes(fold(search.trim()))));
  const save = () => {
    if (editing) soul.set((old) => ({ notes: old.notes.map((note) => note.id === editing ? { ...note, kind, text: text.trim().slice(0, 5_000) } : note) })); else soul.note(kind, text);
    setText(''); setEditing(null);
  };
  const week = Array.from({ length: 7 }, (_, index) => { const day = new Date(); day.setDate(day.getDate() - 6 + index); return localDateKey(day); });
  return <>
    <form className="so-editor" onSubmit={(event) => { event.preventDefault(); if (text.trim()) save(); }}>
      <div className="so-times" role="radiogroup" aria-label="Tipo de nota">{kinds.map((id) => <button type="button" key={id} role="radio" aria-checked={kind === id} onClick={() => { setKind(id); setHint(0); }}>{KINDS[id]}</button>)}</div>
      <p>{pick(prompts[hint % prompts.length]!)}{prompts.length > 1 && <button type="button" className="so-plain" onClick={() => setHint(hint + 1)}>Otra pregunta</button>}</p>
      <textarea rows={4} maxLength={5_000} value={text} aria-label="Tu nota" placeholder="Escribe aquí" onChange={(event) => setText(event.target.value)} />
      <div className="so-editor-foot">{editing && <button type="button" className="pill-button" onClick={() => { setEditing(null); setText(''); }}>Cancelar</button>}<button type="submit" className="pill-button is-primary" disabled={!text.trim()}>Guardar</button></div>
    </form>
    {week.some((day) => vault.moods[day]) && <section><h2>Tu ánimo</h2><div className="so-week">{week.map((day) => { const mood = vault.moods[day]; return <span key={day}><b role="img" aria-label={mood ? t`${longDay(day)}: ${MOODS[mood - 1]![1]}` : t`${longDay(day)}: sin registro`}>{mood ? MOODS[mood - 1]![0] : '·'}</b><small aria-hidden="true">{longDay(day).slice(0, 2)}</small></span>; })}</div></section>}
    {vault.notes.length > 0 ? <section><h2>Lo que has escrito</h2>
      <input type="search" className="so-search" value={search} aria-label="Buscar en mi diario" placeholder="Buscar" onChange={(event) => setSearch(event.target.value)} />
      <div className="so-times" role="group" aria-label="Filtrar">{(['favoritas', ...kinds] as const).map((id) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(filter === id ? null : id)}>{id === 'favoritas' ? 'Favoritas' : KINDS[id]}</button>)}</div>
      {shown.map((note) => <article key={note.id} className="so-note"><header><small>{KINDS[note.kind]} · {longDay(localDateKey(new Date(note.at)))}</small>
        <button type="button" aria-label="Favorita" aria-pressed={Boolean(note.favorite)} onClick={() => soul.set((old) => ({ notes: old.notes.map((other) => other.id === note.id ? { ...other, favorite: !other.favorite } : other) }))}><IonIcon icon={note.favorite ? star : starOutline} /></button>
        <button type="button" aria-label="Editar" onClick={(event) => { setEditing(note.id); setKind(note.kind); setText(note.text); event.currentTarget.closest('ion-content')?.scrollToTop(300); }}><IonIcon icon={createOutline} /></button>
        <button type="button" aria-label="Borrar" onClick={() => setErasing(note)}><IonIcon icon={trashOutline} /></button></header><p translate="no">{note.text}</p></article>)}
      {!shown.length && <p className="so-muted">No hay notas así.</p>}
    </section> : <p className="so-muted">Aquí aparecerá lo que escribas. Sólo tú puedes leerlo.</p>}
    <IonAlert isOpen={Boolean(erasing)} onDidDismiss={() => setErasing(null)} header="¿Borrar esta nota?" message="No se puede recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar', role: 'destructive', handler: () => { const id = erasing?.id; if (editing === id) { setEditing(null); setText(''); } soul.set((old) => ({ notes: old.notes.filter((note) => note.id !== id) })); } }]} />
  </>;
}
