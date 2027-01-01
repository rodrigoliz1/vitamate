import { useEffect, useState, type ReactNode } from 'react';
import { IonContent, IonIcon, IonPage, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { close } from 'ionicons/icons';
import { uiLanguage, uiLocale } from '@vitamate/domain';
import type { Pair, SoulVault } from '@vitamate/domain/soul';
import { shieldScreen } from '../cycle/disk';
import { setDarkScreen } from '../services/nativePlatform';
import { useBack } from '../services/useBack';
import { NavBar, Skeleton } from '../social/page';
import { soul, useSoul } from './store';
import './soul.css';

export interface SoulProps { userId: string | null }
export const pick = (pair: Pair): string => pair[uiLanguage() === 'en' ? 1 : 0];
export const longDay = (day: string) => new Intl.DateTimeFormat(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** La pantalla está a la vista: Ionic conserva las anteriores montadas. */
export function useSeen(): boolean {
  const [seen, setSeen] = useState(false);
  useIonViewWillEnter(() => setSeen(true));
  useIonViewWillLeave(() => setSeen(false));
  return seen;
}
// Dos pantallas se cruzan al navegar: la tapa se quita cuando ya no queda ninguna.
let shields = 0;
function useShield() {
  const seen = useSeen();
  useEffect(() => {
    if (!seen) return undefined;
    shields += 1; shieldScreen(true);
    return () => { shields -= 1; if (!shields) shieldScreen(false); };
  }, [seen]);
}

/** Espera a que se abra lo guardado; si no se puede leer, lo dice en vez de empezar de cero. */
export function WithVault({ userId, children }: SoulProps & { children(vault: SoulVault): ReactNode }) {
  const { vault, error } = useSoul(userId);
  if (error) return <section className="empty-state"><h2>No pudimos abrir tu espacio</h2><p>Lo que guardaste sigue en este dispositivo.</p><button type="button" className="pill-button is-primary" onClick={() => void soul.retry()}>Reintentar</button></section>;
  return vault ? <>{children(vault)}</> : <Skeleton rows={3} tall />;
}

export function Shell({ title, back = '/vitasoul', actions, userId, children }: SoulProps & { title: string; back?: string; actions?: ReactNode; children(vault: SoulVault): ReactNode }) {
  useShield();
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page so"><NavBar title={title} back={back}>{actions}</NavBar><WithVault userId={userId}>{children}</WithVault></main></IonContent></IonPage>;
}

/** Pantalla completa y oscura, sin barra de pestañas: sólo lo que se está haciendo. */
export function Night({ label, step, steps, back = '/vitasoul', userId, children }: SoulProps & { label: string; step?: number; steps?: number; back?: string; children(vault: SoulVault): ReactNode }) {
  useShield();
  const seen = useSeen();
  const goBack = useBack();
  useEffect(() => { if (!seen) return undefined; setDarkScreen(true); return () => setDarkScreen(false); }, [seen]);
  return <IonPage className="app-page so-night-page"><IonContent fullscreen scrollY><main className="so-night">
    <header><button type="button" className="so-close" aria-label="Cerrar" onClick={() => goBack(back)}><IonIcon icon={close} /></button><h1>{label}</h1>{steps ? <span className="so-steps" role="img" aria-label={`${(step ?? 0) + 1}/${steps}`}>{Array.from({ length: steps }, (_, index) => <i key={index} className={index <= (step ?? 0) ? 'is-on' : ''} />)}</span> : <span />}</header>
    <WithVault userId={userId}>{children}</WithVault>
  </main></IonContent></IonPage>;
}
