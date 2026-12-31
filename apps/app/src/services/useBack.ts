import { useCallback } from 'react';
import { useIonRouter } from '@ionic/react';

/** Regresa a la pantalla de la que se vino o, si se entró directo, a `path`. Con 'replace', Ionic ignora el cambio cuando `path` es justo la pantalla anterior y la actual se queda pegada. */
export function useBack(): (path: string) => void {
  const router = useIonRouter();
  return useCallback((path) => { if (router.routeInfo.pushedByRoute) router.goBack(); else router.push(path, 'back', 'pop'); }, [router]);
}
/** Lo mismo, pero siempre termina en `path`: para cuando la pantalla anterior ya no existe. */
export function useBackTo(): (path: string) => void {
  const router = useIonRouter();
  return useCallback((path) => { if (router.routeInfo.pushedByRoute === path) router.goBack(); else router.push(path, 'back', 'pop'); }, [router]);
}
