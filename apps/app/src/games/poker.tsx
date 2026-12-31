import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, checkmarkOutline, removeOutline } from 'ionicons/icons';
import { POKER_NAMES, pokerOptions, pokerRank, pokerScore, pokerShow, t, translate, uiLanguage, winnersOf, type PokerClosed, type PokerMove, type PokerRank, type PokerScene, type PokerState } from '@vitamate/domain';
import { At, Flights, Piece, Pile, Sitter, Stage, StageTop, amountText, around, dragTo, useLate, useRoom, useSettled, useShow, type Frame, type Point } from './stage';
import { PlayingCard, playingCardName } from './PlayingCard';
import type { Player } from './Face';
import { sound } from './sound';

export interface StageProps<S, M> { state: S; seat: number; /** Hay una jugada en camino, o ya terminó. */ locked: boolean; players: Player[]; coins: boolean; frame: Frame; /** Segundos que le quedan a quien le toca. */ clock?: { left: number; of: number } | null; onMove(move: M): void; /** Ya se vio todo lo que pasó, hasta esta jugada. */ onCalm(count: number): void }

/** Lugares alrededor de la mesa, en el orden en que juegan después de ti. */
interface Seat { face: Point; stack: Point; bet: Point; cards: Point; flip?: boolean }
const SW: Seat = { face: { x: 263, y: 594 }, stack: { x: 548, y: 660 }, bet: { x: 668, y: 548 }, cards: { x: 562, y: 566 } };
const W: Seat = { face: { x: 121, y: 372 }, stack: { x: 408, y: 436 }, bet: { x: 480, y: 352 }, cards: { x: 262, y: 482 } };
const NW: Seat = { face: { x: 382, y: 167 }, stack: { x: 588, y: 240 }, bet: { x: 682, y: 264 }, cards: { x: 452, y: 268 } };
const N: Seat = { face: { x: 738, y: 112 }, stack: { x: 640, y: 215 }, bet: { x: 1070, y: 262 }, cards: { x: 1024, y: 150 } };
const NE: Seat = { face: { x: 1124, y: 167 }, stack: { x: 1096, y: 256 }, bet: { x: 990, y: 264 }, cards: { x: 1236, y: 268 } };
const E: Seat = { face: { x: 1384, y: 372 }, stack: { x: 1262, y: 436 }, bet: { x: 1192, y: 352 }, cards: { x: 1440, y: 484 } };
const SE: Seat = { face: { x: 1247, y: 594 }, stack: { x: 1140, y: 668 }, bet: { x: 1008, y: 548 }, cards: { x: 1118, y: 566 } };
const ME: Seat = { face: { x: 706, y: 716 }, stack: { x: 1015, y: 706 }, bet: { x: 836, y: 516 }, cards: { x: 832, y: 632 } };
const PLACES: Record<number, Seat[]> = { 1: [N], 2: [NW, NE], 3: [W, N, E], 4: [W, NW, NE, E], 5: [SW, W, N, E, SE], 6: [SW, W, NW, NE, E, SE] };
const POT: Point = { x: 836, y: 192 };
const DECK: Point = { x: 836, y: 60 };
const BOARD = [582, 709, 836, 963, 1090];

/** «Color» también es un color: en inglés esta mano se llama distinto. */
const handName = (rank: PokerRank): string => rank === 'flush' && uiLanguage() === 'en' ? 'Flush' : translate(POKER_NAMES[rank]);
const SAID: Record<string, string> = { fold: 'No va', check: 'Pasa', call: 'Iguala', raise: 'Sube', leave: 'Se levantó' };
const TONE: Record<string, string> = { fold: 'is-soft', check: 'is-soft', leave: 'is-soft', raise: 'is-hot' };
/** Quién se llevó cada bote, en una frase. */
function potText(closed: PokerClosed, players: Player[], seat: number): string {
  const name = (who: number) => who === seat ? 'Tú' : players.find((player) => player.seat === who)?.name ?? '';
  // La devolución de lo que nadie cubrió no es un bote ganado.
  const main = closed.pots.length > 1 ? closed.pots.filter(({ winners }) => winners.some((who) => closed.net[who] > 0)) : closed.pots;
  return (main.length ? main : closed.pots).map(({ amount, winners }) => { const rank = closed.ranks[winners[0]]; const hand = rank ? t` con ${handName(rank).toLowerCase()}` : ''; const chips = amountText(amount); return winners.length > 1 ? t`${winners.map(name).join(' y ')} se reparten ${chips}${hand}` : winners[0] === seat ? t`Ganas ${chips}${hand}` : t`${name(winners[0])} gana ${chips}${hand}`; }).join('. ');
}
function Bet({ at, chips, base }: { at: Point; chips: number; base: number }) {
  const seen = useLate(chips);
  if (!seen) return null;
  return <At {...at} className="bet-pile"><Pile chips={seen} base={base} wide={96} max={4} /><b>{amountText(seen)}</b></At>;
}
const hurry = (seat: number) => (scene: PokerScene) => scene.folded[seat] && !scene.closed;

export function PokerTable({ state, seat, locked, players, coins, frame, clock, onMove, onCalm }: StageProps<PokerState, PokerMove>) {
  const { sideways } = useRoom();
  const fast = useMemo(() => hurry(seat), [seat]);
  const { scene, quiet, pause, skip } = useShow(pokerShow, state, seat, fast);
  const [raising, setRaising] = useState<number | null>(null);
  /** Lo que ya decidiste antes de que te toque. */
  const [plan, setPlan] = useState<{ round: number; act: 'check' | 'call'; bet: number } | null>(null);
  const rivals = around(players, seat);
  const seats = PLACES[rivals.length] ?? PLACES[6];
  const placeOf = useCallback((who: number): Seat => who === seat ? ME : seats[(who - seat + players.length) % players.length - 1] ?? N, [seat, seats, players.length]);
  const spot = useCallback((name: string): Point => { const [kind, who] = name.split(':'); return kind === 'pot' ? POT : kind === 'seat' ? placeOf(Number(who)).face : placeOf(Number(who)).bet; }, [placeOf]);
  const { closed, round } = scene;
  const mine = quiet && !state.over && state.turn === seat;
  const active = mine && !locked;
  const options = useMemo(() => state.over || state.turn !== seat ? null : pokerOptions(state), [state, seat]);
  useEffect(() => { if (quiet) onCalm(state.count); }, [quiet, state.count, onCalm]);
  useEffect(() => { setRaising(null); }, [state.count]);
  // Suena cuando de verdad te toca, no antes de que la mesa termine de contarlo.
  useEffect(() => { if (mine && !plan) sound('turn'); /* sólo al empezar tu turno */ }, [mine, state.count]);
  useEffect(() => {
    if (!plan) return;
    if (plan.round !== state.round || state.folded[seat] || state.over) { setPlan(null); return; }
    if (!active || !options) return;
    setPlan(null);
    if (options.canCheck) onMove({ type: 'check' });
    else if (plan.act === 'check') onMove({ type: 'fold' });
    // Igualar por adelantado vale por lo que se veía en la mesa; si alguien subió, decides de nuevo.
    else if (state.current <= plan.bet) onMove({ type: 'call' });
    else sound('turn');
  }, [active, plan, options, state, seat, onMove]);

  const hole = scene.holes[seat] ?? [];
  const seen = useSettled(scene.dealt[seat] === 2 && hole[0] >= 0 ? round : 0) === round;
  const { board } = scene;
  // El nombre de tu mano cambia cuando la carta ya se volteó.
  const open = useSettled(board.length);
  const rank = seen && scene.dealt[seat] === 2 ? open >= 3 && board.length >= open ? handName(pokerRank(pokerScore([...hole, ...board.slice(0, open)]))) : hole[0] % 13 === hole[1] % 13 ? handName('pair') : '' : '';
  const best = new Set(closed?.shown ? winnersOf(closed).flatMap((who) => closed.best[who]) : []);
  const pot = useLate(scene.pot, 420);
  const step = Math.max(2, state.blind);
  const snap = (value: number) => options ? value >= options.max ? options.max : Math.max(options.min, Math.min(options.max, Math.round(value / 2) * 2)) : value;
  const all = state.total.reduce((sum, chips) => sum + chips, 0);
  const share = (part: number) => snap(state.current + (all + (options?.call ?? 0)) * part);
  const noteOf = (who: number) => { const said = scene.said[who]; return closed ? scene.won.includes(who) ? 'Gana' : closed.shown && closed.ranks[who] ? handName(closed.ranks[who]!) : '' : said ? said.allIn ? 'Va con todo' : SAID[said.act] : scene.left[who] ? SAID.leave : scene.folded[who] && round > 0 ? scene.holes[who]?.length ? SAID.fold : scene.stacks[who] ? '' : 'Sin fichas' : ''; };
  /** Soltar tus fichas en el centro: iguala, o abre la subida si no hay nada que igualar. */
  const push = () => { if (!options || !active) return; if (raising !== null) onMove({ type: 'raise', amount: raising }); else if (options.canCheck) { if (options.canRaise) setRaising(options.min); } else onMove({ type: 'call' }); };
  const waiting = !mine && !state.over && !closed && round === state.round && scene.board.length === state.board.length && scene.dealt[seat] === 2 && !scene.folded[seat] && !state.folded[seat] && state.stacks[seat] > 0;
  const owe = Math.max(0, Math.min(state.stacks[seat], state.current - state.bets[seat]));
  const choose = (act: 'check' | 'call') => setPlan((now) => now?.act === act ? null : { round: state.round, act, bet: state.current });
  const seatCards = (who: number) => {
    const cards = scene.holes[who] ?? [];
    const me = who === seat;
    const { cards: at } = placeOf(who);
    const folded = scene.folded[who];
    return cards.slice(0, folded ? 2 : scene.dealt[who]).map((card, index) => {
      const up = card >= 0 && scene.dealt[who] > index;
      const open = !me && card >= 0;
      const away = folded && !me;
      const side = index ? 1 : -1;
      const point = scene.sweep || away ? { x: POT.x + side * 14, y: 330, turn: side * 24, scale: .5 } : me ? { x: at.x + side * 39, y: at.y + (index ? 2 : 0), turn: side * 5, scale: 1 } : { x: at.x + side * (open ? 40 : 19), y: at.y, turn: side * (open ? 3 : 7), scale: open ? 1 : .56 };
      const lucky = best.has(card) && scene.won.includes(who);
      return <Piece key={`${round}-${who}-${index}`} width={me ? 116 : 86} up={up} from={DECK} front={<PlayingCard card={Math.max(0, card)} />} back={<PlayingCard card={-1} />} z={(me ? 12 : 8) + index} gone={scene.sweep || away} dim={(me && folded) || Boolean(closed?.shown && up && !lucky)} glow={lucky} {...point} />;
    });
  };
  return <><Stage game="poker" label="Mesa de póker" onTap={pause ? skip : undefined}>
    <div className="pot-pile" data-pot style={{ left: `calc(${POT.x} * var(--sx))`, top: `calc(${POT.y} * var(--u))` }}><Pile chips={pot} base={scene.blind} wide={124} max={6} /></div>
    <At x={836} y={277} className="table-pill is-pot"><span>Bote</span><b>{amountText(pot + scene.bets.reduce((sum, chips) => sum + chips, 0))}</b></At>
    {BOARD.map((x) => <At key={x} x={x} y={392} className="board-place" />)}
    {board.map((card, index) => <Piece key={`${round}-b${index}`} x={scene.sweep ? POT.x : BOARD[index]} y={scene.sweep ? 330 : 392} turn={scene.sweep ? index * 9 : 0} scale={scene.sweep ? .5 : best.has(card) ? 1.05 : 1} width={112} from={DECK} up front={<PlayingCard card={card} />} back={<PlayingCard card={-1} />} z={5 + index} gone={scene.sweep} dim={Boolean(closed?.shown) && !best.has(card)} glow={best.has(card)} />)}
    <p className="sr-only" aria-live="polite">{board.length ? t`En la mesa: ${board.map(playingCardName).join(', ')}` : 'Todavía no hay cartas en la mesa'}</p>
    {players.map((player) => { const who = player.seat; const place = placeOf(who); return <div key={who} className="seat-group">
      <Sitter player={player} me={who === seat} {...place.face} value={<Chips value={scene.stacks[who]} />} turn={quiet && !state.over && state.turn === who} out={scene.left[who] || (scene.folded[who] && round > 0)} won={scene.won.includes(who)} dealer={scene.button === who && round > 0} note={noteOf(who)} tone={scene.won.includes(who) ? 'is-win' : TONE[scene.said[who]?.allIn ? 'raise' : scene.said[who]?.act ?? (scene.folded[who] ? 'fold' : '')] ?? ''} clock={clock} />
      {who === seat ? <button type="button" className="my-chips" disabled={!active || !options || raising !== null} aria-label={!options || options.canCheck ? 'Apostar' : t`Igualar ${amountText(options.call)}`} {...(active ? dragTo('[data-pot]', sideways, push) : {})} onClick={() => { if (options?.canRaise) setRaising(options.min); }}><Pile chips={scene.stacks[who]} base={Math.max(1, scene.blind / 2)} wide={118} max={5} /></button>
        : <At {...place.stack} className={`seat-stack${closed?.shown && scene.holes[who]?.[0] >= 0 ? ' is-away' : ''}`}><Pile chips={scene.stacks[who]} base={Math.max(1, scene.blind / 2)} wide={100} max={5} /></At>}
      <Bet at={place.bet} chips={raising !== null && who === seat ? raising : scene.bets[who]} base={scene.blind / 2} />{seatCards(who)}</div>; })}
    <Flights flights={scene.flights} place={spot} />
    {closed ? <At x={836} y={516} className="table-say">{potText(closed, players, seat)}</At> : null}
    {raising === null && (rank || (closed && scene.won.includes(seat))) && <At x={836} y={806} className="hand-rank">{closed && scene.won.includes(seat) ? `+${amountText(closed.net[seat])}` : rank}</At>}
    <footer className="stage-acts">{pause && !state.over ? <button type="button" className="is-wide" onClick={skip}>Siguiente mano</button>
      : mine && options ? raising !== null ? <><button type="button" onClick={() => setRaising(null)}>Regresar</button>
        <div className="raise-slide"><button type="button" aria-label="Bajar" disabled={raising <= options.min} onClick={() => setRaising(snap(raising - step))}><IonIcon icon={removeOutline} /></button><Slider min={options.min} max={options.max} value={raising} sideways={sideways} onChange={(value) => setRaising(snap(value))} /><button type="button" aria-label="Subir" disabled={raising >= options.max} onClick={() => setRaising(snap(raising + step))}><IonIcon icon={addOutline} /></button></div>
        <button type="button" className="is-lime" disabled={locked} onClick={() => onMove({ type: 'raise', amount: raising })}>{raising === options.max ? t`Todo ${amountText(raising)}` : state.current ? t`Subir a ${amountText(raising)}` : t`Apostar ${amountText(raising)}`}</button>
        <div className="raise-quick">{([['Mínimo', options.min], ['½ bote', share(.5)], ['Bote', share(1)], ['Todo', options.max]] as const).map(([label, value]) => <button key={label} type="button" aria-pressed={raising === value} onClick={() => { sound('chip'); setRaising(value); }}>{label}</button>)}</div></>
        : <><button type="button" disabled={locked} onClick={() => onMove({ type: 'fold' })}>Retirarse</button><button type="button" className={options.canRaise ? '' : 'is-lime'} disabled={locked} onClick={() => onMove({ type: options.canCheck ? 'check' : 'call' })}>{options.canCheck ? uiLanguage() === 'en' ? 'Check' : 'Pasar' : options.call >= state.stacks[seat] ? t`Todo ${amountText(options.call)}` : t`Igualar ${amountText(options.call)}`}</button>{options.canRaise && <button type="button" className="is-lime" disabled={locked} onClick={() => setRaising(options.min)}>{state.current ? 'Subir' : 'Apostar'}</button>}</>
      : waiting ? <><button type="button" className="is-plan" aria-pressed={plan?.act === 'check'} onClick={() => choose('check')}><i>{plan?.act === 'check' && <IonIcon icon={checkmarkOutline} />}</i>Pasar o retirarme</button><button type="button" className="is-plan" aria-pressed={plan?.act === 'call'} onClick={() => choose('call')}><i>{plan?.act === 'call' && <IonIcon icon={checkmarkOutline} />}</i>{owe ? t`Igualar ${amountText(owe)}` : 'Pasar'}</button></>
      : <p>{state.over || closed || round === 0 ? '' : scene.folded[seat] && scene.holes[seat]?.length ? 'Te retiraste. Mira cómo termina la mano.' : !scene.stacks[seat] && !scene.holes[seat]?.length ? 'Estás viendo la mesa' : ''}</p>}</footer>
  </Stage>
  <StageTop game="poker" name={translate('Póker')} frame={{ ...frame, about: coins ? frame.about : state.goal ? t`${frame.about} · Mano ${Math.max(1, round)} de ${state.goal}` : t`${frame.about} · Mano ${Math.max(1, round)}` }} pill={<><span>Ciegas</span> <b>{amountText(scene.blind / 2)} / {amountText(scene.blind)}</b></>} /></>;
}
function Chips({ value }: { value: number }) { return <>{amountText(useLate(value, 480))}</>; }

/** Barra para elegir cuánto; propia, para que también sirva con la mesa girada. */
export function Slider({ min, max, value, sideways, onChange }: { min: number; max: number; value: number; sideways: boolean; onChange(value: number): void }) {
  const bar = useRef<HTMLDivElement>(null);
  const part = (value - min) / Math.max(1, max - min);
  const read = (event: React.PointerEvent) => { const box = bar.current!.getBoundingClientRect(); const at = sideways ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width; onChange(min + Math.max(0, Math.min(1, at)) ** 1.6 * (max - min)); };
  const shown = part ** (1 / 1.6);
  return <div ref={bar} className="stage-slider" role="slider" tabIndex={0} aria-label="Cuánto subir" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); read(event); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) read(event); }} onKeyDown={(event) => { const way = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0; if (way) { event.preventDefault(); onChange(value + way * Math.max(2, (max - min) / 20)); } }}><i style={{ width: `${shown * 100}%` }} /><b style={{ left: `${shown * 100}%` }} /></div>;
}
