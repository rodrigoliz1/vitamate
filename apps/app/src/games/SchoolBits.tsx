import { IonIcon } from '@ionic/react';
import { Link } from 'react-router-dom';
import { chevronForward, schoolOutline } from 'ionicons/icons';
import type { ChessKind } from '@vitamate/domain';
import { KIND_SIGNS } from './coach';
import './school.css';

/** Calificación de una jugada, con su signo de siempre. */
export const KindBadge = ({ kind }: { kind: ChessKind }) => <i className={`kind-badge is-${kind}`} aria-hidden="true">{KIND_SIGNS[kind]}</i>;
/** En la página del ajedrez: la puerta a la escuela. */
export function SchoolDoor() {
  return <Link to="/ajedrez" className="school-door"><IonIcon icon={schoolOutline} aria-hidden="true" /><span><strong>Escuela de ajedrez</strong><small>Repasa tus partidas y aprende técnicas</small></span><IonIcon icon={chevronForward} aria-hidden="true" /></Link>;
}
