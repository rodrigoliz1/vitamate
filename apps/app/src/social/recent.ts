import type { SocialConnection } from '@vitamate/domain';

/** Perfiles abiertos desde el buscador y por visita, lo más reciente primero. Sólo viven en este dispositivo. */
const LIMIT = 20;
const keyOf = (owner: string) => `vitamate.social.recent.${owner}`;
export function recentPeople(owner: string): string[] {
  try { const ids = JSON.parse(window.localStorage.getItem(keyOf(owner)) ?? '[]') as unknown; return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(0, LIMIT) : []; } catch { return []; }
}
const save = (owner: string, ids: string[]) => { try { window.localStorage.setItem(keyOf(owner), JSON.stringify(ids.slice(0, LIMIT))); } catch { /* Sin espacio no hay historial. */ } return ids; };
export const rememberPerson = (owner: string, id: string) => owner === id ? recentPeople(owner) : save(owner, [id, ...recentPeople(owner).filter((item) => item !== id)]);
export const forgetPerson = (owner: string, id: string) => save(owner, recentPeople(owner).filter((item) => item !== id));
export const forgetPeople = (owner: string) => save(owner, []);

/** «Le siguen ana y beto» o «ana, beto y 3 más»: vacío si no hay nadie en común. */
export function commonNames({ mutual = 0, mutualNames = [] }: Pick<SocialConnection, 'mutual' | 'mutualNames'>): { names: string; rest: number } | null {
  return mutual > 0 && mutualNames.length ? { names: mutualNames.join(', '), rest: mutual - mutualNames.length } : null;
}
