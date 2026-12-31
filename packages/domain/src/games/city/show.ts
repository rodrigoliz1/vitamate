import type { Show } from '../show.js';
import { script } from '../show.js';
import type { CityEvent, CityState, MoneyWhy, OutWhy, Purse, Trade } from './engine.js';
import { CITY_RULES } from './rules.js';

/** Lo que se ve en el tablero de VITACITY, paso por paso. Todas las personas ven la misma secuencia. */
export type CityNews =
  | { kind: 'turn'; seat: number }
  | { kind: 'money'; from: Purse; to: Purse; amount: number; why: MoneyWhy; tile?: number }
  | { kind: 'own'; seat: number; tile: number }
  | { kind: 'build'; seat: number; tile: number; level: number }
  | { kind: 'loan'; seat: number; tile: number; on: boolean }
  | { kind: 'jail'; seat: number; on: boolean; how?: 'card' | 'pay' | 'double' | 'time' | 'tile' | 'triple' }
  | { kind: 'again'; seat: number }
  | { kind: 'stay'; seat: number; left: number }
  | { kind: 'auction' | 'unsold'; tile: number }
  | { kind: 'bid'; seat: number; amount: number }
  | { kind: 'drop'; seat: number }
  | { kind: 'offer' | 'yes' | 'no'; trade: Trade }
  | { kind: 'debt'; seat: number; amount: number }
  | { kind: 'out'; seat: number; why: OutWhy };
export interface CityScene {
  sweep: boolean; flights: Array<{ id: string; from: string; to: string; amount: number }>;
  round: number; seat: number; pos: number[]; cash: number[]; out: Array<OutWhy | null>; jail: boolean[];
  owner: Array<number | null>; level: number[]; loan: boolean[]; pot: number;
  dice: [number, number] | null; rolling: boolean; /** Quién va caminando. */ walking: number | null;
  /** La carta que todos leen en el centro. */ card: { seat: number; id: string } | null; news: CityNews | null;
}
const CARD_MS = 4_600;
const purse = (side: Purse): string => typeof side === 'number' ? `seat:${side}` : side === 'pot' ? 'pot' : 'bank';
const set = <T>(list: T[], index: number, value: T): T[] => list.map((item, at) => at === index ? value : item);

export const cityShow: Show<CityScene, CityState, CityEvent> = {
  empty: (state) => {
    const rules = CITY_RULES[state.rules];
    return { sweep: false, flights: [], round: 1, seat: state.order[0], pos: state.pos.map(() => 0), cash: state.cash.map(() => rules.cash), out: state.out.map(() => null), jail: state.jail.map(() => false), owner: state.owner.map(() => null), level: state.level.map(() => 0), loan: state.loan.map(() => false), pot: 0, dice: null, rolling: false, walking: null, card: null, news: null };
  },
  scene: (state) => ({ sweep: false, flights: [], round: state.round, seat: state.order[state.at], pos: state.pos, cash: state.cash, out: state.out, jail: state.jail.map((tries) => tries !== null), owner: state.owner, level: state.level, loan: state.loan, pot: state.pot, dice: state.dice, rolling: false, walking: null, card: null, news: null }),
  steps(scene, event, seat) {
    const play = script(scene);
    const { go } = play;
    if (event.type === 'open') go({ news: null }, 700);
    else if (event.type === 'turn') go({ seat: event.seat, round: event.round, walking: null, news: { kind: 'turn', seat: event.seat } }, 620, event.seat === seat ? { cue: 'cityTurn' } : {});
    else if (event.type === 'dice') {
      go({ rolling: true, dice: event.dice, news: null }, 950, { cue: 'cityDice' });
      go({ rolling: false }, 700);
    } else if (event.type === 'move') {
      const size = scene.owner.length;
      for (let step = 1; step <= event.steps; step += 1) go({ walking: event.seat, news: null, pos: set(play.now.pos, event.seat, (event.from + step) % size) }, 230, { cue: 'cityStep' });
      go({ walking: null }, 260);
    } else if (event.type === 'jump') go({ pos: set(scene.pos, event.seat, event.to), walking: event.seat }, 800);
    else if (event.type === 'money') {
      const { from, to, amount, why, tile } = event;
      const cash = scene.cash.map((chips, who) => chips - (who === from ? amount : 0) + (who === to ? amount : 0));
      const pot = scene.pot - (from === 'pot' ? amount : 0) + (to === 'pot' ? amount : 0);
      const cue = why === 'rent' ? 'cityRent' : from === 'pot' ? 'cityPot' : why === 'start' || to === 'pot' || why === 'card' ? 'cityBank' : why === 'broke' || why === 'quit' ? undefined : 'cityCoins';
      go({ cash, pot, walking: null, news: why === 'build' ? scene.news : { kind: 'money', from, to, amount, why, ...(tile === undefined ? {} : { tile }) }, flights: [{ id: `${event.n}`, from: purse(from), to: purse(to), amount }] }, why === 'pot' ? 1_900 : why === 'rent' ? 1_150 : why === 'broke' || why === 'quit' || why === 'build' ? 260 : 850, cue ? { cue } : {});
    } else if (event.type === 'own') {
      const gone = event.seat === null;
      go({ owner: set(scene.owner, event.tile, event.seat), ...(gone ? { level: set(scene.level, event.tile, 0), loan: set(scene.loan, event.tile, false) } : {}), news: gone ? scene.news : { kind: 'own', seat: event.seat!, tile: event.tile }, ...(event.how === 'take' ? { level: set(scene.level, event.tile, 0) } : {}) }, gone ? 70 : event.how === 'take' ? 320 : 900, gone ? {} : { cue: 'cityBuy' });
    } else if (event.type === 'level') {
      const { up } = event;
      go({ level: set(scene.level, event.tile, event.level), news: up ? { kind: 'build', seat: event.seat, tile: event.tile, level: event.level } : scene.news }, up ? event.level > 4 ? 1_500 : 950 : 350, up ? { cue: 'cityBuild' } : {});
    } else if (event.type === 'loan') go({ loan: set(scene.loan, event.tile, event.on), news: { kind: 'loan', seat: event.seat, tile: event.tile, on: event.on } }, 500);
    else if (event.type === 'card') {
      go({ card: { seat: event.seat, id: event.card }, news: null }, CARD_MS, { cue: 'cityCard', pause: true });
      go({ card: null }, 380);
    } else if (event.type === 'jail') go({ jail: set(scene.jail, event.seat, event.on), walking: null, news: { kind: 'jail', seat: event.seat, on: event.on, ...(event.how ? { how: event.how } : {}) } }, event.on ? 1_600 : 900, { cue: event.on ? 'cityJail' : 'cityFree' });
    else if (event.type === 'again') go({ news: { kind: 'again', seat: event.seat } }, 900, event.seat === seat ? { cue: 'cityTurn' } : {});
    else if (event.type === 'stay') go({ news: { kind: 'stay', seat: event.seat, left: event.left } }, 1_200);
    else if (event.type === 'auction' || event.type === 'unsold') go({ news: { kind: event.type, tile: event.tile } }, 900, { cue: 'cityGavel' });
    else if (event.type === 'bid') go({ news: { kind: 'bid', seat: event.seat, amount: event.amount } }, 650, { cue: 'cityBid' });
    else if (event.type === 'drop') go({ news: { kind: 'drop', seat: event.seat } }, 420);
    else if (event.type === 'offer') go({ news: { kind: 'offer', trade: event.trade } }, 600, { cue: 'cityBid' });
    else if (event.type === 'answer') go({ news: { kind: event.yes ? 'yes' : 'no', trade: event.trade } }, event.yes ? 1_200 : 800, { cue: event.yes ? 'cityDeal' : 'bad' });
    else if (event.type === 'debt') go({ news: { kind: 'debt', seat: event.seat, amount: event.amount } }, 800, { cue: 'bad' });
    else if (event.type === 'out') go({ out: set(scene.out, event.seat, event.why), jail: set(scene.jail, event.seat, false), news: { kind: 'out', seat: event.seat, why: event.why } }, 1_800, { cue: 'cityBroke' });
    else go({ news: null }, 700);
    return play.steps;
  },
};
/** Cuánto tarda en contarse la última jugada: mientras, no corre el tiempo de nadie ni juegan los bots. */
export function cityBeat(state: CityState): number {
  let scene = cityShow.scene(state);
  let sum = 0;
  for (const event of (state.trail ?? []).filter(({ n }) => n > (state.since ?? 0))) for (const step of cityShow.steps(scene, event, -1)) { ({ scene } = step); sum += step.hold; }
  return sum;
}
