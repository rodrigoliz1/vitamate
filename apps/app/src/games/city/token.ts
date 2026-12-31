import { CITY_TOKENS, type CityToken } from '@vitamate/domain';

/** La ficha que cada quien prefiere se recuerda en el teléfono. */
const KEY = 'vitamate.city.token';
export const myToken = (): CityToken => { try { const kept = localStorage.getItem(KEY); return CITY_TOKENS.find((token) => token === kept) ?? 'bolt'; } catch { return 'bolt'; } };
export const keepToken = (token: CityToken): void => { try { localStorage.setItem(KEY, token); } catch { /* Sólo dura esta visita. */ } };
