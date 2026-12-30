import { t } from '../i18n.js';
import { getLocalWeekKey, localDateKey, sessionsThisWeek, type EngagementHistory } from '../index.js';
import { assessFollowUp, pendingMeals, trainingPending } from './followUp.js';
import { phraseOfDay, pick } from './phrases.js';
import { activeDayKeys, computeStreak } from './progress.js';
import { addDays, atTime, MEAL_LABELS, startOfDay, type RoutineSchedule } from './routine.js';

export type NoticeKind = 'meal' | 'training' | 'motivation' | 'evening' | 'comeback';
export interface PlannedNotice { key: string; kind: NoticeKind; at: Date; title: string; body: string; path: string }

/** iOS conserva 64 avisos locales; 8 son de la sesión de entrenamiento. */
export const NOTICE_LIMIT = 56;
const FULL_DAYS = 3;
const LIGHT_DAYS = 7;
const COMEBACK_DAYS = [3, 5, 7, 10, 14, 21, 30];
const PRIORITY: Record<NoticeKind, number> = { training: 0, meal: 1, evening: 2, comeback: 2, motivation: 3 };

const MEAL_BODIES = [
  'Come con calma y haz el registro al terminar. Toma menos de un minuto.',
  'Cuando acabes, cuéntale a VITAMATE qué comiste.',
  'Una foto o una frase bastan para el registro.',
];
const TRAINING_BODIES = [
  'Todo está listo. Solo abre y empieza por el primer ejercicio.',
  'Empieza con la primera serie; lo demás se acomoda.',
  'Tu sesión te espera. Si traes poco tiempo, haz la mitad.',
];
const COMEBACK: Record<number, [string, string]> = {
  3: ['¿Todo bien?', 'Llevas unos días sin registrar. Con una comida hoy retomas el ritmo.'],
  5: ['Tu plan te está esperando', 'No hay que empezar de cero. Tu avance sigue guardado.'],
  7: ['Una semana se recupera con un día', 'Haz una sesión corta o registra una comida. Con eso ya volviste.'],
  10: ['¿Lo hacemos más fácil?', 'Si el horario ya no te queda, cámbialo en Ajustes y seguimos.'],
  14: ['Aquí seguimos', 'Volver después de una pausa también da trofeo. Hoy es buen día.'],
  21: ['¿Retomamos juntos?', 'Diez minutos hoy valen más que esperar al lunes.'],
  30: ['Tu lugar sigue aquí', 'Cuando quieras volver, tu plan y tu historial están listos.'],
};

/**
 * Calcula los próximos avisos a partir de lo que ya se registró. Se recalcula en
 * cada cambio: los que dejan de hacer falta desaparecen y, si nadie abre la app,
 * los de rutina se apagan solos y quedan pocos, espaciados.
 */
export function planNotices(history: EngagementHistory, routine: RoutineSchedule, now = new Date(), limit = NOTICE_LIMIT): PlannedNotice[] {
  const { profile } = history;
  const { notices: enabled } = routine;
  const active = activeDayKeys(history, now);
  const streak = computeStreak(active, now);
  const today = startOfDay(now);
  const planned: PlannedNotice[] = [];
  const add = (kind: NoticeKind, id: string, at: Date, title: string, body: string, path: string) => {
    if (at.getTime() > now.getTime() + 60_000) planned.push({ key: `${kind}:${id}:${localDateKey(at)}`, kind, at, title, body, path });
  };

  for (let offset = 0; offset < LIGHT_DAYS; offset += 1) {
    const day = addDays(today, offset);
    const key = localDateKey(day);
    if (enabled.meals && offset < FULL_DAYS) {
      const meals = offset === 0 ? pendingMeals(history, routine, now) : routine.meals.filter((meal) => meal.enabled);
      meals.forEach((meal) => {
        const label = MEAL_LABELS[meal.type];
        add('meal', meal.id, atTime(day, meal.time), t`Hora de tu ${label.toLocaleLowerCase('es-MX')}`, pick(MEAL_BODIES, `${key}${meal.id}`), '/nutricion');
      });
    }
    // Con la semana cumplida ya no se pide entrenar hasta el lunes.
    const weekDone = getLocalWeekKey(day) === getLocalWeekKey(now) && sessionsThisWeek(history.workoutSessions, now).length >= Math.max(1, profile.weeklyTrainingDays);
    if (enabled.training && !weekDone && trainingPending(history, routine, day)) {
      const at = atTime(day, routine.trainingTime);
      add('training', 'start', at, t`${profile.preferredName}, toca entrenar`, pick(TRAINING_BODIES, key), '/entrenar');
      const nudge = new Date(at.getTime() + 75 * 60_000);
      // Un solo recordatorio extra y nunca de madrugada.
      if (offset < FULL_DAYS && nudge.getHours() >= 6 && nudge.getHours() < 22 && nudge.getDate() === at.getDate()) add('training', 'nudge', nudge, '¿Todavía alcanzas a entrenar?', 'Haz solo los dos primeros ejercicios. Una sesión corta también cuenta.', '/entrenar');
    }
    if (enabled.motivation && offset < FULL_DAYS) add('motivation', 'phrase', atTime(day, enabled.motivationTime), t`Buen día, ${profile.preferredName}`, phraseOfDay(profile.coachStyle, day), '/logros');
    if (enabled.followUp && offset < FULL_DAYS) {
      const evening = atTime(day, '21:15');
      if (day.getDay() === 0) {
        const sessions = sessionsThisWeek(history.workoutSessions, now).length;
        add('evening', 'week', evening, 'Tu semana en VITAMATE', offset === 0 ? t`Llevas ${sessions} de ${profile.weeklyTrainingDays} sesiones. Mira tu resumen y prepara la que sigue.` : 'Mira cómo te fue y prepara la que sigue.', '/logros');
      } else if (offset === 0 ? !streak.activeToday : true) {
        // Solo para hoy se conoce la racha exacta; más adelante el texto no promete números.
        if (offset === 0 && streak.current >= 2) add('evening', 'streak', evening, t`Tu racha de ${streak.current} días sigue viva`, 'Registra algo antes de dormir para conservarla.', '/hoy');
        else add('evening', 'close', evening, '¿Cómo cerraste el día?', 'Registra lo que faltó y mañana empiezas al corriente.', '/hoy');
      }
    }
  }

  if (enabled.followUp) {
    const followUp = assessFollowUp(history, routine, now);
    if (followUp && followUp.reason !== 'away') add('evening', 'advice', atTime(addDays(today, 1), '12:15'), followUp.title, followUp.body, followUp.path);
    COMEBACK_DAYS.forEach((days) => add('comeback', String(days), atTime(addDays(today, days), '12:15'), COMEBACK[days][0], COMEBACK[days][1], '/hoy'));
  }

  return planned
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || a.at.getTime() - b.at.getTime())
    .slice(0, Math.max(0, limit))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}
