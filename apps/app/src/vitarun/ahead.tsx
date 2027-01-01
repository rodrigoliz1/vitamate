import { Link } from 'react-router-dom';
import { IonIcon } from '@ionic/react';
import { chevronForward, flag, footsteps } from 'ionicons/icons';
import { translate } from '@vitamate/domain';
import { addDays } from '@vitamate/domain/run';
import { runUsed, useRun, type RunRecords } from './data';
import { dayText, useFormat } from './format';

interface Ahead { day: string; name: string; note: string; race: boolean; to: string }
/** Lo de VITARUN que va en el Calendario. Quien no lo usa no carga nada. */
export function useRunAhead(userId: string, today: string): Ahead[] {
  const used = runUsed(userId || 'local'), { records, loaded } = useRun(userId || null), f = useFormat();
  if (!used || !loaded) return [];
  return aheadOf(records, today).map((item) => ({ ...item, note: item.meters ? f.far(item.meters, 1) : '' }));
}
export function aheadOf({ plans, events }: Pick<RunRecords, 'plans' | 'events'>, today: string): Array<Omit<Ahead, 'note'> & { meters?: number }> {
  const plan = plans[0], last = addDays(today, 62);
  const sessions = plan && !plan.paused ? plan.sessions.filter(({ day, done, skipped, type }) => !done && !skipped && type !== 'rest' && day >= today && day <= last).map(({ day, name, meters, type }) => ({ day, name, meters, race: type === 'race', to: '/vitarun/planes' })) : [];
  const races = events.filter(({ day, status }) => day >= today && day <= last && (status === 'idea' || status === 'registered')).map(({ day, name, meters }) => ({ day, name, meters, race: true, to: '/vitarun/eventos' }));
  // La carrera del plan y la anotada a mano son la misma.
  return [...sessions.filter((item) => !item.race || !races.some(({ day }) => day === item.day)), ...races].sort((a, b) => a.day.localeCompare(b.day));
}
export const RunAheadList = ({ items }: { items: Ahead[] }) => items.length ? <section className="vr-ahead"><h2>Próximo en VITARUN</h2>{items.slice(0, 4).map((item) => <Link key={`${item.day}-${item.name}`} to={item.to}><IonIcon icon={item.race ? flag : footsteps} /><span><strong>{translate(item.name)}</strong><small>{dayText(item.day, { weekday: 'long', day: 'numeric', month: 'long' })}{item.note ? ` · ${item.note}` : ''}</small></span><IonIcon icon={chevronForward} /></Link>)}</section> : null;
