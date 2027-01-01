import type { ManagedKind } from '../providers/coachActions.js';
import { config } from '../config.js';
import { requireSupabase } from './supabase.js';

/** Lo decide la base, no lo que diga la app: una versión vieja o alterada tampoco puede cambiar un plan profesional. */
export async function managedKinds(user: string, told: readonly ManagedKind[] = []): Promise<ManagedKind[]> {
  if (!config.SUPABASE_URL) return [...told];
  const { data, error } = await requireSupabase().rpc('pro_managed', { p_user: user, p: {} });
  return [...new Set([...told, ...(error ? [] : data as ManagedKind[])])];
}
