import { useLayoutEffect, useMemo, useRef, useState, useEffect, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { refreshOutline } from 'ionicons/icons';
import { CARD_COLORS, cardPoints, domino, playable, t, type CardColor, type CardsMove, type CardsState, type DominoMove, type DominoState, type SocialPerson, type Tile, type VitaCard } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { CARD_PLACES, copyOf, dealFrom, dragTo, fly } from './motion';
import { Avatar } from '../social/ui';
import { CARD_NAMES, CardFace, ColorSign, DominoTile, cardName } from './art';
import { BotFace } from './BotFace';

export interface Player { seat: number; name: string; person: SocialPerson | null; bot: boolean; here: boolean }
export interface TableProps<S, M> { state: S; seat: number; active: boolean; players: Player[]; onMove(move: M): void }

export function Face({ player, size = 44 }: { player: Player; size?: number }) { return player.person && !player.bot ? <Avatar person={player.person} size={size} /> : <BotFace seat={player.seat} size={size} />; }

/** Un rival sentado a la mesa: quién es, cuánto le queda y si le toca. */
function Seat({ player, place = '', turn, count, score, goal, note, children }: { player: Player; place?: string; turn: boolean; count: number; score: number; goal: number; note?: string; children?: React.ReactNode }) {
  return <div className={`table-seat${place && ` at-${place}`}${turn ? ' is-turn' : ''}`} data-seat={player.seat}><span className="seat-face"><Face player={player} /><b key={count} aria-label={t`Le quedan ${count}`}>{count}</b></span><strong translate="no">{player.name}</strong>{goal > 0 && <small>{t`${score} pts`}</small>}{note && <em key={note}>{note}</em>}{children}</div>;
}
/** Los demás, en el orden en que juegan después de ti. */
const around = (players: Player[], seat: number) => players.filter((player) => player.seat !== seat).sort((a, b) => (a.seat - seat + players.length) % players.length - (b.seat - seat + players.length) % players.length);

// ---------- Dominó ----------

interface Spot { x: number; y: number; angle: number; tile: Tile; key: string }
const WIDTH = 5.2;
/** Acomoda la línea como en la mesa: hacia los lados, doblando al llegar a la orilla. Las mulas van atravesadas. */
export function layLine(line: Tile[], root: number): Spot[] {
  if (!line.length) return [];
  const spots: Spot[] = [];
  const key = ([a, b]: Tile) => `${Math.min(a, b)}-${Math.max(a, b)}`;
  const first = line[root];
  const half = first[0] === first[1] ? .5 : 1;
  spots.push({ x: 0, y: 0, angle: first[0] === first[1] ? 90 : 0, tile: first, key: key(first) });
  for (const side of [1, -1]) {
    let [x, y, dx, dy] = [side * half, 0, side, 0];
    let double = first[0] === first[1];
    let turned = 0;
    const rest = side === 1 ? line.slice(root + 1) : line.slice(0, root).reverse();
    for (const tile of rest) {
      const isDouble = tile[0] === tile[1];
      // Al llegar a la orilla baja (o sube) una ficha y sigue de regreso.
      if (dx && Math.abs(x) > WIDTH - 1 && Math.sign(x) === dx) { [x, y] = [x - dx * .5, y + side * (double ? 1 : .5)]; turned = dx; [dx, dy] = [0, side]; } else if (dy) { [x, y] = [x - turned * .5, y - dy * .5]; [dx, dy] = [-turned, 0]; }
      // En la vuelta las mulas van derechas, para dejar aire entre una fila y otra.
      const across = isDouble && dy === 0;
      const size = across ? .5 : 1;
      // Cada ficha se guarda con su lado izquierdo primero: del lado contrario se dibuja volteada.
      const heading = dx === 1 ? 0 : dx === -1 ? 180 : dy === 1 ? 90 : 270;
      spots.push({ x: x + dx * size, y: y + dy * size, angle: (heading + (side === -1 ? 180 : 0) + (across ? 90 : 0)) % 360, tile, key: key(tile) });
      x += dx * size * 2; y += dy * size * 2;
      double = across;
    }
  }
  return spots;
}

export function DominoTable({ state, seat, active, players, onMove }: TableProps<DominoState, DominoMove>) {
  const [picked, setPicked] = useState<Tile | null>(null);
  const table = useRef<HTMLDivElement>(null);
  const felt = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 340, height: 260 });
  const moves = useMemo(() => active ? domino.moves(state) : [], [active, state]);
  const hand = state.hands[seat] ?? [];
  const spots = useMemo(() => layLine(state.line, state.root), [state.line, state.root]);
  useLayoutEffect(() => { const box = felt.current; if (!box) return undefined; const watch = new ResizeObserver(() => setRoom({ width: box.clientWidth, height: box.clientHeight })); watch.observe(box); return () => watch.disconnect(); }, []);
  const step = `${state.round}-${state.line.length}-${state.stock}-${state.passes}`;
  useEffect(() => { setPicked(null); }, [step, active]);
  const { last } = state;
  useLayoutEffect(() => { if (last?.type === 'draw') fly(table.current, '.domino-pile', `[data-seat='${last.seat}']`, copyOf(table.current, '.domino-pile .domino-tile')); }, [step, last]);
  const [left, right, top, bottom] = [Math.min(-3, ...spots.map(({ x }) => x - 1.2)), Math.max(3, ...spots.map(({ x }) => x + 1.2)), Math.min(-1.6, ...spots.map(({ y }) => y - 1.2)), Math.max(1.6, ...spots.map(({ y }) => y + 1.2))];
  const unit = Math.min(44, (room.width - 20) / (right - left), (room.height - 20) / (bottom - top));
  const ways = (tile: Tile) => moves.filter((move) => move.type === 'tile' && move.tile[0] === tile[0] && move.tile[1] === tile[1]) as Array<DominoMove & { type: 'tile' }>;
  const options = picked ? ways(picked) : [];
  const touch = (tile: Tile) => { const found = ways(tile); if (!found.length) return; if (found.length === 1) onMove(found[0]); else setPicked((now) => now && now[0] === tile[0] && now[1] === tile[1] ? null : tile); };
  const idle = moves[0]?.type === 'draw' ? 'draw' : moves[0]?.type === 'pass' ? 'pass' : null;
  const [first, end] = [spots.length ? spots[state.root === 0 ? 0 : spots.length - 1] : null, spots.length ? spots[state.line.length - 1 - state.root] : null];
  const at = ({ x, y }: { x: number; y: number }) => ({ left: `${room.width / 2 + (x - (left + right) / 2) * unit}px`, top: `${room.height / 2 + (y - (top + bottom) / 2) * unit}px` });
  return <div ref={table} className="game-table is-domino">
    <div className="table-rivals">{around(players, seat).map((player) => <Seat key={player.seat} player={player} turn={state.turn === player.seat && !state.over} count={state.sizes[player.seat]} score={state.scores[player.seat]} goal={state.goal} note={last?.seat === player.seat ? last.type === 'pass' ? 'Pasa' : last.type === 'draw' ? 'Robó' : undefined : undefined} />)}</div>
    <div ref={felt} className="domino-felt" role="img" aria-label={state.line.length ? t`Mesa con ${state.line.length} fichas. Las puntas son ${state.line[0][0]} y ${state.line[state.line.length - 1][1]}.` : 'Mesa vacía'}>
      {spots.map(({ x, y, angle, tile, key }) => <span key={`${state.round}${key}`} className={`domino-spot${last?.type === 'tile' && [0, 1].every((index) => last.tile.includes(tile[index])) && (last.tile[0] + last.tile[1] === tile[0] + tile[1]) ? ' is-last' : ''}`} style={{ ...at({ x, y }), width: unit * 2 * .97, '--angle': `${angle}deg` } as CSSProperties}><DominoTile tile={tile} /></span>)}
      {!spots.length && <p className="felt-note">{active ? 'Tú abres. Pon la ficha que quieras.' : 'Esperando la primera ficha'}</p>}
      {options.length > 1 && first && end && ([['left', first], ['right', end]] as const).map(([side, spot]) => <button key={side} type="button" className="domino-end" style={at(spot)} aria-label={side === 'left' ? t`Ponerla junto al ${state.line[0][0]}` : t`Ponerla junto al ${state.line[state.line.length - 1][1]}`} onClick={() => onMove({ type: 'tile', tile: picked!, side })} />)}
    </div>
    <div className="table-mine" data-seat={seat}>
      <div className="table-bar"><button type="button" className={`domino-pile${idle === 'draw' ? ' is-ready' : ''}`} disabled={idle !== 'draw'} onClick={() => onMove({ type: 'draw' })}><DominoTile tile={[0, 0]} back /><span>{state.stock ? idle === 'draw' ? 'Roba una' : t`Quedan ${state.stock}` : 'Sin fichas'}</span></button>
        <p aria-live="polite">{options.length > 1 ? 'Toca la punta donde va' : active ? idle === 'draw' ? 'No tienes: roba del montón' : idle === 'pass' ? 'No puedes poner' : 'Tu turno' : ' '}</p>
        {idle === 'pass' && <button type="button" className="table-button" onClick={() => onMove({ type: 'pass' })}>Pasar</button>}</div>
      <div className="domino-hand">{hand.map((tile) => { const can = ways(tile).length > 0; return <button type="button" key={`${tile[0]}${tile[1]}`} className={`${can ? 'is-ready' : ''}${picked && picked[0] === tile[0] && picked[1] === tile[1] ? ' is-picked' : ''}`} disabled={!can} aria-label={t`Ficha ${tile[0]} y ${tile[1]}`} onClick={() => touch(tile)}><DominoTile tile={tile} /></button>; })}</div>
    </div>
  </div>;
}

// ---------- VitaCards ----------

const tilt = (id: number) => (id * 37 % 23) - 11;
export function CardsTable({ state, seat, active, players, onMove }: TableProps<CardsState, CardsMove>) {
  const [asking, setAsking] = useState<VitaCard | null>(null);
  const [armed, setArmed] = useState(false);
  const table = useRef<HTMLDivElement>(null);
  const hand = useMemo(() => [...(state.hands[seat] ?? [])].sort((a, b) => (a.color ? CARD_COLORS.indexOf(a.color) : 9) - (b.color ? CARD_COLORS.indexOf(b.color) : 9) || cardPoints(a) - cardPoints(b) || a.id - b.id), [state.hands, seat]);
  const { last, count } = state;
  const shown = useRef(count);
  /** Dónde se soltó la carta que arrastraste: de ahí sigue su camino. */
  const dropped = useRef<DOMRect | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(340);
  useLayoutEffect(() => { const box = row.current; if (!box) return undefined; const watch = new ResizeObserver(() => setRoom(box.clientWidth)); watch.observe(box); return () => watch.disconnect(); }, []);
  // Al empezar la mano, tus cartas salen del mazo una por una.
  useLayoutEffect(() => { if (reducedMotion()) return; const deck = table.current?.querySelector('.cards-deck'); row.current?.querySelectorAll<HTMLElement>('.hand-card').forEach((node, index) => dealFrom(deck, node, index * 70)); }, [state.round]);
  useEffect(() => { setAsking(null); setArmed(false); }, [state.turn, state.round]);
  useLayoutEffect(() => {
    if (shown.current === count) return;
    shown.current = count;
    if (!last) return;
    if (last.type === 'card' && last.card) fly(table.current, last.seat === seat ? dropped.current ?? '.cards-hand' : `[data-seat='${last.seat}'] .seat-fan`, '.cards-pile', copyOf(table.current, '.cards-pile > span:last-of-type svg'), { arc: dropped.current ? 0 : 20, time: dropped.current ? 200 : 380, spin: last.seat === seat ? 0 : -40 });
    dropped.current = null;
    const [who, much] = last.type === 'draw' ? [last.seat, last.took ?? 0] : [last.hit, last.took ?? 0];
    if (who !== undefined) for (let index = 0; index < much; index += 1) fly(table.current, '.cards-deck', who === seat ? '.cards-hand' : `[data-seat='${who}'] .seat-fan`, copyOf(table.current, '.cards-deck svg'), { delay: 120 + index * 110, arc: 16, fade: who === seat });
  }, [count, last, seat]);
  const usable = (card: VitaCard) => active && playable(card, state);
  const due = state.due ?? 0;
  const put = (card: VitaCard, color?: CardColor) => { onMove({ type: 'card', id: card.id, ...(color ? { color } : {}), ...(armed && hand.length === 2 ? { vita: true } : {}) }); setAsking(null); setArmed(false); };
  const nameOf = (who: number) => who === seat ? 'Tú' : players.find((player) => player.seat === who)?.name ?? '';
  const mine = last?.seat === seat;
  const hitMe = last?.hit === seat;
  const note = !last ? ' ' : last.type === 'catch' ? mine ? t`Cachaste a ${nameOf(last.hit!)}: roba 2` : hitMe ? t`${nameOf(last.seat)} te cachó: robas 2` : t`${nameOf(last.seat)} cachó a ${nameOf(last.hit!)}: roba 2` : last.type === 'vita' || last.vita ? t`${nameOf(last.seat)}: ¡VITA!`
    : due ? state.turn === seat ? t`Van ${due} cartas acumuladas` : t`Van ${due}. ${nameOf(state.turn)} puede responder`
    : last.took && last.hit !== undefined ? hitMe ? t`Robas ${last.took} y pierdes el turno` : t`${nameOf(last.hit)} roba ${last.took} y pierde el turno` : last.hit !== undefined ? hitMe ? 'Pierdes el turno' : t`${nameOf(last.hit)} pierde el turno`
    : last.type === 'draw' ? (last.took ?? 0) > 1 ? mine ? t`Robaste ${last.took!}` : t`${nameOf(last.seat)} robó ${last.took!}` : mine ? 'Robaste una' : t`${nameOf(last.seat)} robó` : last.type === 'keep' ? mine ? 'Pasaste' : t`${nameOf(last.seat)} pasó` : ' ';
  const spread = (width: number) => Math.min(width * .62, (room - width - 14) / Math.max(1, hand.length - 1));
  const others = around(players, seat);
  const places = CARD_PLACES[others.length] ?? [];
  return <div ref={table} data-table className={`game-table is-cards is-${state.color}`}>
    <div className={`felt is-${others.length}`}>{others.map((player, index) => <Seat key={player.seat} place={places[index]} player={player} turn={state.turn === player.seat && !state.over} count={state.sizes[player.seat]} score={state.scores[player.seat]} goal={state.goal} note={state.safe[player.seat] && state.sizes[player.seat] === 1 ? '¡VITA!' : undefined}><i className="seat-fan" aria-hidden="true">{Array.from({ length: Math.min(7, state.sizes[player.seat]) }, (_, index) => <s key={index} style={{ '--at': index - (Math.min(7, state.sizes[player.seat]) - 1) / 2 } as CSSProperties} />)}</i></Seat>)}
    <div className="cards-middle"><span className={`cards-way${state.way === 1 ? '' : ' is-back'}`} aria-label={state.way === 1 ? 'Se juega hacia la derecha' : 'Se juega hacia la izquierda'}><IonIcon icon={refreshOutline} aria-hidden="true" /></span>
      <button type="button" className={`cards-deck${active && state.drew === null ? ' is-ready' : ''}`} disabled={!active || state.drew !== null} aria-label={due ? t`Llevarte las ${due} cartas acumuladas` : t`Robar una carta. Quedan ${state.stock}`} onClick={() => onMove({ type: 'draw' })}><CardFace back /><CardFace back />{due > 0 && <b className="cards-due" key={due} aria-hidden="true">+{due}</b>}</button>
      <span className="cards-pile" role="img" aria-label={t`Arriba hay ${cardName(state.pile[state.pile.length - 1])}. Color: ${CARD_NAMES[state.color]}`}>{state.pile.slice(-4).map((card, index, all) => <span key={card.id} style={{ '--tilt': `${tilt(card.id)}deg` } as CSSProperties} className={index === all.length - 1 ? 'is-top' : ''}><CardFace card={card} color={state.color} /></span>)}</span>
      <span className="cards-color" key={state.color}><ColorSign color={state.color} />{CARD_NAMES[state.color]}</span></div>
    <p className="table-note" key={count} aria-live="polite">{note}</p></div>
    <div className="table-mine" data-seat={seat}>
      <div className="table-bar">
        {state.risk !== null && state.risk !== seat && state.hands[seat] ? <button type="button" className="table-button is-hot" onClick={() => onMove({ type: 'catch' })}>{t`¡Te caché, ${nameOf(state.risk)}!`}</button> : state.risk === seat ? <button type="button" className="table-button is-hot" onClick={() => onMove({ type: 'vita' })}>¡VITA!</button>
          : active && hand.length === 2 && hand.some(usable) ? <button type="button" className={`table-button${armed ? ' is-on' : ' is-hot'}`} aria-pressed={armed} onClick={() => setArmed(!armed)}>¡VITA!</button> : null}
        <p aria-live="polite">{active ? due ? t`Responde con un +2 o un +4, o llévate ${due}` : state.drew !== null ? 'Puedes poner la que robaste' : hand.some(usable) ? 'Tu turno' : 'No tienes: roba una' : ' '}</p>
        {active && due > 0 && <button type="button" className="table-button" onClick={() => onMove({ type: 'draw' })}>{t`Robar ${due}`}</button>}
        {active && state.drew !== null && <button type="button" className="table-button" onClick={() => onMove({ type: 'keep' })}>Quedármela</button>}</div>
      <div ref={row} className="cards-hand" style={{ '--spread-m': `${spread(74)}px`, '--spread-l': `${spread(96)}px`, '--spread-s': `${spread(66)}px` } as CSSProperties}>{hand.map((card, index) => { const middle = (hand.length - 1) / 2; return <button type="button" key={card.id} disabled={!usable(card)} className={`${usable(card) ? 'is-ready' : ''}${asking?.id === card.id ? ' is-picked' : ''}`} style={{ '--at': index - middle, '--lift': Math.abs(index - middle) / Math.max(1, middle) } as CSSProperties} aria-label={cardName(card)} {...dragTo('.cards-middle', (box) => { if (card.color) { dropped.current = box; put(card); } else setAsking(card); })} onClick={() => card.color ? put(card) : setAsking(asking?.id === card.id ? null : card)}><span className="hand-card"><CardFace card={card} /></span></button>; })}</div>
    </div>
    {asking && <div className="color-ask" role="dialog" aria-label="Elige el color"><p>Elige el color</p><div>{CARD_COLORS.map((color) => <button key={color} type="button" className={`is-${color}`} onClick={() => put(asking, color)}><ColorSign color={color} />{CARD_NAMES[color]}</button>)}</div></div>}
  </div>;
}

/** Cierre de una mano cuando se juega a puntos. */
export function RoundEnd({ closed, scores, goal, players, seat }: { closed: { winner: number; points: number }; scores: number[]; goal: number; players: Player[]; seat: number }) {
  return <div className="round-end" role="status"><strong>{closed.winner === seat ? 'Ganaste esta mano' : t`Esta mano la ganó ${players.find((player) => player.seat === closed.winner)?.name ?? ''}`}</strong><span>{t`+${closed.points} puntos`}</span><ul>{[...players].sort((a, b) => scores[b.seat] - scores[a.seat]).map((player) => <li key={player.seat}><Face player={player} size={28} /><span translate="no">{player.name}</span><i><b style={{ transform: `scaleX(${Math.min(1, scores[player.seat] / goal)})` }} /></i><em>{scores[player.seat]}</em></li>)}</ul><small>{t`Gana quien llegue a ${goal}`}</small></div>;
}
