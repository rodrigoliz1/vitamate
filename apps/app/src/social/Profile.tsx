import { useEffect, useState } from 'react';
import { IonActionSheet, IonButton, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { useBackTo } from '../services/useBack';
import { archiveOutline, bookmarkOutline, chatbubbleOutline, ellipsisHorizontal, fitnessOutline, flagOutline, lockClosedOutline, personAddOutline, settingsOutline, shareOutline, sparklesOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, uiLocale, weeklyRatio, type SocialConnection, type SocialProfile } from '@vitamate/domain';
import { Flame } from '../components/Medal';
import type { VitamateSnapshot } from '../data/localRepository';
import { networkApi } from '../services/network';
import { shareInvite } from '../services/share';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { Training } from './Chats';
import { ActivityForm } from './ActivityForm';
import type { SocialState } from '../state/useSocial';
import { useCardChoices } from './cards';
import { PhotoViewer } from '../media/Zoom';
import { stableUrl, useRemote } from './data';
import { EmptyFeed, Feed, joinPosts } from './Feed';
import { HighlightRow } from './Highlights';
import { PairRow } from './Streak';
import { CommonLine } from './People';
import { commonNames, rememberPerson } from './recent';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { PostComposer } from './PostCard';
import { BlockSheet, ChallengeForm, CheerGrid, EditProfile, errorText, Sheet, SocialSettings } from './Sheets';
import { Avatar, CountUp, Name, Ring, SheetFrame, Verified } from './ui';

type Open = 'followers' | 'following' | 'edit' | 'settings' | 'block' | 'remove' | 'cheer' | 'challenge' | 'post' | 'photo' | 'move' | null;

export function ProfilePage({ social, snapshot, training }: { social: SocialState; snapshot: VitamateSnapshot; training: Training }) {
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const backTo = useBackTo();
  const [say, toast] = useToast();
  const [sheet, setSheet] = useState<Open>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const profile = useRemote(`profile:${id}`, () => networkApi.profile(id));
  const posts = useRemote(`posts:${id}`, () => networkApi.posts(id), joinPosts);
  const choices = useCardChoices(snapshot);
  const refresh = () => Promise.all([profile.refresh(), posts.refresh()]);
  useIonViewDidEnter(() => { void refresh(); }, [id]);
  const me = social.overview?.me;
  const person = profile.data;
  const mine = person?.relation === 'self';
  const myId = me?.id;
  const seen = person && !mine ? person.id : '';
  useEffect(() => { if (myId && seen) rememberPerson(myId, seen); }, [myId, seen]);
  const friends = social.overview?.friends ?? [];
  const close = () => setSheet(null);
  const act = async (action: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(true);
    try { await action(); await refresh(); if (done) say(done); } catch (reason) { say(errorText(reason)); } finally { setBusy(false); }
  };
  const follow = (on: boolean) => act(async () => { await networkApi.follow(id, on); if (on) workoutHaptics.tap(); });
  const share = () => { if (me) void shareInvite(me.username).then((copied) => { if (copied) say('Copiamos tu enlace.'); }).catch(() => say('No pudimos abrir el menú para compartir.')); };

  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page"><NavBar title={person ? <h1 translate="no">{`@${person.username}`}</h1> : ''}>{person && (mine ? <><button type="button" aria-label="Archivo" onClick={() => router.push('/social/archivo')}><IonIcon icon={archiveOutline} /></button><button type="button" aria-label="Guardadas" onClick={() => router.push('/social/guardadas')}><IonIcon icon={bookmarkOutline} /></button><button type="button" aria-label="Compartir mi enlace" onClick={share}><IonIcon icon={shareOutline} /></button><button type="button" aria-label="Ajustes de amigos" onClick={() => setSheet('settings')}><IonIcon icon={settingsOutline} /></button></> : <button type="button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>)}</NavBar>
      {!person ? profile.error ? <LoadError text={profile.error} onRetry={() => void refresh()} /> : <Skeleton tall /> : <>
        <section className="profile-head">
          <button type="button" className="profile-face" aria-label={mine ? 'Editar perfil' : 'Ver foto'} disabled={!mine && !person.avatar} onClick={() => setSheet(mine ? 'edit' : 'photo')}>{person.sessions !== undefined ? <Ring ratio={weeklyRatio(person)} size={108} stroke={5}><Avatar person={person} size={92} /></Ring> : <Avatar person={person} size={100} />}</button>
          <h2 translate="no">{person.name}<Verified person={person} /></h2>
          {person.bio ? <p translate="no">{person.bio}</p> : mine && <button type="button" className="text-button" onClick={() => setSheet('edit')}>Agrega una descripción</button>}
          {!mine && commonNames(person) && <p className="profile-common"><CommonLine person={person} /></p>}
          {!mine && person.followsYou && <em>Te sigue</em>}
          <div className="profile-counts"><span><strong>{person.posts}</strong><small>Publicaciones</small></span><button type="button" disabled={!person.visible} onClick={() => setSheet('followers')}><strong>{person.followers}</strong><small>Seguidores</small></button><button type="button" disabled={!person.visible} onClick={() => setSheet('following')}><strong>{person.followed}</strong><small>Seguidos</small></button></div>
          <ProfileActions person={person} busy={busy} onEdit={() => setSheet('edit')} onPost={() => setSheet('post')} onMessage={() => router.push(`/social/mensajes/${id}`)} onCheer={() => setSheet('cheer')} onChallenge={() => setSheet('challenge')} onMove={() => setSheet('move')} onFollow={(on) => void follow(on)}
            onAdd={() => void act(async () => { await social.run(() => socialApi.requestFriend(person.username)); workoutHaptics.done(); })} onCancel={() => void act(() => social.run(() => socialApi.removeFriend(id)))} onAccept={() => void act(async () => { await social.run(() => socialApi.acceptFriend(id)); workoutHaptics.done(); }, t`Tú y ${person.name} ya son amigos.`)} />
        </section>
        {person.sessions !== undefined && <section className="profile-week"><span><Flame lit={Boolean(person.streak)} size={34} /><strong><CountUp value={person.streak ?? 0} /></strong><small>racha</small></span><span><strong>{person.sessions}/{person.weeklyTarget}</strong><small>entrenamientos</small></span><span><strong><CountUp value={person.activeDays ?? 0} /></strong><small>días activos</small></span><span><strong><CountUp value={person.level ?? 0} /></strong><small>nivel</small></span></section>}
        {person.visible && <HighlightRow person={person} mine={mine} onMessage={say} />}
        {person.together && <PairRow streak={person.together} name={person.name} />}
        {person.visible ? <Feed posts={posts.data} error={posts.error} author={id} myId={me?.id ?? ''} friends={friends} onUpdate={posts.update} onRetry={() => void posts.refresh()} onMessage={say}
          empty={mine ? <EmptyFeed title="Tu primera publicación" text="Una foto, lo que lograste hoy o cómo te sientes." action="Publicar" onAction={() => setSheet('post')} /> : <EmptyFeed title="Sin publicaciones" text={t`${person.name} todavía no publica nada.`} />} />
          : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={lockClosedOutline} /></span><h2>Perfil privado</h2><p>Mándale una solicitud. Cuando la acepte verás lo que publica.</p></section>}
        <p className="profile-since">{t`En VITAMATE desde ${new Date(person.memberSince).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' })}`}</p>
      </>}
    </main></IonContent>
    {person && <>
      <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
        ...(person.relation === 'friend' ? [{ text: person.following ? 'Dejar de seguir' : 'Seguir', handler: () => { void follow(!person.following); } }] : []),
        ...(person.followsYou && person.relation !== 'friend' ? [{ text: 'Quitar de mis seguidores', handler: () => { void act(() => networkApi.removeFollower(id)); } }] : []),
        ...(person.relation === 'friend' ? [{ text: 'Eliminar amistad', role: 'destructive', handler: () => { window.setTimeout(() => setSheet('remove'), 250); } }] : []),
        { text: 'Bloquear o reportar', role: 'destructive', handler: () => { window.setTimeout(() => setSheet('block'), 250); } }, { text: 'Cancelar', role: 'cancel' }]} />
      <Sheet open={sheet === 'followers' || sheet === 'following'} onClose={close}>{(sheet === 'followers' || sheet === 'following') && <Connections id={id} kind={sheet} mine={mine} onOpen={(other) => { close(); router.push(`/social/persona/${other}`); }} onChanged={() => void profile.refresh()} onClose={close} />}</Sheet>
      <Sheet open={sheet === 'edit'} onClose={close}><EditProfile profile={person} onClose={close} onSaved={async () => { await Promise.all([refresh(), social.refresh()]); close(); say('Perfil actualizado.'); }} /></Sheet>
      <Sheet open={sheet === 'settings'} onClose={() => { close(); void profile.refresh(); }}><SocialSettings social={social} onMessage={say} onClose={close} /></Sheet>
      <Sheet open={sheet === 'cheer'} onClose={close}><SheetFrame title={t`Ánimo para ${person.name}`} onClose={close}><CheerGrid person={person} onSent={(text) => { say(text); window.setTimeout(close, 650); }} /></SheetFrame></Sheet>
      <Sheet open={sheet === 'challenge'} onClose={close}><ChallengeForm friends={friends} initialFriend={id} onClose={close} onSave={async (challenge) => { await social.run(() => socialApi.createChallenge(challenge)); say('Reto creado. Les llegó la invitación.'); close(); }} /></Sheet>
      <Sheet open={sheet === 'move'} onClose={close}><ActivityForm weightKg={training.weightKg} friends={friends} initialFriend={id} onClose={close} onSave={(activity, count) => { training.add(activity); close(); say(count ? 'Guardado en tu historial y enviado.' : 'Guardado en tu historial.'); }} /></Sheet>
      <Sheet open={sheet === 'remove'} onClose={close}><SheetFrame title={t`¿Eliminar a ${person.name}?`} onClose={close}><p>Dejarán de ver sus semanas, de seguirse y de poder escribirse. Los retos que ya empezaron siguen. No le avisamos.</p><IonButton expand="block" color="danger" disabled={busy} onClick={() => { close(); void act(() => social.run(() => socialApi.removeFriend(id)), 'Ya no son amigos.'); }}>Eliminar de mis amigos</IonButton></SheetFrame></Sheet>
      <Sheet open={sheet === 'block'} onClose={close}><BlockSheet person={person} onClose={close} onBlocked={async (text) => { say(text); await social.refresh(); close(); window.setTimeout(() => backTo('/social'), 700); }} /></Sheet>
      {me && <Sheet open={sheet === 'post'} onClose={close}><PostComposer me={me} friends={friends} isOpen={person.isOpen} choices={choices} onClose={close} onPosted={(post) => { posts.update((current) => [post, ...current]); void profile.refresh(); close(); say('Publicado.'); }} /></Sheet>}
      <PhotoViewer photo={sheet === 'photo' && person.avatar ? stableUrl(person.avatar) : null} alt={t`Foto de ${person.name}`} onClose={close} />
    </>}{toast}</IonPage>;
}

function ProfileActions({ person, busy, onEdit, onPost, onMessage, onCheer, onChallenge, onMove, onFollow, onAdd, onCancel, onAccept }: { person: SocialProfile; busy: boolean; onEdit(): void; onPost(): void; onMessage(): void; onCheer(): void; onChallenge(): void; onMove(): void; onFollow(on: boolean): void; onAdd(): void; onCancel(): void; onAccept(): void }) {
  if (person.relation === 'self') return <div className="profile-actions"><button type="button" className="pill-button is-primary" onClick={onPost}>Publicar</button><button type="button" className="pill-button" onClick={onEdit}>Editar perfil</button></div>;
  if (person.official) return <div className="profile-actions"><button type="button" className={`pill-button${person.following ? '' : ' is-primary'}`} disabled={busy} onClick={() => onFollow(!person.following)}>{person.following ? 'Siguiendo' : 'Seguir'}</button></div>;
  if (person.relation === 'friend') return <div className="profile-actions is-four"><button type="button" className="pill-button is-primary" onClick={onMessage}><IonIcon icon={chatbubbleOutline} />Mensaje</button><button type="button" className="pill-button" onClick={onMove}><IonIcon icon={fitnessOutline} />Ejercicio</button><button type="button" className="pill-button" onClick={onCheer}><IonIcon icon={sparklesOutline} />Animar</button><button type="button" className="pill-button" onClick={onChallenge}><IonIcon icon={flagOutline} />Retar</button></div>;
  return <div className="profile-actions">
    {person.relation === 'incoming' ? <button type="button" className="pill-button is-primary" disabled={busy} onClick={onAccept}>{busy ? <IonSpinner /> : 'Aceptar amistad'}</button>
      : person.relation === 'requested' ? <button type="button" className="pill-button" disabled={busy} onClick={onCancel}>Cancelar solicitud</button>
      : <button type="button" className="pill-button is-primary" disabled={busy} onClick={onAdd}><IonIcon icon={personAddOutline} />Agregar</button>}
    {(person.isOpen || person.following) && <button type="button" className="pill-button" disabled={busy} onClick={() => onFollow(!person.following)}>{person.following ? 'Siguiendo' : 'Seguir'}</button>}
    {person.canMessage && <button type="button" className="pill-button" onClick={onMessage}>Mensaje</button>}</div>;
}

function Connections({ id, kind, mine, onOpen, onChanged, onClose }: { id: string; kind: 'followers' | 'following'; mine: boolean; onOpen(id: string): void; onChanged(): void; onClose(): void }) {
  const [people, setPeople] = useState<SocialConnection[] | null>(null);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    networkApi.connections(id, kind).then((next) => { if (active) { setPeople(next); setMore(next.length === 50); } }, (reason) => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [id, kind]);
  const act = async (action: () => Promise<unknown>, change: (current: SocialConnection[]) => SocialConnection[]) => { if (busy) return; setBusy(true); try { await action(); setPeople((current) => current && change(current)); onChanged(); } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); } };
  return <SheetFrame title={kind === 'followers' ? 'Seguidores' : 'Seguidos'} onClose={onClose}>{error && <p className="form-error" role="alert">{error}</p>}
    {!people ? !error && <div className="request-loading"><IonSpinner aria-label="Cargando" /></div> : people.length ? <div className="settings-group">{people.map((person) => <div className="settings-row social-row" key={person.id}><button type="button" className="social-open" onClick={() => onOpen(person.id)}><Avatar person={person} /><Name person={person} /></button>
      {mine && (kind === 'followers' ? <button type="button" className="pill-button" disabled={busy} onClick={() => void act(() => networkApi.removeFollower(person.id), (current) => current.filter((item) => item.id !== person.id))}>Quitar</button>
        : <button type="button" className="pill-button" disabled={busy} onClick={() => void act(() => networkApi.follow(person.id, false), (current) => current.filter((item) => item.id !== person.id))}>Dejar</button>)}</div>)}</div> : <p>{kind === 'followers' ? 'Todavía nadie.' : 'Todavía no sigue a nadie.'}</p>}
    {more && people && <button type="button" className="text-button" disabled={busy} onClick={() => { setBusy(true); networkApi.connections(id, kind, people.length).then((next) => { setPeople([...people, ...next]); setMore(next.length === 50); }, (reason) => setError(errorText(reason))).finally(() => setBusy(false)); }}>Ver más</button>}</SheetFrame>;
}
