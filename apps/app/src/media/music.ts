import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { TrackClip } from '@vitamate/domain';

// Un solo reproductor para toda la app: nunca suenan dos pistas a la vez, y el
// permiso de sonido que da el primer toque sirve para las siguientes.
let player: HTMLAudioElement | null = null;
let owner: object | null = null;
let last = '';
const element = () => { if (!player) { player = new Audio(); player.preload = 'auto'; } return player; };
export const soundTime = (): number => player?.currentTime ?? 0;

export type SoundStatus = 'idle' | 'loading' | 'playing' | 'failed';

/** Repite un tramo mientras `on`. Al pausar y seguir continúa donde iba; con otra `key` empieza de nuevo. */
export function useSound(clip: Pick<TrackClip, 'audio' | 'start' | 'seconds'> | null | undefined, on: boolean, key: string, onBlocked?: () => void, rate = 1): SoundStatus {
  const [status, setStatus] = useState<SoundStatus>('idle');
  const blocked = useRef(onBlocked);
  blocked.current = onBlocked;
  const speed = useRef(rate);
  speed.current = rate;
  const { audio: source, start = 0, seconds = 0 } = clip ?? {};
  useEffect(() => {
    if (!source || !on) { setStatus('idle'); return undefined; }
    const audio = element();
    const me = {};
    owner = me;
    const end = start + seconds;
    const id = `${key}|${source}|${start}`;
    const again = id === last;
    last = id;
    setStatus('loading');
    if (audio.src !== source) audio.src = source;
    audio.defaultPlaybackRate = speed.current;
    audio.playbackRate = speed.current;
    const rewind = () => { audio.currentTime = start; };
    const play = () => {
      if (owner !== me || document.hidden) return;
      void audio.play().catch((reason: unknown) => {
        if (owner !== me || !(reason instanceof DOMException) || reason.name === 'AbortError') return;
        setStatus('failed');
        if (reason.name === 'NotAllowedError') blocked.current?.();
      });
    };
    const inside = () => audio.currentTime >= start - .3 && audio.currentTime < end;
    const place = () => { if (!again || !inside()) rewind(); };
    if (audio.readyState > 0) place(); else audio.addEventListener('loadedmetadata', place, { once: true });
    const playing = () => setStatus('playing');
    const waiting = () => setStatus('loading');
    const failed = () => setStatus('failed');
    // Al ir a otra app se calla; al volver sigue.
    const seen = () => { if (document.hidden) audio.pause(); else play(); };
    audio.addEventListener('playing', playing);
    audio.addEventListener('waiting', waiting);
    audio.addEventListener('error', failed);
    document.addEventListener('visibilitychange', seen);
    const timer = window.setInterval(() => {
      if (owner !== me || audio.readyState === 0) return;
      const now = audio.currentTime;
      if (now >= end - .03 || audio.ended) { rewind(); play(); return; }
      // Entra y sale suave. En iPhone el volumen lo manda el sistema y esto no cambia nada.
      audio.volume = Math.min(1, Math.max(.05, (now - start) / .25), Math.max(.05, (end - now) / .35));
    }, 50);
    play();
    return () => {
      window.clearInterval(timer);
      audio.removeEventListener('loadedmetadata', place);
      audio.removeEventListener('playing', playing);
      audio.removeEventListener('waiting', waiting);
      audio.removeEventListener('error', failed);
      document.removeEventListener('visibilitychange', seen);
      if (owner === me) { owner = null; audio.pause(); }
    };
  }, [source, start, seconds, on, key]);
  // La pista acompaña al video cuando se acelera.
  useEffect(() => { if (source && on) { const audio = element(); audio.defaultPlaybackRate = rate; audio.playbackRate = rate; } }, [source, on, rate]);
  return status;
}

// ---------- Sonido del inicio ----------

// El inicio empieza callado, para no cortar lo que la persona ya venía oyendo.
// Lo que elija vale para todas las publicaciones, y calla mientras hay algo encima.
let quiet = true;
let covers = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const setQuiet = (value: boolean): void => { quiet = value; tell(); };
export const useQuiet = (): boolean => useSyncExternalStore(subscribe, () => quiet);
export const useCovered = (): boolean => useSyncExternalStore(subscribe, () => covers > 0);
/** Quien se abre encima del inicio lo calla. Al cerrar espera un poco: puede que se abra otra cosa enseguida. */
export function useCoverFeed(): void { useEffect(() => { covers += 1; tell(); return () => { window.setTimeout(() => { covers -= 1; tell(); }, 900); }; }, []); }
