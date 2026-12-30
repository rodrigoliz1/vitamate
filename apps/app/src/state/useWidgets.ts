import { useEffect } from 'react';
import { movementAllowance } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { publishWidgets, widgetSummary } from '../services/widgets';
import { useToday } from './today';
import { useEngagement } from './useAchievements';

/** Mantiene los widgets al día con lo que muestra Hoy; al cerrar sesión se vacían. */
export function useWidgets(snapshot: VitamateSnapshot, sessionReady: boolean, signedIn: boolean, activeCalories?: number): void {
  const { history, streak, active } = useEngagement(snapshot);
  const today = useToday();
  useEffect(() => {
    if (!sessionReady) return undefined;
    const timer = window.setTimeout(() => {
      const { profile } = snapshot;
      void publishWidgets(signedIn && profile ? widgetSummary(snapshot, history, streak, active, movementAllowance(profile, snapshot.nutritionTarget, activeCalories)) : null);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [snapshot, history, streak, active, sessionReady, signedIn, activeCalories, today]);
}
