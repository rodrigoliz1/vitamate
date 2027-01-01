import { useIonRouter } from '@ionic/react';
export { Link } from 'react-router-dom';
export const useIonRouterPush = (): ((path: string) => void) => { const router = useIonRouter(); return (path) => router.push(path); };
