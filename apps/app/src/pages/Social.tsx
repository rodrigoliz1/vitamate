import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { IonButton, IonContent, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonSpinner, IonToast, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { addOutline, checkmark, closeOutline, exitOutline, flagOutline, flameOutline, lockClosedOutline, peopleOutline, personAddOutline, settingsOutline, shareOutline, sparklesOutline, trophyOutline } from 'ionicons/icons';
import { CHALLENGE_DAYS, CHALLENGE_METRICS, challengeStanding, CHEERS, daysLeft, isUsername, normalizeUsername, rankWeek, suggestedTarget, t, translate, uiLocale, weeklyRatio, type ChallengeMetric, type ChallengeMode, type CheerKind, type NewChallenge, type SocialChallenge, type SocialFriend, type SocialOverview, type SocialPerson, type SocialRequestCard } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import { Flame } from '../components/Medal';
import { UsernameForm } from '../components/UsernameGate';
import { shareInvite } from '../services/share';
import { socialApi } from '../services/social';
import type { InviteResult, SocialState } from '../state/useSocial';

const REFRESH_MS = 30_000;
type Sheet = { type: 'add' } | { type: 'challenge'; friendId?: string } | { type: 'settings' } | { type: 'username' } | { type: 'friend'; id: string } | { type: 'request'; person: SocialPerson } | { type: 'leave'; challenge: SocialChallenge } | null;
type Me = NonNullable<SocialOverview['me']>;

const Social = ({ social }: { social: SocialState }) => {
  const { overview, refresh } = social;
  const [sheet, setSheet] = useState<Sheet>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [visible, setVisible] = useState(false);
  useIonViewDidEnter(() => { setVisible(true); void refresh(); });
  useIonViewDidLeave(() => setVisible(false));
  useEffect(() => {
    if (!visible) return undefined;
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [visible, refresh]);

  const close = () => setSheet(null);
  const act = async (key: string, action: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(key);
    try { await social.run(action); if (done) setMessage(done); } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } finally { setBusy(''); }
  };
  const shareUsername = (me: Me) => void shareInvite(me.username).then((copied) => { if (copied) setMessage('Copiamos tu enlace.'); }).catch(() => setMessage('No pudimos abrir el menú para compartir.'));

  const me = overview?.me;
  const friend = sheet?.type === 'friend' ? overview?.friends.find(({ id }) => id === sheet.id) : undefined;
  const unread = overview?.cheers.filter(({ read }) => !read) ?? [];
  const invited = overview?.challenges.filter(({ status }) => status === 'invited') ?? [];
  const joined = overview?.challenges.filter(({ status }) => status === 'joined') ?? [];

  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell social-page">
      <header className="app-header"><BrandMark compact />{me && <button type="button" className="header-icon" aria-label="Ajustes de amigos" onClick={() => setSheet({ type: 'settings' })}><IonIcon icon={settingsOutline} /></button>}</header>
      <section className="page-title"><h1>Amigos</h1></section>

      {!me ? <SocialPlaceholder social={social} /> : <>
        <section className="social-me">
          <Avatar person={me} />
          <div><strong>{`@${me.username}`}</strong><small><IonIcon icon={flameOutline} />{me.streak === 1 ? '1 día de racha' : t`${me.streak} días de racha`} · {t`Nivel ${me.level}`}</small></div>
          <button type="button" className="round-share" aria-label="Compartir mi enlace" onClick={() => shareUsername(me)}><IonIcon icon={shareOutline} /></button>
        </section>

        {unread.length > 0 && <section><header className="section-head"><h2>Te mandaron ánimos</h2><button type="button" disabled={Boolean(busy)} onClick={() => void act('cheers', socialApi.readCheers)}><IonIcon icon={checkmark} />Vistos</button></header>
          <div className="settings-group">{unread.map((cheer) => <div className="settings-row social-row" key={cheer.id}><Avatar person={cheer.from} /><span><strong>{CHEERS[cheer.kind]}</strong><small>{cheer.from.name}</small></span>
            {overview.friends.some(({ id }) => id === cheer.from.id) && <button type="button" className="pill-button" onClick={() => setSheet({ type: 'friend', id: cheer.from.id })}>Responder</button>}</div>)}</div></section>}

        {overview.incoming.length > 0 && <section><h2>Solicitudes</h2><div className="settings-group">{overview.incoming.map((person) => <div className="settings-row social-row" key={person.id}><button type="button" className="social-open" aria-label={t`Ver quién es ${person.name}`} onClick={() => setSheet({ type: 'request', person })}><Avatar person={person} /><Name person={person} /></button>
          <button type="button" className="icon-button" aria-label={t`Rechazar a ${person.name}`} disabled={Boolean(busy)} onClick={() => void act(person.id, () => socialApi.removeFriend(person.id))}><IonIcon icon={closeOutline} /></button>
          <button type="button" className="pill-button is-primary" disabled={Boolean(busy)} onClick={() => void act(person.id, () => socialApi.acceptFriend(person.id), t`Ya puedes ver la semana de ${person.name}.`)}>{busy === person.id ? <IonSpinner /> : 'Aceptar'}</button></div>)}</div><p className="social-note">Toca a la persona para ver quién es antes de aceptar.</p></section>}

        {invited.length > 0 && <section><h2>Te invitaron a un reto</h2>{invited.map((challenge) => <article className="challenge-card" key={challenge.id}>
          <ChallengeHead challenge={challenge} />
          <p>{challenge.creator && <>{t`${challenge.creator.name} te invita.`} </>}{CHALLENGE_METRICS[challenge.metric].hint} Quienes participen verán tu avance en este reto.</p>
          <footer><button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => void act(challenge.id, () => socialApi.leaveChallenge(challenge.id))}>Ahora no</button><button type="button" className="pill-button is-primary" disabled={Boolean(busy)} onClick={() => void act(challenge.id, () => socialApi.joinChallenge(challenge.id), 'Ya estás dentro. ¡Con todo!')}>Entrar al reto</button></footer>
        </article>)}</section>}

        <section><header className="section-head"><h2>Esta semana</h2><button type="button" onClick={() => setSheet({ type: 'add' })}><IonIcon icon={personAddOutline} />Agregar</button></header>
          {overview.friends.length ? <><div className="settings-group">{rankWeek<SocialFriend>([me, ...overview.friends]).map((person, index) => <WeekRow key={person.id} person={person} place={index + 1} own={person.id === me.id} onOpen={() => setSheet({ type: 'friend', id: person.id })} />)}</div>
            <p className="social-note">El orden mide qué tanto cumple cada quien su propio plan, no quién entrena más.</p></>
            : <button type="button" className="empty-goal" onClick={() => setSheet({ type: 'add' })}><span className="social-empty-icon"><IonIcon icon={peopleOutline} /></span><span><strong>Agrega a tu primera amistad</strong><small>Escribe su username o comparte el tuyo.</small></span></button>}
        </section>

        <section><header className="section-head"><h2>Retos</h2>{overview.friends.length > 0 && <button type="button" onClick={() => setSheet({ type: 'challenge' })}><IonIcon icon={addOutline} />Nuevo</button>}</header>
          {joined.map((challenge) => <ChallengeCard key={challenge.id} challenge={challenge} myId={me.id} onLeave={() => setSheet({ type: 'leave', challenge })} />)}
          {!joined.length && <button type="button" className="empty-goal" onClick={() => setSheet(overview.friends.length ? { type: 'challenge' } : { type: 'add' })}><span className="social-empty-icon"><IonIcon icon={trophyOutline} /></span><span><strong>Pónganse una meta juntos</strong><small>{overview.friends.length ? 'Sumen entrenamientos en equipo o compitan una semana.' : 'Primero agrega a alguien para retarle.'}</small></span></button>}
        </section>
      </>}
    </main>
  </IonContent>

  {me && <>
    <IonModal isOpen={sheet?.type === 'add'} onDidDismiss={close}>{sheet?.type === 'add' && <AddFriend me={me} outgoing={overview.outgoing} onClose={close} onShare={() => shareUsername(me)} onCancel={(person) => act(person.id, () => socialApi.removeFriend(person.id))} onAdd={async (username) => {
      const { status } = await social.run(() => socialApi.requestFriend(username));
      setMessage(status === 'accepted' ? 'Ya son amigos.' : t`Enviamos tu solicitud a @${username}.`);
      close();
    }} />}</IonModal>
    <IonModal isOpen={sheet?.type === 'challenge'} onDidDismiss={close}>{sheet?.type === 'challenge' && <ChallengeForm friends={overview.friends} initialFriend={sheet.friendId} onClose={close} onSave={async (challenge) => { await social.run(() => socialApi.createChallenge(challenge)); setMessage('Reto creado. Les llegó la invitación.'); close(); }} />}</IonModal>
    <IonModal isOpen={Boolean(friend)} onDidDismiss={() => setSheet((current) => current?.type === 'friend' ? null : current)}>{friend && <FriendSheet friend={friend} onClose={close} onChallenge={() => { close(); window.setTimeout(() => setSheet({ type: 'challenge', friendId: friend.id }), 350); }}
      onCheer={async (kind) => { await socialApi.cheer(friend.id, kind); setMessage(t`Le mandaste ánimo a ${friend.name}.`); close(); }}
      onRemove={async () => { await social.run(() => socialApi.removeFriend(friend.id)); setMessage('Ya no son amigos.'); close(); }}
      onBlock={async (reason) => { await social.run(() => socialApi.block(friend.id, reason)); setMessage(reason ? 'Gracias por avisarnos. Bloqueamos a esa persona.' : 'Bloqueamos a esa persona.'); close(); }} />}</IonModal>
    <IonModal isOpen={sheet?.type === 'request'} onDidDismiss={() => setSheet((current) => current?.type === 'request' ? null : current)}>{sheet?.type === 'request' && <RequestSheet person={sheet.person} onClose={close}
      onAccept={async () => { await social.run(() => socialApi.acceptFriend(sheet.person.id)); setMessage(t`Ya puedes ver la semana de ${sheet.person.name}.`); close(); }}
      onReject={async () => { await social.run(() => socialApi.removeFriend(sheet.person.id)); setMessage('Rechazaste la solicitud. No le avisamos.'); close(); }}
      onBlock={async (reason) => { await social.run(() => socialApi.block(sheet.person.id, reason)); setMessage(reason ? 'Gracias por avisarnos. Bloqueamos a esa persona.' : 'Bloqueamos a esa persona.'); close(); }} />}</IonModal>
    <IonModal isOpen={visible && Boolean(social.invite)} onDidDismiss={social.dismissInvite}>{social.invite && <InviteSheet invite={social.invite} onClose={social.dismissInvite} onCancel={async () => {
      const person = overview.outgoing.find(({ username }) => username === social.invite?.username);
      if (person) await social.run(() => socialApi.removeFriend(person.id));
      social.dismissInvite();
      setMessage('Cancelamos la solicitud.');
    }} />}</IonModal>
    <IonModal isOpen={sheet?.type === 'settings'} onDidDismiss={() => setSheet((current) => current?.type === 'settings' ? null : current)}>{sheet?.type === 'settings' && <SheetFrame title="Ajustes de amigos" onClose={close}>
      <div className="settings-group">
        <button type="button" className="settings-row settings-row--action" onClick={() => { close(); window.setTimeout(() => setSheet({ type: 'username' }), 350); }}><span className="social-setting"><strong>Cambiar username</strong><small>{`@${me.username}`}</small></span></button>
        <div className="settings-row"><span className="social-setting"><strong>Compartir mi semana</strong><small>Racha, nivel, días activos y entrenamientos cumplidos.</small></span><button type="button" role="switch" className="switch" aria-label="Compartir mi semana" aria-checked={me.sharing} disabled={Boolean(busy)} onClick={() => void act('sharing', () => socialApi.setSharing(!me.sharing))}><i /></button></div>
        {me.emailNotices !== undefined && <div className="settings-row"><span className="social-setting"><strong>Avisarme por correo</strong><small>Cuando alguien te mande una solicitud.</small></span><button type="button" role="switch" className="switch" aria-label="Avisarme por correo" aria-checked={me.emailNotices} disabled={Boolean(busy)} onClick={() => void act('email', () => socialApi.setEmailNotices(!me.emailNotices))}><i /></button></div>}
      </div>
      <p className="social-privacy">Sólo tus amigos ven tu semana. A quien le mandes solicitud verá tu nombre, desde cuándo estás aquí, sus amistades en común y, si compartes tu semana, tu racha y nivel. Tu correo, peso, comidas, calorías y datos de salud nunca se comparten; un entrenamiento que llega de Salud sólo suma al conteo. En un reto, quienes participan ven tu avance de ese reto.</p>
      {overview.blocked.length > 0 && <><h3>Personas bloqueadas</h3><div className="settings-group">{overview.blocked.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person} /><button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => void act(person.id, () => socialApi.unblock(person.id))}>Desbloquear</button></div>)}</div></>}
    </SheetFrame>}</IonModal>
    <IonModal isOpen={sheet?.type === 'username'} onDidDismiss={close}>{sheet?.type === 'username' && <UsernameForm title="Cambiar username" initial={me.username} current={me.username} onSave={async (username) => { await social.run(() => socialApi.setUsername(username)); setMessage('Username actualizado.'); close(); }}><p>Puedes cambiarlo una vez cada 14 días. El anterior quedará libre.</p></UsernameForm>}</IonModal>
    <IonModal isOpen={sheet?.type === 'leave'} onDidDismiss={close}>{sheet?.type === 'leave' && <SheetFrame title={sheet.challenge.finished ? '¿Quitar este reto?' : '¿Salir del reto?'} onClose={close}><p>{sheet.challenge.finished ? 'Dejarás de ver el resultado. Los demás lo conservan.' : 'Tu avance dejará de contar y no podrás volver a entrar.'}</p><IonButton expand="block" color="danger" onClick={() => { const { id } = sheet.challenge; close(); void act(id, () => socialApi.leaveChallenge(id)); }}>{sheet.challenge.finished ? 'Quitar' : 'Salir del reto'}</IonButton></SheetFrame>}</IonModal>
  </>}
  <IonToast position="top" isOpen={Boolean(message)} message={message} duration={2800} onDidDismiss={() => setMessage('')} /></IonPage>;
};

function SocialPlaceholder({ social }: { social: SocialState }) {
  if (social.error && !social.loading) return <section className="empty-state"><h2>No pudimos cargar a tus amigos</h2><p>{social.error}</p><button type="button" className="pill-button is-primary" onClick={() => void social.refresh()}>Reintentar</button></section>;
  return <div className="social-loading"><IonSpinner aria-label="Cargando" /></div>;
}

/** Color estable por persona, para reconocerla sin foto. */
function Avatar({ person }: { person: SocialPerson }) {
  const tone = [...person.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 6;
  return <span className={`social-avatar tone-${tone}`} aria-hidden="true">{person.name.slice(0, 1).toUpperCase()}</span>;
}
function Name({ person }: { person: SocialPerson }) {
  return <span><strong>{person.name}</strong><small>{`@${person.username}`}</small></span>;
}
function Bar({ ratio }: { ratio: number }) {
  return <span className="progress-bar"><i style={{ transform: `scaleX(${Math.min(1, Math.max(0, ratio))})` }} /></span>;
}

function WeekRow({ person, place, own, onOpen }: { person: SocialFriend; place: number; own: boolean; onOpen(): void }) {
  const shared = person.sessions !== undefined;
  const content = <><b className="social-place">{shared ? place : ''}</b><Avatar person={person} /><span className="social-week"><span><strong>{own ? 'Tú' : person.name}</strong>{person.activeToday && <em><IonIcon icon={checkmark} />Hoy</em>}</span>
    {shared ? <><small>{t`${person.sessions} de ${person.weeklyTarget} entrenamientos`}{person.streak ? <> · <IonIcon icon={flameOutline} />{person.streak}</> : null}</small><Bar ratio={weeklyRatio(person)} /></> : <small><IonIcon icon={lockClosedOutline} />Semana privada</small>}</span></>;
  return own ? <div className="settings-row social-row is-own">{content}</div>
    : <button type="button" className="settings-row social-row" onClick={onOpen} aria-label={t`Abrir a ${person.name}`}>{content}<IonIcon className="social-cheer-icon" icon={sparklesOutline} /></button>;
}

const scoreText = (metric: ChallengeMetric, score: number) => metric === 'plan' ? `${score}%` : `${score.toLocaleString(uiLocale())} ${translate(CHALLENGE_METRICS[metric].unit)}`;

function ChallengeHead({ challenge, onLeave }: { challenge: SocialChallenge; onLeave?(): void }) {
  const left = daysLeft(challenge.endsOn);
  return <header><div><strong>{CHALLENGE_METRICS[challenge.metric].label}</strong><small>{challenge.mode === 'together' ? 'En equipo' : 'Competencia'} · {challenge.finished ? 'Terminó' : left <= 1 ? 'Último día' : t`Quedan ${left} días`}</small></div>
    {onLeave && <button type="button" className="icon-button" aria-label={challenge.finished ? 'Quitar reto' : 'Salir del reto'} onClick={onLeave}><IonIcon icon={challenge.finished ? closeOutline : exitOutline} /></button>}</header>;
}

function ChallengeCard({ challenge, myId, onLeave }: { challenge: SocialChallenge; myId: string; onLeave(): void }) {
  const { ranking, total, ratio, done, winners } = challengeStanding(challenge);
  const waiting = challenge.members.filter(({ status }) => status === 'invited');
  const top = Math.max(1, ranking[0]?.score ?? 0);
  const goal = challenge.metric === 'plan' ? '100%' : scoreText(challenge.metric, challenge.target ?? 0);
  const names = (people: SocialPerson[]) => new Intl.ListFormat(uiLocale(), { type: 'conjunction' }).format(people.map(({ id, name }) => id === myId ? translate('Tú') : name));
  return <article className={`challenge-card${done ? ' is-done' : ''}`}>
    <ChallengeHead challenge={challenge} onLeave={onLeave} />
    {challenge.mode === 'together' && <div className="challenge-total"><span><strong>{challenge.metric === 'plan' ? `${total}%` : total.toLocaleString(uiLocale())}</strong><small>{t`de ${goal}`}</small></span><Bar ratio={ratio} /></div>}
    {done && <p className="challenge-result"><IonIcon icon={trophyOutline} />Meta cumplida entre todos</p>}
    {!done && challenge.finished && challenge.mode === 'together' && <p className="challenge-result">{t`Llegaron al ${Math.round(ratio * 100)}% de la meta.`}</p>}
    {challenge.finished && challenge.mode === 'versus' && <p className="challenge-result"><IonIcon icon={trophyOutline} />{winners.length === 0 ? 'Terminó sin registros' : winners.length === 1 ? winners[0].id === myId ? 'Ganaste este reto' : t`Ganó ${winners[0].name}` : t`Empate: ${names(winners)}`}</p>}
    <ol>{ranking.map((member) => <li key={member.id} className={member.id === myId ? 'is-own' : ''}>{challenge.mode === 'versus' && <b>{member.place}</b>}<Avatar person={member} /><span><strong>{member.id === myId ? 'Tú' : member.name}</strong><small>{scoreText(challenge.metric, member.score ?? 0)}</small></span>{challenge.mode === 'versus' && <Bar ratio={(member.score ?? 0) / (challenge.metric === 'plan' ? 100 : top)} />}</li>)}</ol>
    {waiting.length > 0 && !challenge.finished && <small className="challenge-waiting">{t`Falta que acepte: ${names(waiting)}`}</small>}
  </article>;
}

function SheetFrame({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  return <div className="modal-card social-form"><header><div><h2>{title}</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>{children}</div>;
}

/** Envía una vez y muestra el error donde se escribió. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } finally { setBusy(false); }
  };
  return { busy, error, setError, submit };
}

function AddFriend({ me, outgoing, onAdd, onCancel, onShare, onClose }: { me: Me; outgoing: SocialPerson[]; onAdd(username: string): Promise<void>; onCancel(person: SocialPerson): Promise<void>; onShare(): void; onClose(): void }) {
  const [username, setUsername] = useState('');
  const { busy, error, setError, submit } = useSubmit();
  return <SheetFrame title="Agregar a alguien" onClose={onClose}>
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (isUsername(username)) void submit(() => onAdd(username)); }}>
      <label className="field username-field"><span>Su username</span><div><b aria-hidden="true">@</b><input type="text" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send" maxLength={24} value={username} onChange={(event) => { setUsername(normalizeUsername(event.target.value)); setError(''); }} placeholder="su_username" /></div></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <IonButton type="submit" expand="block" className="primary-button" disabled={busy || !isUsername(username)}>{busy ? <IonSpinner /> : 'Enviar solicitud'}</IonButton>
    </form>
    <button type="button" className="social-share-row" onClick={onShare}><span><strong>{`@${me.username}`}</strong><small>Comparte tu enlace: al abrirlo te llega su solicitud.</small></span><IonIcon icon={shareOutline} /></button>
    {outgoing.length > 0 && <><h3>Esperando respuesta</h3><div className="settings-group">{outgoing.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><span><strong>{`@${person.username}`}</strong></span><button type="button" className="pill-button" onClick={() => void onCancel(person)}>Cancelar</button></div>)}</div></>}
  </SheetFrame>;
}

type BlockReason = 'username' | 'harassment' | null;
function BlockOptions({ busy, onBlock }: { busy: boolean; onBlock(reason: BlockReason): void }) {
  return <div className="social-options"><button type="button" disabled={busy} onClick={() => onBlock(null)}>Sólo bloquear</button><button type="button" disabled={busy} onClick={() => onBlock('harassment')}>Bloquear y reportar: me molesta</button><button type="button" disabled={busy} onClick={() => onBlock('username')}>Bloquear y reportar: nombre ofensivo</button></div>;
}

/** Quién te mandó solicitud, con lo que esa persona deja ver antes de aceptarla. */
function RequestSheet({ person, onAccept, onReject, onBlock, onClose }: { person: SocialPerson; onAccept(): Promise<void>; onReject(): Promise<void>; onBlock(reason: BlockReason): Promise<void>; onClose(): void }) {
  const [card, setCard] = useState<SocialRequestCard | null>(null);
  const [failed, setFailed] = useState('');
  const [blocking, setBlocking] = useState(false);
  const { busy, error, submit } = useSubmit();
  useEffect(() => {
    let active = true;
    socialApi.requestCard(person.id).then((next) => { if (active) setCard(next); }, (reason: unknown) => { if (active) setFailed(reason instanceof Error ? reason.message : 'No pudimos cargar más datos.'); });
    return () => { active = false; };
  }, [person.id]);
  if (blocking) return <SheetFrame title={t`Bloquear a ${person.name}`} onClose={onClose}><p>No podrá encontrarte ni mandarte solicitudes. No le avisamos.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <BlockOptions busy={busy} onBlock={(reason) => void submit(() => onBlock(reason))} /><button type="button" className="text-button" onClick={() => setBlocking(false)}>Volver</button></SheetFrame>;
  const others = card ? card.mutualCount - card.mutual.length : 0;
  return <SheetFrame title="Solicitud de amistad" onClose={onClose}>
    <div className="request-person"><Avatar person={person} /><strong>{person.name}</strong><small>{`@${person.username}`}</small></div>
    {card ? <dl className="request-facts">
      <div><dt>En VITAMATE desde</dt><dd>{new Date(card.memberSince).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' })}</dd></div>
      <div><dt>Amistades en común</dt><dd>{card.mutualCount ? `${card.mutual.join(', ')}${others > 0 ? ` +${others}` : ''}` : 'Ninguna'}</dd></div>
      {card.sharing && <><div><dt>Racha</dt><dd>{card.streak === 1 ? '1 día' : t`${card.streak} días`}</dd></div><div><dt>Nivel</dt><dd>{card.level}</dd></div></>}
    </dl> : failed ? <p className="social-note">{failed}</p> : <div className="request-loading"><IonSpinner aria-label="Cargando" /></div>}
    <p className="social-privacy">El nombre lo escribe cada quien. Si no sabes quién es, mejor pregúntale antes por otro medio. Al aceptar, verán la semana de ambos.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="primary-button" disabled={busy} onClick={() => void submit(onAccept)}>{busy ? <IonSpinner /> : 'Aceptar'}</IonButton>
    <footer className="social-sheet-links"><button type="button" disabled={busy} onClick={() => void submit(onReject)}>Rechazar</button><button type="button" onClick={() => setBlocking(true)}>Bloquear o reportar</button></footer>
  </SheetFrame>;
}

function InviteSheet({ invite, onCancel, onClose }: { invite: InviteResult; onCancel(): Promise<void>; onClose(): void }) {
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

function FriendSheet({ friend, onCheer, onChallenge, onRemove, onBlock, onClose }: { friend: SocialFriend; onCheer(kind: CheerKind): Promise<void>; onChallenge(): void; onRemove(): Promise<void>; onBlock(reason: BlockReason): Promise<void>; onClose(): void }) {
  const [view, setView] = useState<'main' | 'remove' | 'block'>('main');
  const { busy, error, submit } = useSubmit();
  if (view === 'remove') return <SheetFrame title={t`¿Eliminar a ${friend.name}?`} onClose={onClose}><p>Dejarán de ver sus semanas. Los retos que ya empezaron siguen. No le avisamos.</p>{error && <p className="form-error" role="alert">{error}</p>}<IonButton expand="block" color="danger" disabled={busy} onClick={() => void submit(onRemove)}>Eliminar de mis amigos</IonButton><button type="button" className="text-button" onClick={() => setView('main')}>Volver</button></SheetFrame>;
  if (view === 'block') return <SheetFrame title={t`Bloquear a ${friend.name}`} onClose={onClose}><p>No podrá encontrarte, mandarte ánimos ni invitarte. Saldrás de los retos que comparten. No le avisamos.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <BlockOptions busy={busy} onBlock={(reason) => void submit(() => onBlock(reason))} /><button type="button" className="text-button" onClick={() => setView('main')}>Volver</button></SheetFrame>;
  return <SheetFrame title={friend.name} onClose={onClose}>
    <p className="social-handle">{`@${friend.username}`}</p>
    {friend.sessions !== undefined ? <div className="social-stats"><span><Flame lit={Boolean(friend.streak)} size={30} /><strong>{friend.streak}</strong><small>racha</small></span><span><strong>{friend.sessions}/{friend.weeklyTarget}</strong><small>entrenamientos</small></span><span><strong>{friend.activeDays}</strong><small>días activos</small></span><span><strong>{friend.level}</strong><small>nivel</small></span></div> : <p>Prefiere no compartir su semana. Puedes mandarle ánimo o invitarle a un reto.</p>}
    <h3>Mándale ánimo</h3>
    <div className="cheer-grid">{(Object.keys(CHEERS) as CheerKind[]).map((kind) => <button type="button" key={kind} disabled={busy} onClick={() => void submit(() => onCheer(kind))}>{CHEERS[kind]}</button>)}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="primary-button" onClick={onChallenge}><IonIcon slot="start" icon={flagOutline} />Proponer un reto</IonButton>
    <footer className="social-sheet-links"><button type="button" onClick={() => setView('remove')}>Eliminar amistad</button><button type="button" onClick={() => setView('block')}>Bloquear o reportar</button></footer>
  </SheetFrame>;
}

function ChallengeForm({ friends, initialFriend, onSave, onClose }: { friends: SocialFriend[]; initialFriend?: string; onSave(challenge: NewChallenge): Promise<void>; onClose(): void }) {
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
    <fieldset><legend>¿Con quién?</legend><div className="friend-chips">{friends.map((person) => { const on = chosen.includes(person.id); return <button type="button" key={person.id} aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => { setError(''); setChosen((current) => on ? current.filter((id) => id !== person.id) : current.length < 9 ? [...current, person.id] : current); }}><Avatar person={person} />{person.name}</button>; })}</div></fieldset>
    <label className="field"><span>¿Qué cuenta?</span><select value={metric} onChange={(event) => { setMetric(event.target.value as ChallengeMetric); setCustom(null); }}>{(Object.keys(CHALLENGE_METRICS) as ChallengeMetric[]).map((item) => <option key={item} value={item}>{CHALLENGE_METRICS[item].label}</option>)}</select><small>{CHALLENGE_METRICS[metric].hint}</small></label>
    <div className="segmented" role="group" aria-label="Duración">{CHALLENGE_DAYS.map((item) => <button type="button" key={item} className={days === item ? 'is-active' : ''} aria-pressed={days === item} onClick={() => setDays(item)}>{t`${item} días`}</button>)}</div>
    {needsTarget && <label className="field"><span>{t`Meta entre todos (${translate(CHALLENGE_METRICS[metric].unit)})`}</span><input inputMode="numeric" value={target} onChange={(event) => setCustom(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
    <p className="social-note">{mode === 'versus' ? 'Gana quien llegue más alto al terminar. Empieza hoy.' : 'Suman lo de todos. Empieza hoy.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton type="submit" expand="block" className="primary-button" disabled={busy}>{busy ? <IonSpinner /> : 'Crear reto'}</IonButton>
  </form></SheetFrame>;
}

export default Social;
