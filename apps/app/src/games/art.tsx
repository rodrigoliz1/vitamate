import type { ReactNode } from 'react';
import { Chip, PlayingCard } from './PlayingCard';
import type { CardColor, GameId, Tile, VitaCard } from '@vitamate/domain';

/** Todo lo que se ve en los tableros está dibujado aquí, sin imágenes de nadie más. */

const BASE = 'M24 90h52c2.500 0 4-1.500 4-4 0-6-5-10-11-11H31c-6 1-11 5-11 11 0 2.500 1.500 4 4 4z';
const SHAPES: Record<string, ReactNode> = {
  p: <><path d="M41 50h18c1 12 5 19 13 25H28c8-6 12-13 13-25z" /><path d="M35 45h30c3 0 3 7 0 7H35c-3 0-3-7 0-7z" /><circle cx="50" cy="32" r="14" /></>,
  r: <><path d="M35 44h30l5 31H30z" /><path d="M27 18h11v8h7v-8h10v8h7v-8h11v20l-8 8H35l-8-8z" /></>,
  b: <><path d="M41 54h18c1 10 5 16 12 21H29c7-5 11-11 12-21z" /><path d="M35 49h30c3 0 3 7 0 7H35c-3 0-3-7 0-7z" /><path d="M50 17c13 8 18 18 15 26-2 5-7 7-15 7s-13-2-15-7c-3-8 2-18 15-26z" /><circle cx="50" cy="13" r="5" /><path className="piece-line" d="M57 26L47 38" /></>,
  n: <><path d="M29 75c-1-15 6-22 17-31-6 2-10 3-13 6-4 4-9 5-13 1-3-4-1-8 2-12 5-7 8-13 14-18l1-11 10 7c21 1 33 17 32 40-1 8-3 13-5 18z" /><circle className="piece-eye" cx="39" cy="31" r="2.600" /><path className="piece-line" d="M56 24c10 6 14 18 12 33M24 45l5-3" /></>,
  q: <><path d="M37 56h26c1 8 3 14 8 19H29c5-5 7-11 8-19z" /><path d="M22 27l12 13 4-20 12 16 12-16 4 20 12-13-9 26c-1 3-37 3-38 0z" /><circle cx="21" cy="24" r="4.500" /><circle cx="37" cy="17" r="4.500" /><circle cx="63" cy="17" r="4.500" /><circle cx="79" cy="24" r="4.500" /><path className="piece-line" d="M33 50c10-3 24-3 34 0" /></>,
  k: <><path d="M37 57h26c1 8 3 13 8 18H29c5-5 7-10 8-18z" /><path d="M46.500 6h7v6.500H60v7h-6.500V28h-7v-8.500H40v-7h6.500z" /><path d="M50 30c9-8 28-4 27 9-1 9-9 13-12 19H35c-3-6-11-10-12-19-1-13 18-17 27-9z" /><path className="piece-line" d="M50 32v18M34 53c10-3 22-3 32 0" /></>,
};
export function ChessPiece({ piece }: { piece: string }) {
  const white = piece === piece.toUpperCase();
  return <svg viewBox="0 0 100 100" className={`chess-piece is-${white ? 'white' : 'black'}`} aria-hidden="true"><g>{SHAPES[piece.toLowerCase()]}<path d={BASE} /></g></svg>;
}

export function Disc({ first, king }: { first: boolean; king: boolean }) {
  return <svg viewBox="0 0 100 100" className={`disc is-${first ? 'first' : 'second'}`} aria-hidden="true">
    <ellipse className="disc-shade" cx="50" cy="58" rx="41" ry="38" /><circle className="disc-side" cx="50" cy="53" r="40" /><circle className="disc-top" cx="50" cy="47" r="40" /><circle className="disc-ring" cx="50" cy="47" r="31" /><circle className="disc-ring" cx="50" cy="47" r="23" />
    {king && <path className="disc-crown" d="M29 36l10 10 11-17 11 17 10-10-5 25H34z" />}</svg>;
}

const SPOTS: Record<number, Array<[number, number]>> = { 0: [], 1: [[25, 25]], 2: [[13, 13], [37, 37]], 3: [[12, 12], [25, 25], [38, 38]], 4: [[13, 13], [37, 13], [13, 37], [37, 37]], 5: [[13, 13], [37, 13], [25, 25], [13, 37], [37, 37]], 6: [[13, 11], [37, 11], [13, 25], [37, 25], [13, 39], [37, 39]] };
/** Ficha de dominó acostada; el tamaño y el giro los pone quien la usa. */
export function DominoTile({ tile: [a, b], back }: { tile: Tile; back?: boolean }) {
  if (back) return <svg viewBox="0 0 102 52" className="domino-tile is-back" aria-hidden="true"><rect className="tile-side" x="1" y="4" width="100" height="47" rx="9" /><rect className="tile-face" x="1" y="1" width="100" height="47" rx="9" /><path d="M51 14l4 7 8 1-6 6 2 8-8-4-8 4 2-8-6-6 8-1z" /></svg>;
  return <svg viewBox="0 0 102 52" className="domino-tile" aria-hidden="true"><rect className="tile-side" x="1" y="4" width="100" height="47" rx="9" /><rect className="tile-face" x="1" y="1" width="100" height="47" rx="9" /><path className="tile-split" d="M51 8v33" />
    <g transform="translate(1 -.500)">{SPOTS[a].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.600" />)}</g><g transform="translate(51 -.500)">{SPOTS[b].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.600" />)}</g><circle className="tile-pin" cx="51" cy="24.500" r="3" /></svg>;
}

/** Cada color lleva también su figura: se distinguen aunque alguien no vea bien los colores. */
const SIGNS: Record<CardColor, string> = {
  lime: 'M12 2C5 6 3 12 5 18c2 3 5 4 7 4s5-1 7-4c2-6 0-12-7-16zM12 8v14', coral: 'M12 21S2 15 2 8.500C2 5 4.500 3 7.200 3 9.500 3 11 4.300 12 6c1-1.700 2.500-3 4.800-3C19.500 3 22 5 22 8.500 22 15 12 21 12 21z',
  sky: 'M12 2s8 9 8 14a8 8 0 0 1-16 0c0-5 8-14 8-14z', sun: 'M12 6.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM12 1v3M12 20v3M1 12h3M20 12h3M4 4l2.200 2.200M17.800 17.800L20 20M20 4l-2.200 2.200M6.200 17.800L4 20',
};
export const ColorSign = ({ color }: { color: CardColor }) => <svg viewBox="0 0 24 24" className="card-sign" aria-hidden="true"><path d={SIGNS[color]} /></svg>;
export const CARD_NAMES: Record<CardColor, string> = { lime: 'verde', coral: 'rojo', sky: 'azul', sun: 'amarillo' };
const face = ({ kind, value }: VitaCard): ReactNode => kind === 'number' ? <text x="50" y="94" className="card-number">{value}</text>
  : kind === 'two' || kind === 'four' ? <text x="49" y="88" className="card-number is-plus">{kind === 'two' ? '+2' : '+4'}</text>
  : kind === 'pause' ? <g className="card-glyph is-line"><path d="M29 48l20 22-20 22M52 48l20 22-20 22" /></g>
  : kind === 'turn' ? <g className="card-glyph is-line"><path d="M29 66a21 21 0 0 1 36-15l5 5M71 74a21 21 0 0 1-36 15l-5-5" /><path d="M71 42v15H56M29 98V83h15" /></g>
  : <g className="card-wheel"><path d="M50 67V38a29 29 0 0 1 29 29z" /><path d="M53 70h26a29 29 0 0 1-26 29z" /><path d="M47 73v26a29 29 0 0 1-26-26z" /><path d="M47 67H21a29 29 0 0 1 26-29z" /></g>;
const corner = ({ kind, value }: VitaCard) => kind === 'number' ? value : kind === 'two' ? '+2' : kind === 'four' ? '+4' : '';
export function cardName(card: VitaCard): string {
  const what = card.kind === 'number' ? String(card.value) : ({ two: 'más dos', pause: 'pausa', turn: 'media vuelta', wild: 'comodín', four: 'comodín más cuatro' } as Record<string, string>)[card.kind];
  return card.color ? `${what} ${CARD_NAMES[card.color]}` : what;
}
/** Franjas en diagonal, como en una pista: dos juegos claros arriba y abajo, y una sombra que cruza. */
const STRIPES = 'M58 5L42 27h12L70 5zM74 5L58 27h8L82 5zM86 5L70 27h26V5zM42 135l16-22H46l-16 22zM26 135l16-22h-8l-16 22zM14 135l16-22H4v22z';
/** Carta de VitaCards. En los comodines, el color elegido se ve en la orilla. */
export function CardFace({ card, back, color }: { card?: VitaCard; back?: boolean; color?: CardColor }) {
  if (back || !card || card.id < 0) return <svg viewBox="0 0 100 140" className="vita-card is-back" aria-hidden="true"><rect className="card-frame" width="100" height="140" rx="11" /><rect className="card-body" x="3.500" y="3.500" width="93" height="133" rx="8" /><path className="card-rays" d="M8 60L60 8M8 46L46 8M8 32L32 8M8 74L74 8M92 80L40 132M92 94L54 132M92 108L68 132M92 66L26 132" /><path className="card-leaf" d="M34 58l16 25 16-25" /></svg>;
  const tone = card.color ?? color;
  return <svg viewBox="0 0 100 140" className={`vita-card is-${card.color ?? 'wild'}${!card.color && tone ? ` has-${tone}` : ''}`} aria-hidden="true">
    <rect className="card-frame" width="100" height="140" rx="11" /><rect className="card-body" x="3.500" y="3.500" width="93" height="133" rx="8" /><path className="card-shadow" d="M96.500 40L34 136.500h54.500a8 8 0 0 0 8-8z" /><path className="card-stripes" d={STRIPES} />
    {face(card)}<text x="10" y="29" className="card-corner">{corner(card)}</text><g transform="rotate(180 50 70)"><text x="10" y="29" className="card-corner">{corner(card)}</text></g>
    {card.color && <svg x={corner(card) === '' ? 9 : 76} y="10" width="15" height="15" viewBox="0 0 24 24" className="card-sign"><path d={SIGNS[card.color]} /></svg>}</svg>;
}

export function Marble({ seat }: { seat: number }) {
  return <svg viewBox="0 0 40 40" className={`marble is-${seat}`} aria-hidden="true"><circle className="marble-body" cx="20" cy="20" r="18" /><ellipse className="marble-shine" cx="14" cy="12" rx="6" ry="4" /></svg>;
}

const card = (id: number, color: CardColor | null, kind: VitaCard['kind'], value?: number): VitaCard => ({ id, color, kind, value });
/** Portada de cada juego, armada con sus propias piezas. */
export function GameCover({ game }: { game: GameId }) {
  return <span className={`game-cover is-${game}`} aria-hidden="true">
    {game === 'chess' && <><i className="cover-board" /><ChessPiece piece="q" /><ChessPiece piece="n" /><ChessPiece piece="P" /></>}
    {game === 'checkers' && <><i className="cover-board" /><Disc first king /><Disc first={false} king={false} /><Disc first king={false} /></>}
    {game === 'stars' && <><StarPlate /><Marble seat={0} /><Marble seat={1} /><Marble seat={0} /></>}
    {game === 'line' && <LineCover />}
    {game === 'domino' && <><DominoTile tile={[6, 6]} /><DominoTile tile={[6, 3]} /><DominoTile tile={[3, 1]} /></>}
    {game === 'cards' && <><CardFace card={card(1, 'coral', 'number', 7)} /><CardFace card={card(2, 'sun', 'turn')} /><CardFace card={card(3, 'lime', 'two')} /></>}
    {game === 'blackjack' && <><PlayingCard card={-1} /><PlayingCard card={12} /><PlayingCard card={23} /><Chip tone={3} /></>}
    {game === 'poker' && <><PlayingCard card={24} /><PlayingCard card={50} /><PlayingCard card={12} /><Chip tone={0} /><Chip tone={2} /></>}
    {game === 'city' && <><img src="/media/vitacity/board.webp" alt="" loading="lazy" /><b>VITA<i>CITY</i></b><img className="cover-token" src="/media/vitacity/token-bolt.webp" alt="" loading="lazy" /></>}
    {game === 'sudoku' && <b className="cover-sudoku">{['5', '', '9', '', '1', '', '7', '', '4'].map((digit, index) => <i key={index}>{digit}</i>)}</b>}
    {game === 'crossword' && <b className="cover-cross">{['', 'S', '', 'V', 'I', 'T', 'A', '', '', 'L', '', '', '', 'U', '', ''].map((letter, index) => <i key={index} className={letter ? 'is-on' : ''}>{letter}</i>)}</b>}
  </span>;
}
export const StarPlate = () => <svg viewBox="0 0 200 220" className="star-plate" aria-hidden="true"><path d="M100 4l32 54h62l-31 52 31 52h-62l-32 54-32-54H6l31-52L6 58h62z" /></svg>;
/** Un pedazo de tablero con las cuatro ya conectadas en diagonal. */
const COVER_LINE = ['', '', '', 0, '', 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0] as const;
const LineCover = () => <svg viewBox="0 0 108 108" className="line-cover">{COVER_LINE.map((owner, index) => <g key={index} transform={`translate(${index % 4 * 26 + 15} ${Math.floor(index / 4) * 26 + 15})`}><circle r="10.500" className="line-hole" />{owner !== '' && <circle r="10.500" className={`line-chip is-${owner}`} />}</g>)}</svg>;
