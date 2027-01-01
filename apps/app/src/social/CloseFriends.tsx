import { errorText } from '../services/errorText';
import { useEffect, useState } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { checkmarkCircle, ellipseOutline, star } from 'ionicons/icons';
import { t, type SocialAudience, type SocialFriend } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import { useRemote } from './data';
import { Avatar, Name, SheetFrame, useSubmit } from './ui';

export const useCloseFriends = () => useRemote('close-friends', networkApi.closeFriends);

/** Quién ve lo que se publica para mejores amigos. Nadie sabe si está o no en la lista. */
export function CloseFriends({ action = 'Guardar', onSaved, onClose }: { action?: string; onSaved(ids: string[]): void; onClose(): void }) {
  const [friends, setFriends] = useState<SocialFriend[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const { busy, error, setError, submit } = useSubmit();
  useEffect(() => {
    let live = true;
    Promise.all([socialApi.overview(), networkApi.closeFriends()]).then(([overview, ids]) => { if (live) { setChosen(ids); setFriends(overview.friends); } }, (reason: Error) => { if (live) { setFriends([]); setError(errorText(reason)); } });
    return () => { live = false; };
  }, [setError]);
  const flip = (id: string) => { workoutHaptics.tap(); setChosen((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]); };
  return <SheetFrame title="Mejores amigos" onClose={onClose}>
    <p>Sólo ellos verán lo que marques con la estrella. No le avisamos a nadie cuando entra o sale de tu lista.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!friends ? <div className="request-loading"><IonSpinner aria-label="Cargando" /></div> : friends.length ? <div className="settings-group">{friends.map((person) => { const on = chosen.includes(person.id); return <button type="button" role="checkbox" aria-checked={on} className="settings-row social-row close-row" key={person.id} onClick={() => flip(person.id)}><Avatar person={person} /><Name person={person} /><IonIcon className={on ? 'is-on' : ''} icon={on ? checkmarkCircle : ellipseOutline} /></button>; })}</div>
      : !error && <p className="social-note">Primero agrega a alguien a tus amigos.</p>}
    {friends && friends.length > 0 && <button type="button" className="pill-button is-primary is-wide" disabled={busy} onClick={() => void submit(async () => { await networkApi.setCloseFriends(chosen); onSaved(chosen); })}>{busy ? <IonSpinner /> : action}</button>}</SheetFrame>;
}

/** Si mi perfil es abierto; `undefined` mientras no se sabe. Con un perfil privado nada llega a «todos». */
export const useMyOpen = (): boolean | undefined => useRemote('my-open', async () => {
  const { me } = await socialApi.overview();
  return me ? Boolean((await networkApi.profile(me.id)).isOpen) : false;
}).data ?? undefined;

/** Con quién se comparte: todos los que pueden ver el perfil o la lista propia. */
export function AudiencePicker({ value, open, everyone, onChange }: { value: SocialAudience; open?: boolean; /** Los reels los puede descubrir cualquiera. */ everyone?: boolean; onChange(value: SocialAudience): void }) {
  const [choosing, setChoosing] = useState(false);
  const close = useCloseFriends();
  const count = close.data?.length ?? 0;
  const mine = useMyOpen();
  const reach = open ?? mine;
  const wide = everyone && reach !== false;
  const shown = value === 'everyone' && !wide ? 'followers' : value;
  const pick = (next: SocialAudience) => { workoutHaptics.tap(); onChange(next); if (next === 'close' && close.data && !count) setChoosing(true); };
  const option = (id: SocialAudience, label: string) => <button type="button" role="radio" aria-checked={shown === id} onClick={() => pick(id)}>{id === 'close' && <IonIcon icon={star} />}{label}</button>;
  return <><h3>¿Quién la ve?</h3>
    <div className="audience-picker" role="radiogroup" aria-label="¿Quién la ve?">{wide && option('everyone', 'Todos')}{(!wide || !reach) && option('followers', reach && !wide ? 'Todos' : 'Seguidores')}{shown === 'friends' && option('friends', 'Amigos')}{option('close', 'Mejores amigos')}</div>
    {shown === 'everyone' && <p className="social-note">Cualquiera en VITAMATE puede verlo y comentarlo.</p>}
    {everyone && !wide && shown === 'followers' && <p className="social-note">Tu perfil es privado: sólo lo ven tus amigos y quienes ya te siguen. Para llegar a más personas, abre tu perfil en Ajustes de Social.</p>}
    {shown === 'close' && <p className="social-note">{count === 1 ? '1 persona en tu lista.' : t`${count} personas en tu lista.`} <button type="button" className="inline-link" onClick={() => setChoosing(true)}>{count ? 'Editar lista' : 'Elegir personas'}</button></p>}
    <IonModal isOpen={choosing} onDidDismiss={() => setChoosing(false)}>{choosing && <CloseFriends onClose={() => setChoosing(false)} onSaved={(ids) => { close.update(() => ids); setChoosing(false); }} />}</IonModal></>;
}
