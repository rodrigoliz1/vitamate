import { requireSupabase } from './supabase.js';

export interface UserMetrics {
  weightKg: number;
  source: 'weight_entries' | 'profile';
  measuredAt: string | null;
}

export class UserMetricsService {
  async get(userId: string): Promise<UserMetrics> {
    const db = requireSupabase();
    const { data: weight, error: weightError } = await db
      .from('weight_entries')
      .select('weight_kg,recorded_at')
      .eq('user_id', userId)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (weightError) throw weightError;
    if (weight?.weight_kg && Number.isFinite(Number(weight.weight_kg))) {
      return { weightKg: Number(weight.weight_kg), source: 'weight_entries', measuredAt: String(weight.recorded_at) };
    }
    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('profile_data')
      .eq('id', userId)
      .maybeSingle();
    if (profileError) throw profileError;
    const profileData = (profile?.profile_data ?? {}) as { appSnapshot?: { profile?: { weightKg?: number } } };
    const fallback = Number(profileData.appSnapshot?.profile?.weightKg);
    if (Number.isFinite(fallback) && fallback >= 20 && fallback <= 500) {
      return { weightKg: fallback, source: 'profile', measuredAt: null };
    }
    throw Object.assign(new Error('Necesito tu peso actual para estimar el gasto energético.'), { statusCode: 422, code: 'WEIGHT_REQUIRED' });
  }
}

export const userMetrics = new UserMetricsService();
