import { IonIcon } from '@ionic/react';
import { Link } from 'react-router-dom';
import { calendarOutline, cameraOutline, checkmark } from 'ionicons/icons';
import { t, uiLocale, type WeekStats } from '@vitamate/domain';

const LABELS = { none: 'sin completar', workout: 'ejercicio', food: 'plan cumplido', both: 'ejercicio y plan' } as const;
/** La semana de un vistazo, debajo del mensaje de VITACOACH. */
export function WeekReview({ week, adult }: { week: WeekStats; adult: boolean }) {
  const monday = new Date(`${week.week}T12:00:00`);
  return <section className="week-review" aria-label="Tu semana"><ol>{week.days.map((mark, index) => { const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index); return <li key={index} aria-label={t`${day.toLocaleDateString(uiLocale(), { weekday: 'long' })}: ${LABELS[mark]}`}><i className={`is-${mark}`} aria-hidden="true">{mark === 'both' ? <IonIcon icon={checkmark} style={{ color: '#101214' }} /> : mark !== 'none' && <b className={`mark is-${mark}`} />}</i><span aria-hidden="true">{day.toLocaleDateString(uiLocale(), { weekday: 'narrow' })}</span></li>; })}</ol>
    <div className="week-review-actions"><Link className="pill-button is-primary" to="/calendario"><IonIcon icon={calendarOutline} />Ver mi calendario</Link>{adult && <Link className="pill-button" to="/calendario?foto=1"><IonIcon icon={cameraOutline} />Agregar foto de progreso</Link>}</div></section>;
}
