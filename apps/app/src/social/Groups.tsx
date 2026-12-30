import { useState } from 'react';
import { IonActionSheet, IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { cameraOutline, checkmarkCircle, ellipseOutline, exitOutline, notificationsOffOutline, notificationsOutline, personAddOutline } from 'ionicons/icons';
import { GROUP_LIMIT, t, type Chat, type GroupMember, type SocialPerson } from '@vitamate/domain';
import { PhotoFlow } from '../media/PhotoFlow';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import { uploadPhoto } from './data';
import { Avatar, Name, SheetFrame, useSubmit } from './ui';

export const membersText = (count: number): string => count === 1 ? '1 persona' : t`${count} personas`;

function Choose({ people, chosen, onChange }: { people: SocialPerson[]; chosen: string[]; onChange(ids: string[]): void }) {
  return <div className="settings-group">{people.map((person) => { const on = chosen.includes(person.id); return <button type="button" role="checkbox" aria-checked={on} className="settings-row social-row close-row" key={person.id} onClick={() => { workoutHaptics.tap(); onChange(on ? chosen.filter((id) => id !== person.id) : [...chosen, person.id]); }}><Avatar person={person} /><Name person={person} /><IonIcon className={on ? 'is-on' : ''} icon={on ? checkmarkCircle : ellipseOutline} /></button>; })}</div>;
}

function FacePicker({ name, preview, busy, onPick }: { name: string; preview: string | null; busy?: boolean; onPick(): void }) {
  return <button type="button" className="group-face" aria-label="Elegir foto del grupo" disabled={busy} onClick={onPick}>{preview ? <img src={preview} alt="" /> : name.trim() ? <span translate="no">{name.trim().slice(0, 1).toUpperCase()}</span> : null}<i>{busy ? <IonSpinner /> : <IonIcon icon={cameraOutline} />}</i></button>;
}

export function NewGroup({ friends, onCreated, onClose }: { friends: SocialPerson[]; onCreated(id: string): void; onClose(): void }) {
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  return <SheetFrame title="Grupo nuevo" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); void submit(async () => { const id = await networkApi.createGroup(name.trim(), photo ? await uploadPhoto(photo) : null, chosen); workoutHaptics.done(); onCreated(id); }); }}>
    <div className="group-head"><FacePicker name={name} preview={photo} onPick={() => setPicking(true)} /><label className="field"><span>Nombre del grupo</span><input value={name} maxLength={50} enterKeyHint="done" onChange={(event) => setName(event.target.value)} /></label></div>
    <h3>{chosen.length ? t`Personas: ${chosen.length}` : '¿Quiénes van?'}</h3>
    <Choose people={friends} chosen={chosen} onChange={(ids) => setChosen(ids.slice(0, GROUP_LIMIT - 1))} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide is-sticky" disabled={busy || !name.trim() || !chosen.length}>{busy ? <IonSpinner /> : 'Crear grupo'}</button></form>
    <PhotoFlow open={picking} onClose={() => setPicking(false)} mode="avatar" onError={setError} onDone={({ photos }) => setPhoto(photos[0])} /></SheetFrame>;
}

/** Quiénes están, y lo que cada quien puede cambiar. */
export function GroupInfo({ chat, myId, friends, onChanged, onMuted, onLeft, onMessage, onClose }: { chat: Chat; myId: string; friends: SocialPerson[]; onChanged(): Promise<unknown>; onMuted(): void; onLeft(): void; onMessage(text: string): void; onClose(): void }) {
  const router = useIonRouter();
  const { id } = chat.person;
  const { admin, members } = chat.group ?? { admin: false, members: [] };
  const [name, setName] = useState(chat.person.name);
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [person, setPerson] = useState<GroupMember | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const run = (action: () => Promise<unknown>) => submit(async () => { await action(); await onChanged(); });
  const others = friends.filter((friend) => !members.some((member) => member.id === friend.id));
  if (adding) return <SheetFrame title="Agregar personas" onClose={() => setAdding(false)}>{error && <p className="form-error" role="alert">{error}</p>}
    {others.length ? <><Choose people={others} chosen={chosen} onChange={setChosen} /><button type="button" className="pill-button is-primary is-wide is-sticky" disabled={busy || !chosen.length} onClick={() => void run(async () => { await networkApi.addToGroup(id, chosen); setChosen([]); setAdding(false); })}>{busy ? <IonSpinner /> : 'Agregar'}</button></> : <p>Todos tus amigos ya están en el grupo.</p>}</SheetFrame>;
  return <SheetFrame title="Grupo" onClose={onClose}>
    <div className="group-head">{admin ? <FacePicker name={name} preview={chat.person.avatar ?? null} busy={busy} onPick={() => setPicking(true)} /> : <Avatar person={chat.person} size={72} />}
      {admin ? <form className="group-name" onSubmit={(event) => { event.preventDefault(); if (name.trim() && name.trim() !== chat.person.name) void run(() => networkApi.editGroup(id, { name: name.trim() })); }}><label className="field"><span>Nombre del grupo</span><input value={name} maxLength={50} enterKeyHint="done" onChange={(event) => setName(event.target.value)} /></label>{name.trim() && name.trim() !== chat.person.name && <button type="submit" className="pill-button is-primary" disabled={busy}>Guardar</button>}</form> : <strong translate="no">{chat.person.name}</strong>}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <h3>{membersText(members.length)}</h3>
    <div className="settings-group">{members.length < GROUP_LIMIT && <button type="button" className="settings-row group-action" onClick={() => setAdding(true)}><IonIcon icon={personAddOutline} />Agregar personas</button>}
      {members.map((member) => <button type="button" className="settings-row social-row" key={member.id} disabled={member.id === myId} onClick={() => setPerson(member)}><Avatar person={member} /><Name person={member} />{member.admin && <small>Administra</small>}</button>)}</div>
    <div className="settings-group"><button type="button" className="settings-row group-action" onClick={onMuted}><IonIcon icon={chat.muted ? notificationsOutline : notificationsOffOutline} />{chat.muted ? 'Activar avisos de este chat' : 'Silenciar este chat'}</button><button type="button" className="settings-row group-action is-danger" onClick={() => setLeaving(true)}><IonIcon icon={exitOutline} />Salir del grupo</button></div>
    <p className="social-note">Quien entra no ve lo que se escribió antes.</p>
    <IonActionSheet isOpen={Boolean(person)} header={person?.name} onDidDismiss={() => setPerson(null)} buttons={[
      { text: 'Ver perfil', handler: () => { const target = person; onClose(); if (target) window.setTimeout(() => router.push(`/social/persona/${target.id}`), 250); } },
      ...(admin && person && !person.admin ? [{ text: 'Permitir que administre', handler: () => { const target = person.id; void run(() => networkApi.makeAdmin(id, target)); } }] : []),
      ...(admin ? [{ text: 'Quitar del grupo', role: 'destructive', handler: () => { const target = person; if (target) void run(() => networkApi.removeFromGroup(id, target.id)); } }] : []),
      { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={leaving} header="Dejarás de recibir sus mensajes y ya no podrás leer la conversación." onDidDismiss={() => setLeaving(false)} buttons={[{ text: 'Salir del grupo', role: 'destructive', handler: () => { void submit(async () => { await networkApi.removeFromGroup(id, myId); onMessage('Saliste del grupo.'); onLeft(); }); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <PhotoFlow open={picking} onClose={() => setPicking(false)} mode="avatar" onError={setError} onDone={({ photos }) => { void run(async () => networkApi.editGroup(id, { photo: await uploadPhoto(photos[0]) })); }} /></SheetFrame>;
}
