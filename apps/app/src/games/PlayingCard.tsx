import { useId, type ReactNode } from 'react';
import { HIDDEN, RANK_SIGNS, rankOfCard, suitOfCard, t, type Suit } from '@vitamate/domain';
import { ARM_LEFT, ARM_LEFT_SHAPE, ARM_RIGHT, ARM_WIDTH, GREEN, ISOTYPE_VIEWBOX } from '../brand/paths';

/** La baraja de VITAMATE: por delante, la clásica de casino; por detrás, negra con la V de la marca. Todo dibujado aquí. */
const SIGNS: Record<Suit, string> = {
  hearts: 'M12 21S2 15 2 8.5C2 5 4.5 3 7.200 3 9.500 3 11 4.300 12 6c1-1.700 2.500-3 4.800-3C19.500 3 22 5 22 8.500 22 15 12 21 12 21z',
  diamonds: 'M12 1.500c2 4 4.500 7.500 7.500 10.500-3 3-5.500 6.500-7.500 10.500C10 18.500 7.500 15 4.500 12 7.500 9 10 5.500 12 1.500z',
  spades: 'M12 1.500c3 5 9.500 7.700 9.500 12.800 0 3-2.200 4.900-4.700 4.900-1.700 0-3-.700-3.700-1.900.2 2.200.9 3.600 2.300 5.200H8.600c1.400-1.600 2.100-3 2.300-5.200-.7 1.200-2 1.900-3.700 1.900-2.500 0-4.700-1.900-4.700-4.900 0-5.100 6.500-7.800 9.500-12.800z',
  clubs: 'M12 1.500a5 5 0 0 1 4.400 7.300 5 5 0 1 1-3.200 8.300c.2 2.200.9 3.900 2.200 5.400H8.600c1.300-1.500 2-3.200 2.200-5.400a5 5 0 1 1-3.200-8.300A5 5 0 0 1 12 1.500z',
};
export const SUIT_NAMES: Record<Suit, string> = { spades: 'picas', hearts: 'corazones', clubs: 'tréboles', diamonds: 'diamantes' };
const RANK_NAMES: Record<string, string> = { J: 'jota', Q: 'reina', K: 'rey', A: 'as' };
export const playingCardName = (card: number): string => { if (card === HIDDEN) return 'carta tapada'; const sign = RANK_SIGNS[rankOfCard(card)]; return t`${RANK_NAMES[sign] ?? sign} de ${SUIT_NAMES[suitOfCard(card)]}`; };

const Sign = ({ suit, x, y, size, turned }: { suit: Suit; x: number; y: number; size: number; turned?: boolean }) => <path d={SIGNS[suit]} transform={`translate(${x} ${y})${turned ? ' rotate(180)' : ''} scale(${size / 24}) translate(-12 -12)`} />;
/** Dónde va cada figura del 2 al 10, como en cualquier baraja de casino. */
const [L, M, R] = [31, 50, 69];
const PIPS: Record<string, Array<[number, number]>> = {
  2: [[M, 28], [M, 112]], 3: [[M, 28], [M, 70], [M, 112]], 4: [[L, 28], [R, 28], [L, 112], [R, 112]], 5: [[L, 28], [R, 28], [M, 70], [L, 112], [R, 112]],
  6: [[L, 28], [R, 28], [L, 70], [R, 70], [L, 112], [R, 112]], 7: [[L, 28], [R, 28], [M, 49], [L, 70], [R, 70], [L, 112], [R, 112]],
  8: [[L, 28], [R, 28], [M, 49], [L, 70], [R, 70], [M, 91], [L, 112], [R, 112]],
  9: [[L, 28], [R, 28], [L, 56], [R, 56], [M, 70], [L, 84], [R, 84], [L, 112], [R, 112]],
  10: [[L, 28], [R, 28], [M, 42], [L, 56], [R, 56], [L, 84], [R, 84], [M, 98], [L, 112], [R, 112]],
};

/** Media figura; la otra mitad es la misma, girada. */
function Court({ sign, suit }: { sign: string; suit: Suit }) {
  const red = suit === 'hearts' || suit === 'diamonds';
  const half: ReactNode = <g className={`court is-${red ? 'red' : 'black'}`}>
    <path className="court-main" d="M22 70V62c2-8 9-12 17-14l11 5 11-5c8 2 15 6 17 14v8z" />
    <path className="court-gold" d="M41 48l9 22 9-22-9 5z" /><path className="court-alt" d="M22 70v-6l12-9 6 15zM78 70v-6l-12-9-6 15z" />
    <path className="court-line" d="M28 66l8-10M72 66l-8-10M50 56v14M45 60h10M46.500 65h7" />
    {sign === 'Q' && <path className="court-hair" d="M36 28c-4 8-3 17 1 23l6-3V29zM64 28c4 8 3 17-1 23l-6-3V29z" />}
    {sign === 'J' && <path className="court-hair" d="M38 27c-3 6-3 13 0 17h5V28zM62 27c3 6 3 13 0 17h-5V28z" />}
    {sign === 'K' && <path className="court-hair" d="M38 28c-3 6-3 12-1 17h26c2-5 2-11-1-17z" />}
    <path className="court-face" d="M41 27h18v11c0 7-4 11-9 11s-9-4-9-11z" />
    {sign === 'K' && <path className="court-hair" d="M40.500 38c3 3 6 1 9.500 1s6.500 2 9.500-1c0 9-4 15-9.500 15s-9.500-6-9.500-15z" />}
    <path className="court-line" d="M44.500 33.500h3M52.500 33.500h3M50 34v4.500l-1.500.500M47.500 43c1.500 1 3.500 1 5 0" />
    {sign === 'K' && <><path className="court-gold" d="M36 28V15l7 6 7-9 7 9 7-6v13z" /><path className="court-main" d="M36 24.500h28V28H36z" /><circle className="court-alt" cx="50" cy="11" r="2.400" /></>}
    {sign === 'Q' && <><path className="court-gold" d="M37 27l-2-9 6 4 3-7 6 5 6-5 3 7 6-4-2 9z" /><path className="court-alt" d="M37 24.500h26V27H37z" /><circle className="court-main" cx="50" cy="17" r="2" /></>}
    {sign === 'J' && <><path className="court-main" d="M36 27c0-8 5-11 14-11s14 3 14 11z" /><path className="court-gold" d="M35 24.500h30V28H35z" /><path className="court-alt" d="M60 17c4-5 9-6 13-4-2 4-6 7-11 7z" /></>}
    {sign === 'K' && <path className="court-steel" d="M76 16h4v36h-4zM72.500 50h11v3.500h-11zM76.500 53.500h3V60h-3z" />}
    {sign === 'Q' && <g className="court-bloom"><path className="court-line" d="M76 62c1-8 0-13-1-18" /><circle className="court-gold" cx="75" cy="38" r="3" /><circle className="court-main" cx="75" cy="32.500" r="3" /><circle className="court-main" cx="80" cy="37" r="3" /><circle className="court-main" cx="78" cy="43" r="3" /><circle className="court-main" cx="72" cy="43" r="3" /><circle className="court-main" cx="70" cy="37" r="3" /></g>}
    {sign === 'J' && <><path className="court-line" d="M77 64V22" /><path className="court-steel" d="M77 14l4 9h-8zM77 24c5 0 7 3 7 7-3-2-5-2-7-2z" /></>}
    <g className="card-suit"><Sign suit={suit} x={28} y={24} size={15} /></g>
  </g>;
  return <><rect className="court-frame" x="19" y="10" width="62" height="120" rx="3" />{half}<g transform="rotate(180 50 70)">{half}</g><path className="court-seam" d="M19 70h62" /></>;
}

export function PlayingCard({ card, className = '' }: { card: number; className?: string }) {
  const id = `carta${useId().replace(/\W/g, '')}`;
  if (card === HIDDEN) {
    const [x, y, width, height] = ISOTYPE_VIEWBOX.split(' ').map(Number);
    const scale = 40 / width;
    const strokes = { fill: 'none', strokeLinecap: 'round', strokeWidth: ARM_WIDTH } as const;
    return <svg viewBox="0 0 100 140" className={`playing-card is-back ${className}`} aria-hidden="true">
      <defs><pattern id={id} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 5h10M5 0v10" className="back-weave" /></pattern><clipPath id={`${id}v`} clipPathUnits="userSpaceOnUse"><path d={ARM_LEFT_SHAPE} /></clipPath></defs>
      <rect className="back-body" width="100" height="140" rx="9" /><rect className="back-edge" x="5" y="5" width="90" height="130" rx="6" /><rect x="9" y="9" width="82" height="122" rx="4" fill={`url(#${id})`} /><rect className="back-line" x="9" y="9" width="82" height="122" rx="4" />
      <ellipse className="back-body" cx="50" cy="70" rx="33" ry="33" /><circle className="back-line" cx="50" cy="70" r="30" />
      <g transform={`translate(${50 - (x + width / 2) * scale} ${70 - (y + height / 2) * scale}) scale(${scale})`}><path {...strokes} d={ARM_LEFT} stroke={GREEN.left} /><path {...strokes} d={ARM_RIGHT} stroke={GREEN.right} /><path {...strokes} d={ARM_RIGHT} stroke={GREEN.join} clipPath={`url(#${id}v)`} /></g></svg>;
  }
  const suit = suitOfCard(card);
  const sign = RANK_SIGNS[rankOfCard(card)];
  const court = 'JQK'.includes(sign);
  const corner = <><text x={sign === '10' ? 9.500 : 10} y="18" className={sign === '10' ? 'is-ten' : ''}>{sign}</text><Sign suit={suit} x={10} y={27} size={12} /></>;
  return <svg viewBox="0 0 100 140" className={`playing-card is-${suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black'} ${className}`} aria-hidden="true">
    <rect className="card-paper" x=".5" y=".5" width="99" height="139" rx="9" />
    {court ? <Court sign={sign} suit={suit} /> : sign === 'A' ? <g className="card-suit"><Sign suit={suit} x={50} y={70} size={suit === 'spades' ? 58 : 40} />{suit === 'spades' && <g className="ace-mark" transform="translate(41 58) scale(.75)"><path d="M3 4l9 16 9-16" /></g>}</g> : <g className="card-suit">{PIPS[sign].map(([x, y]) => <Sign key={`${x}${y}`} suit={suit} x={x} y={y} size={19} turned={y > 70} />)}</g>}
    <g className="card-suit card-index">{corner}<g transform="rotate(180 50 70)">{corner}</g></g></svg>;
}
/** Ficha de casino con la V de la casa. */
export function Chip({ tone = 0 }: { tone?: number }) {
  return <svg viewBox="0 0 48 48" className={`casino-chip is-${tone}`} aria-hidden="true"><circle className="chip-shade" cx="24" cy="26" r="21" /><circle className="chip-body" cx="24" cy="24" r="21" /><circle className="chip-notch" cx="24" cy="24" r="18.500" pathLength="24" /><circle className="chip-face" cx="24" cy="24" r="14" /><path className="chip-mark" d="M17 17.500l7 13 7-13" /></svg>;
}
