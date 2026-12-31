/**
 * VITACITY. Tablero, cartas y economía, todo en un solo lugar y con versión: una partida empezada sigue
 * con el reglamento que tenía. Para cambiar el balance se agrega una versión nueva; nunca se edita una publicada.
 * El dinero es sólo de la partida: no vale nada fuera de ella ni se cambia por VITACOINS.
 */
export type Deck = 'opportunity' | 'event';
export type District = 1 | 2 | 3 | 4;
export type Tile =
  | { kind: 'start' | 'free' | 'jail' | 'travel'; name: string; icon: string }
  | { kind: 'city'; name: string; country: string; icon: string; price: number; district: District }
  | { kind: 'tax'; name: string; icon: string; amount: number }
  | { kind: 'event'; name: string; icon: string; deck: Deck };
export type CityTile = Extract<Tile, { kind: 'city' }>;

const city = (name: string, country: string, icon: string, price: number, district: District): Tile => ({ kind: 'city', name, country, icon, price, district });
const event = (deck: Deck): Tile => ({ kind: 'event', name: 'Evento', icon: 'event', deck });
const tax = (amount: number): Tile => ({ kind: 'tax', name: 'Impuesto', icon: 'tax', amount });

/** Desde INICIO, abajo a la izquierda: hacia la derecha, arriba, izquierda y abajo. */
const BOARD_1: readonly Tile[] = [
  { kind: 'start', name: 'Inicio', icon: 'inicio' },
  city('Lima', 'Perú', 'lima', 100, 1), city('Bogotá', 'Colombia', 'bogota', 120, 1), event('event'), city('Ciudad de México', 'México', 'cdmx', 140, 1), city('São Paulo', 'Brasil', 'sao-paulo', 160, 1), tax(100),
  { kind: 'free', name: 'Parada libre', icon: 'free-stop' },
  city('Buenos Aires', 'Argentina', 'buenos-aires', 180, 2), city('Lisboa', 'Portugal', 'lisboa', 200, 2), city('Madrid', 'España', 'madrid', 220, 2), event('opportunity'), city('Roma', 'Italia', 'roma', 240, 2), city('Berlín', 'Alemania', 'berlin', 260, 2),
  { kind: 'jail', name: 'Cárcel', icon: 'jail' },
  city('Toronto', 'Canadá', 'toronto', 280, 3), city('Sídney', 'Australia', 'sydney', 300, 3), city('Seúl', 'Corea del Sur', 'seoul', 320, 3), tax(150), city('Tokio', 'Japón', 'tokio', 340, 3), city('Singapur', 'Singapur', 'singapur', 360, 3),
  { kind: 'travel', name: 'Viaje global', icon: 'travel' },
  city('París', 'Francia', 'paris', 380, 4), city('Londres', 'Reino Unido', 'londres', 400, 4), city('Nueva York', 'Estados Unidos', 'nueva-york', 450, 4), event('event'), city('Zúrich', 'Suiza', 'zurich', 480, 4), city('San Francisco', 'Estados Unidos', 'san-francisco', 500, 4),
];

export type CardEffect =
  | { type: 'credit'; amount: number }
  | { type: 'perCity'; amount: number; cap: number }
  | { type: 'discount'; fraction: number }
  | { type: 'release' }
  | { type: 'move'; steps: number }
  | { type: 'pay'; amount: number }
  | { type: 'payPerLevel'; amount: number; cap: number }
  | { type: 'slump'; fraction: number }
  | { type: 'jail' };
export interface CityCard { id: string; deck: Deck; title: string; text: string; effect: CardEffect }
const card = (id: string, title: string, text: string, effect: CardEffect): CityCard => ({ id, deck: id[0] === 'o' ? 'opportunity' : 'event', title, text, effect });
const CARDS_1: readonly CityCard[] = [
  card('o1', 'Bonificación empresarial', 'Recibes $100.', { type: 'credit', amount: 100 }),
  card('o2', 'Acuerdo internacional', 'Recibes $150.', { type: 'credit', amount: 150 }),
  card('o3', 'Feria comercial', 'Recibes $80.', { type: 'credit', amount: 80 }),
  card('o4', 'Innovación urbana', 'Recibes $60.', { type: 'credit', amount: 60 }),
  card('o5', 'Subsidio energético', 'Recibes $110.', { type: 'credit', amount: 110 }),
  card('o6', 'Expansión regional', 'Recibes $90.', { type: 'credit', amount: 90 }),
  card('o7', 'Inversión verde', 'Recibes $120.', { type: 'credit', amount: 120 }),
  card('o8', 'Reconocimiento local', 'Recibes $50.', { type: 'credit', amount: 50 }),
  card('o9', 'Incentivo de desarrollo', 'Tu próxima mejora cuesta 25% menos.', { type: 'discount', fraction: .25 }),
  card('o10', 'Liberación administrativa', 'Guárdala: te saca de la cárcel una vez.', { type: 'release' }),
  card('o11', 'Expansión comercial', 'Recibes $30 por cada ciudad tuya, hasta $150.', { type: 'perCity', amount: 30, cap: 150 }),
  card('o12', 'Conexión internacional', 'Avanzas dos casillas y juegas donde caigas.', { type: 'move', steps: 2 }),
  card('e1', 'Mantenimiento urbano', 'Pagas $50 al botín.', { type: 'pay', amount: 50 }),
  card('e2', 'Impuesto extraordinario', 'Pagas $100 al botín.', { type: 'pay', amount: 100 }),
  card('e3', 'Reparación de servicios', 'Pagas $60 al botín.', { type: 'pay', amount: 60 }),
  card('e4', 'Inspección municipal', 'Pagas $40 al botín.', { type: 'pay', amount: 40 }),
  card('e5', 'Trámite administrativo', 'Pagas $30 al botín.', { type: 'pay', amount: 30 }),
  card('e6', 'Contribución de infraestructura', 'Pagas $80 al botín.', { type: 'pay', amount: 80 }),
  card('e7', 'Recesión temporal', 'La próxima renta que cobres será de la mitad.', { type: 'slump', fraction: .5 }),
  card('e8', 'Inversión internacional', 'Recibes $120.', { type: 'credit', amount: 120 }),
  card('e9', 'Sanción administrativa', 'Vas a la cárcel, sin cobrar en Inicio.', { type: 'jail' }),
  card('e10', 'Reparación de desarrollos', 'Pagas $20 por cada nivel construido, hasta $120.', { type: 'payPerLevel', amount: 20, cap: 120 }),
  card('e11', 'Transporte mejorado', 'Avanzas una casilla y juegas donde caigas.', { type: 'move', steps: 1 }),
  card('e12', 'Bonificación comunitaria', 'Recibes $75.', { type: 'credit', amount: 75 }),
];

export interface CityRules {
  version: number; board: readonly Tile[]; cards: readonly CityCard[];
  cash: number; award: number;
  rent: { base: number; round: number; district: number; levels: readonly number[] };
  /** Costo de cada nivel, como parte del precio de la ciudad. */
  build: { need: number; costs: readonly number[]; names: readonly string[]; refund: number };
  loan: { gives: number; fee: number };
  auction: { from: number; step: number };
  jail: { fine: number; tries: number };
  travel: number;
  /** Verdadero: lo que se paga por comprar y construir también llena el botín. */
  salesFeedPot: boolean;
  /** Cuántas propuestas caben en una visita a Parada libre. */
  offers: number;
}
export const CITY_RULES: Record<number, CityRules> = {
  1: {
    version: 1, board: BOARD_1, cards: CARDS_1, cash: 2_000, award: 200,
    rent: { base: .12, round: 5, district: .25, levels: [1, 2, 3.5, 5] },
    build: { need: 2, costs: [0, .5, .75, 1], names: ['Ciudad adquirida', 'Desarrollo comercial', 'Complejo empresarial', 'Distrito premium'], refund: .5 },
    loan: { gives: .5, fee: .1 }, auction: { from: .5, step: 10 }, jail: { fine: 100, tries: 2 }, travel: 3, salesFeedPot: false, offers: 6,
  },
};
export const CITY_VERSION = 1;
export const CITY_MODES = { 12: 'Express', 24: 'Classic' } as const;
export type CityRounds = keyof typeof CITY_MODES;
export const START = 0; export const FREE_STOP = 7; export const JAIL = 14; export const TRAVEL = 21;
/** Fichas que se pueden elegir, con su color de propiedad. */
export const CITY_TOKENS = ['bolt', 'bike', 'sneaker', 'paw', 'rocket', 'headphones'] as const;
export type CityToken = typeof CITY_TOKENS[number];
export const TOKEN_NAMES: Record<CityToken, string> = { bolt: 'Rayo', bike: 'Bicicleta', sneaker: 'Tenis', paw: 'Huella', rocket: 'Cohete', headphones: 'Audífonos' };
/** La ficha de cada lugar: la que eligió, si nadie antes tiene la misma; si no, la primera libre. */
export function seatTokens(chosen: ReadonlyArray<string | null | undefined>): CityToken[] {
  const taken = new Set<string>();
  const first = chosen.map((token) => { if (!token || taken.has(token) || !(CITY_TOKENS as readonly string[]).includes(token)) return null; taken.add(token); return token as CityToken; });
  return first.map((token) => { if (token) return token; const free = CITY_TOKENS.find((item) => !taken.has(item))!; taken.add(free); return free; });
}
