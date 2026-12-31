/**
 * VITACITY. Tablero, cartas y economía, todo en un solo lugar y con versión: una partida empezada sigue
 * con el reglamento que tenía. Para cambiar el balance se agrega una versión nueva; nunca se edita una publicada.
 * El dinero es sólo de la partida: no vale nada fuera de ella ni se cambia por VITACOINS.
 */
export type Deck = 'opportunity' | 'event';
/** En la versión 1, uno de cuatro distritos; en la 2, uno de ocho grupos de color. */
export type District = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Tile =
  | { kind: 'start' | 'free' | 'jail' | 'travel'; name: string; icon: string }
  | { kind: 'city'; name: string; country: string; icon: string; price: number; district: District; /** Escritura clásica: renta sola, con una a cuatro casas y con hotel, y lo que cuesta cada una. */ rents?: readonly number[]; house?: number }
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

/** Los mismos lugares, con los grupos de color, las rentas y las casas del juego clásico. La clave es la casilla. */
const DEEDS_2: Record<number, [group: District, house: number, ...rents: number[]]> = {
  1: [1, 50, 8, 40, 110, 320, 480, 650], 2: [1, 50, 10, 50, 140, 400, 560, 720],
  4: [2, 75, 12, 60, 170, 480, 650, 820], 5: [2, 75, 14, 70, 200, 520, 720, 900],
  8: [3, 100, 16, 80, 220, 600, 800, 1_000], 9: [3, 100, 18, 90, 250, 650, 850, 1_050], 10: [3, 100, 20, 100, 280, 700, 900, 1_100],
  12: [4, 100, 22, 110, 320, 800, 980, 1_200], 13: [4, 100, 24, 120, 350, 850, 1_030, 1_250],
  15: [5, 150, 26, 130, 390, 900, 1_100, 1_300], 16: [5, 150, 28, 140, 420, 950, 1_150, 1_350], 17: [5, 150, 30, 150, 450, 1_000, 1_200, 1_400],
  19: [6, 150, 32, 160, 480, 1_050, 1_250, 1_450], 20: [6, 150, 35, 175, 500, 1_100, 1_300, 1_500],
  22: [7, 200, 38, 190, 560, 1_200, 1_400, 1_600], 23: [7, 200, 40, 200, 600, 1_250, 1_500, 1_700], 24: [7, 200, 45, 220, 650, 1_350, 1_600, 1_850],
  26: [8, 200, 48, 240, 700, 1_450, 1_700, 1_950], 27: [8, 200, 55, 275, 800, 1_600, 1_900, 2_200],
};
const BOARD_2: readonly Tile[] = BOARD_1.map((tile, at) => { if (tile.kind !== 'city') return tile; const [district, house, ...rents] = DEEDS_2[at]; return { ...tile, district, house, rents }; });
export const GROUP_NAMES = ['', 'café', 'celeste', 'rosa', 'naranja', 'rojo', 'amarillo', 'verde', 'azul'] as const;

export type CardEffect =
  | { type: 'credit'; amount: number }
  | { type: 'perCity'; amount: number; cap: number }
  | { type: 'discount'; fraction: number }
  | { type: 'release' }
  | { type: 'move'; steps: number }
  | { type: 'pay'; amount: number }
  | { type: 'payPerLevel'; amount: number; cap: number }
  | { type: 'repairs'; house: number; hotel: number }
  | { type: 'goto'; tile: number }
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

const CARDS_2: readonly CityCard[] = CARDS_1.map((item) => ({
  o7: card('o7', 'Vuelo directo', 'Avanzas hasta Inicio y cobras $200.', { type: 'goto', tile: 0 }),
  o9: card('o9', 'Incentivo de desarrollo', 'Tu próxima casa u hotel cuesta 25% menos.', { type: 'discount', fraction: .25 }),
  e10: card('e10', 'Reparaciones generales', 'Pagas $25 por cada casa y $100 por cada hotel.', { type: 'repairs', house: 25, hotel: 100 }),
} as Record<string, CityCard>)[item.id] ?? item);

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
  /** Cuántas propuestas caben en una visita a Parada libre; en las clásicas, en un turno. */
  offers: number;
  /**
   * Reglas clásicas: los dobles repiten turno y al tercero seguido va a la cárcel, caer en Cárcel detiene, se construye parejo
   * y sólo con el grupo de color completo, se negocia en cualquier momento del turno y quien cobra una quiebra se queda con todo.
   */
  classic: boolean;
}
export const CITY_RULES: Record<number, CityRules> = {
  1: {
    version: 1, board: BOARD_1, cards: CARDS_1, cash: 2_000, award: 200,
    rent: { base: .12, round: 5, district: .25, levels: [1, 2, 3.5, 5] },
    build: { need: 2, costs: [0, .5, .75, 1], names: ['Ciudad adquirida', 'Desarrollo comercial', 'Complejo empresarial', 'Distrito premium'], refund: .5 },
    loan: { gives: .5, fee: .1 }, auction: { from: .5, step: 10 }, jail: { fine: 100, tries: 2 }, travel: 3, salesFeedPot: false, offers: 6, classic: false,
  },
  2: {
    version: 2, board: BOARD_2, cards: CARDS_2, cash: 2_000, award: 200,
    rent: { base: 0, round: 1, district: 1, levels: [] },
    build: { need: 0, costs: [], names: ['Sin casas', '1 casa', '2 casas', '3 casas', '4 casas', 'Hotel'], refund: .5 },
    loan: { gives: .5, fee: .1 }, auction: { from: .5, step: 10 }, jail: { fine: 100, tries: 3 }, travel: 3, salesFeedPot: false, offers: 4, classic: true,
  },
};
export const CITY_VERSION = 2;
/** La partida completa no se juega a rondas: termina cuando queda una persona. El tope sólo evita que sea eterna. */
export const CITY_FULL = 100;
/** Sin límite: no se cuentan rondas. Se puede deber hasta `CITY_CREDIT` y la primera bancarrota termina la partida. */
export const CITY_OPEN = 1_000;
export const CITY_CREDIT = 500;
export const CITY_MODES = { 12: 'Express', 24: 'Classic', 100: 'Completo', 1000: 'Sin límite' } as const;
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
