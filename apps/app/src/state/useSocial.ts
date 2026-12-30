import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localDateKey, socialActivity, type SocialOverview } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { clearPendingUsername, pendingUsername, socialApi } from '../services/social';

const PUBLISH_DELAY_MS = 1_500;

/** Amigos, retos y ánimos. Vive en el servidor: aquí sólo se muestra lo último que respondió. */
export function useSocial(userId: string | null, email: string | null, snapshot: VitamateSnapshot, enabled: boolean) {
  const [state, setState] = useState<{ owner: string; overview: SocialOverview } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const user = useRef(userId);
  user.current = userId;
  const order = useRef(0);
  const published = useRef('');
  const overview = state && state.owner === userId ? state.overview : null;
  const active = Boolean(enabled && userId && email);

  const refresh = useCallback(async () => {
    if (!active || !userId || !email) return;
    const turn = ++order.current;
    const current = () => turn === order.current && user.current === userId;
    setLoading(true);
    try {
      let next = await socialApi.overview();
      const chosen = pendingUsername(email);
      if (!next.me && chosen && current()) {
        // Si alguien lo tomó mientras confirmaba su correo, la app pide otro.
        try { await socialApi.setUsername(chosen); next = await socialApi.overview(); } catch (reason) { if (!(reason as { status?: number }).status) throw reason; }
      }
      if (next.me || chosen) clearPendingUsername();
      if (current()) { setState({ owner: userId, overview: next }); setError(''); }
    } catch (reason) {
      if (current()) setError(reason instanceof Error ? reason.message : 'No pudimos cargar a tus amigos.');
    } finally {
      if (current()) setLoading(false);
    }
  }, [active, userId, email]);

  useEffect(() => {
    published.current = '';
    setError('');
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const resume = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('vitamate:native-resume', resume);
    return () => { document.removeEventListener('visibilitychange', resume); window.removeEventListener('vitamate:native-resume', resume); };
  }, [refresh]);

  const { profile, nutritionTarget, meals, workoutSessions, weightEntries, sleepEntries } = snapshot;
  const today = localDateKey();
  const activity = useMemo(() => active && profile ? socialActivity({ profile, nutritionTarget, meals, workoutSessions, weightEntries, sleepEntries }) : null,
    // `today` invalida el resumen al cambiar de día.
    [active, profile, nutritionTarget, meals, workoutSessions, weightEntries, sleepEntries, today]);
  const hasUsername = Boolean(overview?.me);
  useEffect(() => {
    if (!activity || !hasUsername) return undefined;
    const signature = JSON.stringify(activity);
    if (signature === published.current) return undefined;
    const timer = window.setTimeout(() => {
      void socialApi.publish(activity).then(() => { published.current = signature; return refresh(); }).catch(() => undefined);
    }, PUBLISH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activity, hasUsername, refresh]);

  /** Ejecuta una acción y vuelve a leer: la base manda, nunca se adivina el resultado. */
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    const result = await action();
    await refresh();
    return result;
  }, [refresh]);

  const pending = overview ? overview.incoming.length + overview.cheers.filter(({ read }) => !read).length + overview.challenges.filter(({ status }) => status === 'invited').length : 0;
  return { overview, error, loading, refresh, run, pending, needsUsername: Boolean(overview && !overview.me) };
}

export type SocialState = ReturnType<typeof useSocial>;
