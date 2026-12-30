import { useMemo } from 'react';
import { earnedTrophies, getLocalWeekKey, isTrainingSession, localDateKey, t, translate, type SocialCard } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { useEngagement } from '../state/useAchievements';
import type { CardChoice } from './PostCard';

/** Logros recientes que se pueden enseñar. Nunca incluyen peso, calorías ni salud. */
export function useCardChoices(snapshot: VitamateSnapshot): CardChoice[] {
  const { streak, series } = useEngagement(snapshot);
  const { workoutSessions, profile } = snapshot;
  return useMemo(() => {
    const cards: SocialCard[] = [];
    const trained = workoutSessions.filter(isTrainingSession);
    const latest = [...trained].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))[0];
    if (latest && Date.now() - Date.parse(latest.completedAt) < 3 * 86_400_000) cards.push({ kind: 'workout', title: translate(latest.workoutTitle).slice(0, 80), minutes: Math.round(latest.durationMinutes || 0), exercises: Math.min(60, latest.exerciseResults?.length ?? 0) });
    if (streak.current > 0) cards.push({ kind: 'streak', days: streak.current });
    if (profile) {
      const monday = getLocalWeekKey();
      cards.push({ kind: 'week', sessions: Math.min(50, trained.filter(({ completedAt }) => localDateKey(new Date(completedAt)) >= monday).length), target: Math.min(7, Math.max(1, profile.weeklyTrainingDays)) });
    }
    // El trofeo más alto de cada serie que ya se ganó.
    const best = new Map(earnedTrophies(series).filter(({ seriesId }) => seriesId !== 'volume').map((trophy) => [trophy.seriesId, trophy]));
    [...best.values()].sort((a, b) => b.tier - a.tier).slice(0, 4).forEach((trophy) => cards.push({ kind: 'trophy', title: translate(trophy.name).slice(0, 80), detail: translate(trophy.description).slice(0, 120), icon: trophy.seriesId, tier: trophy.tier }));
    return cards.map((card, index) => ({ card, label: t`Logro ${index + 1}` }));
  }, [workoutSessions, profile, streak, series]);
}
