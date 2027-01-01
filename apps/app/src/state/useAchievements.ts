import { keepLocal } from '../services/keep';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { activeDayKeys, computeLevel, computeStreak, earnedTrophies, formatLoad, getLocalWeekKey, goalProgress, localDateKey, trainingWeek, trophySeries, weekMessage, type TrainingWeek, type EngagementHistory, type Level, type MeasurementUnits, type PersonalGoal, type Trophy, t } from '@vitamate/domain';
import type { CelebrationItem } from '../components/Celebration';
import type { ShareCard } from '../services/share';
import type { VitamateSnapshot } from '../data/localRepository';
import { goalTitle } from '../components/goalText';

const WEEK_SHOWN_KEY = 'vitamate.week-done.shown.v1';
const STREAK_SHOWN_KEY = 'vitamate.streak.shown.v1';

/** Recalcula rachas y trofeos solo cuando cambian los registros. */
export function useEngagement(snapshot: VitamateSnapshot) {
  const { profile, nutritionTarget, meals, workoutSessions, weightEntries, sleepEntries, habitLogs, quitEvents } = snapshot;
  const today = localDateKey();
  return useMemo(() => {
    const history: EngagementHistory = { profile: profile!, nutritionTarget, meals, workoutSessions, weightEntries, sleepEntries, habitLogs, quitEvents };
    const active = profile ? activeDayKeys(history) : new Set<string>();
    const streak = computeStreak(active);
    const series = profile ? trophySeries(history, streak) : [];
    return { history, active, streak, series, level: profile ? computeLevel(history) : null };
    // `today` invalida el cálculo al cambiar de día.
  }, [profile, nutritionTarget, meals, workoutSessions, weightEntries, sleepEntries, habitLogs, quitEvents, today]);
}

/** El volumen se guarda en kilos; el resto son conteos. */
export function trophyText(trophy: Pick<Trophy, 'seriesId' | 'threshold' | 'description'>, units: MeasurementUnits): string {
  return trophy.seriesId === 'volume' ? formatLoad(trophy.threshold, units.weight) : trophy.description;
}

const trophyItem = (trophy: Trophy, units: MeasurementUnits): CelebrationItem => {
  const value = trophyText(trophy, units);
  return { id: trophy.id, eyebrow: 'Nuevo trofeo', title: value, detail: trophy.name, art: { icon: trophy.seriesId, tier: trophy.tier }, share: { art: { icon: trophy.seriesId, tier: trophy.tier }, value, title: trophy.name } };
};
const levelItem = (level: Level): CelebrationItem => ({ id: `level-${level.number}`, eyebrow: 'Subiste de nivel', title: t`Nivel ${level.number}`, detail: level.name, art: { icon: 'level', tier: Math.min(7, Math.ceil(level.number / 2)) }, share: { art: { icon: 'level', tier: Math.min(7, Math.ceil(level.number / 2)) }, value: t`Nivel ${level.number}`, title: level.name } });
const goalItem = (goal: PersonalGoal, units: MeasurementUnits): CelebrationItem => ({
  id: goal.id, eyebrow: 'Meta cumplida', title: '¡Lo lograste!', detail: goalTitle(goal, units), art: { icon: 'goal', tier: 4 },
  // El peso corporal nunca sale en la imagen.
  share: { art: { icon: 'goal', tier: 4 }, value: 'Meta cumplida', title: goal.kind === 'weight' ? 'Llegué al objetivo que me propuse' : goalTitle(goal, units) },
});

/** Reconocimiento por terminar todos los entrenamientos de la semana; también se comparte desde Entrenar. */
export function weekShareCard(week: TrainingWeek, units: MeasurementUnits): ShareCard {
  const { sessions, minutes, volumeKg } = week.totals;
  return { art: { icon: 'weeks', tier: 5 }, value: 'Semana completa', title: week.done.length === 1 ? 'Terminé mi entrenamiento de la semana' : t`Terminé mis ${week.done.length} entrenamientos`,
    stats: [{ value: String(sessions), label: sessions === 1 ? 'sesión' : 'sesiones' }, { value: String(minutes), label: 'minutos' }, ...(volumeKg ? [{ value: formatLoad(volumeKg, units.weight), label: 'levantados' }] : [])] };
}
const weekItem = (week: TrainingWeek, units: MeasurementUnits, name: string): CelebrationItem => ({ id: `week-${getLocalWeekKey()}`, eyebrow: 'Semana completada', title: t`¡Lo lograste, ${name}!`, detail: weekMessage(getLocalWeekKey()), art: { icon: 'weeks', tier: 5 }, share: weekShareCard(week, units) });

/**
 * Detecta lo nuevo, lo guarda y lo entrega para celebrarlo. Espera a que no haya
 * un entrenamiento o una hoja abierta: el festejo nunca interrumpe.
 */
export function useAchievements(snapshot: VitamateSnapshot, ready: boolean, units: MeasurementUnits, record: (input: { trophyIds: string[]; goalIds: string[]; level: number }) => void) {
  const { history, streak, series, level } = useEngagement(snapshot);
  const [items, setItems] = useState<CelebrationItem[]>([]);
  const [streakNotice, setStreakNotice] = useState<number | null>(null);
  const { engagement } = snapshot;

  useEffect(() => {
    if (!ready || !level) return undefined;
    const trophies = earnedTrophies(series).filter(({ id }) => !engagement.trophies[id]);
    const goals = engagement.goals.filter((goal) => !goal.completedAt && goalProgress(goal, history, streak).done);
    const leveled = level.number > engagement.level;
    // Solo el día en que se termina: abrir otro teléfono después no lo repite.
    const week = trainingWeek(snapshot.workoutPlan?.days ?? [], snapshot.workoutSessions);
    const weekIsNew = week.completedAt !== null && localDateKey(new Date(week.completedAt)) === localDateKey() && window.localStorage.getItem(WEEK_SHOWN_KEY) !== getLocalWeekKey();
    const streakIsNew = streak.activeToday && window.localStorage.getItem(STREAK_SHOWN_KEY) !== localDateKey();
    if (!trophies.length && !goals.length && !leveled && !weekIsNew && !streakIsNew) return undefined;

    const busy = () => document.body.classList.contains('guided-workout-active') || document.querySelector('ion-modal:not(.overlay-hidden), ion-alert:not(.overlay-hidden), ion-action-sheet:not(.overlay-hidden)') !== null;
    const timer = window.setInterval(() => {
      if (busy() || document.hidden) return;
      window.clearInterval(timer);
      keepLocal(STREAK_SHOWN_KEY, localDateKey());
      if (weekIsNew) keepLocal(WEEK_SHOWN_KEY, getLocalWeekKey());
      if (trophies.length || goals.length || leveled || weekIsNew) {
        if (trophies.length || goals.length || leveled) record({ trophyIds: trophies.map(({ id }) => id), goalIds: goals.map(({ id }) => id), level: level.number });
        // De cada serie solo se festeja el escalón más alto.
        const top = [...new Map(trophies.map((trophy) => [trophy.seriesId, trophy])).values()];
        setItems((current) => [...current, ...(weekIsNew ? [weekItem(week, units, snapshot.profile?.preferredName ?? '')] : []), ...goals.map((goal) => goalItem(goal, units)), ...top.map((trophy) => trophyItem(trophy, units)), ...(leveled ? [levelItem(level)] : [])]);
      } else setStreakNotice(streak.current);
    }, 700);
    return () => window.clearInterval(timer);
  }, [ready, level, series, engagement, history, streak, units, record, snapshot.workoutPlan, snapshot.workoutSessions, snapshot.profile?.preferredName]);

  const clear = useCallback(() => setItems([]), []);
  const clearStreak = useCallback(() => setStreakNotice(null), []);
  return { items, clear, streakNotice, clearStreak };
}
