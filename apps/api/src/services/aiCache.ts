import { createHash } from 'node:crypto';
import { supabaseAdmin } from './supabase.js';

/** Lo que sirve igual para cualquiera se pide una sola vez al modelo. Nunca se usa con datos de una persona. */
export async function sharedAnswer<T>(kind: string, parts: string[], days: number, ask: () => Promise<T | null>): Promise<T | null> {
  const key = createHash('sha256').update(JSON.stringify([kind, ...parts])).digest('hex');
  if (supabaseAdmin) {
    const { data } = await supabaseAdmin.from('ai_shared_answers').select('value').eq('key', key).gt('created_at', new Date(Date.now() - days * 86_400_000).toISOString()).maybeSingle();
    if (data) return (data as { value: T }).value;
  }
  const value = await ask();
  // Si no se puede guardar, sólo cuesta volver a preguntar.
  if (value !== null && supabaseAdmin) await supabaseAdmin.from('ai_shared_answers').upsert({ key, kind, value, created_at: new Date().toISOString() }, { onConflict: 'key' }).then(() => undefined, () => undefined);
  return value;
}
/** «2 Tacos  al pastor.» y «2 tacos al pastor» son la misma pregunta. */
export const samePhrase = (text: string) => text.toLowerCase().normalize('NFC').replace(/[.,;:!¡¿?]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();
