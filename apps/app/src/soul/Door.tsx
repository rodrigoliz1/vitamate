import { IonIcon } from '@ionic/react';
import { chevronForward, moon } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import './soul.css';

/** Acceso a VITASOUL. */
export const SoulDoor = ({ detail = 'Respira, descansa y escribe en privado' }: { detail?: string }) => <Link to="/vitasoul" className="so-door"><i><IonIcon icon={moon} /></i><span><strong>VITASOUL</strong><small>{detail}</small></span><IonIcon icon={chevronForward} /></Link>;
