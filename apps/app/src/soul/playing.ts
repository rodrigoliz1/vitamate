/** Qué ambiente suena. Va aparte del reproductor para que el resto de VITAMATE lo consulte sin cargar VITASOUL. */
import { useSyncExternalStore } from 'react';

export type PlayState = 'stopped' | 'playing' | 'paused';
export interface Player { state: PlayState; /** Cuándo se apaga solo; nulo si no hay límite. */ endsAt: number | null; /** Sonidos de la mezcla, [es, en]. */ names: ReadonlyArray<readonly [string, string]>; /** Pantalla donde se encendió. */ from: string }
let player: Player = { state: 'stopped', endsAt: null, names: [], from: '/vitasoul/sonidos' };
const listeners = new Set<() => void>();
export const playing = {
  get: () => player,
  emit(next: Partial<Player>): void { player = { ...player, ...next }; listeners.forEach((listener) => listener()); },
};
export const usePlayer = (): Player => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, playing.get);
/** El reproductor ya está cargado si algo suena: esto sólo lo alcanza. */
export const control = (action: 'pause' | 'resume' | 'stop'): void => { void import('./player').then(({ sound }) => sound[action]()).catch(() => undefined); };
