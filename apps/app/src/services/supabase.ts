import { createClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const publishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim();

export const supabaseConfigured = Boolean(url && publishableKey);
const native = Capacitor.isNativePlatform();
const authStorage = native ? {
  getItem: (key: string) => SecureStorage.getItem(key),
  setItem: (key: string, value: string) => SecureStorage.setItem(key, value),
  removeItem: (key: string) => SecureStorage.removeItem(key),
} : window.localStorage;
// El mismo nombre que supabase-js usa por omisión.
const storageKey = supabaseConfigured ? `sb-${new URL(url!).hostname.split('.')[0]}-auth-token` : '';
/** Quién tenía la sesión abierta, aunque sin internet no se pueda renovar. */
export async function storedUser(): Promise<{ id: string; email?: string } | null> {
  if (!supabaseConfigured) return null;
  try {
    const value = await authStorage.getItem(storageKey);
    const session = (typeof value === 'string' ? JSON.parse(value) : value) as { user?: { id: string; email?: string } } | null;
    return session?.user?.id ? session.user : null;
  } catch { return null; }
}
export const supabase = supabaseConfigured
  ? createClient(url!, publishableKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: !native, flowType: 'pkce', storage: authStorage, storageKey },
    })
  : null;
