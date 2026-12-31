import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as Press, type ReactNode } from 'react';
import { CAMPS, HOLES, checkers, chess, inCheck, stars, t, type CheckersMove, type CheckersState, type ChessMove, type ChessState, type StarsMove, type StarsState } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { ChessPiece, Disc } from './art';
import { sound } from './sound';

export interface BoardProps<S, M> { state: S; /** Lugar de quien mira: su lado queda abajo. */ seat: number; /** Puede jugar ahora. */ active: boolean; onMove(move: M): void }

interface Unit { square: number; node: ReactNode; label: string; mine: boolean }
const names = (square: number) => `${'abcdefgh'[square % 8]}${8 - (square >> 3)}`;

/** Tablero de 8×8: se juega tocando origen y destino, o arrastrando. */
function SquareBoard({ units, flip, active, targets, marks, alert, path, ghosts, count, kind, onPick, onDrop, picked }: { units: Unit[]; flip: boolean; active: boolean; targets: number[]; marks: number[]; alert: number; path: number[] | null; ghosts: Unit[]; count: number; kind: 'chess' | 'checkers'; picked: number | null; onPick(square: number | null): void; onDrop(square: number): void }) {
  const board = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ square: number; x: number; y: number; far: boolean } | null>(null);
  const skip = useRef(false);
  const spot = (square: number) => { const [x, y] = [square % 8, square >> 3]; return flip ? { x: 7 - x, y: 7 - y } : { x, y }; };
  // La pieza que se movió recorre su camino desde donde estaba.
  const shown = useRef(count);
  useLayoutEffect(() => {
    if (shown.current === count) return;
    shown.current = count;
    if (skip.current || reducedMotion() || !path) { skip.current = false; return; }
    const piece = board.current?.querySelector<HTMLElement>(`[data-piece='${path[path.length - 1]}']`);
    const end = spot(path[path.length - 1]);
    piece?.animate(path.map((square) => { const at = spot(square); return { transform: `translate(${(at.x - end.x) * 100}%, ${(at.y - end.y) * 100}%)`, zIndex: 5 }; }), { duration: 210 * (path.length - 1) + 40, easing: 'cubic-bezier(.3,.1,.2,1)' });
    // sólo cuando hay una jugada nueva
  }, [count]);
  const squareAt = (event: Press) => { const box = board.current!.getBoundingClientRect(); const x = Math.floor((event.clientX - box.left) / box.width * 8); const y = Math.floor((event.clientY - box.top) / box.height * 8); return x < 0 || x > 7 || y < 0 || y > 7 ? null : flip ? (7 - y) * 8 + 7 - x : y * 8 + x; };
  const down = (event: Press<HTMLDivElement>) => {
    if (!active) return;
    const square = squareAt(event);
    if (square === null) return;
    if (targets.includes(square)) { onDrop(square); return; }
    const unit = units.find((item) => item.square === square);
    if (!unit?.mine) { onPick(null); return; }
    if (picked === square) onPick(null); else { onPick(square); event.currentTarget.setPointerCapture(event.pointerId); setDrag({ square, x: event.clientX, y: event.clientY, far: false }); }
  };
  const move = (event: Press<HTMLDivElement>) => {
    if (!drag) return;
    const piece = board.current?.querySelector<HTMLElement>(`[data-piece='${drag.square}']`);
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (!drag.far && Math.hypot(dx, dy) > 8) setDrag({ ...drag, far: true });
    if (piece && Math.hypot(dx, dy) > 8) piece.style.transform = `translate(${dx}px, ${dy}px) scale(1.18)`;
  };
  const up = (event: Press<HTMLDivElement>) => {
    if (!drag) return;
    const piece = board.current?.querySelector<HTMLElement>(`[data-piece='${drag.square}']`);
    const square = squareAt(event);
    if (drag.far && square !== null && targets.includes(square)) { skip.current = true; if (piece) piece.style.transform = ''; onDrop(square); } else if (piece) { piece.style.transform = ''; if (drag.far && !reducedMotion()) piece.animate([{ transform: `translate(${event.clientX - drag.x}px, ${event.clientY - drag.y}px) scale(1.18)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1)' }); }
    setDrag(null);
  };
  const place = (square: number): CSSProperties => { const { x, y } = spot(square); return { left: `${x * 12.5}%`, top: `${y * 12.5}%` }; };
  const occupied = new Set(units.map(({ square }) => square));
  return <div className={`square-board is-${kind}${active ? ' is-active' : ''}`}><div ref={board} className="square-grid" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { const piece = drag && board.current?.querySelector<HTMLElement>(`[data-piece='${drag.square}']`); if (piece) piece.style.transform = ''; setDrag(null); }}>
    {Array.from({ length: 64 }, (_, index) => { const square = flip ? 63 - index : index; const dark = (square % 8 + (square >> 3)) % 2 === 1; const unit = units.find((item) => item.square === square); return <button key={square} type="button" disabled={!active} tabIndex={active && (unit?.mine || targets.includes(square)) ? 0 : -1}
      aria-label={`${names(square)}${unit ? `, ${unit.label}` : ''}`} className={`${dark ? 'is-dark' : ''}${marks.includes(square) ? ' is-mark' : ''}${picked === square ? ' is-picked' : ''}${alert === square ? ' is-alert' : ''}${targets.includes(square) ? occupied.has(square) ? ' is-prey' : ' is-target' : ''}`}
      onKeyDown={(event) => { if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); if (targets.includes(square)) onDrop(square); else onPick(unit?.mine ? square : null); }}>
      {index % 8 === 0 && <small>{8 - (square >> 3)}</small>}{index >= 56 && <small className="is-file">{'abcdefgh'[square % 8]}</small>}</button>; })}
    {ghosts.map(({ square, node }) => <span key={`g${count}-${square}`} className="board-unit is-gone" style={place(square)}>{node}</span>)}
    {units.map(({ square, node, mine }) => <span key={square} data-piece={square} className={`board-unit${mine && active ? ' is-mine' : ''}${picked === square ? ' is-picked' : ''}${drag?.square === square && drag.far ? ' is-dragging' : ''}`} style={place(square)}>{node}</span>)}
  </div></div>;
}

const PIECES: Record<string, string> = { p: 'peón', r: 'torre', n: 'caballo', b: 'alfil', q: 'dama', k: 'rey' };
/** Lo que había antes, para despedir a las piezas capturadas. */
function useBefore(board: string, count: number): string {
  const now = useRef({ board, count });
  const before = useRef(board);
  if (now.current.count !== count) { before.current = now.current.board; now.current = { board, count }; }
  return before.current;
}

export function ChessBoard({ state, seat, active, onMove }: BoardProps<ChessState, ChessMove>) {
  const [picked, setPicked] = useState<number | null>(null);
  const [promoting, setPromoting] = useState<ChessMove | null>(null);
  const moves = useMemo(() => active ? chess.moves(state) : [], [active, state]);
  const before = useBefore(state.board, state.count);
  const white = seat !== 1;
  useEffect(() => { setPicked(null); setPromoting(null); }, [state.count]);
  const units = [...state.board].flatMap((piece, square) => piece === '.' ? [] : [{ square, node: <ChessPiece piece={piece} />, label: `${PIECES[piece.toLowerCase()]} ${piece === piece.toUpperCase() ? 'blanco' : 'negro'}`, mine: (piece === piece.toUpperCase()) === white }]);
  const { last } = state;
  const taken = last ? [last.to, ...(before[last.from]?.toLowerCase() === 'p' && last.from % 8 !== last.to % 8 && before[last.to] === '.' ? [(last.from >> 3) * 8 + last.to % 8] : [])].filter((square) => before[square] && before[square] !== '.' && before !== state.board) : [];
  const drop = (to: number) => { const move = moves.find((item) => item.from === picked && item.to === to); if (!move) return; if (move.promote) setPromoting(move); else { onMove(move); setPicked(null); } };
  return <div className="board-holder"><SquareBoard kind="chess" units={units} flip={!white} active={active && !promoting} picked={picked} targets={picked === null ? [] : [...new Set(moves.filter(({ from }) => from === picked).map(({ to }) => to))]} marks={last ? [last.from, last.to] : []} alert={inCheck(state) ? state.board.indexOf(state.white ? 'K' : 'k') : -1}
    path={last ? [last.from, last.to] : null} ghosts={taken.map((square) => ({ square, node: <ChessPiece piece={before[square]} />, label: '', mine: false }))} count={state.count} onPick={setPicked} onDrop={drop} />
    {promoting && <div className="promote" role="dialog" aria-label="Elige en qué se convierte tu peón"><p>Tu peón se convierte en</p><div>{(['q', 'r', 'b', 'n'] as const).map((kind) => <button key={kind} type="button" aria-label={PIECES[kind]} onClick={() => { onMove({ ...promoting, promote: kind }); setPromoting(null); setPicked(null); }}><ChessPiece piece={white ? kind.toUpperCase() : kind} /></button>)}</div></div>}</div>;
}

export function CheckersBoard({ state, seat, active, onMove }: BoardProps<CheckersState, CheckersMove>) {
  const [picked, setPicked] = useState<number | null>(null);
  const moves = useMemo(() => active ? checkers.moves(state) : [], [active, state]);
  const before = useBefore(state.board, state.count);
  const first = seat !== 1;
  useEffect(() => { setPicked(null); }, [state.count]);
  const units = [...state.board].flatMap((piece, square) => piece === '.' ? [] : [{ square, node: <Disc first={piece.toLowerCase() === 'a'} king={piece === piece.toUpperCase()} />, label: piece === piece.toUpperCase() ? 'dama' : 'ficha', mine: (piece.toLowerCase() === 'a') === first && moves.some(({ path }) => path[0] === square) }]);
  const ways = picked === null ? [] : moves.filter(({ path }) => path[0] === picked);
  // Vale tocar la casilla final o una de las que se pisan en el camino.
  const drop = (to: number) => { const move = [...ways].sort((a, b) => b.took.length - a.took.length).find(({ path }) => path[path.length - 1] === to) ?? ways.find(({ path }) => path.includes(to, 1)); if (move) { onMove(move); setPicked(null); } };
  const must = active && moves[0]?.took.length > 0;
  return <><SquareBoard kind="checkers" units={units} flip={!first} active={active} picked={picked} targets={[...new Set(ways.flatMap(({ path }) => path.slice(1)))]} marks={must && picked === null ? [...new Set(moves.map(({ path }) => path[0]))] : state.last ? [state.last.path[0], state.last.path[state.last.path.length - 1]] : []} alert={-1}
    path={state.last?.path ?? null} ghosts={(state.last?.took ?? []).filter(() => before !== state.board).map((square) => ({ square, node: <Disc first={before[square]?.toLowerCase() === 'a'} king={before[square] === before[square]?.toUpperCase()} />, label: '', mine: false }))} count={state.count} onPick={setPicked} onDrop={drop} />
    <p className="board-hint" aria-live="polite">{must ? 'Tienes que comer: elige una de las fichas marcadas.' : ' '}</p></>;
}

const STEP = Math.sqrt(3);
export function StarsBoard({ state, seat, active, onMove }: BoardProps<StarsState, StarsMove>) {
  const [picked, setPicked] = useState<number | null>(null);
  const plate = useRef<SVGSVGElement>(null);
  const moves = useMemo(() => active ? stars.moves(state) : [], [active, state]);
  const flip = seat === 1;
  const spot = (hole: number) => { const { x, y } = HOLES[hole]; return { x: (flip ? -x : x) * 10, y: ((flip ? 16 - y : y) - 8) * 10 * STEP }; };
  const targets = new Map(picked === null ? [] : moves.filter(({ path }) => path[0] === picked).map((move) => [move.path[move.path.length - 1], move]));
  useEffect(() => { setPicked(null); }, [state.count]);
  const shown = useRef(state.count);
  useLayoutEffect(() => {
    if (shown.current === state.count) return;
    shown.current = state.count;
    const { last } = state;
    if (!last || reducedMotion()) return;
    const end = spot(last.path[last.path.length - 1]);
    // Cada salto se levanta un poco, como una canica de verdad.
    const frames = last.path.flatMap((hole, index) => { const at = spot(hole); const step = { transform: `translate(${at.x - end.x}px, ${at.y - end.y}px) scale(1)` }; if (!index) return [step]; const from = spot(last.path[index - 1]); return [{ transform: `translate(${(at.x + from.x) / 2 - end.x}px, ${(at.y + from.y) / 2 - end.y - 9}px) scale(1.18)` }, step]; });
    plate.current?.querySelector(`[data-hole='${last.path[last.path.length - 1]}']`)?.animate(frames, { duration: 230 * (last.path.length - 1), easing: 'ease-in-out' });
    // sólo cuando hay una jugada nueva
  }, [state.count]);
  const touch = (hole: number) => {
    if (!active) return;
    const move = targets.get(hole);
    if (move) { onMove(move); setPicked(null); } else { const own = state.spots[hole] === seat && picked !== hole; if (own) sound('tick'); setPicked(own ? hole : null); }
  };
  const corner = (points: Array<[number, number]>) => points.map(([x, y]) => `${x},${y}`).join(' ');
  const H = 10 * STEP;
  return <div className="stars-board"><svg ref={plate} viewBox="-136 -156 272 312" role="group" aria-label="Tablero de estrella">
    <defs><radialGradient id="marble-0" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#e9ffa8" /><stop offset=".45" stopColor="#8fbf1f" /><stop offset="1" stopColor="#3f5c08" /></radialGradient><radialGradient id="marble-1" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#ffe1cf" /><stop offset=".45" stopColor="#e2703a" /><stop offset="1" stopColor="#7c2f10" /></radialGradient></defs>
    <polygon className="star-body" points={corner([[0, -8.9 * H], [47, -4.5 * H], [133, -4.5 * H], [90, 0], [133, 4.5 * H], [47, 4.5 * H], [0, 8.9 * H], [-47, 4.5 * H], [-133, 4.5 * H], [-90, 0], [-133, -4.5 * H], [-47, -4.5 * H]])} />
    <polygon className="star-tip is-0" points={corner([[0, (flip ? -1 : 1) * 8.5 * H], [40, (flip ? -1 : 1) * 4.55 * H], [-40, (flip ? -1 : 1) * 4.55 * H]])} /><polygon className="star-tip is-1" points={corner([[0, (flip ? 1 : -1) * 8.5 * H], [40, (flip ? 1 : -1) * 4.55 * H], [-40, (flip ? 1 : -1) * 4.55 * H]])} />
    {HOLES.map((_, hole) => { const { x, y } = spot(hole); return <circle key={hole} className={`star-hole${targets.has(hole) ? ' is-target' : ''}${state.last && [state.last.path[0], state.last.path[state.last.path.length - 1]].includes(hole) ? ' is-mark' : ''}`} cx={x} cy={y} r="7.4" />; })}
    {state.spots.map((owner, hole) => { if (owner < 0) return null; const { x, y } = spot(hole); return <g key={hole} transform={`translate(${x} ${y})`}><g data-hole={hole} className={`star-marble${picked === hole ? ' is-picked' : ''}`}><ellipse className="marble-shade" cx="1" cy="3" rx="7.6" ry="6.6" /><circle r="7.8" fill={`url(#marble-${owner})`} /><ellipse cx="-2.6" cy="-3.4" rx="2.4" ry="1.5" className="marble-shine" /></g></g>; })}
    {active && HOLES.map((_, hole) => { const own = state.spots[hole] === seat; if (!own && !targets.has(hole)) return null; const { x, y } = spot(hole); return <circle key={hole} className="star-touch" cx={x} cy={y} r="10.5" role="button" tabIndex={0} aria-label={own ? t`Canica, fila ${HOLES[hole].row + 1}` : t`Mover aquí, fila ${HOLES[hole].row + 1}`} onClick={() => touch(hole)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); touch(hole); } }} />; })}
  </svg><p className="board-hint">{t`Llevas ${CAMPS[1 - (flip ? 1 : 0)].filter((hole) => state.spots[hole] === (flip ? 1 : 0)).length} de 10 en la meta`}</p></div>;
}
