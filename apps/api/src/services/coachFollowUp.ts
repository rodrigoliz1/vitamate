/** Mensajes con los que VITACOACH retoma la plática. Están escritos de antemano: no cuestan ni inventan nada sobre la persona. */
const WORDS: Record<'es' | 'en', { using: string[]; away: string[] }> = {
  es: {
    using: [
      '¿Cómo va tu semana? Cuéntame qué se te ha complicado y lo acomodamos.',
      'Hace días que no platicamos. Si tu rutina o tus horarios cambiaron, dime y ajusto tu plan.',
      '¿Qué tal te has sentido con tu plan? Con una cosa que quieras mejorar me basta para empezar.',
      'Sigo aquí para lo que necesites: una comida, una rutina o una duda. Escríbeme cuando quieras.',
    ],
    away: [
      'Hace unos días que no te veo por aquí. ¿Todo bien? Podemos retomar con algo sencillo.',
      'Si la semana se complicó, no pasa nada. Dime cuánto tiempo tienes hoy y armamos algo a tu medida.',
      '¿Retomamos? No hay que recuperar lo perdido: basta con una comida o una caminata de hoy.',
      'No quiero llenarte de mensajes, así que éste es el último por ahora. Cuando quieras volver, aquí seguimos donde te quedaste.',
    ],
  },
  en: {
    using: [
      'How is your week going? Tell me what has been hard and we will work it out.',
      'We have not talked in a few days. If your routine or schedule changed, tell me and I will adjust your plan.',
      'How are you feeling with your plan? One thing you would like to improve is enough to start.',
      'I am still here for whatever you need: a meal, a workout or a question. Write to me any time.',
    ],
    away: [
      'I have not seen you here in a few days. Is everything okay? We can pick up with something simple.',
      'If the week got complicated, that is fine. Tell me how much time you have today and we will plan around it.',
      'Shall we pick it up again? There is nothing to make up for: one meal or one walk today is enough.',
      'I do not want to fill up your phone, so this is the last one for now. Whenever you want to come back, we will continue where you left off.',
    ],
  },
};

export interface DueFollowUp { user: string; step: number; away: number; locale: string | null; name: string | null }
export function followUpText({ step, away, locale, name }: Omit<DueFollowUp, 'user'>): string {
  const english = Boolean(locale?.startsWith('en'));
  const text = WORDS[english ? 'en' : 'es'][away >= 3 ? 'away' : 'using'][Math.min(4, Math.max(1, step)) - 1];
  return name ? `${english ? 'Hi' : 'Hola'}, ${name}. ${text}` : text;
}
