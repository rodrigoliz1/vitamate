import { IonIcon } from '@ionic/react';
import { flame, hourglassOutline } from 'ionicons/icons';
import { t, type PairStreak } from '@vitamate/domain';

const LATE_HOUR = 18;
/** Falta que alguien escriba hoy y ya es tarde. */
const fading = (streak: PairStreak) => !streak.today && (streak.resting || new Date().getHours() >= LATE_HOUR);

/** Días seguidos escribiéndose, junto al nombre. */
export function PairFlame({ streak }: { streak?: PairStreak | null }) {
  if (!streak) return null;
  return <span className={`pair-flame${streak.today ? ' is-today' : ''}`} translate="no" role="img" aria-label={t`Racha de ${streak.days} días`}><IonIcon icon={flame} />{streak.days}{fading(streak) && <IonIcon icon={hourglassOutline} />}</span>;
}

export function PairRow({ streak, name }: { streak: PairStreak; name: string }) {
  const next = streak.today ? 'Hoy ya cuenta.' : streak.mine ? t`Falta que ${name} te escriba hoy.` : streak.theirs ? 'Falta que le escribas hoy.' : streak.resting ? 'Ya usaron su descanso de la semana. Escríbanse hoy.' : 'Escríbanse hoy para sumar otro día.';
  return <section className="pair-row"><IonIcon icon={flame} /><span><strong>{t`${streak.days} días seguidos escribiéndose`}</strong><small>{next} {t`Su mejor racha: ${streak.best}.`}</small></span></section>;
}
