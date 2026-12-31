import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { bulbOutline, removeOutline, addOutline } from 'ionicons/icons';
import { POKER_NAMES, adviseBlackjack, betRange, blackjackMoves, blackjackTotal, pokerOptions, pokerPot, pokerRank, pokerScore, t, translate, uiLanguage, type PokerRank, type BlackjackHand, type BlackjackMove, type BlackjackResult, type BlackjackState, type PokerClosed, type PokerMove, type PokerState } from '@vitamate/domain';
import { Chip, PlayingCard, playingCardName } from './PlayingCard';
import { HOUSE_PLACES, POKER_PLACES, copyOf, dealFrom, dragTo, fly, flyChips, turnOver, type Spot } from './motion';
import { sound } from './sound';
import { Face, type Player } from './tables';

interface CasinoProps<S, M> { state: S; seat: number; /** Hay una jugada en camino. */ locked: boolean; players: Player[]; coins: boolean; onMove(move: M): void }
/** «Color» también es un color: en inglés esta mano se llama distinto. */
const handName = (rank: PokerRank): string => rank === 'flush' && uiLanguage() === 'en' ? 'Flush' : translate(POKER_NAMES[rank]);
const amount = (chips: number) => chips.toLocaleString('es-MX', { maximumFractionDigits: 0 });
const signed = (chips: number) => `${chips > 0 ? '+' : chips < 0 ? '−' : ''}${amount(Math.abs(chips))}`;
const toneOf = (chips: number, base: number) => chips >= base * 25 ? 4 : chips >= base * 10 ? 3 : chips >= base * 5 ? 2 : chips >= base * 2 ? 1 : 0;

/** Una pila de fichas con lo que vale. */
function Stack({ chips, base, label }: { chips: number; base: number; label?: string }) {
  if (!chips) return null;
  return <span className="chip-stack" key={chips} role="img" aria-label={label ?? t`${amount(chips)} fichas`}><i>{Array.from({ length: Math.min(4, 1 + Math.floor(Math.log2(Math.max(1, chips / base)))) }, (_, index) => <Chip key={index} tone={toneOf(chips, base)} />)}</i><b>{amount(chips)}</b></span>;
}
/** Una carta de la mano: llega desde el mazo; si estaba tapada, se voltea en su lugar. */
function Dealt({ card, at, wait, className }: { card: number; at: number; wait: number; className: string }) {
  const node = useRef<HTMLSpanElement>(null);
  const before = useRef<number | null>(null);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = card;
    if (!node.current || was === card) return;
    if (was !== null && was < 0) turnOver(node.current, wait); else dealFrom(node.current.closest('[data-table]')?.querySelector('.table-deck'), node.current, wait);
    // sólo cuando cambia la carta: la espera es la de ese momento
  }, [card]);
  return <span ref={node} className={className} style={{ '--at': at } as CSSProperties}><PlayingCard card={card} /></span>;
}
const Hand = ({ cards, small, delay = 0, step = 140, best }: { cards: number[]; small?: boolean; /** Cuándo sale la primera y cuánto tarda cada una en seguirla. */ delay?: number; step?: number; best?: number[] }) => <span className={`casino-hand${small ? ' is-small' : ''}`} style={{ '--cards': cards.length } as CSSProperties} role="img" aria-label={cards.map(playingCardName).join(', ')}>{cards.map((card, index) => <Dealt key={index} card={card} at={index} wait={delay + index * step} className={best ? best.includes(card) ? 'is-best' : 'is-rest' : ''} />)}</span>;
/** El mazo de donde salen las cartas, y las fichas que se copian para volar. */
const Deck = () => <><span className="table-deck" aria-hidden="true"><PlayingCard card={-1} /><PlayingCard card={-1} /></span><i className="chip-stock" aria-hidden="true">{[0, 1, 2, 3, 4].map((tone) => <Chip key={tone} tone={tone} />)}</i></>;
const purseOf = (who: number, seat: number) => who === seat ? '.casino-money .casino-chip' : `[data-seat="${who}"] .seat-face`;
/** Los demás, en el orden en que juegan después de ti. */
const around = (players: Player[], seat: number) => players.filter((player) => player.seat !== seat).sort((a, b) => (a.seat - seat + players.length) % players.length - (b.seat - seat + players.length) % players.length);

// ---------- Blackjack ----------

const RESULTS: Record<BlackjackResult, string> = { blackjack: '¡Blackjack!', win: 'Ganas', push: 'Empate', lose: 'Pierdes', bust: 'Te pasaste' };
const ACTS: Record<string, string> = { hit: 'Pedir', stand: 'Plantarme', double: 'Doblar', split: 'Separar', insure: 'Tomar el seguro', decline: 'Sin seguro' };
const totalText = (cards: number[]) => { const { total, soft } = blackjackTotal(cards); return soft && total < 21 ? `${total - 10}/${total}` : String(total); };

export function BlackjackTable({ state, seat, locked, players, coins, onMove }: CasinoProps<BlackjackState, BlackjackMove>) {
  const { min, max } = betRange(state, seat);
  const [wager, setWager] = useState(0);
  const [hint, setHint] = useState(false);
  const last = useRef(0);
  const betting = state.phase === 'bet' && !state.over && state.bets[seat] === null;
  const insuring = state.phase === 'insurance' && state.insured[seat] === null;
  const mine = state.phase === 'play' && state.turn === seat;
  // Entre mano y mano se queda a la vista cómo terminó la anterior, hasta que alguien empieza a apostar.
  const { closed } = state;
  const settled = state.phase === 'bet' && closed && !wager ? closed : null;
  const dealer = settled ? settled.dealer : state.dealer;
  const hands = settled ? settled.hands : state.hands;
  const reveal = settled ? Math.max(0, settled.dealer.length - 2) * 420 + 500 : 0;
  const others = around(players, seat);
  const places = HOUSE_PLACES[others.length] ?? [];
  const table = useRef<HTMLDivElement>(null);
  const allowed = mine ? blackjackMoves(state) : [];
  const tip = mine || insuring ? adviseBlackjack(insuring ? { ...state, turn: seat } : state) : null;
  useEffect(() => { setHint(false); }, [state.count]);
  useEffect(() => { setWager(0); }, [state.phase, state.round]);
  useEffect(() => { if (!settled || !settled.net[seat]) return undefined; const timer = window.setTimeout(() => sound(settled.net[seat] > 0 ? 'win' : 'bad'), reveal); return () => window.clearTimeout(timer); /* sólo al cerrar la mano */ }, [state.round, Boolean(settled)]);
  // Las fichas se mueven con lo que cambió: apuestas hacia su círculo, pagos de la casa y pérdidas hacia ella.
  const old = useRef({ total: state.total, paid: settled ? state.round : 0, wager: 0 });
  useLayoutEffect(() => {
    const was = old.current;
    old.current = { total: state.total, paid: settled ? state.round : was.paid, wager };
    state.total.forEach((chips, who) => { if (chips > was.total[who] && !(who === seat && was.wager)) flyChips(table.current, purseOf(who, seat), `[data-bet="${who}"]`); });
    if (!settled || was.paid === state.round) return;
    settled.net.forEach((net, who) => {
      if (!settled.hands[who].length || !net) return;
      if (net < 0) flyChips(table.current, `[data-bet="${who}"]`, '.table-deck', { delay: reveal + 200 });
      else { flyChips(table.current, '.table-deck', `[data-bet="${who}"]`, { delay: reveal + 200, count: 4 }); flyChips(table.current, `[data-bet="${who}"]`, purseOf(who, seat), { delay: reveal + 1_050, count: 5 }); }
    });
  });
  const add = (chips: number) => { sound('chip'); setWager((now) => Math.min(max, now + chips)); };
  const place = (chips: number) => { last.current = chips; onMove({ type: 'bet', amount: chips }); };
  const again = Math.min(max, last.current || state.closed?.hands[seat]?.[0]?.bet || 0);
  const wait = state.over ? '' : state.phase === 'bet' ? others.length ? 'Esperando las apuestas' : '' : state.phase === 'insurance' ? 'Esperando a los demás' : t`Juega ${players.find((player) => player.seat === state.turn)?.name ?? ''}`;
  const shown = (hand: BlackjackHand, index: number, who: number, own = who === seat) => <div key={index} className={`bj-hand${own && mine && state.at === index ? ' is-live' : ''}${hand.result ? ` is-${hand.result}` : ''}`}>
    <Hand cards={hand.cards} small={!own || hands[seat].length > 2} delay={hand.cards.length > 2 || hand.split ? 0 : 60} step={hand.cards.length > 2 ? 0 : 260} /><span className="bj-total">{totalText(hand.cards)}</span>
    {hand.result && <em className="bj-result" style={{ '--wait': `${reveal}ms` } as CSSProperties}>{own || (hand.result !== 'bust' && hand.result !== 'win' && hand.result !== 'lose') ? RESULTS[hand.result] : hand.result === 'win' ? 'Gana' : hand.result === 'bust' ? 'Se pasó' : 'Pierde'}</em>}
    <span className="bet-place" data-bet={index ? undefined : who}><Stack chips={hand.bet} base={state.base} /></span></div>;
  const spot = wager || state.bets[seat] || 0;
  return <div ref={table} data-table className="casino-table is-blackjack">
    <div className={`felt is-${others.length}`}>
      <section className="bj-dealer" aria-label="La casa"><Deck /><small>VITAMATE reparte</small><span className="bj-house">{dealer.length ? <><Hand key={state.round} cards={dealer} delay={settled ? 120 : 190} step={settled ? 420 : 260} /><span key={`${dealer.length}${settled ? 'z' : ''}`} className="bj-total" style={{ '--wait': `${reveal}ms` } as CSSProperties}>{totalText(dealer)}</span></> : <span className="bj-empty" />}</span></section>
      <p className="felt-rule" aria-hidden="true"><strong>Blackjack paga 3 a 2</strong><span>La casa se planta en 17</span><span>El seguro paga 2 a 1</span></p>
      {others.map((player, index) => <div key={player.seat} data-seat={player.seat} className={`bj-other at-${places[index]}${state.turn === player.seat && state.phase === 'play' ? ' is-turn' : ''}${state.left[player.seat] ? ' is-out' : ''}`}><span className="bj-who"><span className="seat-face"><Face player={player} size={34} /></span><span><strong translate="no">{player.name}</strong><small>{state.left[player.seat] ? 'Se levantó' : amount(state.stacks[player.seat])}</small></span></span><div className="bj-spot">{hands[player.seat].length ? hands[player.seat].map((hand, at) => shown(hand, at, player.seat)) : <span className="bet-ring" data-bet={player.seat}>{state.phase === 'bet' && !state.left[player.seat] && <Stack chips={state.bets[player.seat] ?? 0} base={state.base} />}</span>}</div></div>)}
      <section className="bj-mine" data-seat={seat} aria-label="Tus cartas">{hands[seat].length ? hands[seat].map((hand, index) => shown(hand, index, seat)) : <><span className={`bet-ring is-mine${spot ? ' is-full' : ''}`} data-bet={seat}>{spot ? <Stack chips={spot} base={state.base} /> : <small>Apuesta</small>}</span><p>{betting ? wager ? '' : 'Arrastra tus fichas al círculo, o tócalas' : wait}</p></>}</section>
    </div>
    <footer className="casino-bar">
      <p className="casino-money"><Chip tone={coins ? 0 : 2} /><b>{amount(state.stacks[seat] - (betting ? wager : 0))}</b><small>{coins ? 'VITACOINS' : 'fichas de prueba'}</small>{settled && settled.net[seat] !== 0 && <em key={state.round} className={settled.net[seat] > 0 ? 'is-up' : 'is-down'} style={{ '--wait': `${reveal}ms` } as CSSProperties}>{signed(settled.net[seat])}</em>}<span>{state.goal ? t`Mano ${Math.min(state.goal, state.round + (state.phase === 'bet' && !state.over ? 1 : 0))} de ${state.goal}` : t`Mano ${state.round + (state.phase === 'bet' ? 1 : 0)}`}</span></p>
      <div className="casino-controls">{betting ? <><div className="chip-rack">{[1, 2, 5, 10, 25].map((times, index) => <button key={times} type="button" disabled={locked || wager + state.base * times > max} aria-label={t`Agregar ${state.base * times}`} {...dragTo('.bet-ring.is-mine', () => add(state.base * times))} onClick={() => { fly(table.current, `.chip-rack > :nth-child(${index + 1})`, '.bet-ring.is-mine', copyOf(table.current, `.chip-stock > :nth-child(${index + 1})`), { arc: 26, spin: 90, kind: 'is-chip' }); add(state.base * times); }}><Chip tone={index} /><b>{state.base * times}</b></button>)}</div>
        <div className="casino-acts">{wager > 0 ? <><button type="button" onClick={() => setWager(0)}>Quitar</button><button type="button" className="is-main" disabled={locked || wager < min} onClick={() => place(wager)}>{t`Apostar ${amount(wager)}`}</button></> : <>{others.length > 0 && <button type="button" disabled={locked} onClick={() => onMove({ type: 'bet', amount: 0 })}>Esta no</button>}{again >= min && again > 0 ? <button type="button" className="is-main" disabled={locked} onClick={() => place(again)}>{t`Repetir ${amount(again)}`}</button> : <button type="button" className="is-main" disabled={locked} onClick={() => place(min)}>{t`Apostar ${amount(min)}`}</button>}</>}</div></>
        : insuring ? <><p className="casino-ask">{t`La casa enseña un as. El seguro cuesta ${amount(state.hands[seat][0].bet / 2)}.`}{hint && <b>{t`La estrategia básica dice: ${ACTS[tip!]}`}</b>}</p><div className="casino-acts"><button type="button" className={hint ? 'is-tip' : ''} disabled={locked} onClick={() => onMove({ type: 'decline' })}>Sin seguro</button><button type="button" className="is-main" disabled={locked} onClick={() => onMove({ type: 'insure' })}>Seguro</button></div><button type="button" className="casino-hint" onClick={() => setHint(!hint)}><IonIcon icon={bulbOutline} />¿Qué conviene?</button></>
        : mine ? <><div className="casino-acts is-grid">{(['hit', 'stand', 'double', 'split'] as const).filter((act) => act !== 'split' || allowed.includes('split')).map((act) => <button key={act} type="button" className={`${act === 'hit' || act === 'stand' ? 'is-main' : ''}${hint && tip === act ? ' is-tip' : ''}`} disabled={locked || !allowed.includes(act)} onClick={() => onMove({ type: act })}>{ACTS[act]}</button>)}</div>
          <button type="button" className="casino-hint" aria-pressed={hint} onClick={() => setHint(!hint)}><IonIcon icon={bulbOutline} />{hint ? t`La estrategia básica dice: ${ACTS[tip ?? 'stand']}` : '¿Qué conviene?'}</button></>
        : <p className="casino-ask">{wait || ' '}</p>}</div>
    </footer></div>;
}

// ---------- Póker ----------

const SAID: Record<string, string> = { fold: 'No va', check: 'Pasa', call: 'Iguala', raise: 'Sube', leave: 'Se levantó' };
/** Quién se llevó cada bote, en una frase. */
function potText(closed: PokerClosed, players: Player[], seat: number): string {
  const name = (who: number) => who === seat ? 'Tú' : players.find((player) => player.seat === who)?.name ?? '';
  // La devolución de lo que nadie cubrió no es un bote ganado.
  const main = closed.pots.length > 1 ? closed.pots.filter(({ winners }) => winners.some((who) => closed.net[who] > 0)) : closed.pots;
  return (main.length ? main : closed.pots).map(({ amount: chips, winners }) => { const rank = closed.ranks[winners[0]]; const hand = rank ? t` con ${handName(rank).toLowerCase()}` : ''; return winners.length > 1 ? t`${winners.map(name).join(' y ')} se reparten ${amount(chips)}${hand}` : winners[0] === seat ? t`Ganas ${amount(chips)}${hand}` : t`${name(winners[0])} gana ${amount(chips)}${hand}`; }).join('. ');
}

export function PokerTable({ state, seat, locked, players, coins, closing, onMove, onSkip }: CasinoProps<PokerState, PokerMove> & { /** La mano que acaba de terminar, mientras se enseña. */ closing: PokerClosed | null; onSkip(): void }) {
  const [raising, setRaising] = useState<number | null>(null);
  const closed = closing ?? (state.over ? state.closed : null);
  const active = !closed && state.turn === seat && !locked;
  const options = useMemo(() => state.over || state.turn !== seat ? null : pokerOptions(state), [state, seat]);
  const board = closed ? closed.board : state.board;
  const pot = closed ? closed.pots.reduce((sum, item) => sum + item.amount, 0) : pokerPot(state);
  const rivals = around(players, seat);
  const places = POKER_PLACES[rivals.length] ?? [];
  const table = useRef<HTMLDivElement>(null);
  /** La mano que se está viendo: durante el cierre todavía es la anterior. */
  const round = closing && !state.over ? state.round - 1 : state.round;
  const won = new Set(closed?.pots.filter(({ winners }) => winners.some((who) => closed.net[who] > 0)).flatMap(({ winners }) => winners) ?? []);
  const holeOf = (who: number) => closed ? who === seat && closed.holes[who].some((card) => card < 0) ? kept.current : closed.holes[who] : state.holes[who];
  // Al no llegar a enseñar, las propias se siguen viendo.
  const kept = useRef<number[]>(state.holes[seat] ?? []);
  useEffect(() => { if (!closed && state.holes[seat]?.length) kept.current = state.holes[seat]; }, [closed, state.holes, seat]);
  useEffect(() => { setRaising(null); }, [state.count, closed]);
  const hole = holeOf(seat);
  const lastOnes = closed ? Math.max(0, closed.board.length - state.board.length) : 0;
  const rank = hole.length === 2 && hole[0] >= 0 && board.length ? handName(pokerRank(pokerScore([...hole, ...board]))) : hole.length === 2 && hole[0] >= 0 && hole[0] % 13 === hole[1] % 13 ? handName('pair') : '';
  const step = Math.max(2, state.blind);
  const snap = (value: number) => options ? value >= options.max ? options.max : Math.max(options.min, Math.min(options.max, Math.round(value / 2) * 2)) : value;
  const share = (part: number) => snap(state.current + (pokerPot(state) + (options?.call ?? 0)) * part);
  const said = (who: number) => closed ? won.has(who) ? 'Gana' : closed.ranks[who] ? handName(closed.ranks[who]!) : '' : state.left[who] ? SAID.leave : state.folded[who] ? state.stacks[who] || state.total[who] ? SAID.fold : 'Sin fichas' : state.last?.seat === who ? state.last.allIn ? 'Va con todo' : SAID[state.last.type] : !state.stacks[who] ? 'Con todo' : '';
  const out = !closed && !hole.length;
  // Lo que cada quien puso en esta ronda vuela a su lugar; al cerrar la ronda todo se junta en el bote y al final el bote se va con quien ganó.
  const bets = closed ? null : state.bets;
  const old = useRef<{ bets: number[] | null; count: number; closed: boolean; folded: boolean[]; places: Map<number, Spot> } | null>(null);
  useLayoutEffect(() => {
    const root = table.current;
    const was = old.current;
    const now = { bets, count: state.count, closed: Boolean(closed), folded: state.folded, places: new Map<number, Spot>() };
    root?.querySelectorAll<HTMLElement>('[data-bet]').forEach((node) => { if (node.childElementCount) now.places.set(Number(node.dataset.bet), node.getBoundingClientRect()); });
    old.current = now;
    if (!root || !was || (was.count === now.count && was.closed === now.closed)) return;
    if (closed && !was.closed) {
      was.places.forEach((place) => flyChips(root, place, '.pk-pot', { count: 2 }));
      const pause = 500 + lastOnes * 550 + (closed.shown ? 700 : 0);
      window.setTimeout(() => sound('chip'), pause);
      won.forEach((who) => flyChips(root, '.pk-pot', purseOf(who, seat), { delay: pause, count: 6 }));
      return;
    }
    if (!bets) return;
    const grown = bets.map((chips, who) => chips > (was.bets?.[who] ?? 0) ? who : -1).filter((who) => who >= 0);
    grown.forEach((who) => flyChips(root, purseOf(who, seat), `[data-bet="${who}"]`, { count: 2 }));
    if (!bets.some(Boolean)) {
      was.places.forEach((place) => flyChips(root, place, '.pk-pot', { count: 2, delay: 120 }));
      if (state.last?.type === 'call') flyChips(root, purseOf(state.last.seat, seat), '.pk-pot', { count: 2 });
    }
    if (state.last?.type === 'fold' && !was.closed && !was.folded[state.last.seat]) for (const index of [0, 1]) fly(root, state.last.seat === seat ? '.pk-mine .casino-hand' : `[data-seat="${state.last.seat}"] .seat-face`, '.pk-pot', copyOf(root, '.table-deck > svg'), { delay: index * 80, spin: -60, fade: true, kind: 'is-card' });
  });
  /** Soltar tus fichas en el centro: iguala, o abre la subida si no hay nada que igualar. */
  const push = () => { if (!options || locked) return; if (raising !== null) onMove({ type: 'raise', amount: raising }); else if (options.canCheck) { if (options.canRaise) setRaising(options.min); } else onMove({ type: 'call' }); };
  const purse = closed && !state.over ? state.stacks[seat] + state.total[seat] : state.stacks[seat];
  return <div ref={table} data-table className={`casino-table is-poker${closed ? ' is-closed' : ''}`}>
    <div className={`felt is-${rivals.length}`}>{rivals.map((player, index) => { const who = player.seat; const cards = holeOf(who); const note = said(who); return <div key={who} data-seat={who} className={`pk-seat at-${places[index]}${!closed && state.turn === who ? ' is-turn' : ''}${(closed ? !won.has(who) && (!cards.length || cards[0] < 0) : state.folded[who]) ? ' is-out' : ''}${won.has(who) ? ' is-won' : ''}`}>
      <span className="seat-face"><Face player={player} size={42} />{state.button === who && !closed && <b className="pk-button" aria-label="Reparte">D</b>}</span>
      <span className="pk-who"><strong translate="no">{player.name}</strong><small>{amount(closed && !state.over ? state.stacks[who] + state.total[who] : state.stacks[who])}</small></span>
      {cards.length > 0 && (closed || !state.folded[who]) && <Hand key={round} cards={cards} small delay={index * 90} step={(rivals.length + 1) * 90} best={closed?.best[who].length ? closed.best[who] : undefined} />}{note && <em key={`${note}${state.count}`}>{note}</em>}<span className="bet-place" data-bet={who}>{!closed && <Stack chips={state.bets[who]} base={state.blind} />}</span></div>; })}
      <section className="pk-middle"><div className="pk-top"><Deck /><span className="pk-pot"><small>Bote</small><b key={pot}>{amount(pot)}</b></span></div>
        <div className="pk-board" role="img" aria-label={board.length ? board.map(playingCardName).join(', ') : 'Todavía no hay cartas en la mesa'}>{Array.from({ length: 5 }, (_, index) => <span key={`${round}-${index}-${board[index] ?? 'v'}`} className={board[index] === undefined ? 'is-empty' : closed && [...won].some((who) => closed.best[who].includes(board[index])) ? 'is-best' : closed?.shown ? 'is-rest' : ''}>{board[index] !== undefined && <Dealt card={board[index]} at={0} className="" wait={lastOnes ? Math.max(0, index - (board.length - lastOnes)) * 550 : index < 3 ? index * 150 : 0} />}</span>)}</div>
        <p aria-live="polite" className="pk-note">{closed ? potText(closed, players, seat) : t`Ciegas ${amount(state.blind / 2)} y ${amount(state.blind)}${state.goal ? t` · Mano ${state.round} de ${state.goal}` : t` · Mano ${state.round}`}`}</p></section>
      <span className="pk-bet bet-place" data-bet={seat}>{!closed && <Stack chips={raising ?? state.bets[seat]} base={state.blind} />}</span>
    </div>
    <section className={`pk-mine${won.has(seat) ? ' is-won' : ''}${!closed && state.folded[seat] ? ' is-out' : ''}`} data-seat={seat}>
      <div className="pk-rank">{state.button === seat && !closed && <b className="pk-button" aria-label="Repartes tú">D</b>}<strong>{closed && won.has(seat) ? t`+${amount(closed.net[seat])}` : rank}</strong></div>
      {hole.length > 0 ? <Hand key={round} cards={hole} delay={rivals.length * 90} step={(rivals.length + 1) * 90} best={closed?.best[seat].length ? closed.best[seat] : undefined} /> : <p>{out && !state.over ? 'Estás viendo la mesa' : ''}</p>}
      <div className="pk-purse">{active && options && <button type="button" className="my-chips" aria-label={raising !== null ? t`Poner ${amount(raising)} en la mesa` : options.canCheck ? 'Apostar' : t`Igualar ${amount(options.call)}`} {...dragTo('.pk-middle', push)} onClick={() => { if (options.canRaise && raising === null) setRaising(options.min); }}><i>{[2, 1, 0].map((tone) => <Chip key={tone} tone={tone} />)}</i><small>Arrastra al centro</small></button>}</div></section>
    <footer className="casino-bar">
      <p className="casino-money"><Chip tone={coins ? 0 : 2} /><b>{amount(purse)}</b><small>{coins ? 'VITACOINS' : 'fichas de prueba'}</small><span>{active ? 'Tu turno' : ''}</span></p>
      <div className="casino-controls">{closed ? <div className="casino-acts">{!state.over && <button type="button" className="is-main" onClick={onSkip}>Siguiente mano</button>}</div>
        : options && raising !== null ? <div className="raise-panel"><div className="raise-row"><button type="button" aria-label="Bajar" disabled={raising <= options.min} onClick={() => setRaising(snap(raising - step))}><IonIcon icon={removeOutline} /></button><input type="range" aria-label="Cuánto subir" min={options.min} max={options.max} step={1} value={raising} onChange={(event) => setRaising(snap(Number(event.target.value)))} style={{ '--fill': `${(raising - options.min) / Math.max(1, options.max - options.min) * 100}%` } as CSSProperties} /><button type="button" aria-label="Subir" disabled={raising >= options.max} onClick={() => setRaising(snap(raising + step))}><IonIcon icon={addOutline} /></button></div>
          <div className="raise-quick">{([['Mínimo', options.min], ['½ bote', share(.5)], ['Bote', share(1)], ['Todo', options.max]] as const).map(([label, value]) => <button key={label} type="button" aria-pressed={raising === value} onClick={() => { sound('chip'); setRaising(value); }}>{label}</button>)}</div>
          <div className="casino-acts"><button type="button" onClick={() => setRaising(null)}>Regresar</button><button type="button" className="is-main" disabled={locked} onClick={() => onMove({ type: 'raise', amount: raising })}>{raising === options.max ? t`Todo: ${amount(raising)}` : t`Subir a ${amount(raising)}`}</button></div></div>
        : options ? <div className="casino-acts is-three"><button type="button" disabled={locked} onClick={() => onMove({ type: 'fold' })}>No voy</button><button type="button" className={options.canRaise ? '' : 'is-main'} disabled={locked} onClick={() => onMove({ type: options.canCheck ? 'check' : 'call' })}>{options.canCheck ? uiLanguage() === 'en' ? 'Check' : 'Pasar' : t`Igualar ${amount(options.call)}`}</button>{options.canRaise && <button type="button" className="is-main" disabled={locked} onClick={() => setRaising(options.min)}>{state.current ? 'Subir' : 'Apostar'}</button>}</div>
        : <p className="casino-ask">{state.over || state.turn < 0 ? ' ' : t`Juega ${players.find((player) => player.seat === state.turn)?.name ?? ''}`}</p>}</div>
    </footer></div>;
}
