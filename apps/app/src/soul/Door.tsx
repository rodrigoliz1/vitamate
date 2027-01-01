import { IonIcon } from '@ionic/react';
import { chevronForward, moon } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import './soul.css';

/** Acceso a VITASOUL. */
export const SoulDoor = () => <Link to="/vitasoul" className="so-door"><i><IonIcon icon={moon} /></i><span><strong>VITASOUL</strong><small>Respira, descansa y escribe en privado</small></span><IonIcon icon={chevronForward} /></Link>;
