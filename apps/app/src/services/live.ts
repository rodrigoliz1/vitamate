import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** El servidor manda una señal sin contenido; la app pide lo nuevo a la API. */
export const LIVE_EVENT = 'vitamate:social-live';
export interface LiveSignal { event: 'notice' | 'chat' | 'poll' | 'private' | 'call' | 'game' | 'live'; actor?: string; kind?: string }

let connected = false;
/** Sin conexión en vivo, las pantallas preguntan más seguido. */
export const isLive = (): boolean => connected;
export const emitLive = (detail: LiveSignal): void => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail })); };

export function listenLive(handler: (signal: LiveSignal) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<LiveSignal>).detail);
  window.addEventListener(LIVE_EVENT, listener);
  return () => window.removeEventListener(LIVE_EVENT, listener);
}

const signedIn = (): Promise<void> => supabase!.realtime.setAuth().catch(() => undefined);

export function connectLive(userId: string): () => void {
  if (!supabase) return () => undefined;
  const client = supabase;
  let closed = false;
  const relay = (event: 'notice' | 'chat' | 'private' | 'call' | 'game' | 'live') => ({ payload }: { payload?: { actor?: string; kind?: string } }) => emitLive({ event, actor: payload?.actor, kind: payload?.kind });
  const channel = client.channel(`user:${userId}`, { config: { private: true } })
    .on('broadcast', { event: 'notice' }, relay('notice'))
    .on('broadcast', { event: 'chat' }, relay('chat'))
    .on('broadcast', { event: 'private' }, relay('private'))
    .on('broadcast', { event: 'call' }, relay('call'))
    .on('broadcast', { event: 'game' }, relay('game'))
    .on('broadcast', { event: 'live' }, relay('live'));
  // El canal es privado: sin la sesión lista, el servidor rechaza la entrada.
  void signedIn().then(() => { if (!closed) channel.subscribe((status) => { connected = status === 'SUBSCRIBED'; }); });
  return () => { closed = true; connected = false; void client.removeChannel(channel); };
}

/** «Escribiendo…» entre dos amistades. No se guarda en ningún lado. */
export function connectTyping(me: string, other: string, onTyping: () => void): { typing(): void; close(): void } {
  if (!supabase) return { typing: () => undefined, close: () => undefined };
  const client = supabase;
  let ready = false;
  let closed = false;
  let last = 0;
  const channel: RealtimeChannel = client.channel(`chat:${[me, other].sort().join(':')}`, { config: { private: true, broadcast: { self: false } } })
    .on('broadcast', { event: 'typing' }, onTyping);
  void signedIn().then(() => { if (!closed) channel.subscribe((status) => { ready = status === 'SUBSCRIBED'; }); });
  return {
    typing: () => {
      if (!ready || Date.now() - last < 2_500) return;
      last = Date.now();
      void channel.send({ type: 'broadcast', event: 'typing', payload: {} });
    },
    close: () => { closed = true; void client.removeChannel(channel); },
  };
}
