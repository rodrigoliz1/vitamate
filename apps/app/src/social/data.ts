import { errorText } from '../services/errorText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { networkApi } from '../services/network';
import { forgetSealed } from '../seal/chats';
import { forgetOutbox } from './outbox';

/** Lo último que respondió el servidor, para abrir cada pantalla sin espera. */
const cache = new Map<string, unknown>();
/** Cambia al salir de la cuenta: lo que se pidió antes ya no se guarda. */
let age = 0;
export const forgetSocial = (): void => { age += 1; cache.clear(); links.clear(); forgetOutbox(); forgetSealed(); };

/** Mientras se abre la sesión no hay a quién preguntarle: la pantalla sigue cargando y se vuelve a pedir al cambiar la clave. */
export const waiting = <T>(): Promise<T> => new Promise<T>(() => undefined);

/** Trae por adelantado lo que una pantalla va a pedir, si todavía no está. Un tropiezo no se avisa: la pantalla lo pide al abrirse. */
export async function warm<T>(key: string, load: () => Promise<T>): Promise<T | null> {
  const known = cache.get(key) as T | undefined;
  if (known) return known;
  const mine = age;
  try {
    const data = await load();
    if (mine !== age) return null;
    if (!cache.has(key)) cache.set(key, data);
    return data;
  } catch { return null; }
}

/** Con `join`, lo que llega se une a lo que ya se había cargado en vez de reemplazarlo. */
export function useRemote<T>(key: string, load: () => Promise<T>, join?: (known: T, fresh: T) => T) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>(() => ({ key, data: (cache.get(key) as T) ?? null, error: '' }));
  const turn = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const joiner = useRef(join);
  joiner.current = join;
  // Quien guardó un `refresh` anterior (al entrar a la pantalla, por ejemplo) pide siempre lo de ahora: con la clave vieja, la respuesta se perdía y la pantalla seguía cargando.
  const latest = useRef(key);
  latest.current = key;
  const refresh = useCallback(async () => {
    const mine = ++turn.current, key = latest.current;
    try {
      const fresh = await loader.current();
      if (mine !== turn.current) return;
      const known = cache.get(key) as T | undefined;
      const data = known && joiner.current ? joiner.current(known, fresh) : fresh;
      cache.set(key, data);
      setState({ key, data, error: '' });
    } catch (reason) {
      if (mine === turn.current) setState((current) => ({ key, data: current.key === key ? current.data : null, error: errorText(reason, 'No pudimos cargar esto. Inténtalo de nuevo.') }));
    }
  }, [key]);
  useEffect(() => { void refresh(); return () => { turn.current += 1; }; }, [refresh]);
  const update = useCallback((change: (data: T) => T) => setState((current) => {
    if (!current.data) return current;
    const data = change(current.data);
    cache.set(key, data);
    return { ...current, data };
  }), [key]);
  const current = state.key === key ? state : { key, data: (cache.get(key) as T) ?? null, error: '' };
  return { data: current.data, error: current.error, refresh, update };
}

// Cada respuesta trae un enlace temporal distinto para la misma foto. Se conserva
// el primero mientras sirva, para que la imagen no parpadee al actualizar.
const MARGIN_MS = 10 * 60_000;
const links = new Map<string, { url: string; until: number }>();
function linkEnd(url: string): number {
  try {
    const [, claims] = (new URL(url).searchParams.get('token') ?? '').split('.');
    return (JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/'))) as { exp: number }).exp * 1_000 || 0;
  } catch { return 0; }
}
/** Sin enlace (el archivo ya no existe) queda vacío: una foto que falta no debe tirar la pantalla. */
export function stableUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (!url.startsWith('http')) return url;
  const [path] = url.split('?');
  const known = links.get(path);
  if (known && known.until - Date.now() > MARGIN_MS) return known.url;
  links.set(path, { url, until: linkEnd(url) });
  return url;
}

export const uploadPhoto = networkApi.uploadPhoto;
