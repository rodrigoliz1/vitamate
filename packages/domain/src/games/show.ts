import type { BlackjackEvent, BlackjackHand, BlackjackState } from './blackjack.js';
import { blackjackTotal } from './blackjack.js';
import type { CardColor, CardsEvent, CardsState, VitaCard } from './cards.js';
import { HIDDEN } from './deck.js';
import type { PokerAct, PokerClosed, PokerEvent, PokerState } from './poker.js';

/**
 * Cómo se cuenta en la mesa lo que pasó: cada evento del juego se vuelve uno o varios pasos, con lo que se ve y cuánto dura.
 * No decide nada del juego; al terminar todos los pasos, la mesa queda igual que el estado.
 */
export type Cue = 'card' | 'flip' | 'chip' | 'collect' | 'knock' | 'fold' | 'win' | 'bad' | 'hit' | 'vita'
  | 'cityTurn' | 'cityDice' | 'cityStep' | 'cityBuy' | 'cityCoins' | 'cityRent' | 'cityBank' | 'cityPot' | 'cityCard' | 'cityDeal' | 'cityBuild' | 'cityJail' | 'cityFree' | 'cityGavel' | 'cityBid' | 'cityBroke';
/** Fichas que cruzan la mesa: de un lugar (`seat:2`, `bet:2`, `pot`, `house`) a otro. */
export interface Flight { id: string; from: string; to: string; amount: number }
export interface Step<S> { scene: S; /** Milisegundos antes del paso que sigue. */ hold: number; cue?: Cue; /** Se puede saltar tocando la mesa. */ pause?: boolean }
interface Common { /** Las cartas se están recogiendo. */ sweep: boolean; flights: Flight[] }
export interface Show<S extends Common, G, E> { scene(state: G): S; /** La mesa vacía, antes de empezar. */ empty(state: G): S; steps(scene: S, event: E & { n: number }, seat: number): Array<Step<S>> }

const set = <T>(list: T[], index: number, value: T): T[] => list.map((item, at) => at === index ? value : item);
/** Va juntando los pasos de un evento; cada uno parte de cómo quedó el anterior. */
export function script<S extends Common>(first: S) {
  let now = first;
  const steps: Array<Step<S>> = [];
  return { get now() { return now; }, steps, go(change: Partial<S>, hold: number, more: Pick<Step<S>, 'cue' | 'pause'> = {}) { now = { ...now, flights: [], ...change }; steps.push({ scene: now, hold, ...more }); } };
}

// ---------- Póker ----------

export interface PokerScene extends Common {
  round: number; blind: number; button: number; stacks: number[]; bets: number[]; /** Lo ya recogido al centro. */ pot: number;
  holes: number[][]; /** Cuántas cartas tiene ya cada quien. */ dealt: number[]; folded: boolean[]; left: boolean[]; board: number[];
  said: Array<{ act: PokerAct; allIn: boolean } | null>; closed: PokerClosed | null; /** Quiénes ya cobraron. */ won: number[];
}
const holesOf = (closed: PokerClosed, before: number[][]) => closed.holes.map((hole, seat) => hole.some((card) => card === HIDDEN) ? before[seat] ?? hole : hole);
export const pokerShow: Show<PokerScene, PokerState, PokerEvent> = {
  empty: (state) => ({ round: 0, blind: state.blind, button: state.button, stacks: state.stacks.map((chips, seat) => chips + state.total[seat]), bets: state.stacks.map(() => 0), pot: 0, holes: state.stacks.map(() => []), dealt: state.stacks.map(() => 0), folded: state.stacks.map(() => false), left: state.stacks.map(() => false), board: [], said: state.stacks.map(() => null), closed: null, won: [], sweep: false, flights: [] }),
  scene(state) {
    const none = state.stacks.map(() => null);
    const base = { round: state.round, blind: state.blind, button: state.button, stacks: state.stacks, left: state.left, said: none, sweep: false, flights: [] };
    if (state.over && state.closed) {
      const { closed, trail = [] } = state;
      const last = trail.slice(trail.map(({ type }) => type).lastIndexOf('hand') + 1);
      const out = closed.holes.map((hole, seat) => !hole.length || last.some((event) => event.type === 'act' && event.seat === seat && (event.act === 'fold' || event.act === 'leave')));
      return { ...base, bets: none.map(() => 0), pot: 0, holes: holesOf(closed, state.holes), dealt: closed.holes.map((hole, seat) => out[seat] ? 0 : hole.length), folded: out, board: closed.board, closed, won: winnersOf(closed) };
    }
    return { ...base, bets: state.bets, pot: state.total.reduce((sum, chips) => sum + chips, 0) - state.bets.reduce((sum, chips) => sum + chips, 0), holes: state.holes, dealt: state.holes.map((hole, seat) => state.folded[seat] ? 0 : hole.length), folded: state.folded, board: state.board, closed: null, won: [] };
  },
  steps(scene, event, seat) {
    const play = script(scene);
    const { go } = play;
    /** Lo apostado se junta en el centro. */
    const collect = () => {
      const { bets, pot } = play.now;
      const sum = bets.reduce((total, chips) => total + chips, 0);
      if (sum) go({ bets: bets.map(() => 0), pot: pot + sum, flights: bets.flatMap((chips, who) => chips ? [{ id: `${event.n}-c${who}`, from: `bet:${who}`, to: 'pot', amount: chips }] : []) }, 620, { cue: 'collect' });
    };
    if (event.type === 'hand') {
      if (scene.board.length || scene.dealt.some(Boolean)) go({ sweep: true }, 420);
      go({ ...scene, sweep: false, round: event.round, blind: event.blind, button: event.button, stacks: event.stacks, bets: event.stacks.map(() => 0), pot: 0, holes: event.stacks.map(() => []), dealt: event.stacks.map(() => 0), folded: event.stacks.map((chips, who) => !chips || scene.left[who]), board: [], said: event.stacks.map(() => null), closed: null, won: [] }, 380);
    } else if (event.type === 'blind') {
      const { stacks, bets } = scene;
      if (event.amount) go({ stacks: set(stacks, event.seat, stacks[event.seat] - event.amount), bets: set(bets, event.seat, bets[event.seat] + event.amount), flights: [{ id: `${event.n}`, from: `seat:${event.seat}`, to: `bet:${event.seat}`, amount: event.amount }] }, 380, { cue: 'chip' });
    } else if (event.type === 'deal') {
      go({ holes: event.holes }, 60);
      for (let pass = 1; pass <= 2; pass += 1) for (const who of event.order) go({ dealt: set(play.now.dealt, who, pass) }, event.order.length > 4 ? 150 : 190, { cue: 'card' });
      go({}, 420);
    } else if (event.type === 'act') {
      const { seat: who, act, put, allIn } = event;
      const said = set(scene.said, who, { act, allIn });
      const mine = who === seat;
      if (act === 'fold' || act === 'leave') go({ said, folded: set(scene.folded, who, true), dealt: set(scene.dealt, who, 0), ...(act === 'leave' ? { left: set(scene.left, who, true) } : {}) }, mine ? 350 : 620, { cue: 'fold' });
      else if (act === 'check') go({ said }, mine ? 350 : 620, { cue: 'knock' });
      else go({ said, stacks: set(scene.stacks, who, scene.stacks[who] - put), bets: set(scene.bets, who, event.bet), flights: [{ id: `${event.n}`, from: `seat:${who}`, to: `bet:${who}`, amount: put }] }, allIn ? 1_250 : mine ? 560 : 860, { cue: 'chip' });
    } else if (event.type === 'street') {
      collect();
      const open = scene.closed === null && scene.holes.filter((hole, who) => !scene.folded[who] && hole.length && hole[0] !== HIDDEN).length > 1;
      go({ said: scene.said.map((item) => item?.act === 'fold' || item?.act === 'leave' || item?.allIn ? item : null) }, open ? 500 : 180);
      for (const card of event.cards) go({ board: [...play.now.board, card] }, event.cards.length > 1 ? 240 : 0, { cue: 'card' });
      go({}, event.cards.length > 1 ? 780 : open ? 1_250 : 760);
    } else if (event.type === 'show') {
      collect();
      event.holes.forEach((hole, who) => { if (hole.length && hole[0] !== HIDDEN) go({ holes: set(play.now.holes, who, hole) }, who === seat ? 120 : 620, who === seat ? {} : { cue: 'flip' }); });
      go({}, 350);
    } else {
      collect();
      const { closed } = event;
      go({ closed, holes: holesOf(closed, play.now.holes), said: scene.said.map(() => null) }, closed.shown ? 500 : 150);
      closed.pots.forEach(({ amount, winners }, index) => {
        const share = Math.floor(amount / winners.length);
        const gets = (order: number) => share + (order < amount - share * winners.length ? 1 : 0);
        go({ pot: Math.max(0, play.now.pot - amount), won: [...new Set([...play.now.won, ...winners])], stacks: play.now.stacks.map((chips, who) => winners.includes(who) ? chips + gets(winners.indexOf(who)) : chips), flights: winners.map((who, order) => ({ id: `${event.n}-${index}-${who}`, from: 'pot', to: `seat:${who}`, amount: gets(order) })) }, index < closed.pots.length - 1 ? 1_000 : 750, { cue: winners.includes(seat) && closed.net[seat] > 0 ? 'win' : 'collect' });
      });
      go({ stacks: event.stacks, won: winnersOf(closed), pot: 0 }, closed.shown ? 3_200 : 1_300, { pause: true });
    }
    return play.steps;
  },
};
/** A quien sólo le devolvieron lo que nadie cubrió no ganó la mano. */
export const winnersOf = ({ pots, net }: PokerClosed): number[] => { const all = [...new Set(pots.flatMap(({ winners }) => winners))]; const real = all.filter((who) => net[who] > 0); return (real.length ? real : all).sort((a, b) => a - b); };

// ---------- Blackjack ----------

export interface BlackjackScene extends Common {
  round: number; stacks: number[]; /** Puesto antes de repartir. */ bets: Array<number | null>; hands: BlackjackHand[][]; insured: number[]; dealer: number[]; left: boolean[];
  /** Cómo le fue a cada quien; aparece cuando la casa termina. */ net: number[] | null; shuffling: boolean; /** Lo que se dijo de fichas prestadas. */ aid: { from: number; to: number; amount: number; how: 'loan' | 'gift' | 'join' | 'repay' } | null;
}
const bust = ({ cards }: BlackjackHand) => blackjackTotal(cards).total > 21;
export const blackjackShow: Show<BlackjackScene, BlackjackState, BlackjackEvent> = {
  empty: (state) => ({ round: 0, stacks: state.stacks, bets: state.bets.map(() => null), hands: state.stacks.map(() => []), insured: state.stacks.map(() => 0), dealer: [], left: state.stacks.map(() => false), net: null, shuffling: false, aid: null, sweep: false, flights: [] }),
  scene: (state) => ({ round: state.round, stacks: state.stacks, bets: state.bets, hands: state.hands, insured: state.insured.map((amount) => amount ?? 0), dealer: state.dealer.map((card, index) => index === 1 ? HIDDEN : card), left: state.left, net: null, shuffling: false, aid: null, sweep: false, flights: [] }),
  steps(scene, event, seat) {
    const play = script(scene);
    const { go } = play;
    const hand = (who: number, at: number, change: (now: BlackjackHand) => BlackjackHand[]) => set(play.now.hands, who, play.now.hands[who].flatMap((item, index) => index === at ? change(item) : [item]));
    if (event.type === 'open') {
      if (scene.dealer.length) go({ sweep: true }, 480);
      go({ sweep: false, stacks: event.stacks, bets: event.stacks.map((chips, who) => scene.left[who] || chips < 2 ? 0 : null), hands: event.stacks.map(() => []), insured: event.stacks.map(() => 0), dealer: [], net: null }, 120);
    } else if (event.type === 'bet') {
      const { seat: who, amount } = event;
      go({ bets: set(scene.bets, who, amount), stacks: set(scene.stacks, who, scene.stacks[who] - amount), flights: amount && who !== seat ? [{ id: `${event.n}`, from: `seat:${who}`, to: `bet:${who}`, amount }] : [] }, amount ? 380 : 80, amount ? { cue: 'chip' } : {});
    } else if (event.type === 'deal') {
      if (event.shuffled && event.round > 1) go({ shuffling: true }, 1_300, { cue: 'fold' });
      go({ shuffling: false, round: event.round }, 200);
      for (let pass = 0; pass < 2; pass += 1) {
        event.cards.forEach((cards, who) => { if (cards.length) go({ hands: pass ? hand(who, 0, (now) => [{ ...now, cards }]) : set(play.now.hands, who, [{ cards: cards.slice(0, 1), bet: play.now.bets[who] ?? 0 }]) }, 360, { cue: 'card' }); });
        go({ dealer: pass ? [event.up, HIDDEN] : [event.up] }, 400, { cue: 'card' });
      }
      go({}, 350);
    } else if (event.type === 'insure') {
      const { seat: who, amount } = event;
      if (amount) go({ insured: set(scene.insured, who, amount), stacks: set(scene.stacks, who, scene.stacks[who] - amount), flights: [{ id: `${event.n}`, from: `seat:${who}`, to: `bet:${who}`, amount }] }, 480, { cue: 'chip' }); else go({}, 120);
    } else if (event.type === 'act') {
      const { seat: who, at, act, cards } = event;
      const own = scene.hands[who][at];
      const { backer } = event;
      const mine = own.bet - (backer?.amount ?? 0);
      const pay = () => ({ stacks: play.now.stacks.map((chips, index) => index === who ? chips - mine : index === backer?.seat ? chips - backer.amount : chips), flights: [...(mine ? [{ id: `${event.n}`, from: `seat:${who}`, to: `bet:${who}`, amount: mine }] : []), ...(backer ? [{ id: `${event.n}-b`, from: `seat:${backer.seat}`, to: `bet:${who}`, amount: backer.amount }] : [])] });
      if (act === 'stand') go({ hands: hand(who, at, (now) => [{ ...now, done: true }]) }, who === seat ? 300 : 600, { cue: 'knock' });
      else if (act === 'split') {
        go({ ...pay(), hands: hand(who, at, (now) => now.cards.map((card, half) => { const backers = half ? backer ? [backer] : undefined : now.backers; return { cards: [card], bet: now.bet, split: true, ...(backers ? { backers } : {}) }; })) }, 620, { cue: 'chip' });
        cards.forEach((card, index) => go({ hands: hand(who, at + index, (now) => [{ ...now, cards: [...now.cards, card] }]) }, 560, { cue: 'card' }));
      } else {
        if (act === 'double') go({ ...pay(), hands: hand(who, at, (now) => [{ ...now, bet: now.bet * 2, doubled: true, ...(backer ? { backers: [...now.backers ?? [], backer] } : {}) }]) }, 560, { cue: 'chip' });
        go({ hands: hand(who, at, (now) => [{ ...now, cards: [...now.cards, ...cards] }]) }, 720, { cue: 'card' });
        if (bust(play.now.hands[who][at])) go({ hands: hand(who, at, (now) => [{ ...now, done: true, result: 'bust' }]) }, 850, who === seat ? { cue: 'bad' } : {});
      }
    } else if (event.type === 'leave') {
      const { seat: who } = event;
      const back = scene.hands[who].length ? 0 : scene.bets[who] ?? 0;
      go({ left: set(scene.left, who, true), bets: set(scene.bets, who, 0), stacks: set(scene.stacks, who, scene.stacks[who] + back), hands: set(scene.hands, who, []), insured: set(scene.insured, who, 0) }, 400);
    } else if (event.type === 'ask' || event.type === 'deny') go({ aid: null }, 60);
    else if (event.type === 'lend' || event.type === 'repay') {
      const { from, to, amount } = event;
      const how = event.type === 'repay' ? 'repay' as const : event.how;
      // Cuando juega con su amistad, las fichas van directo a la apuesta en el paso que sigue.
      const moves = how !== 'join';
      go({ aid: { from, to, amount, how }, ...(moves ? { stacks: scene.stacks.map((chips, index) => index === from ? chips - amount : index === to ? chips + amount : chips), flights: [{ id: `${event.n}`, from: `seat:${from}`, to: `seat:${to}`, amount }] } : {}) }, 1_500, { cue: 'chip' });
      go({ aid: null }, 60);
    } else if (event.type === 'turn') {
      go({}, 380);
      go({ dealer: set(scene.dealer, 1, event.card) }, 950, { cue: 'flip' });
    } else if (event.type === 'draw') go({ dealer: [...scene.dealer, event.card] }, 980, { cue: 'card' });
    else {
      const { closed: { hands, insured, net }, stacks } = event;
      const back = (who: number) => hands.flatMap((list, owner) => list.map((item) => { const paid = item.paid ?? 0; const shares = (item.backers ?? []).map((friend) => ({ seat: friend.seat, share: paid * friend.amount / item.bet })); return (owner === who ? paid - shares.reduce((sum, { share }) => sum + share, 0) : 0) + shares.filter((item) => item.seat === who).reduce((sum, { share }) => sum + share, 0); })).reduce((sum, chips) => sum + chips, 0) + (blackjackTotal(scene.dealer).total === 21 && scene.dealer.length === 2 ? insured[who] * 3 : 0);
      go({ hands }, 850, net[seat] > 0 ? { cue: 'win' } : net[seat] < 0 ? { cue: 'bad' } : {});
      const [lost, won] = [net.flatMap((chips, who) => chips < 0 && !back(who) ? [who] : []), net.flatMap((_, who) => back(who) ? [who] : [])];
      go({ flights: [...lost.map((who) => ({ id: `${event.n}-l${who}`, from: `bet:${who}`, to: 'house', amount: -net[who] })), ...won.flatMap((who) => net[who] > 0 ? [{ id: `${event.n}-w${who}`, from: 'house', to: `bet:${who}`, amount: net[who] }] : [])] }, 650, { cue: 'collect' });
      go({ stacks, net, flights: won.map((who) => ({ id: `${event.n}-g${who}`, from: `bet:${who}`, to: `seat:${who}`, amount: back(who) })) }, 1_900, { pause: true, ...(won.length ? { cue: 'chip' as const } : {}) });
    }
    return play.steps;
  },
};

// ---------- VitaCards ----------

export type CardsSay = 'skip' | 'keep' | 'vita' | 'caught' | 'draw' | 'due';
export interface CardsScene extends Common {
  round: number; hands: VitaCard[][]; /** Las de arriba; la última es la que manda. */ pile: Array<{ card: VitaCard; /** Quién la puso; -1, la mesa. */ by: number }>; color: CardColor; way: 1 | -1; due: number; stock: number; scores: number[];
  said: Array<{ say: CardsSay; many: number } | null>; closed: CardsState['closed'];
}
const silent = (seats: number) => Array.from({ length: seats }, () => null);
export const cardsShow: Show<CardsScene, CardsState, CardsEvent> = {
  empty: (state) => ({ round: -1, hands: state.hands.map(() => []), pile: [], color: state.color, way: 1, due: 0, stock: 108, scores: state.scores, said: silent(state.hands.length), closed: null, sweep: false, flights: [] }),
  scene: (state) => ({ round: state.round, hands: state.hands, pile: state.pile.slice(-4).map((card) => ({ card, by: -1 })), color: state.color, way: state.way, due: state.due ?? 0, stock: state.stock, scores: state.scores, said: silent(state.hands.length), closed: state.over ? state.closed : null, sweep: false, flights: [] }),
  steps(scene, event, seat) {
    const play = script(scene);
    const { go } = play;
    if (event.type === 'deal') {
      const { hands, first } = event;
      if (scene.pile.length) go({ sweep: true, closed: null }, 480);
      go({ round: event.round, hands: hands.map(() => []), pile: [], way: 1, due: 0, said: silent(hands.length), scores: event.scores, closed: null, sweep: false, stock: event.stock + 1 }, 200);
      for (let pass = 1; pass <= hands[0].length; pass += 1) hands.forEach((_, who) => { const at = (event.starter + who) % hands.length; go({ hands: set(play.now.hands, at, hands[at].slice(0, pass)) }, hands.length > 3 ? 80 : 105, { cue: 'card' }); });
      go({}, 380);
      go({ pile: [{ card: first, by: -1 }], color: first.color!, stock: event.stock }, 800, { cue: 'flip' });
    } else if (event.type === 'card') {
      const { seat: who, card } = event;
      const own = scene.hands[who];
      go({ hands: set(scene.hands, who, own.some(({ id }) => id === card.id) ? own.filter(({ id }) => id !== card.id) : own.slice(0, -1)), pile: [...scene.pile, { card, by: who }].slice(-5), color: event.color, way: event.way, due: event.due, said: event.vita ? set(silent(scene.hands.length), who, { say: 'vita', many: 0 }) : silent(scene.hands.length) }, event.vita ? 1_100 : who === seat ? 620 : 820, { cue: event.vita ? 'vita' : card.kind === 'number' || card.kind === 'wild' ? 'card' : 'hit' });
    } else if (event.type === 'take') {
      const { seat: who, cards, why } = event;
      const many = cards.length;
      const said = set(why === 'catch' ? scene.said : silent(scene.hands.length), who, why === 'draw' && who === seat ? null : { say: why === 'catch' ? 'caught' as const : why, many });
      if (why === 'due') go({ said }, 420);
      cards.forEach((card, index) => go({ said, due: why === 'due' ? Math.max(0, scene.due - index - 1) : scene.due, hands: set(play.now.hands, who, [...play.now.hands[who], card]), stock: event.stock + many - index - 1 }, many > 1 ? 300 : 0, { cue: 'card' }));
      go({ due: why === 'due' ? 0 : scene.due, stock: event.stock, said }, many > 1 ? 520 : who === seat ? 480 : 720);
    } else if (event.type === 'close') {
      go({ closed: { winner: event.winner, points: event.points, hands: event.hands }, scores: event.scores, hands: event.hands }, 4_500, { cue: event.winner === seat ? 'win' : 'bad', pause: true });
    } else {
      const who = event.type === 'catch' ? event.hit : event.seat;
      go({ said: set(silent(scene.hands.length), who, { say: event.type === 'catch' ? 'caught' : event.type, many: 0 }) }, event.type === 'keep' ? 420 : 820, { cue: event.type === 'vita' ? 'vita' : event.type === 'keep' ? 'knock' : 'hit' });
    }
    return play.steps;
  },
};
