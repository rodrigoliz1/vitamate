import { errorText } from '../services/errorText';
import { useEffect, useState, type FormEvent } from 'react';
import { IonButton, IonModal, IonSpinner } from '@ionic/react';
import { isUsername, normalizeUsername } from '@vitamate/domain';
import { socialApi } from '../services/social';
import type { SocialState } from '../state/useSocial';
import { canUseUsername, UsernameField, useUsernameStatus } from './UsernameField';

/** Cuentas creadas antes de existir el username: lo eligen al volver a entrar. */
export function UsernameGate({ social, preferredName, open }: { social: SocialState; preferredName: string; open: boolean }) {
  const [clear, setClear] = useState(false);
  const wanted = open && social.needsUsername;
  // Nunca se encima a un entrenamiento, a otra hoja ni a un festejo.
  useEffect(() => {
    if (!wanted) { setClear(false); return undefined; }
    const timer = window.setInterval(() => {
      if (document.body.classList.contains('guided-workout-active') || document.querySelector('ion-modal:not(.overlay-hidden):not(.username-modal)')) return;
      setClear(true);
      window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [wanted]);
  return <IonModal isOpen={wanted && clear} backdropDismiss={false} keyboardClose={false} canDismiss={async (_data, role) => role !== 'backdrop' && role !== 'gesture'} className="username-modal">
    <UsernameForm title="Elige tu username" initial={normalizeUsername(preferredName)} onSave={(username) => social.run(() => socialApi.setUsername(username)).then(() => undefined)}>
      <p>Ahora puedes entrenar con amigos en VITAMATE. Con tu username te encuentran y te agregan.</p>
    </UsernameForm>
  </IonModal>;
}

export function UsernameForm({ title, initial, current, children, onSave }: { title: string; initial: string; current?: string; children?: React.ReactNode; onSave(username: string): Promise<void> }) {
  const [username, setUsername] = useState(isUsername(initial) ? initial : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = useUsernameStatus(username === current ? '' : username);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canUseUsername(status)) return;
    setBusy(true);
    setError('');
    try { await onSave(username); } catch (reason) { setError(errorText(reason, 'No pudimos guardarlo. Inténtalo de nuevo.')); } finally { setBusy(false); }
  };
  return <form className="modal-card social-form" onSubmit={submit}>
    <header><div><h2>{title}</h2></div></header>
    {children}
    <UsernameField value={username} status={status} onChange={(value) => { setUsername(value); setError(''); }} />
    <p className="social-privacy">Tus amigos ven tu nombre, tu racha, tu nivel y cuántos días cumpliste. Nunca tu correo, peso, comidas ni datos de salud.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton type="submit" expand="block" className="primary-button" disabled={busy || !canUseUsername(status)}>{busy ? <IonSpinner /> : 'Guardar username'}</IonButton>
  </form>;
}
