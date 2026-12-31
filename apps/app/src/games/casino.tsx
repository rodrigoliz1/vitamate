import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { bulbOutline, removeOutline, addOutline } from 'ionicons/icons';
import { POKER_NAMES, adviseBlackjack, betRange, blackjackMoves, blackjackTotal, pokerOptions, pokerPot, pokerRank, pokerScore, t, translate, uiLanguage, type PokerRank, type BlackjackHand, type BlackjackMove, type BlackjackResult, type BlackjackState, type PokerClosed, type PokerMove, type PokerState } from '@vitamate/domain';
import { Chip, PlayingCard, playingCardName } from './PlayingCard';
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
const Hand = ({ cards, small, delay = 0, best }: { cards: number[]; small?: boolean; /** Cuándo aparece la primera, en décimas de segundo. */ delay?: number; best?: number[] }) => <span className={`casino-hand${small ? ' is-small' : ''}`} style={{ '--cards': cards.length } as CSSProperties} role="img" aria-label={cards.map(playingCardName).join(', ')}>{cards.map((card, index) => <span key={`${index}-${card < 0 ? 'x' : card}`} className={best ? best.includes(card) ? 'is-best' : 'is-rest' : ''} style={{ '--at': index, '--wait': `${delay + index * 140}ms` } as CSSProperties}><PlayingCard card={card} /></span>)}</span>;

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
  const others = players.filter((player) => player.seat !== seat);
  const allowed = mine ? blackjackMoves(state) : [];
  const tip = mine || insuring ? adviseBlackjack(insuring ? { ...state, turn: seat } : state) : null;
  useEffect(() => { setHint(false); }, [state.count]);
  useEffect(() => { setWager(0); }, [state.phase, state.round]);
  useEffect(() => { if (!settled || !settled.net[seat]) return undefined; const timer = window.setTimeout(() => sound(settled.net[seat] > 0 ? 'win' : 'bad'), reveal); return () => window.clearTimeout(timer); /* sólo al cerrar la mano */ }, [state.round, Boolean(settled)]);
  const add = (chips: number) => { sound('chip'); setWager((now) => Math.min(max, now + chips)); };
  const place = (chips: number) => { last.current = chips; onMove({ type: 'bet', amount: chips }); };
  const again = Math.min(max, last.current || state.closed?.hands[seat]?.[0]?.bet || 0);
  const wait = state.over ? '' : state.phase === 'bet' ? others.length ? 'Esperando las apuestas' : '' : state.phase === 'insurance' ? 'Esperando a los demás' : t`Juega ${players.find((player) => player.seat === state.turn)?.name ?? ''}`;
  const shown = (hand: BlackjackHand, index: number, own: boolean) => <div key={index} className={`bj-hand${own && mine && state.at === index ? ' is-live' : ''}${hand.result ? ` is-${hand.result}` : ''}`}>
    <Hand cards={hand.cards} small={!own || hands[seat].length > 2} /><span className="bj-total">{totalText(hand.cards)}</span>
    {hand.result && <em className="bj-result" style={{ '--wait': `${reveal}ms` } as CSSProperties}>{own || (hand.result !== 'bust' && hand.result !== 'win' && hand.result !== 'lose') ? RESULTS[hand.result] : hand.result === 'win' ? 'Gana' : hand.result === 'bust' ? 'Se pasó' : 'Pierde'}</em>}
    <Stack chips={hand.bet} base={state.base} /></div>;
  return <div className="casino-table is-blackjack">
    <section className="bj-dealer" aria-label="La casa"><small>VITAMATE reparte</small>{dealer.length ? <><Hand cards={dealer} /><span key={`${dealer.length}${settled ? 'z' : ''}`} className="bj-total" style={{ '--wait': `${reveal}ms` } as CSSProperties}>{totalText(dealer)}</span></> : <span className="bj-empty"><PlayingCard card={-1} /></span>}</section>
    <p className="felt-rule" aria-hidden="true"><strong>Blackjack paga 3 a 2</strong>La casa se planta en 17 · El seguro paga 2 a 1</p>
    {others.length > 0 && <div className="bj-others">{others.map((player) => <div key={player.seat} className={`bj-other${state.turn === player.seat && state.phase === 'play' ? ' is-turn' : ''}${state.left[player.seat] ? ' is-out' : ''}`}><Face player={player} size={30} /><strong translate="no">{player.name}</strong><small>{state.left[player.seat] ? 'Se levantó' : amount(state.stacks[player.seat])}</small><div>{hands[player.seat].map((hand, index) => shown(hand, index, false))}{!hands[player.seat].length && state.phase === 'bet' && state.bets[player.seat] !== null && !state.left[player.seat] && <Stack chips={state.bets[player.seat] ?? 0} base={state.base} />}</div></div>)}</div>}
    <section className="bj-mine" aria-label="Tus cartas">{hands[seat].length ? hands[seat].map((hand, index) => shown(hand, index, true)) : wager > 0 || state.bets[seat] ? <div className="bj-wager"><Stack chips={wager || state.bets[seat] || 0} base={state.base} /></div> : <p>{betting ? 'Toca las fichas para apostar' : wait}</p>}</section>
    <footer className="casino-bar">
      <p className="casino-money"><Chip tone={coins ? 0 : 2} /><b>{amount(state.stacks[seat] - (betting ? wager : 0))}</b><small>{coins ? 'VITACOINS' : 'fichas de prueba'}</small>{settled && settled.net[seat] !== 0 && <em key={state.round} className={settled.net[seat] > 0 ? 'is-up' : 'is-down'} style={{ '--wait': `${reveal}ms` } as CSSProperties}>{signed(settled.net[seat])}</em>}<span>{state.goal ? t`Mano ${Math.min(state.goal, state.round + (state.phase === 'bet' && !state.over ? 1 : 0))} de ${state.goal}` : t`Mano ${state.round + (state.phase === 'bet' ? 1 : 0)}`}</span></p>
      {betting ? <><div className="chip-rack">{[1, 2, 5, 10, 25].map((times, index) => <button key={times} type="button" disabled={locked || wager + state.base * times > max} aria-label={t`Agregar ${state.base * times}`} onClick={() => add(state.base * times)}><Chip tone={index} /><b>{state.base * times}</b></button>)}</div>
        <div className="casino-acts">{wager > 0 ? <><button type="button" onClick={() => setWager(0)}>Quitar</button><button type="button" className="is-main" disabled={locked || wager < min} onClick={() => place(wager)}>{t`Apostar ${amount(wager)}`}</button></> : <>{others.length > 0 && <button type="button" disabled={locked} onClick={() => onMove({ type: 'bet', amount: 0 })}>Esta no</button>}{again >= min && again > 0 ? <button type="button" className="is-main" disabled={locked} onClick={() => place(again)}>{t`Repetir ${amount(again)}`}</button> : <button type="button" className="is-main" disabled={locked} onClick={() => place(min)}>{t`Apostar ${amount(min)}`}</button>}</>}</div></>
        : insuring ? <><p className="casino-ask">{t`La casa enseña un as. El seguro cuesta ${amount(state.hands[seat][0].bet / 2)}.`}{hint && <b>{t`La estrategia básica dice: ${ACTS[tip!]}`}</b>}</p><div className="casino-acts"><button type="button" className={hint ? 'is-tip' : ''} disabled={locked} onClick={() => onMove({ type: 'decline' })}>Sin seguro</button><button type="button" className="is-main" disabled={locked} onClick={() => onMove({ type: 'insure' })}>Seguro</button></div><button type="button" className="casino-hint" onClick={() => setHint(!hint)}><IonIcon icon={bulbOutline} />¿Qué conviene?</button></>
        : mine ? <><div className="casino-acts is-grid">{(['hit', 'stand', 'double', 'split'] as const).filter((act) => act !== 'split' || allowed.includes('split')).map((act) => <button key={act} type="button" className={`${act === 'hit' || act === 'stand' ? 'is-main' : ''}${hint && tip === act ? ' is-tip' : ''}`} disabled={locked || !allowed.includes(act)} onClick={() => onMove({ type: act })}>{ACTS[act]}</button>)}</div>
          <button type="button" className="casino-hint" aria-pressed={hint} onClick={() => setHint(!hint)}><IonIcon icon={bulbOutline} />{hint ? t`La estrategia básica dice: ${ACTS[tip ?? 'stand']}` : '¿Qué conviene?'}</button></>
        : <p className="casino-ask">{wait || ' '}</p>}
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
  const rivals = players.filter((player) => player.seat !== seat).sort((a, b) => (a.seat - seat + players.length) % players.length - (b.seat - seat + players.length) % players.length);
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
  return <div className={`casino-table is-poker${closed ? ' is-closed' : ''}`}>
    <div className={`pk-rivals is-${rivals.length}`}>{rivals.map((player) => { const who = player.seat; const cards = holeOf(who); const note = said(who); return <div key={who} data-seat={who} className={`pk-seat${!closed && state.turn === who ? ' is-turn' : ''}${(closed ? !won.has(who) && (!cards.length || cards[0] < 0) : state.folded[who]) ? ' is-out' : ''}${won.has(who) ? ' is-won' : ''}`}>
      <span className="seat-face"><Face player={player} size={44} />{state.button === who && !closed && <b className="pk-button" aria-label="Reparte">D</b>}</span>
      <strong translate="no">{player.name}</strong><small>{amount(closed && !state.over ? state.stacks[who] + state.total[who] : state.stacks[who])}</small>
      {cards.length > 0 && <Hand cards={cards} small best={closed?.best[who].length ? closed.best[who] : undefined} />}{note && <em key={`${note}${state.count}`}>{note}</em>}{!closed && <Stack chips={state.bets[who]} base={state.blind} />}</div>; })}</div>
    <section className="pk-middle"><span className="pk-pot"><small>Bote</small><b key={pot}>{amount(pot)}</b></span>
      <div className="pk-board" role="img" aria-label={board.length ? board.map(playingCardName).join(', ') : 'Todavía no hay cartas en la mesa'}>{Array.from({ length: 5 }, (_, index) => <span key={`${state.round}-${index}-${board[index] ?? 'v'}`} className={board[index] === undefined ? 'is-empty' : closed && [...won].some((who) => closed.best[who].includes(board[index])) ? 'is-best' : closed?.shown ? 'is-rest' : ''} style={{ '--wait': `${lastOnes ? Math.max(0, index - (board.length - lastOnes)) * 550 : index < 3 ? index * 120 : 0}ms` } as CSSProperties}>{board[index] !== undefined && <PlayingCard card={board[index]} />}</span>)}</div>
      <p aria-live="polite" className="pk-note">{closed ? potText(closed, players, seat) : t`Ciegas ${amount(state.blind / 2)} y ${amount(state.blind)}${state.goal ? t` · Mano ${state.round} de ${state.goal}` : t` · Mano ${state.round}`}`}</p></section>
    <section className={`pk-mine${won.has(seat) ? ' is-won' : ''}${!closed && state.folded[seat] ? ' is-out' : ''}`} data-seat={seat}>{hole.length > 0 ? <Hand cards={hole} best={closed?.best[seat].length ? closed.best[seat] : undefined} /> : <p>{out && !state.over ? 'Estás viendo la mesa' : ''}</p>}
      <div>{state.button === seat && !closed && <b className="pk-button" aria-label="Repartes tú">D</b>}<strong>{closed && won.has(seat) ? t`+${amount(closed.net[seat])}` : rank}</strong>{!closed && <Stack chips={state.bets[seat]} base={state.blind} />}</div></section>
    <footer className="casino-bar">
      <p className="casino-money"><Chip tone={coins ? 0 : 2} /><b>{amount(closed && !state.over ? state.stacks[seat] + state.total[seat] : state.stacks[seat])}</b><small>{coins ? 'VITACOINS' : 'fichas de prueba'}</small><span>{active ? 'Tu turno' : ''}</span></p>
      {closed ? <div className="casino-acts">{!state.over && <button type="button" className="is-main" onClick={onSkip}>Siguiente mano</button>}</div>
        : options && raising !== null ? <><div className="raise-row"><button type="button" aria-label="Bajar" disabled={raising <= options.min} onClick={() => setRaising(snap(raising - step))}><IonIcon icon={removeOutline} /></button><input type="range" aria-label="Cuánto subir" min={options.min} max={options.max} step={1} value={raising} onChange={(event) => setRaising(snap(Number(event.target.value)))} style={{ '--fill': `${(raising - options.min) / Math.max(1, options.max - options.min) * 100}%` } as CSSProperties} /><button type="button" aria-label="Subir" disabled={raising >= options.max} onClick={() => setRaising(snap(raising + step))}><IonIcon icon={addOutline} /></button></div>
          <div className="raise-quick">{([['Mínimo', options.min], ['½ bote', share(.5)], ['Bote', share(1)], ['Todo', options.max]] as const).map(([label, value]) => <button key={label} type="button" aria-pressed={raising === value} onClick={() => { sound('chip'); setRaising(value); }}>{label}</button>)}</div>
          <div className="casino-acts"><button type="button" onClick={() => setRaising(null)}>Regresar</button><button type="button" className="is-main" disabled={locked} onClick={() => onMove({ type: 'raise', amount: raising })}>{raising === options.max ? t`Todo: ${amount(raising)}` : t`Subir a ${amount(raising)}`}</button></div></>
        : options ? <div className="casino-acts is-three"><button type="button" disabled={locked} onClick={() => onMove({ type: 'fold' })}>No voy</button><button type="button" className={options.canRaise ? '' : 'is-main'} disabled={locked} onClick={() => onMove({ type: options.canCheck ? 'check' : 'call' })}>{options.canCheck ? uiLanguage() === 'en' ? 'Check' : 'Pasar' : t`Igualar ${amount(options.call)}`}</button>{options.canRaise && <button type="button" className="is-main" disabled={locked} onClick={() => setRaising(options.min)}>{state.current ? 'Subir' : 'Apostar'}</button>}</div>
        : <p className="casino-ask">{state.over || state.turn < 0 ? ' ' : t`Juega ${players.find((player) => player.seat === state.turn)?.name ?? ''}`}</p>}
    </footer></div>;
}
