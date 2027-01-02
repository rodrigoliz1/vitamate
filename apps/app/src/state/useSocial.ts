import { errorText } from '../services/errorText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localDateKey, socialActivity, type SocialCounts, type SocialOverview } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { captureInvite, clearInvite, clearPendingUsername, INVITE_EVENT, pendingInvite, pendingUsername, socialApi } from '../services/social';
import { setBadge, setUpInbox, showNotices } from '../services/inbox';
import { connectLive, emitLive, isLive, listenLive } from '../services/live';
import { networkApi } from '../services/network';
import { sealOldMessages } from '../seal/chats';
import { readySeal, setSealUser } from '../seal/keys';
import { forgetSocial } from '../social/data';
import { openPath } from '../services/navigate';

const PUBLISH_DELAY_MS = 1_500;

/** Con conexión en vivo basta una revisión de respaldo. */
const CHECK_MS = 15_000;
const LIVE_CHECK_MS = 60_000;

/** Qué pasó al abrir el enlace de alguien. */
export type InviteResult = { username: string; status: 'pending' | 'accepted' | 'self' } | { username: string; status: 'error'; message: string };

/** Amigos, retos y ánimos. Vive en el servidor: aquí sólo se muestra lo último que respondió. */
export function useSocial(userId: string | null, email: string | null, snapshot: VitamateSnapshot, enabled: boolean) {
  const [state, setState] = useState<{ owner: string; overview: SocialOverview } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const user = useRef(userId);
  user.current = userId;
  // Antes de pintar: los chats que se abran ya saben de quién es la llave.
  useMemo(() => setSealUser(userId), [userId]);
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
      if (current()) setError(errorText(reason, 'No pudimos cargar a tus amigos.'));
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

  const [invite, setInvite] = useState<InviteResult | null>(null);
  const [inviteTurn, setInviteTurn] = useState(0);
  const inviting = useRef(false);
  const myUsername = overview?.me?.username;
  useEffect(() => {
    const received = () => setInviteTurn((turn) => turn + 1);
    window.addEventListener(INVITE_EVENT, received);
    if (window.location.pathname === '/social') captureInvite(new URL(window.location.href));
    return () => window.removeEventListener(INVITE_EVENT, received);
  }, []);
  useEffect(() => {
    const username = pendingInvite();
    if (!myUsername || !username || inviting.current) return;
    inviting.current = true;
    const finish = (result: InviteResult) => {
      clearInvite();
      setInvite(result);
      const elsewhere = window.location.pathname !== '/social';
      // Si venía de iniciar sesión estará en otra pantalla.
      if (elsewhere) openPath('/social', true); else window.history.replaceState({}, '', '/social');
    };
    void (async () => {
      try {
        if (username === myUsername) finish({ username, status: 'self' });
        else finish({ username, status: (await run(() => socialApi.requestFriend(username))).status });
      } catch (reason) {
        // Sin conexión se conserva y se reintenta al volver; un rechazo del servidor es definitivo.
        const status = (reason as { status?: number }).status;
        if (status && status < 500 && status !== 429) finish({ username, status: 'error', message: errorText(reason, 'No se pudo. Inténtalo de nuevo.') });
      } finally { inviting.current = false; }
    })();
  }, [myUsername, inviteTurn, overview, run]);

  const [counts, setCounts] = useState<SocialCounts>({ notices: 0, chats: 0 });
  const checking = useRef(false);
  const checkAgain = useRef(false);
  const checkedAt = useRef(0);
  /** Trae lo nuevo una sola vez y lo muestra como notificación. */
  const check = useCallback(async (): Promise<void> => {
    if (!hasUsername || !userId) return;
    // Lo que cambió durante una revisión se consulta en la siguiente vuelta.
    if (checking.current) { checkAgain.current = true; return; }
    checking.current = true;
    checkedAt.current = Date.now();
    try {
      const { notices, counts: next } = await networkApi.claimNotices();
      if (user.current !== userId) return;
      // Sin novedad no se vuelve a dibujar toda la app.
      setCounts((now) => now.notices === next.notices && now.chats === next.chats && now.requests === next.requests ? now : next);
      setBadge(next.notices + next.chats);
      if (!notices.length) return;
      void showNotices(notices).then(() => networkApi.shownNotices(notices.map(({ id }) => id))).catch(() => undefined);
      emitLive({ event: 'poll' });
      if (notices.some(({ kind }) => !['message', 'like', 'comment', 'story_like', 'follow'].includes(kind))) void refresh();
    } catch { /* Se vuelve a intentar en la siguiente revisión. */ } finally {
      checking.current = false;
      if (checkAgain.current) { checkAgain.current = false; window.setTimeout(() => void check(), 0); }
    }
  }, [hasUsername, userId, refresh]);
  useEffect(() => {
    if (!hasUsername || !userId) return undefined;
    void check();
    void setUpInbox(userId, () => user.current === userId).catch(() => undefined);
    const disconnect = connectLive(userId);
    const stop = listenLive(({ event }) => { if (event === 'notice') void check(); });
    const timer = window.setInterval(() => { if (!document.hidden && Date.now() - checkedAt.current >= (isLive() ? LIVE_CHECK_MS : CHECK_MS)) void check(); }, 5_000);
    const resume = () => { if (!document.hidden) void check(); };
    window.addEventListener('vitamate:native-resume', resume);
    return () => { disconnect(); stop(); window.clearInterval(timer); window.removeEventListener('vitamate:native-resume', resume); };
  }, [hasUsername, userId, check]);
  // La llave de los chats queda lista al entrar, y lo escrito antes del cifrado se cierra sin estorbar.
  useEffect(() => {
    if (!hasUsername || !userId) return undefined;
    void readySeal().catch(() => undefined);
    const timer = window.setTimeout(() => void sealOldMessages(), 6_000);
    return () => window.clearTimeout(timer);
  }, [hasUsername, userId]);
  useEffect(() => () => { forgetSocial(); setCounts({ notices: 0, chats: 0 }); }, [userId]);

  const waiting = overview ? overview.cheers.filter(({ read }) => !read).length + overview.challenges.filter(({ status }) => status === 'invited').length : 0;
  const pending = counts.chats + (counts.requests ?? 0) + Math.max(counts.notices, waiting);
  return { userId, counts, setCounts, check, overview, error, loading, refresh, run, pending, invite, dismissInvite: () => setInvite(null), needsUsername: Boolean(overview && !overview.me) };
}

export type SocialState = ReturnType<typeof useSocial>;
