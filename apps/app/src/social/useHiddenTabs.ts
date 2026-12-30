import { useEffect } from 'react';
import { useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';

const CLASS = 'tabs-hidden';
/** Las pantallas con teclado usan todo el alto: la barra inferior se aparta mientras están abiertas. */
export function useHiddenTabs(): void {
  useIonViewWillEnter(() => document.documentElement.classList.add(CLASS));
  useIonViewWillLeave(() => document.documentElement.classList.remove(CLASS));
  useEffect(() => () => document.documentElement.classList.remove(CLASS), []);
}
