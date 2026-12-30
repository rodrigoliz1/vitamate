import { lazy, Suspense, type ComponentType } from 'react';
import { IonContent, IonPage } from '@ionic/react';
import { Skeleton } from '../social/page';

/** Página que se descarga al abrirla. La pantalla ya existe mientras llega, para que Ionic la anime. */
export function later<Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> {
  const Page = lazy(() => load().then((page) => ({ default: page }))) as unknown as ComponentType<Props>;
  return function Later(props: Props) {
    return <Suspense fallback={<IonPage className="app-page"><IonContent fullscreen><main className="page-shell"><Skeleton tall /></main></IonContent></IonPage>}><Page {...props} /></Suspense>;
  };
}
