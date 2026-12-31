import { useCallback, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { closeOutline, lockClosed } from 'ionicons/icons';
import { t, type SocialConnection } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { commonNames } from './recent';
import { errorText } from './Sheets';
import { Avatar, Name } from './ui';

export function CommonLine({ person }: { person: Pick<SocialConnection, 'mutual' | 'mutualNames'> }) {
  const common = commonNames(person);
  return common ? <>{common.rest > 0 ? t`Le siguen ${common.names} y ${common.rest} más` : common.names.includes(', ') ? t`Le siguen ${common.names}` : t`Le sigue ${common.names}`}</> : null;
}

/** Fila de una persona con su acción al lado. Lo que cambia se recuerda aquí, para que se vea igual en todas las listas. */
export function usePersonRows(social: SocialState, say: (text: string) => void, onOpen: (person: SocialConnection) => void) {
  const [changes, setChanges] = useState<Record<string, Partial<SocialConnection>>>({});
  const [busy, setBusy] = useState('');
  const forget = useCallback(() => setChanges({}), []);
  const patch = (id: string, change: Partial<SocialConnection>) => setChanges((current) => ({ ...current, [id]: { ...current[id], ...change } }));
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
  const row = (known: SocialConnection, onForget?: () => void) => {
    const person = { ...known, ...changes[known.id] };
    const quiet = person.relation === 'requested' || Boolean(person.following);
    return <div className="settings-row social-row people-row" key={person.id}>
      <button type="button" className="social-open" onClick={() => onOpen(person)}><Avatar person={person} size={50} /><Name person={person}><span translate="no">{`@${person.username}`}</span>{person.isOpen === false && person.relation !== 'friend' && <IonIcon icon={lockClosed} aria-label="Perfil privado" />}{commonNames(person) && <span className="people-common"><CommonLine person={person} /></span>}</Name></button>
      {person.relation === 'friend' ? <small>Amistad</small> : <button type="button" className={`pill-button${quiet ? '' : ' is-primary'}`} disabled={busy === person.id} onClick={() => void act(person)}>{busy === person.id ? <IonSpinner /> : label(person)}</button>}
      {onForget && <button type="button" className="people-forget" aria-label={t`Quitar a ${person.name} de recientes`} onClick={onForget}><IonIcon icon={closeOutline} /></button>}</div>;
  };
  return { row, forget };
}
