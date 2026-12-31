import { t, translate, uiLocale } from '../i18n.js';
import { buildCycle } from './engine.js';
import { activePregnancy, gestation } from './pregnancy.js';
import { shiftDay, type CycleRecords, type CycleReminder } from './model.js';

/** `at` es una vez; `repeat`, todos los días o ciertos días a esa hora local. */
export interface CycleNotice { key: string; title: string; body: string; at?: Date; repeat?: { time: string; weekday: number | null }; path: string }
/** iOS guarda 64 avisos entre todos: aquí no se pasa de estos. */
export const CYCLE_NOTICE_LIMIT = 14;
const moment = (day: string, time: string): Date => { const [year, month, date] = day.split('-').map(Number); const [hour, minute] = time.split(':').map(Number); return new Date(year, month - 1, date, hour, minute); };

/** Los recordatorios que siguen teniendo sentido en esta modalidad. Los demás se retiran solos. */
export function reminderApplies({ settings, ...records }: CycleRecords, reminder: CycleReminder, today: string): boolean {
  if (reminder.kind === 'weekly') return activePregnancy(records) !== null;
  if (reminder.kind === 'period') return buildCycle({ settings, ...records }, today).forecasts.length > 0;
  return !(reminder.kind === 'custom' && reminder.date && reminder.date < today);
}

/** Por defecto ningún aviso dice de qué trata: cualquiera puede ver una pantalla bloqueada. */
export function planCycleNotices(records: CycleRecords, today: string, now = new Date()): CycleNotice[] {
  const { settings } = records;
  if (!settings?.on) return [];
  const path = '/calendario/ciclo';
  const say = (title: string, body: string) => settings.openNotices ? { title: translate(title), body: translate(body) } : { title: 'VITAMATE', body: translate('Tienes un recordatorio personal.') };
  const notices: CycleNotice[] = [];
  const once = (key: string, at: Date, title: string, body: string) => { if (at.getTime() > now.getTime() + 60_000) notices.push({ key, at, path, ...say(title, body) }); };
  for (const reminder of settings.reminders.filter(({ on }) => on)) {
    if (!reminderApplies(records, reminder, today)) continue;
    const { id, kind, time } = reminder;
    if (kind === 'period') {
      const [next] = buildCycle(records, today).forecasts;
      const before = reminder.before ?? 2;
      once(`${id}:${next.expected}`, moment(shiftDay(next.expected, -before), time), 'Tu periodo podría estar cerca', t`Se estima entre el ${short(next.from)} y el ${short(next.to)}.`);
    } else if (kind === 'weekly') {
      const pregnancy = activePregnancy(records)!;
      for (let turn = 1; turn <= 4; turn += 1) {
        const { week, day } = gestation(pregnancy, today);
        if (week + turn > 42) break;
        once(`${id}:${week + turn}`, moment(shiftDay(today, turn * 7 - day), time), t`Semana ${week + turn}`, 'Mira qué cambia y anota cómo te sientes.');
      }
    } else if (kind === 'custom' && reminder.date) once(id, moment(reminder.date, time), reminder.title || 'Recordatorio', 'Ábrelo en VITACYCLE.');
    else {
      const [title, body] = kind === 'log' ? ['¿Cómo te sientes hoy?', 'Anótalo en VITACYCLE, toma un minuto.'] : kind === 'medication' ? [reminder.title || 'Tu medicamento', 'Márcalo cuando lo tomes.'] : [reminder.title || 'Recordatorio', 'Ábrelo en VITACYCLE.'];
      const days = reminder.days?.length && reminder.days.length < 7 ? reminder.days : [null];
      for (const weekday of days) notices.push({ key: `${id}:${weekday ?? 'daily'}`, repeat: { time, weekday }, path, ...say(title, body) });
    }
  }
  for (const event of records.events) if (event.remind && event.day >= today) once(`event:${event.id}`, event.time ? new Date(moment(event.day, event.time).getTime() - 2 * 3_600_000) : moment(event.day, '09:00'), event.title || 'Tienes una cita', event.time ? t`Hoy a las ${event.time}.` : 'Es hoy.');
  // Los que se repiten van primero: son medicamentos y hábitos; después, lo más próximo.
  return notices.sort((a, b) => Number(Boolean(b.repeat)) - Number(Boolean(a.repeat)) || (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)).slice(0, CYCLE_NOTICE_LIMIT);
}
const short = (key: string) => { const [, month, day] = key.split('-').map(Number); return new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(new Date(2026, month - 1, day)); };
