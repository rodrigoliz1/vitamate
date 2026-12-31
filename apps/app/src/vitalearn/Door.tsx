import { IonIcon } from '@ionic/react';
import { chevronForward, school } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import './vitalearn.css';

/** Acceso a la academia. No carga el contenido: eso pasa al entrar. */
export const LearnDoor = ({ to = '/vitalearn', title = 'VITALEARN', detail = 'Cursos cortos con ejercicios y repaso' }: { to?: string; title?: string; detail?: string }) =>
  <Link to={to} className="vl-door"><i><IonIcon icon={school} /></i><span><strong>{title}</strong><small>{detail}</small></span><IonIcon icon={chevronForward} /></Link>;
