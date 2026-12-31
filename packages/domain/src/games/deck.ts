import { seeded, shuffled } from './core.js';

/** Baraja inglesa: cada carta es un número del 0 al 51. Trece por palo, del 2 al as. Una carta tapada es -1. */
export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'] as const;
export type Suit = typeof SUITS[number];
export const RANK_SIGNS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export const HIDDEN = -1;
/** Del 2 (0) al as (12). */
export const rankOfCard = (card: number): number => card % 13;
export const suitOfCard = (card: number): Suit => SUITS[Math.floor(card / 13)];
/** Una o varias barajas revueltas; la misma semilla da siempre el mismo orden. */
export const shoeOf = (decks: number, seed: number): number[] => shuffled(Array.from({ length: decks * 52 }, (_, index) => index % 52), seeded(seed));

/** Las fichas de prueba con que empieza todo el mundo. */
export const TRIAL_CHIPS = 1_000;
/** Apuesta mínima o ciega grande según las fichas de entrada; siempre par, para que los pagos salgan enteros. */
export const tableBase = (chips: number): number => Math.max(2, Math.floor(chips / 100) * 2);
