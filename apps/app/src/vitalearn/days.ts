/** Días con actividad de estudio guardados en este dispositivo, sin cargar la academia. */
export function learnDays(userId: string | null): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(`vitamate.learn.v1.${userId ?? 'local'}`) ?? '{}') as { events?: Array<{ day: string }> };
    return new Set((saved.events ?? []).map((event) => event.day));
  } catch { return new Set(); }
}
