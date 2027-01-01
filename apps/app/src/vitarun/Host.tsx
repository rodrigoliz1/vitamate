import { useEffect, useMemo } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronUp, footsteps, pause } from 'ionicons/icons';
import { useHistory, useLocation } from 'react-router-dom';
import { t, translate, type RunForHistory } from '@vitamate/domain';
import { RUN_SPORTS } from '@vitamate/domain/run';
import { useToday } from '../state/today';
import { runLines } from './coach';
import { useRun } from './data';
import { countRecent, importWatch } from './finish';
import { clock, useFormat } from './format';
import { onPhone, VitaRun } from './native';
import { openLive, useLive } from './session';

/** Lo que VITARUN hace fuera de sus pantallas: la barra de la actividad en curso, lo que llega del reloj y el historial de Entrenar. */
export function RunHost({ userId, weightKg, onRuns, onCoach }: { userId: string | null; weightKg: number; onRuns(runs: RunForHistory[], gone: ReadonlySet<string>): void; onCoach(lines: string[]): void }) {
  const today = useToday(), { records, loaded, sync, pending } = useRun(userId);
  useEffect(() => { void openLive(userId).catch(() => undefined); }, [userId]);
  useEffect(() => {
    if (!onPhone) return undefined;
    const bring = () => void importWatch(userId, weightKg).catch(() => undefined);
    bring();
    const listener = VitaRun.addListener('watchRun', bring);
    window.addEventListener('vitamate:native-resume', bring);
    return () => { void listener.then((handle) => handle.remove()); window.removeEventListener('vitamate:native-resume', bring); };
  }, [userId, weightKg]);
  const runs = useMemo(() => records.activities.map((run): RunForHistory => { const { summary } = run; return { id: run.id, at: run.at, title: run.title, sport: RUN_SPORTS[run.sport].activity, seconds: summary.active, elapsed: summary.elapsed, ...(run.effort ? { effort: run.effort } : {}), kcal: summary.kcal ? Math.round(summary.kcal) : null, ...(run.healthId ? { healthId: run.healthId } : {}) }; }), [records.activities]);
  useEffect(() => { if (loaded) onRuns(runs, records.gone); }, [loaded, runs, records.gone, onRuns]);
  useEffect(() => { onCoach(loaded ? runLines(records, today) : []); }, [loaded, records, today, onCoach]);
  useEffect(() => { if (loaded && userId && sync === 'saved' && !pending) void countRecent().catch(() => undefined); }, [loaded, userId, sync, pending, records.settings.count, records.activities.length]);
  return <RunBar />;
}
function RunBar() {
  const { run } = useLive(), history = useHistory(), { pathname } = useLocation(), f = useFormat(), visible = Boolean(run) && pathname !== '/vitarun/en-vivo';
  useEffect(() => { document.documentElement.classList.toggle('has-active-run', visible); return () => document.documentElement.classList.remove('has-active-run'); }, [visible]);
  if (!run || !visible) return null;
  const { view, interrupted } = run, still = view.phase !== 'running';
  return <button type="button" className="active-workout-bar is-run" aria-label="Volver a la actividad en curso" onClick={() => history.push('/vitarun/en-vivo')}><span className="active-workout-bar__icon"><IonIcon icon={still ? pause : footsteps} /></span><span className="active-workout-bar__text"><strong>{f.far(view.meters)}</strong><small>{interrupted ? translate('Se interrumpió · toca para seguir') : still ? translate('En pausa') : t`${f.rate(run.config.sport, view.average)} promedio`}</small></span><b>{clock(view.active)}</b><IonIcon icon={chevronUp} /></button>;
}
