import { useEffect, useRef } from 'react';
import { addDays, coachWeekMessage, reviewWeekKey, weekStats, type CoachChatMessage } from '@vitamate/domain';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import { sendWeeklyReview } from '../services/api';
import { useEngagement } from './useAchievements';

/** El resumen se arma en el teléfono con el historial y queda como un mensaje de VITACOACH, uno por semana. */
export function useCoachWeek(snapshot: VitamateSnapshot, ready: boolean, { mergeCoachMessages, savePreferences }: { mergeCoachMessages(messages: CoachChatMessage[]): void; savePreferences(changes: Partial<AppPreferences>): void }): void {
  const { history } = useEngagement(snapshot);
  const current = useRef(history);
  current.current = history;
  const busy = useRef(false);
  const done = snapshot.preferences.coachWeek;
  const joined = snapshot.profile?.completedAt;
  useEffect(() => {
    if (!ready || !joined) return undefined;
    const check = async () => {
      const week = reviewWeekKey();
      if (!week || week <= done || busy.current || document.hidden) return;
      // Quien llegó después de esa semana todavía no tiene qué resumir.
      const [year, month, day] = week.split('-').map(Number);
      if (Date.parse(joined) >= addDays(new Date(year, month - 1, day), 6).getTime()) return;
      busy.current = true;
      try {
        const stats = weekStats(current.current, week);
        mergeCoachMessages([await sendWeeklyReview(coachWeekMessage(current.current, stats), stats)]);
        savePreferences({ coachWeek: week });
      } catch { /* Se intenta otra vez al volver a la app. */ } finally { busy.current = false; }
    };
    // Deja que termine de llegar lo de la nube antes de hacer cuentas.
    const timer = window.setTimeout(() => void check(), 4_000);
    const resume = () => void check();
    document.addEventListener('visibilitychange', resume);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', resume); };
  }, [ready, joined, done, mergeCoachMessages, savePreferences]);
}
