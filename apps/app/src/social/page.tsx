import { useCallback, useState, type ReactNode } from 'react';
import { IonIcon, IonToast, useIonRouter } from '@ionic/react';
import { chevronBack } from 'ionicons/icons';

/** Barra fija de las pantallas que se abren desde Amigos. */
export function NavBar({ title, children, back = '/social' }: { title: ReactNode; children?: ReactNode; back?: string }) {
  const router = useIonRouter();
  return <header className="nav-bar"><button type="button" className="nav-back" aria-label="Volver" onClick={() => router.canGoBack() ? router.goBack() : router.push(back, 'back', 'replace')}><IonIcon icon={chevronBack} /></button><div className="nav-title">{typeof title === 'string' ? <h1>{title}</h1> : title}</div><div className="nav-actions">{children}</div></header>;
}

export function useToast(): [(text: string) => void, ReactNode] {
  const [message, setMessage] = useState('');
  const show = useCallback((text: string) => setMessage(text), []);
  return [show, <IonToast key="toast" position="top" isOpen={Boolean(message)} message={message} duration={2_600} onDidDismiss={() => setMessage('')} />];
}

export function LoadError({ text, onRetry }: { text: string; onRetry(): void }) {
  return <section className="empty-state"><h2>No pudimos cargar esto</h2><p>{text}</p><button type="button" className="pill-button is-primary" onClick={onRetry}>Reintentar</button></section>;
}

/** Siluetas del tamaño del contenido: la pantalla no brinca al llegar los datos. */
export function Skeleton({ rows = 3, tall }: { rows?: number; tall?: boolean }) {
  return <div className="skeleton" aria-label="Cargando" role="status">{Array.from({ length: rows }, (_, index) => <div key={index} className={tall ? 'is-tall' : ''}><i /><span><b /><b /></span></div>)}</div>;
}
