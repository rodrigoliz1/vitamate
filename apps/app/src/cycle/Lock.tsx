import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { IonIcon, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { lockClosedOutline } from 'ionicons/icons';
import { canLock, isUnlocked, onLockChange, unlock } from '../services/deviceLock';
import type { CycleSettings } from '@vitamate/domain';
import { shieldScreen } from './disk';

/** Cubre la pantalla en el selector de apps sólo mientras se ve algo privado. */
export function useShield(on: boolean) {
  const [seen, setSeen] = useState(false);
  useIonViewWillEnter(() => setSeen(true));
  useIonViewWillLeave(() => setSeen(false));
  const active = on && seen;
  useEffect(() => { if (!active) return undefined; shieldScreen(true); return () => shieldScreen(false); }, [active]);
}

/** Con el candado puesto, nada de VITACYCLE se dibuja hasta pasar Face ID o el código. */
export function useCycleLock(settings: CycleSettings | null): { locked: boolean; open(): Promise<boolean>; error: string } {
  const [passed, setPassed] = useState(isUnlocked);
  const [error, setError] = useState('');
  useEffect(() => onLockChange(() => setPassed(isUnlocked())), []);
  const open = useCallback(async () => {
    setError('');
    if (!settings?.lock) return true;
    const ok = await unlock('Abrir VITACYCLE');
    if (ok) setPassed(true); else if (!await canLock()) setError('Pon un código en este iPhone para abrirlo.');
    return ok;
  }, [settings?.lock]);
  return { locked: Boolean(settings?.lock) && !passed, open, error };
}

export function Locked({ onOpen, error, children }: { onOpen(): void; error: string; children?: ReactNode }) {
  return <section className="empty-state"><IonIcon icon={lockClosedOutline} /><h2>VITACYCLE está bloqueado</h2><p>Usa Face ID o el código de tu iPhone.</p>{error && <p className="form-error" role="alert">{error}</p>}<button type="button" className="pill-button is-primary" onClick={onOpen}>Desbloquear</button>{children}</section>;
}
