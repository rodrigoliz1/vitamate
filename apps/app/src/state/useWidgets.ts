import { useEffect } from 'react';
import { movementAllowance } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { publishWatch, watchDay } from '../services/watch';
import { publishWidgets, widgetSummary } from '../services/widgets';
import { useToday } from './today';
import { useEngagement } from './useAchievements';

/** Mantiene los widgets y el Apple Watch al día con lo que muestra Hoy; al cerrar sesión se vacían. */
export function useWidgets(snapshot: VitamateSnapshot, sessionReady: boolean, account: { id: string; premium: boolean; logged: string[] } | null, activeCalories?: number): void {
  const { history, streak, active } = useEngagement(snapshot);
  const today = useToday();
  const { id, premium = false, logged } = account ?? {};
  useEffect(() => {
    if (!sessionReady) return undefined;
    const timer = window.setTimeout(() => {
      const { profile } = snapshot;
      const summary = id && profile ? widgetSummary(snapshot, history, streak, active, movementAllowance(profile, snapshot.nutritionTarget, activeCalories)) : null;
      void publishWidgets(summary);
      void publishWatch(summary && watchDay(snapshot, summary, id!, premium, logged ?? []));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [snapshot, history, streak, active, sessionReady, id, premium, logged, activeCalories, today]);
}
