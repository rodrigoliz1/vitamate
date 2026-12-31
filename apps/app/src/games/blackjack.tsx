import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { bulbOutline } from 'ionicons/icons';
import { adviseBlackjack, betRange, blackjackMoves, blackjackShow, blackjackTotal, t, type BlackjackHand, type BlackjackMove, type BlackjackResult, type BlackjackScene, type BlackjackState } from '@vitamate/domain';
import { At, Coin, Flights, Piece, Pile, Sitter, Stage, StageTop, amountText, around, dragTo, useLate, useRoom, useSettled, useShow, type Point, type Tone } from './stage';
import { PlayingCard, playingCardName } from './PlayingCard';
import type { StageProps } from './poker';
import { sound } from './sound';
import { AskWho, LendCard, aidText, useAid, type Want } from './aid';

const RESULTS: Record<BlackjackResult, [mine: string, theirs: string]> = { blackjack: ['¡Blackjack!', 'Blackjack'], win: ['Ganas', 'Gana'], push: ['Empate', 'Empate'], lose: ['Pierdes', 'Pierde'], bust: ['Te pasaste', 'Se pasó'] };
const ACTS: Record<string, string> = { hit: 'Pedir', stand: 'Plantarse', double: 'Doblar', split: 'Dividir', insure: 'Tomar el seguro', decline: 'Sin seguro' };
const totalText = (cards: number[]) => { const { total, soft } = blackjackTotal(cards); return soft && total < 21 ? `${total - 10}/${total}` : String(total); };
/** El zapato de donde sale cada carta. */
const SHOE: Point & { turn: number } = { x: 1452, y: 196, turn: 24 };
const HOUSE: Point = { x: 836, y: 90 };
const MUCK: Point = { x: 150, y: 210 };
/** Un lugar en la orilla de la mesa. Con más gente las cartas son más chicas. */
interface Spot { x: number; cards: number; total: number; chips: number; face: Point; ring: number }
const SOLO: Spot = { x: 836, cards: 500, total: 616, chips: 684, face: { x: 836, y: 0 }, ring: 540 };
const MINE: Spot = { x: 836, cards: 484, total: 588, chips: 644, face: { x: 776, y: 752 }, ring: 290 };
const FAR_W: Spot = { x: 262, cards: 414, total: 506, chips: 554, face: { x: 222, y: 684 }, ring: 224 };
const NEAR_W: Spot = { x: 536, cards: 460, total: 554, chips: 604, face: { x: 478, y: 724 }, ring: 252 };
const NEAR_E: Spot = { x: 1140, cards: 460, total: 554, chips: 604, face: { x: 1090, y: 727 }, ring: 252 };
const FAR_E: Spot = { x: 1414, cards: 414, total: 506, chips: 554, face: { x: 1411, y: 684 }, ring: 224 };
const SPOTS: Record<number, Spot[]> = { 0: [], 1: [NEAR_W], 2: [NEAR_W, NEAR_E], 3: [NEAR_W, FAR_W, NEAR_E], 4: [NEAR_W, FAR_W, FAR_E, NEAR_E] };
const RACK: Tone[] = ['white', 'lime', 'black', 'lime', 'black'];
const TIMES = [1, 2, 5, 10, 25];
const never = (_: BlackjackScene) => false;

export function BlackjackTable({ state, seat, locked, players, coins, frame, clock, onMove, onCalm }: StageProps<BlackjackState, BlackjackMove>) {
  const { sideways } = useRoom();
  const { scene, quiet, pause, skip } = useShow(blackjackShow, state, seat, never);
  const { min, max } = betRange(state, seat);
  const [wager, setWager] = useState(0);
  const [hint, setHint] = useState(false);
  const last = useRef(0);
  const rivals = around(players, seat);
  const alone = !rivals.length;
  const spotOf = useCallback((who: number): Spot => who === seat ? alone ? SOLO : MINE : (SPOTS[players.length - 1] ?? SPOTS[4])[(who - seat + players.length) % players.length - 1] ?? NEAR_W, [seat, alone, players.length]);
  const place = useCallback((name: string): Point => { const [kind, who] = name.split(':'); if (kind === 'house') return HOUSE; const spot = spotOf(Number(who)); return kind === 'bet' ? { x: spot.x, y: spot.chips } : Number(who) === seat && alone ? { x: 1500, y: 60 } : spot.face; }, [spotOf, seat, alone]);
  useEffect(() => { if (quiet) onCalm(state.count); }, [quiet, state.count, onCalm]);
  useEffect(() => { setHint(false); }, [state.count]);
  useEffect(() => { setWager(0); }, [state.phase, state.round]);
  const betting = quiet && state.phase === 'bet' && !state.over && state.bets[seat] === null;
  // Con la mesa limpia ya se cuenta la mano que viene, también mientras vuela la apuesta.
  const number = Math.max(1, scene.round + (!state.over && scene.hands.every((held) => !held.length) && (state.phase === 'bet' || scene.round < state.round) ? 1 : 0));
  const insuring = quiet && state.phase === 'insurance' && state.insured[seat] === null && !state.over;
  const mine = quiet && state.phase === 'play' && state.turn === seat && !state.over;
  useEffect(() => { if (mine && !alone) sound('turn'); /* sólo al empezar tu turno */ }, [mine]);
  const allowed = mine ? blackjackMoves(state) : [];
  const tip = mine || insuring ? adviseBlackjack(insuring ? { ...state, turn: seat } : state) : null;
  const aid = useAid(state, seat, players, quiet);
  const [wanting, setWanting] = useState<Want | null>(null);
  useEffect(() => { setWanting(null); }, [state.count]);
  const request = (want: Want) => { const list = aid.friends(want); if (list.length === 1) onMove({ type: 'ask', to: list[0], want }); else setWanting(want); };
  const nameOf = (who: number) => players.find((player) => player.seat === who)?.name ?? '';
  const debt = aid.owed.map(({ from, amount }) => t`Le debes ${amountText(amount)} a ${nameOf(from)}`).join(' · ');
  const add = (chips: number) => { sound('chip'); setWager((now) => Math.min(max, now + chips)); };
  const bet = (chips: number) => { last.current = chips; onMove({ type: 'bet', amount: chips }); };
  const again = Math.min(max, last.current || state.closed?.hands[seat]?.[0]?.bet || 0);
  const live = players.find((player) => player.seat === state.turn);
  const waits = state.over || !quiet ? '' : state.phase === 'bet' ? alone ? '' : 'Esperando las apuestas' : state.phase === 'insurance' ? 'Esperando a los demás' : state.turn >= 0 && !mine ? t`Juega ${live?.name ?? ''}` : '';
  // Cada suma cambia cuando la carta ya aterrizó.
  const faced = scene.dealer.filter((card) => card >= 0);
  const shown = faced.slice(0, useSettled(faced.length, 520));
  /** Las cartas de la casa: juntas al centro, y se aprietan si pide muchas. */
  const house = scene.dealer.map((card, index, { length }) => ({ card, x: 836 + (index - (length - 1) / 2) * Math.min(130, 640 / length) }));
  const hands = (who: number) => {
    const spot = spotOf(who);
    const all = scene.hands[who] ?? [];
    const own = who === seat;
    const big = own ? alone ? 130 : 112 : 100;
    // Al dividir, las manos se reparten a lo ancho y se achican para no encimarse.
    const [wide, size] = all.length > 1 ? own ? [alone ? 236 : Math.min(236, 420 / all.length), all.length > 2 ? .74 : .86] : [Math.min(120, 230 / all.length), .62] : [0, 1];
    return all.map((hand, at) => {
      const x = spot.x + (at - (all.length - 1) / 2) * wide;
      const gap = Math.min(own ? 62 : 48, (own ? 190 : 120) / Math.max(1, hand.cards.length - 1)) * size;
      const turn = own && mine && state.at === at && all.length > 1;
      const y = spot.cards - (turn ? 12 : 0);
      return <div key={at} className="seat-group">{hand.cards.map((card, index, { length }) => <Piece key={`${scene.round}-${who}-${cardKey(all, at, index)}`} x={scene.sweep ? MUCK.x : x + (index - (length - 1) / 2) * gap} y={scene.sweep ? MUCK.y : y + index * 3} turn={scene.sweep ? -20 : (index - (length - 1) / 2) * 1.6} scale={scene.sweep ? .5 : size} width={big} up from={SHOE} front={<PlayingCard card={card} />} back={<PlayingCard card={-1} />} z={6 + at * 8 + index} gone={scene.sweep} dim={hand.result === 'bust' || hand.result === 'lose'} glow={hand.result === 'blackjack' || turn} />)}
        {!scene.sweep && <Total hand={hand} x={x} y={spot.total} own={own} alone={alone} live={turn} label={own && alone && all.length === 1} />}
        {all.length > 1 && !scene.sweep && <At x={x} y={spot.chips} className="bet-pile"><Pile chips={hand.bet} base={state.base} wide={70} max={3} /><b>{amountText(hand.bet)}</b></At>}
        {!scene.sweep && (hand.backers?.length ?? 0) > 0 && <At x={x} y={spot.cards - 104} className="table-pill is-small is-soft">{t`Con ${hand.backers!.map(({ seat: friend }) => friend === seat ? 'tus fichas' : nameOf(friend)).join(' y ')}`}</At>}</div>;
    });
  };
  const chips = (who: number) => who === seat && betting ? wager : scene.hands[who]?.length ? scene.hands[who].reduce((sum, hand) => sum + hand.bet, 0) : scene.bets[who] ?? 0;
  const purse = useLate(scene.stacks[seat] - (betting ? wager : 0));
  return <><Stage game="blackjack" label="Mesa de blackjack" onTap={pause ? skip : undefined}>
    <At x={836} y={171} className="table-pill"><span>Banca</span>{shown.length > 0 && !scene.sweep && <b>{totalText(shown)}</b>}</At>
    {!alone || scene.dealer.length ? null : <At x={836} y={330} className="felt-words" aria-hidden="true"><strong>Blackjack paga 3 a 2</strong><span>La banca se planta en 17 · El seguro paga 2 a 1</span></At>}
    {house.map(({ card, x }, index) => <Piece key={`${scene.round}-h${index}`} x={scene.sweep ? MUCK.x : x} y={scene.sweep ? MUCK.y : 280} turn={scene.sweep ? -20 : 0} scale={scene.sweep ? .5 : 1} width={130} up={card >= 0} from={SHOE} front={<PlayingCard card={Math.max(0, card)} />} back={<PlayingCard card={-1} />} z={4 + index} gone={scene.sweep} />)}
    <p className="sr-only" aria-live="polite">{quiet && scene.dealer.length && scene.hands[seat]?.length ? t`La banca enseña ${playingCardName(scene.dealer[0])}. Tu mano suma ${scene.hands[seat].map(({ cards }) => totalText(cards)).join(', ')}.` : ''}</p>
    {players.map((player) => { const who = player.seat; const spot = spotOf(who); const own = who === seat; const put = chips(who); const many = (scene.hands[who]?.length ?? 0) > 1; const net = scene.net?.[who];
      return <div key={who} className="seat-group"><At x={spot.x} y={spot.chips + (alone ? 18 : 6)} className={`bet-ring${own ? ' is-mine' : ''}${own && (betting || mine) || (quiet && state.turn === who && state.phase === 'play') ? ' is-live' : ''}`} style={{ '--ring': spot.ring } as CSSProperties} {...(own ? { 'data-ring': '' } : {})} />
        {!many && put > 0 && <At x={spot.x} y={spot.chips} className="bet-pile is-spot"><Pile chips={put} base={state.base} wide={own ? alone ? 250 : 190 : 150} max={4} /></At>}
        {own && alone ? <At x={836} y={770} className={`table-pill is-bet${betting && !wager ? ' is-empty' : ''}`}>{betting && !wager ? <span>Pon tu apuesta</span> : put ? <><span>Apuesta</span><b>{amountText(put)}</b></> : null}</At>
          : <Sitter player={player} me={own} {...spot.face} size={own ? 100 : 84} value={amountText(own ? purse : scene.stacks[who])} turn={quiet && state.phase === 'play' && state.turn === who && !state.over} out={scene.left[who]} clock={clock} note={scene.left[who] ? 'Se levantó' : ''} tone="is-soft" />}
        {!alone && !many && put > 0 && <At x={spot.x} y={spot.chips + 46} className="bet-sum"><b>{amountText(put)}</b></At>}
        {scene.insured[who] > 0 && <At x={spot.x + (own && alone ? 210 : 96)} y={spot.chips - 6} className="bet-pile"><Pile chips={scene.insured[who]} base={state.base} wide={60} max={2} /><b>Seguro</b></At>}
        {net !== undefined && net !== null && net !== 0 && <At x={spot.x} y={spot.cards - (own && alone ? 0 : 6)} className={`net-pop${net > 0 ? ' is-up' : ''}`}><b>{net > 0 ? '+' : '−'}{amountText(Math.abs(net))}</b></At>}
        {hands(who)}</div>; })}
    <Flights flights={scene.flights} place={place} />
    {scene.shuffling && <At x={836} y={420} className="table-say">Se revuelve la baraja</At>}
    {scene.aid && <At x={836} y={420} className="table-say" role="status">{aidText(scene.aid, players, seat)}</At>}
    <footer className="stage-acts is-four">{aid.bare && aid.mineAsk ? <p>{t`Esperando a que ${nameOf(aid.mineAsk.to)} conteste`}</p> : aid.bare && aid.friends('chips').length ? <><p>Te quedaste sin fichas.</p><button type="button" className="is-lime" disabled={locked} onClick={() => request('chips')}>Pedir fichas</button></>
      : pause && !state.over ? <button type="button" className="is-wide" onClick={skip}>Siguiente mano</button>
      : betting ? <><div className="chip-rack">{TIMES.map((times, index) => <button key={times} type="button" disabled={locked || wager + state.base * times > max} aria-label={t`Agregar ${state.base * times}`} {...dragTo('[data-ring]', sideways, () => add(state.base * times))} onClick={() => add(state.base * times)}><Coin tone={RACK[index]} /><b>{state.base * times}</b></button>)}</div>
        {wager > 0 ? <><button type="button" onClick={() => setWager(0)}>Quitar</button><button type="button" className="is-lime" disabled={locked || wager < min} onClick={() => bet(wager)}>{t`Apostar ${amountText(wager)}`}</button></>
          : <>{alone ? null : <button type="button" disabled={locked} onClick={() => bet(0)}>Esta no</button>}{<button type="button" className="is-lime" disabled={locked} onClick={() => bet(again >= min && again > 0 ? again : min)}>{again >= min && again > 0 ? t`Repetir ${amountText(again)}` : t`Apostar ${amountText(min)}`}</button>}</>}</>
      : insuring ? <><p>{t`La banca enseña un as. El seguro cuesta ${amountText(state.hands[seat][0].bet / 2)}.`}</p><button type="button" className={hint && tip === 'decline' ? 'is-tip' : ''} disabled={locked} onClick={() => onMove({ type: 'decline' })}>Sin seguro</button><button type="button" className="is-lime" disabled={locked} onClick={() => onMove({ type: 'insure' })}>Seguro</button></>
      : mine ? (['hit', 'stand', 'double', 'split'] as const).map((act) => (act === 'double' || act === 'split') && aid.short.includes(act) ? <button key={act} type="button" className="is-aid" disabled={locked} onClick={() => request(act)}>{act === 'double' ? 'Pedir para doblar' : 'Pedir para dividir'}</button> : <button key={act} type="button" className={`${act === 'hit' ? 'is-lime' : act === 'stand' ? 'is-line' : ''}${hint && tip === act ? ' is-tip' : ''}`} disabled={locked || !allowed.includes(act)} onClick={() => onMove({ type: act })}>{ACTS[act]}</button>)
      : <p>{waits}</p>}</footer>
    {mine && aid.mineAsk && <At x={836} y={420} className="table-say">{t`Le pediste a ${nameOf(aid.mineAsk.to)}. Si pides carta o te plantas, se retira.`}</At>}
    {(mine || insuring) && <At x={1598} y={872} className="hint-spot"><button type="button" aria-label="¿Qué conviene?" aria-pressed={hint} onClick={() => setHint(!hint)}><IonIcon icon={bulbOutline} /></button>{hint && tip && <em role="status">{t`Conviene: ${ACTS[tip]}`}</em>}</At>}
  </Stage>
  {wanting && !aid.mineAsk && <AskWho want={wanting} friends={aid.friends(wanting)} players={players} onClose={() => setWanting(null)} onAsk={(to) => { setWanting(null); onMove({ type: 'ask', to, want: wanting }); }} />}
  {aid.incoming && <LendCard key={`${aid.incoming.from}${aid.incoming.want}`} ask={aid.incoming} state={state} seat={seat} players={players} locked={locked} onMove={onMove} />}
  <StageTop game="blackjack" name="Blackjack" frame={{ ...frame, about: `${debt || frame.about} · ${state.goal ? t`Mano ${Math.min(state.goal, number)} de ${state.goal}` : t`Mano ${number}`}` }} pill={<><span>{coins ? 'VITACOINS' : 'Fichas'}</span> <b>{amountText(purse)}</b></>} /></>;
}
/** Una carta conserva su identidad al dividir: la segunda pasa a ser la primera de la otra mano. */
const cardKey = (hands: BlackjackHand[], at: number, index: number): string => hands.length > 1 && index === 0 ? `s${at}` : `${at}-${index}`;
function Total({ hand, x, y, own, alone, live, label }: { hand: BlackjackHand; x: number; y: number; own: boolean; alone: boolean; live: boolean; label: boolean }) {
  const landed = useSettled(hand.cards.length, 520, 0);
  const [mine, theirs] = hand.result ? RESULTS[hand.result] : ['', ''];
  if (!landed) return null;
  const good = hand.result === 'win' || hand.result === 'blackjack';
  return <At x={x} y={y} className={`table-pill is-total${live ? ' is-live' : ''}${hand.result ? good ? ' is-good' : hand.result === 'push' ? ' is-even' : ' is-sad' : ''}${alone ? '' : ' is-small'}`}>{hand.result ? <span>{own ? mine : theirs}</span> : label ? <span>Tu mano</span> : null}<b>{totalText(hand.cards.slice(0, landed))}</b></At>;
}
