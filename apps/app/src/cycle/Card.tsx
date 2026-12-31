import { IonIcon } from '@ionic/react';
import { Link } from 'react-router-dom';
import { chevronForward, lockClosedOutline } from 'ionicons/icons';
import { activePregnancy, daysBetween, gestation, periodOn, t, type PeriodGuess } from '@vitamate/domain';
import type { CycleAccess } from '../state/useCycle';
import { rangeText } from './format';

/** Lo que VITACYCLE dibuja en el calendario general; nada si está oculto, apagado o con candado. */
export function cycleMark(cycle: CycleAccess, locked: boolean): (day: string) => PeriodGuess {
  const { settings, view, records } = cycle;
  return settings?.on && settings.inCalendar && !locked ? (day) => periodOn(view, records, day) : () => null;
}

/** Sección discreta en Calendario: invitación, acceso o nada. */
export function CycleCard({ cycle, locked, hidden, onHide }: { cycle: CycleAccess; locked: boolean; hidden: boolean; onHide(): void }) {
  const { settings, view, records, today, loaded } = cycle;
  if (!loaded) return null;
  if (settings?.on) {
    const pregnancy = activePregnancy(records);
    const next = view.forecasts[0];
    const last = view.periods.at(-1);
    const line = locked ? 'Protegido con Face ID o código' : pregnancy ? t`Semana ${gestation(pregnancy, today).week}` : last && periodOn(view, records, today) === 'sure' ? t`Día ${daysBetween(last.start, today) + 1} de tu periodo` : next && !view.late ? t`Periodo estimado ${rangeText(next)}` : view.day ? t`Día ${view.day} de tu ciclo` : 'Registra cómo te sientes hoy';
    return <Link className="cyc-entry" to="/calendario/ciclo"><i aria-hidden="true"><b /><b /><b /><b /><b /></i><span><strong translate="no">VITACYCLE</strong><small>{line}</small></span><IonIcon icon={locked ? lockClosedOutline : chevronForward} /></Link>;
  }
  if (hidden || !cycle.invited) return null;
  return <section className="cyc-entry is-invite"><i aria-hidden="true"><b /><b /><b /><b /><b /></i><span><strong translate="no">VITACYCLE</strong><small>{settings ? 'Lo tienes apagado. Tus registros siguen guardados.' : 'Si quieres, sigue aquí tu ciclo y cómo te sientes. Es privado y opcional.'}</small><span className="cyc-links"><Link className="pill-button" to="/calendario/ciclo">Conocer</Link><button type="button" className="text-button" onClick={onHide}>No mostrar</button></span></span></section>;
}
