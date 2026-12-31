import { useEffect } from 'react';
import { useIonRouter } from '@ionic/react';
import { setNavigator } from '../services/navigate';

/** Puente para lo que abre pantallas desde fuera de React. */
export function Navigator() {
  const router = useIonRouter();
  useEffect(() => { setNavigator((path, replace) => router.push(path, 'none', replace ? 'replace' : 'push')); return () => setNavigator(null); }, [router]);
  return null;
}
