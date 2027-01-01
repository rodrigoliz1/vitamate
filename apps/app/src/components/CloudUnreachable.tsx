import { errorText } from '../services/errorText';
import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonSpinner } from '@ionic/react';
import { cloudOfflineOutline } from 'ionicons/icons';

/** Sesión iniciada en un teléfono sin copia local y sin red: se espera, nunca se empieza de cero. */
export function CloudUnreachable({ onRetry, onSignOut }: { onRetry(): void; onSignOut(): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.addEventListener('online', onRetry);
    window.addEventListener('vitamate:native-resume', onRetry);
    return () => { window.removeEventListener('online', onRetry); window.removeEventListener('vitamate:native-resume', onRetry); };
  });
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!busy) return undefined;
    const timer = window.setTimeout(() => setBusy(false), 6_000);
    return () => window.clearTimeout(timer);
  }, [busy]);
  return <IonPage className="app-page"><IonContent fullscreen><main className="premium-gate"><span><IonIcon icon={cloudOfflineOutline} /></span><h1>No pudimos abrir tu cuenta</h1><p>Tu historial está a salvo. Revisa tu conexión a internet y vuelve a intentarlo.</p>
    <button type="button" className="pill-button is-primary is-wide" disabled={busy} onClick={() => { setBusy(true); onRetry(); }}>{busy ? <IonSpinner /> : 'Reintentar'}</button>
    <button type="button" className="text-button" onClick={() => { setProblem(''); void onSignOut().catch((reason: Error) => setProblem(errorText(reason))); }}>Cerrar sesión</button>{problem && <p className="form-error" role="alert">{problem}</p>}</main></IonContent></IonPage>;
}
