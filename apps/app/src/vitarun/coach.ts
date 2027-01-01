import { addDays, between, loadTrend, RUN_FEELS, RUN_SPORTS, RUN_TYPES, totalsOf, type RunActivity } from '@vitamate/domain/run';
import { runReady, type RunRecords } from './data';
import { clock, runFormat } from './format';

/** Una actividad en una línea: sólo lo medido o lo que la persona anotó. Sin títulos, notas ni lugares. */
export function runLine(run: RunActivity): string {
  const f = runFormat(false), { summary } = run, info = RUN_SPORTS[run.sport];
  return [`${run.at.slice(0, 10)} ${info.name}`, `${f.far(summary.meters)}`, `${clock(summary.active)} en movimiento`, summary.pace && `${info.pace ? 'ritmo' : 'velocidad'} ${f.rate(run.sport, summary.pace)}`, summary.up !== null && `desnivel ${f.climb(summary.up)}`, summary.hr && `pulso promedio ${Math.round(summary.hr)}`, run.effort && `esfuerzo ${run.effort}/10`, run.feel && `se sintió: ${RUN_FEELS[run.feel - 1]!.toLowerCase()}`, run.type && `tipo: ${RUN_TYPES[run.type].toLowerCase()}`, !run.clean && 'con huecos de señal o distancia escrita a mano'].filter(Boolean).join(', ');
}
/** Lo que VITACOACH sabe de VITARUN, sólo con su permiso. */
export function runLines(records: RunRecords, today: string): string[] {
  if (!records.settings.coach) return [];
  const { activities, plans } = records, f = runFormat(false);
  if (!activities.length) return ['VITARUN: todavía no tiene actividades grabadas. No supongas datos.'];
  const week = totalsOf(between(activities, addDays(today, -6), today)), month = totalsOf(between(activities, addDays(today, -27), today)), { ratio, rated, total } = loadTrend(activities, today), plan = plans[0], next = plan?.sessions.find(({ day, done, skipped, type }) => day >= today && !done && !skipped && type !== 'rest');
  return [
    `VITARUN, datos medidos (hoy es ${today}). Cita sólo estos números; lo que no aparece, no se midió. No diagnostiques ni predigas lesiones. Actividades, de la más reciente a la más vieja:`,
    ...activities.slice(0, 8).map((run) => runLine(run).slice(0, 380)),
    `Últimos 7 días: ${f.far(week.meters, 1)} en ${week.count} salidas. Promedio semanal de 4 semanas: ${f.far(month.meters / 4, 1)}.${ratio !== null && rated === total ? ` Carga de esta semana frente a la habitual: ${ratio.toFixed(1)}.` : ''}`,
    ...(plan ? [`Plan: ${plan.sessions.filter(({ done }) => done).length} de ${plan.sessions.filter(({ type }) => type !== 'rest').length} sesiones hechas${plan.paused ? ', en pausa por dolor o molestias' : ''}.${next ? ` Sigue: ${next.name}, ${next.day}${next.meters ? `, ${f.far(next.meters, 1)}` : ''}.` : ''}`] : []),
  ];
}
export async function runCoachLines(userId: string | null, today: string): Promise<string[]> { const records = await runReady(userId).catch(() => null); return records ? runLines(records, today) : []; }
