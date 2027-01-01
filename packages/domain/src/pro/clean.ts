/** Piezas para dejar pasar sólo lo esperado. */
// eslint-disable-next-line no-control-regex
export const text = (value: unknown, most: number): string => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, most) : '';
export const amount = (value: unknown, least: number, most: number): number | null => typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most ? Math.round(value * 100) / 100 : null;
export const count = (value: unknown, least: number, most: number): number | null => { const number = amount(value, least, most); return number === null ? null : Math.round(number); };
export const date = (value: unknown): string | null => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) ? value : null;
export const id = (value: unknown): string => typeof value === 'string' && /^[\w-]{1,64}$/.test(value) ? value : crypto.randomUUID();
export const list = <T,>(value: unknown, most: number, clean: (item: unknown) => T | null): T[] => Array.isArray(value) ? value.slice(0, most).map(clean).filter((item) => item !== null) : [];
