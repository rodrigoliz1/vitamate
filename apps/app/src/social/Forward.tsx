import { useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { checkmarkCircle, ellipseOutline } from 'ionicons/icons';
import { t, type ChatMessage, type ChatSummary, type SocialPerson } from '@vitamate/domain';
import { forwardSealed, openChats } from '../seal/chats';
import { workoutHaptics } from '../services/workoutActivity';
import { useRemote } from './data';
import { errorText } from './Sheets';
import { Avatar, SheetFrame, Verified } from './ui';

const LIMIT = 10;
/** Lo temporal, lo de una vez y lo que es de dos no sale de su chat. */
export const canForward = (message: ChatMessage): boolean => !message.deleted && !message.event && !message.once && !message.temporary && !message.unreadable && (!message.ref || message.ref.type === 'post' || message.ref.type === 'story') && Boolean(message.body || message.photo || message.voice || message.film || message.sticker || (message.ref?.type === 'post' && message.ref.post));

export function ForwardSheet({ message, friends, onClose, onDone }: { message: ChatMessage; friends: SocialPerson[]; onClose(): void; onDone(text: string): void }) {
  const { data } = useRemote<ChatSummary[]>('chats', openChats);
  const [picked, setPicked] = useState<string[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chats = (data ?? []).filter(({ group, person }) => group || friends.some(({ id }) => id === person.id)).map(({ person }) => person);
  const all = [...chats, ...friends.filter(({ id }) => !chats.some((person) => person.id === id))].filter(({ id }) => !sent.includes(id));
  const needle = search.trim().toLocaleLowerCase();
  const shown = needle ? all.filter(({ name, username }) => name.toLocaleLowerCase().includes(needle) || username?.toLocaleLowerCase().includes(needle)) : all;
  const toggle = (id: string) => { workoutHaptics.tap(); setPicked((now) => now.includes(id) ? now.filter((item) => item !== id) : now.length < LIMIT ? [...now, id] : now); };
  const send = async () => {
    if (busy || !picked.length) return;
    setBusy(true); setError('');
    const done: string[] = []; const missed: string[] = []; let why = '';
    // Que falle un chat no detiene a los demás.
    for (const id of picked) { try { await forwardSealed(id, message); done.push(id); } catch (reason) { missed.push(id); why = errorText(reason); } }
    if (done.length) workoutHaptics.done();
    if (!missed.length) { onDone(done.length + sent.length === 1 ? 'Mensaje reenviado.' : t`Reenviado a ${done.length + sent.length} chats.`); return; }
    // Los que ya salieron no se repiten al reintentar.
    setSent((now) => [...now, ...done]); setPicked(missed); setBusy(false);
    setError(picked.length === 1 ? why : `${t`No se envió a ${missed.map((id) => all.find((person) => person.id === id)?.name ?? '').join(', ')}.`} ${why}`);
  };
  return <SheetFrame title="Reenviar a" onClose={onClose}><input className="forward-search" type="search" value={search} placeholder="Buscar" aria-label="Buscar chat" onChange={(event) => setSearch(event.target.value)} />
    <div className="forward-list">{shown.map((person) => <button type="button" key={person.id} aria-pressed={picked.includes(person.id)} disabled={busy} onClick={() => toggle(person.id)}><Avatar person={person} size={44} /><span translate="no">{person.name}<Verified person={person} /></span><IonIcon icon={picked.includes(person.id) ? checkmarkCircle : ellipseOutline} /></button>)}{!data && !shown.length && <div className="request-loading"><IonSpinner /></div>}{data && !shown.length && <p className="form-note">No encontramos ese chat.</p>}</div>
    {picked.length === LIMIT && <p className="form-note">Puedes reenviar hasta a 10 chats a la vez.</p>}{error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={busy || !picked.length} onClick={() => void send()}>{busy ? <IonSpinner /> : picked.length > 1 ? t`Enviar a ${picked.length}` : 'Enviar'}</button></SheetFrame>;
}
