import { useSyncExternalStore } from 'react';
import type { ShopAddress, ShopCard, ShopOption } from '@vitamate/domain';

/** El carrito y el domicilio viven en el teléfono, por cuenta. */
export interface CartLine { product: string; option: string; optionName: string; title: string; photo: string | null; price: number; count: number; shipping: number | null; pickup: boolean; seller: string; storeName: string }
const MAX = 40;
let owner = '';
let lines: CartLine[] = [];
const listeners = new Set<() => void>();
const keyOf = (user: string) => `vitamate.cart.${user}`;
const read = <T>(key: string, empty: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return empty; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin espacio */ } };
const set = (next: CartLine[]) => { lines = next; write(keyOf(owner), next); listeners.forEach((listener) => listener()); };

const load = (user: string) => { if (owner === user) return; owner = user; const saved = read<CartLine[]>(keyOf(user), []); lines = Array.isArray(saved) ? saved : []; };
export function useCart(user: string): CartLine[] {
  load(user);
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => lines);
}
const same = (line: CartLine, product: string, option: string) => line.product === product && line.option === option;
export function addToCart(user: string, product: ShopCard, option: ShopOption, count: number): boolean {
  load(user);
  const known = lines.find((line) => same(line, product.id, option.id));
  if (!known && lines.length >= MAX) return false;
  const line: CartLine = { product: product.id, option: option.id, optionName: option.name, title: product.title, photo: product.photo, price: product.price, count: Math.min(option.stock, 50, (known?.count ?? 0) + count), shipping: product.shipping, pickup: product.pickup, seller: product.store.id, storeName: product.store.name };
  set(known ? lines.map((item) => item === known ? line : item) : [...lines, line]);
  return true;
}
export const setCount = (product: string, option: string, count: number): void => set(count < 1 ? lines.filter((line) => !same(line, product, option)) : lines.map((line) => same(line, product, option) ? { ...line, count: Math.min(50, count) } : line));
export const clearSeller = (seller: string): void => set(lines.filter((line) => line.seller !== seller));
/** El precio y la foto se refrescan al abrir el carrito. */
export const refreshLine = (product: string, change: (line: CartLine) => CartLine | null): void => set(lines.flatMap((line) => { if (line.product !== product) return [line]; const next = change(line); return next ? [next] : []; }));

/** Lo último que vio, sólo en este dispositivo. */
const seenKey = (user: string) => `vitamate.shop-seen.${user}`;
export const seenProducts = (user: string): string[] => { const list = read<unknown>(seenKey(user), []); return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string').slice(0, 12) : []; };
export const noteSeen = (user: string, id: string): void => write(seenKey(user), [id, ...seenProducts(user).filter((other) => other !== id)].slice(0, 12));
export const forgetSeen = (user: string): void => localStorage.removeItem(seenKey(user));

const askedKey = (user: string) => `vitamate.shop-asked.${user}`;
export const askedProducts = (user: string): string[] => { const list = read<unknown>(askedKey(user), []); return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string').slice(0, 8) : []; };
export const noteAsked = (user: string, text: string): void => write(askedKey(user), [text, ...askedProducts(user).filter((other) => other.toLowerCase() !== text.toLowerCase())].slice(0, 8));
export const forgetAsked = (user: string): void => localStorage.removeItem(askedKey(user));

const addressKey = (user: string) => `vitamate.address.${user}`;
export const EMPTY_ADDRESS: ShopAddress = { name: '', phone: '', line: '', area: '', city: '', state: '', zip: '', hint: '' };
export const savedAddress = (user: string): ShopAddress => ({ ...EMPTY_ADDRESS, ...read<Partial<ShopAddress>>(addressKey(user), {}) });
