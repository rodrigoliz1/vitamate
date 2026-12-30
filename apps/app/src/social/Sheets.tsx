import { useEffect, useState, type FormEvent } from 'react';
import { IonButton, IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { barbell, flame, moon, ribbon, shareOutline, thumbsUp, trophy } from 'ionicons/icons';
import { CHALLENGE_DAYS, CHALLENGE_METRICS, CHEERS, isUsername, normalizeUsername, suggestedTarget, t, translate, uiLocale, type ChallengeMetric, type ChallengeMode, type CheerKind, type NewChallenge, type QuietGroup, type SocialConnection, type SocialFriend, type SocialOverview, type SocialPerson, type SocialProfile, type SocialRequestCard } from '@vitamate/domain';
import { UsernameForm } from '../components/UsernameGate';
import type { NativePhotoSource } from '../services/nativeCamera';
import { networkApi } from '../services/network';
import { shareInvite } from '../services/share';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { InviteResult, SocialState } from '../state/useSocial';
import { pickPhoto, squarePhoto, uploadPhoto } from './data';
import { Avatar, burst, centerOf, Name, PhotoSourceSheet, SheetFrame, useSubmit } from './ui';

export type Me = NonNullable<SocialOverview['me']>;
export const errorText = (reason: unknown) => reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.';

export const CHEER_ART: Record<CheerKind, { icon: string; tone: string }> = {
  great: { icon: thumbsUp, tone: '#45729c' }, streak: { icon: flame, tone: '#d9702f' }, train: { icon: barbell, tone: '#5a7a16' },
  steady: { icon: ribbon, tone: '#8a5a86' }, congrats: { icon: trophy, tone: '#b8861f' }, rest: { icon: moon, tone: '#3d7f7c' },
};

export function CheerGrid({ person, onSent }: { person: SocialPerson; onSent(text: string): void }) {
  const [sent, setSent] = useState<CheerKind | null>(null);
  const { busy, error, submit } = useSubmit();
  return <><div className="cheer-grid">{(Object.keys(CHEERS) as CheerKind[]).map((kind) => <button type="button" key={kind} className={sent === kind ? 'is-sent' : ''} style={{ '--tone': CHEER_ART[kind].tone } as React.CSSProperties} disabled={busy} onClick={(event) => {
    const origin = centerOf(event.currentTarget);
    void submit(async () => { await socialApi.cheer(person.id, kind); burst(origin, CHEER_ART[kind].icon, CHEER_ART[kind].tone); workoutHaptics.done(); setSent(kind); onSent(t`Le mandaste ánimo a ${person.name}.`); });
  }}><IonIcon icon={CHEER_ART[kind].icon} />{CHEERS[kind]}</button>)}</div>{error && <p className="form-error" role="alert">{error}</p>}</>;
}

/** Buscar por username, sugerencias y el enlace propio. */
export function AddFriend({ me, social, onOpen, onMessage, onClose }: { me: Me; social: SocialState; onOpen(id: string): void; onMessage(text: string): void; onClose(): void }) {
  const [value, setValue] = useState('');
  const [found, setFound] = useState<{ query: string; people: SocialConnection[] } | null>(null);
  const [asked, setAsked] = useState<string[]>([]);
  const { busy, error, setError, submit } = useSubmit();
  const outgoing = social.overview?.outgoing ?? [];
  const query = value.length >= 3 ? value : '';
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { networkApi.search(query).then((people) => { if (active) setFound({ query, people }); }, (reason) => { if (active) { setFound({ query, people: [] }); setError(errorText(reason)); } }); }, query ? 300 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, setError]);
  const add = (person: SocialPerson) => void submit(async () => {
    const { status } = await social.run(() => socialApi.requestFriend(person.username));
    setAsked((current) => [...current, person.id]);
    workoutHaptics.done();
    onMessage(status === 'accepted' ? 'Ya son amigos.' : t`Enviamos tu solicitud a @${person.username}.`);
  });
  const people = found?.query === query ? found.people : null;
  return <SheetFrame title="Buscar personas" onClose={onClose}>
    <label className="field username-field"><span>Username</span><div><b aria-hidden="true">@</b><input type="search" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={24} value={value} onChange={(event) => { setValue(normalizeUsername(event.target.value)); setError(''); }} placeholder="su_username" /></div></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!people ? <div className="request-loading"><IonSpinner aria-label="Cargando" /></div> : <>
      {!query && people.length > 0 && <h3>Quizá conoces</h3>}
      {people.length > 0 && <div className="settings-group">{people.map((person) => { const waiting = asked.includes(person.id) || person.relation === 'requested'; return <div className="settings-row social-row" key={person.id}>
        <button type="button" className="social-open" onClick={() => onOpen(person.id)}><Avatar person={person} /><Name person={person}>{person.mutual ? <><span translate="no">{`@${person.username}`}</span> · {person.mutual === 1 ? '1 en común' : t`${person.mutual} en común`}</> : undefined}</Name></button>
        {person.relation === 'self' ? null : person.relation === 'friend' ? <small>Amistad</small> : <button type="button" className={`pill-button${waiting ? '' : ' is-primary'}`} disabled={busy || waiting} onClick={() => add(person)}>{waiting ? 'Enviada' : person.relation === 'incoming' ? 'Aceptar' : 'Agregar'}</button>}</div>; })}</div>}
      {query && !people.length && !error && <p className="social-note">{isUsername(query) ? 'Nadie tiene ese username. Revisa cómo se escribe.' : 'Un username empieza con letra.'}</p>}</>}
    <button type="button" className="social-share-row" onClick={() => void shareInvite(me.username).then((copied) => { if (copied) onMessage('Copiamos tu enlace.'); }).catch(() => onMessage('No pudimos abrir el menú para compartir.'))}><span><strong translate="no">{`@${me.username}`}</strong><small>Comparte tu enlace: al abrirlo te llega su solicitud.</small></span><IonIcon icon={shareOutline} /></button>
    {outgoing.length > 0 && <><h3>Esperando respuesta</h3><div className="settings-group">{outgoing.map((person) => <div className="settings-row social-row" key={person.id}><button type="button" className="social-open" onClick={() => onOpen(person.id)}><Avatar person={person} /><Name person={person} /></button><button type="button" className="pill-button" disabled={busy} onClick={() => void submit(async () => { await social.run(() => socialApi.removeFriend(person.id)); setAsked((current) => current.filter((id) => id !== person.id)); })}>Cancelar</button></div>)}</div></>}
  </SheetFrame>;
}

export type BlockReason = 'username' | 'harassment' | null;
export function BlockSheet({ person, onBlocked, onClose, onBack }: { person: SocialPerson; onBlocked(text: string): Promise<unknown> | void; onClose(): void; onBack?(): void }) {
  const { busy, error, submit } = useSubmit();
  const block = (reason: BlockReason) => void submit(async () => { await socialApi.block(person.id, reason); await onBlocked(reason ? 'Gracias por avisarnos. Bloqueamos a esa persona.' : 'Bloqueamos a esa persona.'); });
  return <SheetFrame title={t`Bloquear a ${person.name}`} onClose={onClose}><p>No podrá encontrarte, escribirte ni ver lo que publicas, y saldrás de los retos que comparten. No le avisamos.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <div className="social-options"><button type="button" disabled={busy} onClick={() => block(null)}>Sólo bloquear</button><button type="button" disabled={busy} onClick={() => block('harassment')}>Bloquear y reportar: me molesta</button><button type="button" disabled={busy} onClick={() => block('username')}>Bloquear y reportar: nombre ofensivo</button></div>
    {onBack && <button type="button" className="text-button" onClick={onBack}>Volver</button>}</SheetFrame>;
}

/** Quién te mandó solicitud, con lo que esa persona deja ver antes de aceptarla. */
export function RequestSheet({ person, onAccept, onReject, onBlocked, onClose }: { person: SocialPerson; onAccept(): Promise<void>; onReject(): Promise<void>; onBlocked(text: string): Promise<void>; onClose(): void }) {
  const [card, setCard] = useState<SocialRequestCard | null>(null);
  const [failed, setFailed] = useState('');
  const [blocking, setBlocking] = useState(false);
  const { busy, error, submit } = useSubmit();
  useEffect(() => {
    let active = true;
    socialApi.requestCard(person.id).then((next) => { if (active) setCard(next); }, (reason: unknown) => { if (active) setFailed(reason instanceof Error ? reason.message : 'No pudimos cargar más datos.'); });
    return () => { active = false; };
  }, [person.id]);
  if (blocking) return <BlockSheet person={person} onBlocked={onBlocked} onClose={onClose} onBack={() => setBlocking(false)} />;
  const others = card ? card.mutualCount - card.mutual.length : 0;
  return <SheetFrame title="Solicitud de amistad" onClose={onClose}>
    <div className="request-person"><Avatar person={person} size={76} /><strong translate="no">{person.name}</strong><small translate="no">{`@${person.username}`}</small></div>
    {card ? <dl className="request-facts">
      <div><dt>En VITAMATE desde</dt><dd>{new Date(card.memberSince).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' })}</dd></div>
      <div><dt>Amistades en común</dt><dd>{card.mutualCount ? <span translate="no">{`${card.mutual.join(', ')}${others > 0 ? ` +${others}` : ''}`}</span> : 'Ninguna'}</dd></div>
      {card.sharing && <><div><dt>Racha</dt><dd>{card.streak === 1 ? '1 día' : t`${card.streak} días`}</dd></div><div><dt>Nivel</dt><dd>{card.level}</dd></div></>}
    </dl> : failed ? <p className="social-note">{failed}</p> : <div className="request-loading"><IonSpinner aria-label="Cargando" /></div>}
    <p className="social-privacy">El nombre lo escribe cada quien. Si no sabes quién es, mejor pregúntale antes por otro medio. Al aceptar, verán la semana de ambos y lo que publiquen, y podrán escribirse.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="primary-button" disabled={busy} onClick={() => void submit(onAccept)}>{busy ? <IonSpinner /> : 'Aceptar'}</IonButton>
    <footer className="social-sheet-links"><button type="button" disabled={busy} onClick={() => void submit(onReject)}>Rechazar</button><button type="button" onClick={() => setBlocking(true)}>Bloquear o reportar</button></footer>
  </SheetFrame>;
}

export function InviteSheet({ invite, onCancel, onClose }: { invite: InviteResult; onCancel(): Promise<void>; onClose(): void }) {
  const { busy, error, submit } = useSubmit();
  const title = { pending: 'Solicitud enviada', accepted: 'Ya son amigos', self: 'Este es tu enlace', error: 'No se pudo enviar' }[invite.status];
  return <SheetFrame title={title} onClose={onClose}>
    <p>{invite.status === 'pending' ? t`Le mandamos tu solicitud a @${invite.username}. Cuando acepte, verán la semana de ambos.`
      : invite.status === 'accepted' ? t`Tú y @${invite.username} ya pueden mandarse ánimos y retarse.`
      : invite.status === 'error' ? invite.message : 'Compártelo para que otras personas te agreguen.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="primary-button" onClick={onClose}>Listo</IonButton>
    {invite.status === 'pending' && <button type="button" className="text-button" disabled={busy} onClick={() => void submit(onCancel)}>Cancelar solicitud</button>}
  </SheetFrame>;
}

export function ChallengeForm({ friends, initialFriend, onSave, onClose }: { friends: SocialFriend[]; initialFriend?: string; onSave(challenge: NewChallenge): Promise<void>; onClose(): void }) {
  const [mode, setMode] = useState<ChallengeMode>('together');
  const [metric, setMetric] = useState<ChallengeMetric>('sessions');
  const [days, setDays] = useState<number>(7);
  const [chosen, setChosen] = useState<string[]>(initialFriend ? [initialFriend] : friends.length === 1 ? [friends[0].id] : []);
  const [custom, setCustom] = useState<string | null>(null);
  const { busy, error, setError, submit } = useSubmit();
  const needsTarget = mode === 'together' && metric !== 'plan';
  const suggested = suggestedTarget(metric, chosen.length + 1, days);
  const target = custom ?? String(suggested ?? '');
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen.length) return setError('Elige con quién.');
    const value = Number(target);
    if (needsTarget && (!Number.isInteger(value) || value < 1 || value > 100_000)) return setError('Escribe una meta mayor a cero.');
    return void submit(() => onSave({ mode, metric, target: needsTarget ? value : null, days, friendIds: chosen }));
  };
  return <SheetFrame title="Nuevo reto" onClose={onClose}><form onSubmit={save}>
    <div className="segmented" role="group" aria-label="Tipo de reto">{(['together', 'versus'] as const).map((item) => <button type="button" key={item} className={mode === item ? 'is-active' : ''} aria-pressed={mode === item} onClick={() => setMode(item)}>{item === 'together' ? 'En equipo' : 'Competir'}</button>)}</div>
    <fieldset><legend>¿Con quién?</legend><div className="friend-chips">{friends.map((person) => { const on = chosen.includes(person.id); return <button type="button" key={person.id} aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => { setError(''); setChosen((current) => on ? current.filter((id) => id !== person.id) : current.length < 9 ? [...current, person.id] : current); }}><Avatar person={person} /><span translate="no">{person.name}</span></button>; })}</div></fieldset>
    <label className="field"><span>¿Qué cuenta?</span><select value={metric} onChange={(event) => { setMetric(event.target.value as ChallengeMetric); setCustom(null); }}>{(Object.keys(CHALLENGE_METRICS) as ChallengeMetric[]).map((item) => <option key={item} value={item}>{CHALLENGE_METRICS[item].label}</option>)}</select><small>{CHALLENGE_METRICS[metric].hint}</small></label>
    <div className="segmented" role="group" aria-label="Duración">{CHALLENGE_DAYS.map((item) => <button type="button" key={item} className={days === item ? 'is-active' : ''} aria-pressed={days === item} onClick={() => setDays(item)}>{t`${item} días`}</button>)}</div>
    {needsTarget && <label className="field"><span>{t`Meta entre todos (${translate(CHALLENGE_METRICS[metric].unit)})`}</span><input inputMode="numeric" value={target} onChange={(event) => setCustom(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
    <p className="social-note">{mode === 'versus' ? 'Gana quien llegue más alto al terminar. Empieza hoy.' : 'Suman lo de todos. Empieza hoy.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton type="submit" expand="block" className="primary-button" disabled={busy}>{busy ? <IonSpinner /> : 'Crear reto'}</IonButton>
  </form></SheetFrame>;
}

export function EditProfile({ profile, onSaved, onClose }: { profile: SocialProfile; onSaved(): Promise<unknown>; onClose(): void }) {
  const [bio, setBio] = useState(profile.bio);
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const { busy, error, setError, submit } = useSubmit();
  const [source, setSource] = useState(false);
  const pick = async (from: NativePhotoSource) => { try { const next = await pickPhoto(from, 1_024); if (next) setPhoto(await squarePhoto(next)); } catch (reason) { setError(errorText(reason)); } };
  const shown = photo === undefined ? profile : { ...profile, avatar: photo };
  return <SheetFrame title="Editar perfil" onClose={onClose}>
    <div className="profile-photo"><button type="button" onClick={() => setSource(true)} aria-label="Cambiar foto de perfil"><Avatar person={shown} size={104} /></button><div><button type="button" className="pill-button" onClick={() => setSource(true)}>Cambiar foto</button>{shown.avatar && <button type="button" className="text-button" onClick={() => setPhoto(null)}>Quitar</button>}</div></div>
    <label className="field"><span>Sobre ti</span><textarea rows={3} maxLength={160} value={bio} placeholder="Qué entrenas, qué buscas…" onChange={(event) => { setBio(event.target.value); setError(''); }} /><small>{t`${160 - bio.length} caracteres`}</small></label>
    <p className="social-privacy">Tu foto, nombre, username y esta descripción los puede ver cualquier persona en VITAMATE que te encuentre.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="primary-button" disabled={busy} onClick={() => void submit(async () => {
      await networkApi.updateProfile({ bio: bio.trim(), ...(photo === undefined ? {} : { avatar: photo ? await uploadPhoto(photo) : null }) });
      await onSaved();
    })}>{busy ? <IonSpinner /> : 'Guardar'}</IonButton>
    <PhotoSourceSheet isOpen={source} onClose={() => setSource(false)} onPick={(from) => void pick(from)} />
  </SheetFrame>;
}

const QUIET: Array<{ group: QuietGroup; label: string; hint: string }> = [
  { group: 'messages', label: 'Mensajes', hint: 'Lo que te escriben tus amigos.' },
  { group: 'people', label: 'Amistades', hint: 'Solicitudes, aceptaciones y seguidores.' },
  { group: 'challenges', label: 'Retos y ánimos', hint: 'Invitaciones, quien se une y ánimos.' },
  { group: 'posts', label: 'Publicaciones', hint: 'Me gusta y comentarios.' },
];

export function SocialSettings({ social, onMessage, onClose }: { social: SocialState; onMessage(text: string): void; onClose(): void }) {
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [naming, setNaming] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const { overview } = social;
  const me = overview?.me;
  const id = me?.id;
  useEffect(() => {
    let active = true;
    if (id) networkApi.profile(id).then((next) => { if (active) setProfile(next); }, (reason) => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [id, setError]);
  if (!overview || !me) return null;
  if (naming) return <UsernameForm title="Cambiar username" initial={me.username} current={me.username} onSave={async (username) => { await social.run(() => socialApi.setUsername(username)); onMessage('Username actualizado.'); onClose(); }}><p>Puedes cambiarlo una vez cada 14 días. El anterior quedará libre.</p></UsernameForm>;
  const quiet = profile?.quiet ?? [];
  const change = (changes: { isOpen?: boolean; quiet?: QuietGroup[] }) => void submit(async () => { await networkApi.updateProfile(changes); setProfile((current) => current ? { ...current, ...changes } : current); });
  const toggle = (label: string, hint: string, on: boolean, onClick: () => void, disabled = busy) => <div className="settings-row" key={label}><span className="social-setting"><strong>{label}</strong><small>{hint}</small></span><button type="button" role="switch" className="switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={onClick}><i /></button></div>;
  return <SheetFrame title="Ajustes de amigos" onClose={onClose}>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="settings-group"><button type="button" className="settings-row settings-row--action" onClick={() => setNaming(true)}><span className="social-setting"><strong>Cambiar username</strong><small translate="no">{`@${me.username}`}</small></span></button>
      {toggle('Perfil abierto', 'Cualquiera puede seguirte y ver lo que publicas para seguidores.', Boolean(profile?.isOpen), () => change({ isOpen: !profile?.isOpen }), busy || !profile)}
      {toggle('Compartir mi semana', 'Racha, nivel, días activos y entrenamientos cumplidos.', me.sharing, () => void submit(() => social.run(() => socialApi.setSharing(!me.sharing))))}</div>
    <h3>Avisarme de</h3>
    <div className="settings-group">{QUIET.map(({ group, label, hint }) => toggle(label, hint, !quiet.includes(group), () => change({ quiet: quiet.includes(group) ? quiet.filter((item) => item !== group) : [...quiet, group] }), busy || !profile))}
      {me.emailNotices !== undefined && toggle('Por correo', 'Cuando alguien te mande una solicitud.', me.emailNotices, () => void submit(() => social.run(() => socialApi.setEmailNotices(!me.emailNotices))))}</div>
    <h3>Privacidad</h3>
    <p className="social-privacy">Sólo tus amigos ven tu semana y pueden escribirte. Tu correo, peso, comidas, calorías y datos de salud nunca se comparten, salvo lo que tú mismo publiques. Las fotos y publicaciones pasan por una revisión automática contra contenido dañino. Los mensajes viajan cifrados y se guardan en nuestros servidores, pero no llevan cifrado de extremo a extremo. En un reto, quienes participan ven tu avance de ese reto.</p>
    {overview.blocked.length > 0 && <><h3>Personas bloqueadas</h3><div className="settings-group">{overview.blocked.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person} /><button type="button" className="pill-button" disabled={busy} onClick={() => void submit(() => social.run(() => socialApi.unblock(person.id)))}>Desbloquear</button></div>)}</div></>}
  </SheetFrame>;
}

/** Hoja con sus propias transiciones; se desmonta al cerrar. */
export function Sheet({ open, onClose, children }: { open: boolean; onClose(): void; children: React.ReactNode }) {
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && children}</IonModal>;
}
