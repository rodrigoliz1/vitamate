import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { IonIcon } from '@ionic/react';
import { arrowUpCircle } from 'ionicons/icons';
import { activeWorkoutRepository } from '../data/activeWorkoutRepository';
import { checkAppVersion } from '../services/api';
import './update.css';

/** Con una versión nueva ya disponible, ésta pide actualizarse. Sin internet, o si no se sabe, se sigue usando. */
export function UpdateGate({ signedIn }: { signedIn: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    // Sólo lo que se instala desde Apple tiene de dónde actualizarse.
    if (!signedIn || Capacitor.getPlatform() !== 'ios' || import.meta.env.VITE_APNS_ENVIRONMENT !== 'production') return undefined;
    let live = true;
    let checked = 0;
    const check = async () => {
      if (Date.now() - checked < 60_000) return;
      checked = Date.now();
      try {
        const { build } = await CapacitorApp.getInfo();
        const found = await checkAppVersion(Number(build));
        // Un entrenamiento en curso se termina primero.
        if (live) setUrl(found.update && !activeWorkoutRepository.isOpen() ? found.url : null);
      } catch { checked = 0; }
    };
    const resume = () => void check();
    void check();
    window.addEventListener('vitamate:native-resume', resume);
    return () => { live = false; window.removeEventListener('vitamate:native-resume', resume); };
  }, [signedIn]);
  if (!url) return null;
  return <div className="update-gate" role="alertdialog" aria-modal="true" aria-labelledby="update-title"><div>
    <IonIcon icon={arrowUpCircle} aria-hidden="true" />
    <h1 id="update-title">Hay una nueva versión</h1>
    <p>Actualiza VITAMATE para seguir. Tus datos se quedan como están.</p>
    <button type="button" className="pill-button is-primary is-wide" autoFocus onClick={() => { window.location.href = url; }}>Actualizar</button>
    <small>Se abre TestFlight. Toca «Actualizar» junto a VITAMATE y vuelve a entrar.</small>
  </div></div>;
}
