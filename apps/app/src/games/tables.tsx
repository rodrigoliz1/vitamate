import { useLayoutEffect, useMemo, useRef, useState, useEffect, type CSSProperties } from 'react';
import { domino, t, type DominoMove, type DominoState, type Tile } from '@vitamate/domain';
import { copyOf, fly } from './motion';
import { DominoTile } from './art';
import { Face, type Player } from './Face';
import { Seconds, TurnRing, type Clock } from './stage';

export { Face, type Player };
export interface TableProps<S, M> { state: S; seat: number; active: boolean; players: Player[]; /** Lo que le queda a quien le toca, si se juega en vivo. */ clock?: Clock | null; onMove(move: M): void }


/** Un rival sentado a la mesa: quién es, cuánto le queda y si le toca. */
function Seat({ player, turn, count, score, goal, note, clock }: { player: Player; clock?: Clock | null; turn: boolean; count: number; score: number; goal: number; note?: string }) {
  return <div className={`table-seat${turn ? ' is-turn' : ''}`} data-seat={player.seat}><span className="seat-face"><Face player={player} />{turn && clock && <TurnRing key={clock.until} clock={clock} />}<b key={count} aria-label={t`Le quedan ${count}`}>{count}</b></span><strong translate="no">{player.name}</strong>{goal > 0 && <small>{t`${score} pts`}</small>}{note && <em key={note}>{note}</em>}</div>;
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

export function DominoTable({ state, seat, active, players, clock, onMove }: TableProps<DominoState, DominoMove>) {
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
    <div className="table-rivals">{around(players, seat).map((player) => <Seat key={player.seat} player={player} clock={clock} turn={state.turn === player.seat && !state.over} count={state.sizes[player.seat]} score={state.scores[player.seat]} goal={state.goal} note={last?.seat === player.seat ? last.type === 'pass' ? 'Pasa' : last.type === 'draw' ? 'Robó' : undefined : undefined} />)}</div>
    <div ref={felt} className="domino-felt" role="img" aria-label={state.line.length ? t`Mesa con ${state.line.length} fichas. Las puntas son ${state.line[0][0]} y ${state.line[state.line.length - 1][1]}.` : 'Mesa vacía'}>
      {spots.map(({ x, y, angle, tile, key }) => <span key={`${state.round}${key}`} className={`domino-spot${last?.type === 'tile' && [0, 1].every((index) => last.tile.includes(tile[index])) && (last.tile[0] + last.tile[1] === tile[0] + tile[1]) ? ' is-last' : ''}`} style={{ ...at({ x, y }), width: unit * 2 * .97, '--angle': `${angle}deg` } as CSSProperties}><DominoTile tile={tile} /></span>)}
      {!spots.length && <p className="felt-note">{active ? 'Tú abres. Pon la ficha que quieras.' : 'Esperando la primera ficha'}</p>}
      {options.length > 1 && first && end && ([['left', first], ['right', end]] as const).map(([side, spot]) => <button key={side} type="button" className="domino-end" style={at(spot)} aria-label={side === 'left' ? t`Ponerla junto al ${state.line[0][0]}` : t`Ponerla junto al ${state.line[state.line.length - 1][1]}`} onClick={() => onMove({ type: 'tile', tile: picked!, side })} />)}
    </div>
    <div className="table-mine" data-seat={seat}>
      <div className="table-bar"><button type="button" className={`domino-pile${idle === 'draw' ? ' is-ready' : ''}`} disabled={idle !== 'draw'} onClick={() => onMove({ type: 'draw' })}><DominoTile tile={[0, 0]} back /><span>{state.stock ? idle === 'draw' ? 'Roba una' : t`Quedan ${state.stock}` : 'Sin fichas'}</span></button>
        <p aria-live="polite">{options.length > 1 ? 'Toca la punta donde va' : active ? idle === 'draw' ? 'No tienes: roba del montón' : idle === 'pass' ? 'No puedes poner' : 'Tu turno' : ' '}</p>
        {active && clock && <Seconds clock={clock} />}{idle === 'pass' && <button type="button" className="table-button" onClick={() => onMove({ type: 'pass' })}>Pasar</button>}</div>
      <div className="domino-hand">{hand.map((tile) => { const can = ways(tile).length > 0; return <button type="button" key={`${tile[0]}${tile[1]}`} className={`${can ? 'is-ready' : ''}${picked && picked[0] === tile[0] && picked[1] === tile[1] ? ' is-picked' : ''}`} disabled={!can} aria-label={t`Ficha ${tile[0]} y ${tile[1]}`} onClick={() => touch(tile)}><DominoTile tile={tile} /></button>; })}</div>
    </div>
  </div>;
}

/** Cierre de una mano cuando se juega a puntos. */
export function RoundEnd({ closed, scores, goal, players, seat }: { closed: { winner: number; points: number }; scores: number[]; goal: number; players: Player[]; seat: number }) {
  return <div className="round-end" role="status"><strong>{closed.winner === seat ? 'Ganaste esta mano' : t`Esta mano la ganó ${players.find((player) => player.seat === closed.winner)?.name ?? ''}`}</strong><span>{t`+${closed.points} puntos`}</span><ul>{[...players].sort((a, b) => scores[b.seat] - scores[a.seat]).map((player) => <li key={player.seat}><Face player={player} size={28} /><span translate="no">{player.name}</span><i><b style={{ transform: `scaleX(${Math.min(1, scores[player.seat] / goal)})` }} /></i><em>{scores[player.seat]}</em></li>)}</ul><small>{t`Gana quien llegue a ${goal}`}</small></div>;
}
