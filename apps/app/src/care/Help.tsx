import { IonIcon } from '@ionic/react';
import { callOutline } from 'ionicons/icons';
import { HELP_LINES, helpRegion } from '@vitamate/domain';
import { callTo } from './actions';

/** Ayuda profesional según el país del teléfono. Fuera de México y Estados Unidos no se inventan números. */
export function HelpLines() {
  const region = helpRegion();
  if (!region) return <a className="help-line" href="https://findahelpline.com" target="_blank" rel="noopener noreferrer"><IonIcon icon={callOutline} /><span><strong>Encuentra ayuda en tu país</strong><small translate="no">findahelpline.com</small></span></a>;
  return <div className="settings-group">{HELP_LINES[region].map((line) => <a className="settings-row help-line" key={line.phone} href={callTo(line.phone)}><IonIcon icon={callOutline} /><span><strong>{line.name}</strong><small>{line.detail}</small></span></a>)}</div>;
}
