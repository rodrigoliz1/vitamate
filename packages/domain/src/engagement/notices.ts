import { habitDue, habitLogId, habitStatus } from '../habits.js';
import { t, translate } from '../i18n.js';
import { getLocalWeekKey, localDateKey, sessionsThisWeek, type EngagementHistory } from '../index.js';
import { quitName, quitStats } from '../quitting.js';
import { assessFollowUp, pendingMeals, trainingPending } from './followUp.js';
import { momentAt } from '../moments.js';
import { foodDay, mealQuestion } from '../mealCheck.js';
import { phraseOfDay, pick } from './phrases.js';
import { activeDayKeys, computeStreak } from './progress.js';
import { addDays, atTime, MEAL_LABELS, startOfDay, type RoutineSchedule } from './routine.js';

export type NoticeKind = 'meal' | 'training' | 'motivation' | 'evening' | 'comeback' | 'habit' | 'quit' | 'moment' | 'food' | 'water';
export interface PlannedNotice { key: string; kind: NoticeKind; at: Date; title: string; body: string; path: string }

/** iOS conserva 64 avisos locales; 8 son de la sesión de entrenamiento. */
export const NOTICE_LIMIT = 56;
const FULL_DAYS = 3;
const LIGHT_DAYS = 7;
const COMEBACK_DAYS = [3, 5, 7, 10, 14, 21, 30];
const PRIORITY: Record<NoticeKind, number> = { training: 0, quit: 0, habit: 1, meal: 1, food: 1, evening: 2, comeback: 2, moment: 2, motivation: 3, water: 3 };

const MEAL_BODIES = [
  'Come con calma y haz el registro al terminar. Toma menos de un minuto.',
  'Cuando acabes, cuéntale a VITAMATE qué comiste.',
  'Una foto o una frase bastan para el registro.',
  'Buen provecho. Anótalo ahora y te olvidas.',
  'Lo que comes seguido ya está a un toque.',
  'Tu plato de hoy merece quedar registrado.',
];
const TRAINING_BODIES = [
  'Todo está listo. Solo abre y empieza por el primer ejercicio.',
  'Empieza con la primera serie; lo demás se acomoda.',
  'Tu sesión te espera. Si traes poco tiempo, haz la mitad.',
  'Ponte los tenis. Lo más difícil es justo eso.',
  'Hoy no tiene que ser perfecto, sólo tiene que pasar.',
  'Tu versión de mañana ya te está dando las gracias.',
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

const WATER: Array<[string, string]> = [
  ['¿Y el agua?', 'Hoy no has anotado ni un vaso. Este es buen momento.'],
  ['Pausa para un vaso de agua', 'Tómalo y márcalo de un toque.'],
  ['Tu vaso te está viendo', 'Dale un trago y regístralo.'],
];
type Add = (kind: NoticeKind, id: string, at: Date, title: string, body: string, path: string) => void;
/** Hábitos a su hora y compañía para dejar algo: antes de la hora difícil, al cerrar el día y en cada logro. */
function planCare({ habits = [], habitLogs = [], quits = [], quitEvents = [] }: EngagementHistory, now: Date, today: Date, add: Add): void {
  for (let offset = 0; offset < FULL_DAYS; offset += 1) {
    const day = addDays(today, offset);
    const key = localDateKey(day);
    habits.filter((habit) => !habit.archivedAt && habit.time && habitDue(habit, key) && !habitLogs.some((log) => log.id === habitLogId(habit.id, key))).forEach((habit) => {
      const { comeback } = offset ? { comeback: false } : habitStatus(habit, habitLogs, now);
      add('habit', habit.id, atTime(day, habit.time!), habit.name, comeback ? t`Que no sean dos veces seguidas. Hoy basta con: ${habit.tiny}` : t`Si hoy es difícil, basta con: ${habit.tiny}`, '/habitos');
    });
    quits.filter(({ endedAt }) => !endedAt).forEach((quit) => {
      const stats = quitStats(quit, quitEvents, now);
      const path = `/habitos/dejar/${quit.id}`;
      const name = translate(quitName(quit));
      if (stats.riskHour !== null && stats.started) {
        const at = new Date(atTime(day, `${String(stats.riskHour).padStart(2, '0')}:00`).getTime() - 30 * 60_000);
        const plan = quit.plans[0];
        add('quit', `${quit.id}:risk`, at, 'Un momento para ti', quit.openNotices ? plan ? t`A esta hora suelen llegar las ganas. Tu plan: ${translate(plan.action)}` : 'A esta hora suelen llegar las ganas. Decide ahora qué harás en su lugar.' : 'Respira y revisa tu plan. Toma un minuto.', path);
      }
      if (quit.checkInTime && !(offset === 0 && stats.checked) && localDateKey(new Date(quit.startAt)) <= key) add('quit', `${quit.id}:check`, atTime(day, quit.checkInTime), '¿Cómo te fue hoy?', quit.openNotices ? t`Cuéntanos de tu día: ${name}. Sin juicios.` : 'Marca tu día en VITAMATE. Sin juicios.', path);
    });
  }
  quits.filter(({ endedAt, mode }) => !endedAt && mode === 'quit').forEach((quit) => {
    const { since, nextMilestone } = quitStats(quit, quitEvents, now);
    // El festejo llega cuando se cumple, pero nunca de madrugada.
    if (!nextMilestone) return;
    const at = new Date(since.getTime() + nextMilestone * 86_400_000);
    if (at.getHours() < 9) at.setHours(9, 0, 0, 0);
    if (at.getTime() - now.getTime() < LIGHT_DAYS * 86_400_000) add('quit', `${quit.id}:milestone`, at, nextMilestone === 1 ? 'Un día completo' : t`${nextMilestone} días seguidos`, 'Lo hiciste tú. Entra a ver cuánto llevas.', `/habitos/dejar/${quit.id}`);
  });
}

/**
 * Calcula los próximos avisos a partir de lo que ya se registró. Se recalcula en
 * cada cambio: los que dejan de hacer falta desaparecen y, si nadie abre la app,
 * los de rutina se apagan solos y quedan pocos, espaciados.
 */
export function planNotices(history: EngagementHistory, routine: RoutineSchedule, now = new Date(), limit = NOTICE_LIMIT, coach = false): PlannedNotice[] {
  const { profile } = history;
  const { notices: enabled } = routine;
  const active = activeDayKeys(history, now);
  const streak = computeStreak(active, now);
  const today = startOfDay(now);
  const waters = (history.waterLogs ?? []).slice(0, 200).map(({ at }) => localDateKey(new Date(at))), drinks = waters.some((day) => day >= localDateKey(addDays(today, -14)));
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
    if (history.preferences?.momentNotices && history.preferences.momentDay !== key) add('moment', 'day', momentAt(day), 'Es hora de tu momento', 'Captura lo que estás haciendo, tal como es.', '/social/momentos?tomar=1');
    // Sólo a quien suele anotar su agua y hoy no lleva nada.
    if (enabled.followUp && offset < FULL_DAYS && drinks && !(offset === 0 && waters.includes(key))) { const [title, body] = WATER[(day.getDate() + day.getMonth()) % WATER.length]; add('water', 'day', atTime(day, '16:10'), title, body, '/pastillero'); }
    if (enabled.motivation && offset < FULL_DAYS) add('motivation', 'phrase', atTime(day, enabled.motivationTime), t`Buen día, ${profile.preferredName}`, phraseOfDay(profile.coachStyle, day), '/logros');
    if (enabled.followUp && offset < FULL_DAYS) {
      const evening = atTime(day, '21:15');
      if (day.getDay() === 0) {
        const sessions = sessionsThisWeek(history.workoutSessions, now).length;
        add('evening', 'week', atTime(day, '18:30'), coach ? 'VITACOACH te dejó tu resumen' : 'Así te fue esta semana', !coach ? 'Mira en tu calendario los días que cumpliste.' : offset === 0 && sessions ? t`Llevas ${sessions} de ${profile.weeklyTrainingDays} sesiones. Mira cómo te fue y cuéntale cómo te sentiste.` : 'Mira cómo te fue esta semana y cuéntale cómo te sentiste.', coach ? '/coach' : '/calendario');
      } else if (offset === 0 ? !streak.activeToday : true) {
        // Solo para hoy se conoce la racha exacta; más adelante el texto no promete números.
        if (offset === 0 && streak.current >= 2) add('evening', 'streak', evening, t`Tu racha de ${streak.current} días sigue viva`, 'Registra algo antes de dormir para conservarla.', '/hoy');
        else add('evening', 'close', evening, '¿Cómo cerraste el día?', 'Registra lo que faltó y mañana empiezas al corriente.', '/hoy');
      }
    }
  }

  planCare(history, now, today, add);

  if (enabled.meals) {
    // Un día sin comidas se da por cumplido, y a la mañana siguiente se pregunta. Si quedó a medias, también.
    const ask = (day: Date, partial: boolean) => add('food', 'day', atTime(addDays(day, 1), '10:00'), partial ? '¿Te faltó anotar algo de ayer?' : '¿Qué comiste ayer?', partial ? 'Tu registro quedó incompleto. Complétalo mientras lo recuerdas.' : 'No registraste comidas, así que dimos el día por cumplido. Anótalas para que tu balance sea real.', `/nutricion?dia=${localDateKey(day)}`);
    const yesterday = addDays(today, -1);
    const pending = mealQuestion(history, history.preferences?.mealDays, now);
    if (pending?.day === localDateKey(yesterday)) ask(yesterday, pending.kind === 'partial');
    const state = foodDay(history, localDateKey(today), now);
    if (state !== 'complete') ask(today, state === 'partial');
    ask(addDays(today, 1), false);
    // Hoy ya anotó algo, pero no todo: un solo recordatorio antes de dormir.
    if (state === 'partial') add('food', 'tonight', atTime(today, '20:45'), '¿Ya está completo tu día?', 'Todavía falta comida por registrar. Si ya comiste, anótala; toma un minuto.', '/nutricion');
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
