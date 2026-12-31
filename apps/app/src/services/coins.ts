import { useSyncExternalStore } from 'react';
import { TABLE_GAMES, localDateKey, type CoinHome, type CoinItem, type GameId } from '@vitamate/domain';
import { request } from './api';

/** VITACOINS de la persona. Al pedirlas, el servidor revisa sus registros y anota lo que se haya ganado. */
interface Coins { home: CoinHome | null; /** Lo recién ganado, mientras se enseña. */ fresh: CoinItem[]; /** Si se le muestran las mesas de cartas con fichas. */ tables: boolean }
let now: Coins = { home: null, fresh: [], tables: false };
let asked = 0;
let turn = 0;
const seen = new Set<() => void>();
const change = (next: Partial<Coins>) => { now = { ...now, ...next }; seen.forEach((tell) => tell()); };
const watch = (tell: () => void) => { seen.add(tell); return () => { seen.delete(tell); }; };
export const useCoins = (): Coins => useSyncExternalStore(watch, () => now);
/** Quien está dejando las apuestas, o es menor de edad, no ve las mesas con fichas. */
export const allowTables = (tables: boolean): void => { if (now.tables !== tables) change({ tables }); };
export const canSee = (game: GameId, tables: boolean): boolean => tables || !(TABLE_GAMES as readonly string[]).includes(game);
export const forgetCoins = (): void => { turn += 1; asked = 0; change({ home: null, fresh: [] }); };
const PAUSE_MS = 45_000;
export async function syncCoins(force = false): Promise<void> {
  if (!force && Date.now() - asked < PAUSE_MS) return;
  asked = Date.now();
  const mine = turn += 1;
  try {
    const home = await request<CoinHome>('/v1/coins', { method: 'POST', body: JSON.stringify({ day: localDateKey(), offset: -new Date().getTimezoneOffset() }) });
    if (mine !== turn) return;
    change({ home, ...(home.fresh.length ? { fresh: home.fresh } : {}) });
    if (home.fresh.length) window.setTimeout(() => change({ fresh: [] }), 3_600);
  } catch { asked = 0; /* Sin señal o sin sesión se queda lo último que se supo. */ }
}
