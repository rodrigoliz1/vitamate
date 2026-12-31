import type { ReactNode } from 'react';
import { translate } from '@vitamate/domain';

/** Stickers propios de VITAMATE: se dibujan en el teléfono y en el mensaje sólo viaja su nombre. */
const LIME = '#afd83a'; const LIGHT = '#cdea6e'; const DEEP = '#5f8212'; const LEAF = '#5fa032'; const INK = '#1d2610'; const BLUSH = '#ff9a76'; const RED = '#ef4f43'; const SKY = '#58b4ea'; const GOLD = '#ffc93c'; const PAPER = '#fffdf5';
type Face = 'smile' | 'laugh' | 'love' | 'wink' | 'sad' | 'angry' | 'wow' | 'sleep' | 'effort' | 'calm' | 'think' | 'tired';

const line = (d: string, width = 5, color = INK) => <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;
const heart = (x: number, y: number, size: number, color = RED) => <path transform={`translate(${x} ${y}) scale(${size / 20})`} d="M0 8C-14-1-9-11-4-10c2 0 3 1 4 3 1-2 2-3 4-3 5-1 10 9-4 18z" fill={color} />;
const spark = (x: number, y: number, size: number, color = GOLD) => <path transform={`translate(${x} ${y}) scale(${size / 10})`} d="M0-10 2.500-2.500 10 0 2.500 2.500 0 10-2.500 2.500-10 0-2.500-2.500z" fill={color} />;
const drop = (x: number, y: number, size: number) => <path transform={`translate(${x} ${y}) scale(${size / 10})`} d="M0-10c5 7 7 10 7 13a7 7 0 0 1-14 0c0-3 2-6 7-13z" fill={SKY} />;

/** Cara centrada en (x, y); sirve para la hoja, el fuego, el aguacate y los demás. */
function face(kind: Face, x = 80, y = 84, gap = 15, color = INK): ReactNode {
  const left = x - gap; const right = x + gap;
  const dot = (at: number, r = 4.6) => <g key={at}><circle cx={at} cy={y - 5} r={r} fill={color} /><circle cx={at + 1.500} cy={y - 6.500} r={r / 3} fill="#fff" /></g>;
  const eyes: Record<Face, ReactNode> = {
    smile: <>{dot(left)}{dot(right)}</>, think: <>{dot(left)}{dot(right)}{line(`M${right - 6} ${y - 17}q6-5 11-1`, 3.5, color)}</>,
    laugh: <>{line(`M${left - 6} ${y - 1}l6-7 6 7`, 4, color)}{line(`M${right - 6} ${y - 1}l6-7 6 7`, 4, color)}</>,
    love: <>{heart(left, y - 5, 15)}{heart(right, y - 5, 15)}</>, wink: <>{dot(left)}{line(`M${right - 6} ${y - 4}q6-6 12 0`, 4, color)}</>,
    sad: <>{dot(left, 5.4)}{dot(right, 5.4)}{line(`M${left - 7} ${y - 15}l9-4M${right + 7} ${y - 15}l-9-4`, 3.5, color)}</>, angry: <>{dot(left)}{dot(right)}{line(`M${left - 7} ${y - 17}l12 5M${right + 7} ${y - 17}l-12 5`, 4.5, color)}</>,
    wow: <>{dot(left, 7)}{dot(right, 7)}</>, sleep: <>{line(`M${left - 6} ${y - 5}q6 6 12 0`, 4, color)}{line(`M${right - 6} ${y - 5}q6 6 12 0`, 4, color)}</>,
    calm: <>{line(`M${left - 6} ${y - 4}q6 5 12 0`, 4, color)}{line(`M${right - 6} ${y - 4}q6 5 12 0`, 4, color)}</>,
    effort: <>{line(`M${left - 5} ${y - 10}l9 5-9 5`, 4, color)}{line(`M${right + 5} ${y - 10}l-9 5 9 5`, 4, color)}</>, tired: <>{line(`M${left - 6} ${y - 5}h12`, 4, color)}{line(`M${right - 6} ${y - 5}h12`, 4, color)}</>,
  };
  const open = (rx: number, ry: number) => <><ellipse cx={x} cy={y + 13} rx={rx} ry={ry} fill="#7c2520" /><ellipse cx={x} cy={y + 13 + ry * .45} rx={rx * .6} ry={ry * .45} fill="#ff8d86" /></>;
  const mouths: Record<Face, ReactNode> = {
    smile: line(`M${x - 9} ${y + 8}q9 9 18 0`, 4, color), wink: line(`M${x - 9} ${y + 8}q9 9 18 0`, 4, color), love: line(`M${x - 9} ${y + 9}q9 9 18 0`, 4, color), laugh: <><path d={`M${x - 14} ${y + 6}h28c0 22-28 22-28 0z`} fill="#7c2520" /><path d={`M${x - 8} ${y + 17}q8-6 16 0-8 8-16 0z`} fill="#ff8d86" /></>,
    sad: line(`M${x - 9} ${y + 14}q9-9 18 0`, 4, color), angry: line(`M${x - 8} ${y + 13}q8-6 16 0`, 4.500, color), wow: open(7, 9), sleep: open(4.500, 4.500), calm: line(`M${x - 6} ${y + 9}q6 5 12 0`, 4, color), think: line(`M${x - 5} ${y + 12}h11`, 4, color),
    effort: <><rect x={x - 11} y={y + 6} width="22" height="10" rx="4" fill="#fff" stroke={color} strokeWidth="3" />{line(`M${x - 4} ${y + 6}v10M${x + 4} ${y + 6}v10`, 2, color)}</>, tired: line(`M${x - 9} ${y + 12}q4-5 9 0t9 0`, 4, color),
  };
  return <>{kind !== 'angry' && <><ellipse cx={left - 9} cy={y + 6} rx="6" ry="4" fill={BLUSH} opacity=".75" /><ellipse cx={right + 9} cy={y + 6} rx="6" ry="4" fill={BLUSH} opacity=".75" /></>}{eyes[kind]}{mouths[kind]}</>;
}

/** La hoja VITA: brazos como trazos, y piernas si va de pie. */
function vita(kind: Face, { arms = 'M40 92q-12 6-12 18M120 92q12 6 12 18', legs = 'M66 122v14M94 122v14', body = LIME, back, front }: { arms?: string; legs?: string; body?: string; back?: ReactNode; front?: ReactNode } = {}): ReactNode {
  return <>{back}{line(legs, 9, DEEP)}{line(arms, 9, DEEP)}{line('M80 48V34', 5, DEEP)}<path d="M80 37c-3-15 9-23 25-21 1 14-9 24-25 21z" fill={LEAF} /><path d="M80 38c-1-10-9-15-20-13 0 9 8 15 20 13z" fill="#7cc043" />
    <rect x="37" y="46" width="86" height="78" rx="35" fill={body} /><path d="M48 70c4-12 14-17 26-18" fill="none" stroke={body === LIME ? LIGHT : '#fff'} strokeOpacity={body === LIME ? 1 : .5} strokeWidth="6" strokeLinecap="round" />{face(kind)}{front}</>;
}
const words = (text: string, color: string, tilt: number, extra: ReactNode): ReactNode => { const shown = translate(text); const size = Math.min(40, 178 / shown.length); return <g transform={`rotate(${tilt} 80 80)`}><rect x="10" y="48" width="140" height="62" rx="24" fill={color} /><path d="M52 104l-6 24 26-20z" fill={color} />{extra}<text x="80" y="80" fill="#fff" stroke="none" fontSize={size} fontWeight="800" textAnchor="middle" dominantBaseline="central" style={{ fontFamily: 'inherit' }}>{shown}</text></g>; };

export interface StickerArt { id: string; name: string; art(): ReactNode }
export const STICKERS: StickerArt[] = [
  { id: 'hola', name: 'Hola', art: () => vita('smile', { arms: 'M40 92q-12 6-12 18M120 88q14-8 15-28', back: line('M146 46q6 6 5 14M126 44q-5 5-5 12', 4, DEEP) }) },
  { id: 'risa', name: 'Risa', art: () => vita('laugh', { front: <>{drop(44, 90, 8)}{drop(116, 90, 8)}</> }) },
  { id: 'amor', name: 'Enamorado', art: () => vita('love', { front: <>{heart(134, 50, 20)}{heart(24, 60, 14, '#ff7d9c')}</> }) },
  { id: 'fuerza', name: 'Fuerza', art: () => vita('effort', { arms: 'M42 88Q26 74 30 42M118 88q16-14 12-46', back: <>{line('M8 36h144', 6, '#6c7480')}<rect x="6" y="14" width="11" height="44" rx="5" fill="#2c3440" /><rect x="143" y="14" width="11" height="44" rx="5" fill="#2c3440" /><rect x="19" y="21" width="8" height="30" rx="4" fill={RED} /><rect x="133" y="21" width="8" height="30" rx="4" fill={RED} /></>, front: drop(126, 72, 7) }) },
  { id: 'fuego', name: 'En racha', art: () => <><path d="M82 8c8 24 44 34 44 78 0 34-20 58-46 58s-46-22-46-56c0-22 12-34 18-48 6 6 8 12 9 18 12-12 20-28 21-50z" fill="#ff7a1f" /><path d="M82 54c4 14 26 24 26 50 0 20-12 34-28 34s-28-12-28-32c0-14 8-20 11-28 5 4 6 7 7 10 6-8 11-18 12-34z" fill={GOLD} />{face('smile', 80, 106, 13)}</> },
  { id: 'aplauso', name: 'Aplauso', art: () => vita('laugh', { arms: '', front: <>{line('M36 92q2 30 34 24M124 92q-2 30-34 24', 9, DEEP)}<rect x="66" y="98" width="14" height="28" rx="7" fill="#7ba41f" transform="rotate(-14 73 112)" /><rect x="80" y="98" width="14" height="28" rx="7" fill="#96c232" transform="rotate(14 87 112)" />{line('M56 134l-7 8M104 134l7 8M36 74l-10-5M124 74l10-5', 4.500, GOLD)}</> }) },
  { id: 'fiesta', name: 'Celebración', art: () => vita('laugh', { arms: 'M42 88Q26 78 24 54M118 88q16-10 18-34', front: <><path d="M62 48 84 6l20 40q-20 10-42 2z" fill="#8c5bd6" /><circle cx="84" cy="8" r="6" fill={GOLD} />{line('M72 34l22 6', 4, '#fff')}<rect x="14" y="26" width="9" height="9" rx="2" fill={RED} transform="rotate(20 18 30)" /><rect x="134" y="30" width="9" height="9" rx="2" fill={SKY} transform="rotate(-24 138 34)" />{spark(40, 24, 8)}{spark(122, 20, 7, '#ff7d9c')}<circle cx="146" cy="84" r="5" fill={GOLD} /><circle cx="13" cy="80" r="5" fill="#8c5bd6" /></> }) },
  { id: 'bien', name: 'Muy bien', art: () => vita('wink', { arms: 'M40 92q-12 6-12 18M116 100q12 0 16-6', front: <><path d="M122 92V78q0-3 3-5l6-14q9 0 7 11l-1 5h9q6 0 5 6l-3 15q-1 5-6 5h-14q-6 0-6-9z" fill="#8fbb2a" stroke={DEEP} strokeWidth="3" strokeLinejoin="round" /></> }) },
  { id: 'corazon', name: 'Corazón', art: () => <><path d="M80 140C12 98 18 34 52 32c14-1 23 8 28 18 5-10 14-19 28-18 34 2 40 66-28 108z" fill={RED} /><path d="M38 66c1-12 7-18 15-19" fill="none" stroke="#ff938a" strokeWidth="7" strokeLinecap="round" />{face('smile', 80, 82)}</> },
  { id: 'agua', name: 'Toma agua', art: () => <><path d="M80 10c30 40 48 62 48 86a48 48 0 0 1-96 0c0-24 18-46 48-86z" fill={SKY} /><path d="M46 98c0-14 6-24 14-35" fill="none" stroke="#c6eaff" strokeWidth="7" strokeLinecap="round" />{face('smile', 80, 98)}</> },
  { id: 'aguacate', name: 'Aguacate', art: () => <>{line('M62 140v10M98 140v10M36 100q-14 4-16 16M124 100q14 4 16 16', 8, '#3f6b22')}<path d="M80 10c22 0 28 26 36 48 12 34 4 86-36 86s-48-52-36-86c8-22 14-48 36-48z" fill="#4c8128" /><path d="M80 22c16 0 20 22 27 42 10 28 3 68-27 68s-37-40-27-68c7-20 11-42 27-42z" fill="#dcec8f" /><circle cx="80" cy="102" r="20" fill="#9a5c30" /><path d="M68 98c1-6 5-9 9-10" fill="none" stroke="#c98a56" strokeWidth="5" strokeLinecap="round" />{face('smile', 80, 60, 11)}</> },
  { id: 'taco', name: 'Taco', art: () => <><path d="M18 108c0-44 28-70 62-70s62 26 62 70z" fill="#5fa032" /><circle cx="44" cy="60" r="11" fill={RED} /><circle cx="116" cy="60" r="11" fill={RED} /><circle cx="80" cy="44" r="12" fill="#8a4a25" /><circle cx="62" cy="50" r="9" fill={PAPER} /><circle cx="100" cy="50" r="9" fill="#8a4a25" /><path d="M14 116c0-38 28-62 66-62s66 24 66 62q0 8-8 8H22q-8 0-8-8z" fill={GOLD} /><circle cx="40" cy="92" r="3" fill="#e2a21d" /><circle cx="122" cy="96" r="3" fill="#e2a21d" /><circle cx="106" cy="72" r="3" fill="#e2a21d" />{face('laugh', 80, 94)}{line('M60 124v12M100 124v12', 8, '#c98a1a')}</> },
  { id: 'correr', name: 'A correr', art: () => <g transform="rotate(8 80 80)">{vita('effort', { arms: 'M42 88q-16-2-20 12M118 90q16 2 20-14', legs: 'M66 120q-4 14-24 12M94 120q18 4 16 20', back: line('M4 66h20M0 86h14M6 106h16', 5, SKY) })}</g> },
  { id: 'calma', name: 'Calma', art: () => <>{line('M46 132q34 16 68 0', 11, DEEP)}<g transform="translate(0 -4)">{vita('calm', { arms: 'M40 96q-14 12-10 28M120 96q14 12 10 28', legs: 'M52 122q28 24 56 0' })}</g>{line('M18 40q8-8 0-16M142 40q-8-8 0-16', 4, SKY)}</> },
  { id: 'dormir', name: 'A dormir', art: () => vita('sleep', { body: '#9db8f0', front: <>{line('M118 40h14l-14 16h14', 5, '#4a62b8')}{line('M138 16h10l-10 12h10', 4, '#4a62b8')}</> }) },
  { id: 'triste', name: 'Triste', art: () => vita('sad', { front: <>{drop(64, 98, 8)}{drop(97, 100, 8)}</> }) },
  { id: 'enojo', name: 'Enojo', art: () => vita('angry', { body: '#ff8a5c', arms: 'M40 98q-14 0-14 14M120 98q14 0 14 14', front: <>{line('M20 44q8-2 6-10M140 44q-8-2-6-10', 5, RED)}</> }) },
  { id: 'sorpresa', name: 'Sorpresa', art: () => vita('wow', { arms: 'M42 96q-18-4-12-24M118 96q18-4 12-24', front: line('M20 38l-8-10M36 28l-3-13M140 38l8-10M124 28l3-13', 5, GOLD) }) },
  { id: 'pensar', name: 'Lo estoy pensando', art: () => vita('think', { arms: 'M40 92q-12 6-12 18M118 104q-10 18-24 6', front: <><circle cx="128" cy="50" r="5" fill="#c9d3dc" /><circle cx="137" cy="36" r="7" fill="#c9d3dc" /><circle cx="142" cy="16" r="11" fill="#c9d3dc" /></> }) },
  { id: 'cansancio', name: 'Sin aire', art: () => <g transform="translate(0 8)">{vita('tired', { arms: 'M40 100q-16 8-14 24M120 100q16 8 14 24', front: <>{drop(48, 62, 8)}{drop(118, 60, 9)}{drop(138, 76, 6)}</> })}</g> },
  { id: 'trofeo', name: 'Ganaste', art: () => <>{line('M46 40H24q0 34 28 36M114 40h22q0 34-28 36', 8, '#e2a21d')}<path d="M42 26h76v34c0 28-16 44-38 44S42 88 42 60z" fill={GOLD} /><path d="M54 36v24" fill="none" stroke="#ffe59a" strokeWidth="7" strokeLinecap="round" /><rect x="72" y="102" width="16" height="20" fill="#e2a21d" /><rect x="50" y="120" width="60" height="18" rx="7" fill="#7a5320" />{face('smile', 80, 62, 13)}{spark(134, 18, 11)}{spark(22, 100, 8)}</> },
  { id: 'cafe', name: 'Café primero', art: () => <>{line('M58 40q-8-9 0-17t0-15M80 40q-8-9 0-17t0-15M102 40q-8-9 0-17t0-15', 5, '#b9a793')}<path d="M120 70h10q18 0 18 18t-20 18h-8" fill="none" stroke="#e8ddcc" strokeWidth="10" /><path d="M30 54h96v44c0 26-16 42-48 42s-48-16-48-42z" fill={PAPER} /><ellipse cx="78" cy="56" rx="48" ry="9" fill="#6d3f20" />{face('tired', 78, 98)}</> },
  { id: 'vamos', name: '¡Vamos!', art: () => words('¡Vamos!', '#5a8a12', -6, <>{spark(26, 40, 11)}{spark(138, 118, 10)}</>) },
  { id: 'gracias', name: 'Gracias', art: () => words('Gracias', '#d9483f', 5, <>{heart(132, 40, 22, '#ff7d9c')}{heart(20, 122, 14, '#ff7d9c')}</>) },
];
const BY_ID = new Map(STICKERS.map((item) => [item.id, item]));
export const stickerOf = (id: string): StickerArt | undefined => BY_ID.get(id);

export function VitaSticker({ id, title }: { id: string; title?: boolean }) {
  const item = BY_ID.get(id);
  if (!item) return <span className="sticker-missing">Este sticker necesita la versión más reciente de VITAMATE.</span>;
  const art = item.art();
  return <svg className="vita-sticker" viewBox="-8 -8 176 176" role={title ? 'img' : undefined} aria-label={title ? translate(item.name) : undefined} aria-hidden={title ? undefined : true}><g className="sticker-edge" aria-hidden="true">{art}</g><g>{art}</g></svg>;
}
