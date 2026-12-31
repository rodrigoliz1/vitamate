import { IonIcon } from '@ionic/react';
import { chevronForward } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { Pico } from './Pico';
import './vitalingo.css';

/** Acceso al curso de idiomas. */
export const LingoDoor = () => <Link to="/vitalingo" className="lg-door"><Pico size={56} mood="happy" /><span><strong>VitaLingo</strong><small>Aprende inglés, francés y más, paso a paso</small></span><IonIcon icon={chevronForward} /></Link>;
