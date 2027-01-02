import { errorText } from '../services/errorText';
import { useEffect, useState, type FormEvent } from 'react';
import { IonButton, IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { barbell, flame, moon, ribbon, thumbsUp, trophy } from 'ionicons/icons';
import { CHALLENGE_DAYS, CHALLENGE_METRICS, CHEERS, safeLink, suggestedTarget, t, translate, uiLocale, type ChallengeMetric, type ChallengeMode, type CheerKind, type NewChallenge, type QuietGroup, type SocialFriend, type SocialOverview, type SocialPerson, type SocialProfile, type SocialRequestCard, type StaffState, type TagsFrom } from '@vitamate/domain';
import { UsernameForm } from '../components/UsernameGate';
import { MyCode } from '../seal/SealUi';
import { moderationApi, networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { InviteResult, SocialState } from '../state/useSocial';
import { PhotoFlow } from '../media/PhotoFlow';
import { CloseFriends } from './CloseFriends';
import { uploadPhoto } from './data';
import { Avatar, burst, centerOf, Name, SheetFrame, useSubmit, Verified } from './ui';

export type Me = NonNullable<SocialOverview['me']>;
export { errorText };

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
    socialApi.requestCard(person.id).then((next) => { if (active) setCard(next); }, (reason: unknown) => { if (active) setFailed(errorText(reason, 'No pudimos cargar más datos.')); });
    return () => { active = false; };
  }, [person.id]);
  if (blocking) return <BlockSheet person={person} onBlocked={onBlocked} onClose={onClose} onBack={() => setBlocking(false)} />;
  const others = card ? card.mutualCount - card.mutual.length : 0;
  return <SheetFrame title="Solicitud de amistad" onClose={onClose}>
    <div className="request-person"><Avatar person={person} size={76} /><strong translate="no">{person.name}<Verified person={person} /></strong><small translate="no">{`@${person.username}`}</small></div>
    {card ? <dl className="request-facts">
      <div><dt>En VITAMATE desde</dt><dd>{new Date(card.memberSince).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' })}</dd></div>
      <div><dt>Amistades en común</dt><dd>{card.mutualCount ? <span translate="no">{`${card.mutual.join(', ')}${others > 0 ? ` +${others}` : ''}`}</span> : 'Ninguna'}</dd></div>
      {card.sharing && <><div><dt>Racha</dt><dd>{card.streak === 1 ? '1 día' : t`${card.streak} días`}</dd></div><div><dt>Nivel</dt><dd>{card.level}</dd></div></>}
    </dl> : failed ? <p className="social-note">{failed}</p> : <div className="request-loading"><IonSpinner aria-label="Cargando" /></div>}
    <p className="social-privacy">El nombre lo escribe cada quien. Si no sabes quién es, mejor pregúntale antes por otro medio. Al aceptar, verán la semana de ambos y lo que publiquen, y podrán escribirse y llamarse.</p>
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
    <PhotoFlow open={source} onClose={() => setSource(false)} mode="avatar" onError={setError} onDone={({ photos }) => { setError(''); setPhoto(photos[0]); }} />
  </SheetFrame>;
}

const QUIET: Array<{ group: QuietGroup; label: string; hint: string }> = [
  { group: 'messages', label: 'Mensajes', hint: 'Lo que te escriben tus amigos.' },
  { group: 'people', label: 'Amistades', hint: 'Solicitudes, aceptaciones y seguidores.' },
  { group: 'games', label: 'Juegos', hint: 'Invitaciones, tu turno y resultados.' },
  { group: 'shop', label: 'VITASHOP', hint: 'Pedidos, preguntas y calificaciones.' },
  { group: 'challenges', label: 'Retos y ánimos', hint: 'Invitaciones, quien se une y ánimos.' },
  { group: 'posts', label: 'Publicaciones', hint: 'Me gusta, comentarios, etiquetas y menciones.' },
];

const TAGS_FROM: Array<{ id: TagsFrom; label: string }> = [{ id: 'everyone', label: 'Todos' }, { id: 'known', label: 'Conocidos' }, { id: 'nobody', label: 'Nadie' }];

export function SocialSettings({ social, onMessage, onClose }: { social: SocialState; onMessage(text: string): void; onClose(): void }) {
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [naming, setNaming] = useState(false);
  const [panel, setPanel] = useState<'close' | 'verify' | 'code' | null>(null);
  const [staff, setStaff] = useState<StaffState | null>(null);
  const router = useIonRouter();
  const { busy, error, setError, submit } = useSubmit();
  const { overview } = social;
  const me = overview?.me;
  const id = me?.id;
  useEffect(() => { if (id) moderationApi.me().then(setStaff, () => undefined); }, [id]);
  useEffect(() => {
    let active = true;
    if (id) networkApi.profile(id).then((next) => { if (active) setProfile(next); }, (reason) => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [id, setError]);
  if (!overview || !me) return null;
  if (naming) return <UsernameForm title="Cambiar username" initial={me.username} current={me.username} onSave={async (username) => { await social.run(() => socialApi.setUsername(username)); onMessage('Username actualizado.'); onClose(); }}><p>Puedes cambiarlo una vez cada 14 días. El anterior quedará libre.</p></UsernameForm>;
  if (panel === 'close') return <CloseFriends onClose={() => setPanel(null)} onSaved={() => { setPanel(null); onMessage('Lista guardada.'); }} />;
  if (panel === 'code') return <MyCode onClose={() => setPanel(null)} />;
  if (panel === 'verify') return <VerifyForm onClose={() => setPanel(null)} onSent={() => { setPanel(null); setProfile((current) => current && { ...current, canVerify: false }); onMessage('Recibimos tu solicitud. La revisa una persona de VITAMATE.'); }} />;
  const quiet = profile?.quiet ?? [];
  const change = (changes: { isOpen?: boolean; searchable?: boolean; keepStories?: boolean; tagsFrom?: TagsFrom; messagesFrom?: TagsFrom; quiet?: QuietGroup[] }) => void submit(async () => { await networkApi.updateProfile(changes); setProfile((current) => current ? { ...current, ...changes } : current); });
  const toggle = (label: string, hint: string, on: boolean, onClick: () => void, disabled = busy) => <div className="settings-row" key={label}><span className="social-setting"><strong>{label}</strong><small>{hint}</small></span><button type="button" role="switch" className="switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={onClick}><i /></button></div>;
  return <SheetFrame title="Ajustes de amigos" onClose={onClose}>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="settings-group"><button type="button" className="settings-row settings-row--action" onClick={() => setNaming(true)}><span className="social-setting"><strong>Cambiar username</strong><small translate="no">{`@${me.username}`}</small></span></button>
      {toggle('Perfil abierto', 'Cualquiera puede seguirte y ver lo que publicas para seguidores.', Boolean(profile?.isOpen), () => change({ isOpen: !profile?.isOpen }), busy || !profile)}
      {toggle('Aparecer en el buscador', 'Si lo apagas, sólo te encuentra quien escriba tu username completo y tus publicaciones no salen en el buscador ni en los hashtags.', profile?.searchable !== false, () => change({ searchable: profile?.searchable === false }), busy || !profile)}
      {toggle('Guardar mis historias en el archivo', 'A las 24 horas dejan de verse y sólo tú las conservas. Si lo apagas, se borran para siempre.', profile?.keepStories !== false, () => change({ keepStories: profile?.keepStories === false }), busy || !profile)}
      {toggle('Compartir mi semana', 'Racha, nivel, días activos y entrenamientos cumplidos.', me.sharing, () => void submit(() => social.run(() => socialApi.setSharing(!me.sharing))))}</div>
    <div className="settings-group"><button type="button" className="settings-row settings-row--action" onClick={() => setPanel('close')}><span className="social-setting"><strong>Mejores amigos</strong><small>Elige quién ve lo que marcas con la estrella.</small></span></button>
      {profile?.canVerify && <button type="button" className="settings-row settings-row--action" onClick={() => setPanel('verify')}><span className="social-setting"><strong>Solicitar verificación</strong><small>Tu cuenta ya puede pedir el sello de VITAMATE.</small></span></button>}</div>
    <h3>Quién puede etiquetarte</h3>
    <div className="audience-picker" role="radiogroup" aria-label="Quién puede etiquetarte">{TAGS_FROM.map(({ id: from, label }) => <button type="button" role="radio" key={from} aria-checked={(profile?.tagsFrom ?? 'known') === from} disabled={busy || !profile} onClick={() => change({ tagsFrom: from })}>{label}</button>)}</div>
    <p className="social-note">{profile?.tagsFrom === 'everyone' ? 'Cualquiera puede etiquetarte o mencionarte. Siempre puedes quitarte.' : profile?.tagsFrom === 'nobody' ? 'Nadie puede etiquetarte ni avisarte con una mención.' : 'Tus amigos y las personas que sigues. Siempre puedes quitarte.'}</p>
    <h3>Quién puede pedir escribirte</h3>
    <div className="audience-picker" role="radiogroup" aria-label="Quién puede pedir escribirte">{TAGS_FROM.map(({ id: from, label }) => <button type="button" role="radio" key={from} aria-checked={(profile?.messagesFrom ?? 'everyone') === from} disabled={busy || !profile} onClick={() => change({ messagesFrom: from })}>{from === 'known' ? 'Quien sigues' : label}</button>)}</div>
    <p className="social-note">{profile?.messagesFrom === 'nobody' ? 'Sólo tus amigos pueden escribirte.' : profile?.messagesFrom === 'known' ? 'Además de tus amigos, las personas que sigues pueden mandarte una solicitud.' : 'Quien no es tu amigo te manda una solicitud y tú decides si la aceptas.'}</p>
    <h3>Avisarme de</h3>
    <div className="settings-group">{QUIET.map(({ group, label, hint }) => toggle(label, hint, !quiet.includes(group), () => change({ quiet: quiet.includes(group) ? quiet.filter((item) => item !== group) : [...quiet, group] }), busy || !profile))}
      {me.emailNotices !== undefined && toggle('Por correo', 'Cuando alguien te mande una solicitud.', me.emailNotices, () => void submit(() => social.run(() => socialApi.setEmailNotices(!me.emailNotices))))}</div>
    <h3>Privacidad</h3>
    <div className="settings-group"><button type="button" className="settings-row settings-row--action" onClick={() => setPanel('code')}><span className="social-setting"><strong>Código de tus chats</strong><small>Para leerlos en otro teléfono o en la web.</small></span></button>
      {staff && <button type="button" className="settings-row settings-row--action" onClick={() => { onClose(); window.setTimeout(() => router.push('/social/moderacion'), 300); }}><span className="social-setting"><strong>Moderación</strong><small>{staff.open ? staff.open === 1 ? '1 reporte por revisar' : t`${staff.open} reportes por revisar` : 'Nada por revisar'}</small></span></button>}</div>
    <p className="social-privacy">Sólo tus amigos ven tu semana. Los demás sólo pueden pedirte escribirte, y tú decides. Tu correo, peso, comidas, calorías y datos de salud nunca se comparten, salvo lo que tú mismo publiques. Ningún programa revisa tus fotos ni tus mensajes. Los chats llevan cifrado de extremo a extremo: sólo los abren quienes participan. Lo que publicas lo puede revisar una persona de moderación si alguien lo reporta o si lo compartes con todos. En un reto, quienes participan ven tu avance de ese reto.</p>
    {overview.blocked.length > 0 && <><h3>Personas bloqueadas</h3><div className="settings-group">{overview.blocked.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person} /><button type="button" className="pill-button" disabled={busy} onClick={() => void submit(() => social.run(() => socialApi.unblock(person.id)))}>Desbloquear</button></div>)}</div></>}
  </SheetFrame>;
}

function VerifyForm({ onSent, onClose }: { onSent(): void; onClose(): void }) {
  const [reason, setReason] = useState('');
  const [link, setLink] = useState('');
  const { busy, error, setError, submit } = useSubmit();
  const send = (event: FormEvent) => {
    event.preventDefault();
    const url = link.trim() ? safeLink(link.trim()) : null;
    if (reason.trim().length < 20) return setError('Cuéntanos un poco más.');
    if (link.trim() && !url) return setError('Revisa el enlace. Debe verse como https://sitio.com');
    return void submit(async () => { await networkApi.requestVerification(reason.trim(), url?.href ?? null); onSent(); });
  };
  return <SheetFrame title="Solicitar verificación" onClose={onClose}><form onSubmit={send}>
    <p>El sello confirma que la cuenta es de quien dice ser y que aporta a la comunidad. Lo damos a muy pocas cuentas.</p>
    <label className="field"><span>¿Quién eres y qué compartes?</span><textarea rows={4} maxLength={500} value={reason} onChange={(event) => { setReason(event.target.value); setError(''); }} /></label>
    <label className="field"><span>Un enlace que lo confirme (opcional)</span><input type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" value={link} placeholder="https://" onChange={(event) => { setLink(event.target.value); setError(''); }} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide" disabled={busy}>{busy ? <IonSpinner /> : 'Enviar'}</button></form></SheetFrame>;
}

/** Hoja con sus propias transiciones; se desmonta al cerrar. */
export function Sheet({ open, onClose, children }: { open: boolean; onClose(): void; children: React.ReactNode }) {
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && children}</IonModal>;
}
