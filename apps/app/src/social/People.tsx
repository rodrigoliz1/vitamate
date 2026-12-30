import { useEffect, useRef, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { closeCircle, closeOutline, lockClosed, peopleCircleOutline, searchOutline, shareOutline } from 'ionicons/icons';
import { t, type SocialConnection } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { shareInvite } from '../services/share';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { commonNames, forgetPeople, forgetPerson, recentPeople, rememberPerson } from './recent';
import { errorText } from './Sheets';
import { Avatar, Name } from './ui';

export function CommonLine({ person }: { person: Pick<SocialConnection, 'mutual' | 'mutualNames'> }) {
  const common = commonNames(person);
  return common ? <>{common.rest > 0 ? t`Le siguen ${common.names} y ${common.rest} más` : common.names.includes(', ') ? t`Le siguen ${common.names}` : t`Le sigue ${common.names}`}</> : null;
}

/** Buscador de personas: lo que viste, gente en común y resultados mientras escribes. */
export function PeoplePage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const me = social.overview?.me;
  const owner = me?.id ?? '';
  const [value, setValue] = useState('');
  const [found, setFound] = useState<{ query: string; people: SocialConnection[]; error?: string } | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const recent = useRemote(`recent:${owner}`, async () => owner ? networkApi.people(recentPeople(owner)) : []);
  const suggested = useRemote(`suggested:${owner}`, async () => owner ? networkApi.search('') : []);
  const [turn, setTurn] = useState(0);
  const query = value.trim().replace(/^@/, '');
  useIonViewDidEnter(() => { setIds(recentPeople(owner)); void recent.refresh(); void suggested.refresh(); setTurn((current) => current + 1); }, [owner]);
  useEffect(() => setIds(recentPeople(owner)), [owner]);
  useEffect(() => {
    if (query.length < 2) return undefined;
    let live = true;
    const timer = window.setTimeout(() => { networkApi.search(query).then((people) => { if (live) setFound({ query, people }); }, (reason) => { if (live) setFound({ query, people: [], error: errorText(reason) }); }); }, 220);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query, turn]);

  const open = (person: SocialConnection) => {
    setIds(rememberPerson(owner, person.id));
    field.current?.blur();
    router.push(`/social/persona/${person.id}`);
  };
  /** Cambia a esa persona en las tres listas a la vez. */
  const patch = (id: string, change: Partial<SocialConnection>) => {
    const edit = (people: SocialConnection[]) => people.map((person) => person.id === id ? { ...person, ...change } : person);
    recent.update(edit); suggested.update(edit); setFound((current) => current && { ...current, people: edit(current.people) });
  };
  const act = async (person: SocialConnection) => {
    if (busy) return;
    setBusy(person.id);
    try {
      if (person.relation === 'incoming') { await social.run(() => socialApi.acceptFriend(person.id)); patch(person.id, { relation: 'friend', following: true }); say(t`Tú y ${person.name} ya son amigos.`); }
      else if (person.relation === 'requested') { await social.run(() => socialApi.removeFriend(person.id)); patch(person.id, { relation: 'none' }); }
      else if (person.following || person.isOpen || person.official) { await networkApi.follow(person.id, !person.following); patch(person.id, { following: !person.following }); }
      else { const { status } = await social.run(() => socialApi.requestFriend(person.username)); patch(person.id, { relation: status === 'accepted' ? 'friend' : 'requested' }); }
      workoutHaptics.tap();
    } catch (reason) { say(errorText(reason)); } finally { setBusy(''); }
  };
  const label = (person: SocialConnection) => person.relation === 'incoming' ? 'Aceptar' : person.relation === 'requested' ? 'Enviada' : person.following ? 'Siguiendo' : person.isOpen || person.official ? 'Seguir' : 'Agregar';
  const row = (person: SocialConnection, onForget?: () => void) => { const quiet = person.relation === 'requested' || Boolean(person.following); return <div className="settings-row social-row people-row" key={person.id}>
    <button type="button" className="social-open" onClick={() => open(person)}><Avatar person={person} size={50} /><Name person={person}><span translate="no">{`@${person.username}`}</span>{person.isOpen === false && person.relation !== 'friend' && <IonIcon icon={lockClosed} aria-label="Perfil privado" />}{commonNames(person) && <span className="people-common"><CommonLine person={person} /></span>}</Name></button>
    {person.relation === 'friend' ? <small>Amistad</small> : <button type="button" className={`pill-button${quiet ? '' : ' is-primary'}`} disabled={busy === person.id} onClick={() => void act(person)}>{busy === person.id ? <IonSpinner /> : label(person)}</button>}
    {onForget && <button type="button" className="people-forget" aria-label={t`Quitar a ${person.name} de recientes`} onClick={onForget}><IonIcon icon={closeOutline} /></button>}</div>; };

  const seen = ids.flatMap((id) => recent.data?.find((person) => person.id === id) ?? []);
  const others = (suggested.data ?? []).filter(({ id }) => !ids.includes(id));
  const outgoing = social.overview?.outgoing ?? [];
  const fresh = found?.query === query;
  // Mientras llega la búsqueda nueva se filtra lo anterior: la lista no parpadea.
  const shown = fresh ? found.people : found?.people.filter(({ username, name }) => username.startsWith(query.toLowerCase()) || name.toLowerCase().includes(query.toLowerCase())) ?? [];
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page people-page">
    <NavBar title={<label className="people-search"><IonIcon icon={searchOutline} /><input ref={field} type="search" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="search" maxLength={40} value={value} aria-label="Buscar personas" placeholder="Nombre o username" onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') field.current?.blur(); }} />{value && <button type="button" aria-label="Borrar búsqueda" onClick={() => { setValue(''); field.current?.focus(); }}><IonIcon icon={closeCircle} /></button>}</label>} />
    {!me ? <Skeleton /> : query.length > 1 ? <section>{shown.length > 0 ? <div className="settings-group">{shown.map((person) => row(person))}</div> : !fresh ? <Skeleton rows={4} /> : found.error ? <LoadError text={found.error} onRetry={() => setTurn((current) => current + 1)} />
      : <div className="people-none"><h2>{t`Sin resultados para «${query}»`}</h2><p>Revisa cómo se escribe o mándale tu enlace para que te agregue.</p><button type="button" className="pill-button is-primary" onClick={() => void shareInvite(me.username).then((copied) => { if (copied) say('Copiamos tu enlace.'); }).catch(() => say('No pudimos abrir el menú para compartir.'))}>Compartir mi enlace</button></div>}</section> : <>
      <button type="button" className="social-share-row meet-door" onClick={() => router.push('/social/conocer')}><span><strong>Conocer gente</strong><small>Personas con tus mismos gustos y metas.</small></span><IonIcon icon={peopleCircleOutline} /></button>
      {seen.length > 0 && <section><header className="people-head"><h2>Recientes</h2><button type="button" onClick={() => setIds(forgetPeople(owner))}>Borrar todo</button></header><div className="settings-group">{seen.map((person) => row(person, () => setIds(forgetPerson(owner, person.id))))}</div></section>}
      {!suggested.data ? suggested.error ? <LoadError text={suggested.error} onRetry={() => void suggested.refresh()} /> : <Skeleton rows={4} /> : others.length > 0 && <section><header className="people-head"><h2>Quizá te interesen</h2></header><div className="settings-group">{others.map((person) => row(person))}</div></section>}
      {outgoing.length > 0 && <section><header className="people-head"><h2>Esperando respuesta</h2></header><div className="settings-group">{outgoing.map((person) => row({ ...person, relation: 'requested' }))}</div></section>}
      <button type="button" className="social-share-row" onClick={() => void shareInvite(me.username).then((copied) => { if (copied) say('Copiamos tu enlace.'); }).catch(() => say('No pudimos abrir el menú para compartir.'))}><span><strong translate="no">{`@${me.username}`}</strong><small>Comparte tu enlace: al abrirlo te llega su solicitud.</small></span><IonIcon icon={shareOutline} /></button></>}
  </main></IonContent>{toast}</IonPage>;
}
