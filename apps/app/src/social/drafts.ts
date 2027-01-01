import { keepLocal } from '../services/keep';

/** Lo que se quedó a medias en cada chat. Vive sólo en este teléfono; los mensajes temporales no se guardan. */
const keyOf = (me: string) => `vitamate.drafts.${me}`;
function all(me: string): Record<string, string> {
  try { const saved = JSON.parse(localStorage.getItem(keyOf(me)) ?? '{}') as unknown; return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, string> : {}; } catch { return {}; }
}
export const readDraft = (me: string, chat: string): string => { const text = me ? all(me)[chat] : ''; return typeof text === 'string' ? text : ''; };
export function keepDraft(me: string, chat: string, text: string): void {
  if (!me) return;
  const { [chat]: _old, ...rest } = all(me);
  const next = Object.entries(text.trim() ? { ...rest, [chat]: text } : rest).slice(-40);
  if (next.length) keepLocal(keyOf(me), JSON.stringify(Object.fromEntries(next))); else localStorage.removeItem(keyOf(me));
}
export function forgetDrafts(): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith('vitamate.drafts.')) localStorage.removeItem(key);
}
