import { IonIcon } from '@ionic/react';
import { chevronForward, footsteps } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import './door.css';

/** Acceso a VITARUN. No carga nada más: eso pasa al entrar. */
export const RunDoor = ({ to = '/vitarun', title = 'VITARUN', detail = 'Corre, camina o rueda con mapa, ritmo y planes' }: { to?: string; title?: string; detail?: string }) => <Link to={to} className="vr-door"><i><IonIcon icon={footsteps} /></i><span><strong>{title}</strong><small>{detail}</small></span><IonIcon icon={chevronForward} /></Link>;
