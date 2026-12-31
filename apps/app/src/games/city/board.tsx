import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { CITY_RULES, TOKEN_NAMES, rentOf, seatTokens, t, type CityScene, type CityState, type CityToken } from '@vitamate/domain';
import { reducedMotion } from '../../components/Celebration';
import type { Player } from '../Face';
import { At, useRoom, type Point } from '../stage';
import { ICONS } from './icons';

/** Las esquinas de cada casilla sobre la hoja de la mesa, medidas en el tablero oficial. */
const QUADS: Array<[number, number][]> = [[[259,755],[414,755],[401,884],[243,884]],[[414,755],[554,755],[549,884],[401,884]],[[554,755],[693,755],[690,884],[549,884]],[[693,755],[834,755],[834,884],[690,884]],[[834,755],[974,755],[975,884],[834,884]],[[974,755],[1114,755],[1121,884],[975,884]],[[1114,755],[1255,755],[1270,884],[1121,884]],[[1255,755],[1415,755],[1428,884],[1270,884]],[[1237,643],[1397,643],[1415,754],[1246,754]],[[1227,547],[1379,547],[1397,643],[1237,643]],[[1217,452],[1361,452],[1379,547],[1227,547]],[[1205,354],[1342,354],[1361,452],[1217,452]],[[1192,244],[1323,244],[1342,354],[1205,354]],[[1182,146],[1305,146],[1323,244],[1192,244]],[[1170,43],[1291,43],[1301,145],[1180,145]],[[1055,43],[1170,43],[1180,145],[1060,145]],[[945,43],[1055,43],[1060,145],[948,145]],[[835,43],[945,43],[948,145],[835,145]],[[725,43],[835,43],[835,145],[722,145]],[[615,43],[725,43],[722,145],[608,145]],[[501,43],[615,43],[608,145],[492,145]],[[385,43],[501,43],[492,145],[366,145]],[[366,146],[486,146],[477,244],[348,244]],[[348,244],[477,244],[465,354],[326,354]],[[326,354],[465,354],[455,452],[307,452]],[[307,452],[455,452],[447,547],[291,547]],[[291,547],[447,547],[437,643],[275,643]],[[275,643],[437,643],[426,754],[259,754]]];
export interface Box extends Point { w: number; h: number; lean: number }
export const BOXES: Box[] = QUADS.map(([a, b, c, d]) => ({ x: (a[0] + b[0] + c[0] + d[0]) / 4, y: (a[1] + d[1]) / 2, w: (b[0] - a[0] + c[0] - d[0]) / 2 - 8, h: d[1] - a[1] - 10, lean: ((d[0] - a[0]) + (c[0] - b[0])) / 2 / (d[1] - a[1]) }));
export const BANK: Point = { x: 836, y: 318 };
export const DECKS: Record<'opportunity' | 'event', Point> = { opportunity: { x: 736, y: 590 }, event: { x: 936, y: 590 } };
export const DICE: Point = { x: 836, y: 694 };
/** Color con que se marcan las ciudades de cada ficha. */
export const COLORS: Record<CityToken, string> = { bolt: '#b4e01c', bike: '#3fb2ee', sneaker: '#f2684f', paw: '#ff9fcb', rocket: '#ae86f5', headphones: '#f6a02c' };
const ZONES: Record<number, string[]> = { 1: ['', '#ff7f8a', '#2f8fe0', '#f0b400', '#8d5bd6'], 2: ['', '#8a5a34', '#7fd6f7', '#e8439a', '#f5871f', '#dd2a2a', '#f7d21e', '#179a52', '#2145c4'] };
/** El color de un grupo (o de un distrito, en las partidas del primer reglamento). */
export const zoneColor = (rules: number, district: number): string => ZONES[rules]?.[district] ?? '#8a9296';
export const media = (name: string) => `/media/vitacity/${name}.webp`;
export const cash = (amount: number): string => `${Math.round(amount) < 0 ? '-' : ''}$${Math.abs(Math.round(amount)).toLocaleString('es-MX')}`;
const BOTS = [{ id: 'luna', name: 'Luna' }, { id: 'tiago', name: 'Tiago' }, { id: 'mara', name: 'Mara' }, { id: 'dante', name: 'Dante' }];

/** Quién juega, con su ficha, su color y su esquina de la mesa. */
export interface Citizen extends Player { token: CityToken; color: string; corner: number }
export function citizens(players: Player[], seat: number): Citizen[] {
  const tokens = seatTokens(players.map((player) => player.look));
  let bots = 0;
  return players.map((player, index) => {
    const bot = player.bot && !player.person ? BOTS[bots++ % BOTS.length] : null;
    const turn = (player.seat - seat + players.length) % players.length;
    // Yo abajo a la izquierda; los demás, en el orden en que juegan, como corre el reloj.
    return { ...player, ...(bot ? { name: bot.name } : {}), portrait: bot ? media(`bot-${bot.id}`) : null, token: tokens[index], color: COLORS[tokens[index]], corner: players.length === 2 && turn ? 2 : turn };
  });
}
export const SEATS_AT: Point[] = [{ x: 121, y: 722 }, { x: 150, y: 198 }, { x: 1522, y: 198 }, { x: 1538, y: 470 }];

export const Landmark = ({ icon, className = '' }: { icon: string; className?: string }) => <svg viewBox="0 0 64 64" className={`city-icon ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[icon] ?? '' }} />;
/** Nombre corto para la casilla. */
export const shortName = (name: string) => name === 'Ciudad de México' ? 'CDMX' : name;
/** Con dos palabras y poca altura, el dibujo va al lado. */
const SIDE = [8, 24, 27];

type Pair = [x: number, y: number];
const between = ([ax, ay]: Pair, [bx, by]: Pair, part: number): Pair => [ax + (bx - ax) * part, ay + (by - ay) * part];
const points = (list: Pair[]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
/** La franja de color va del lado de adentro, como en el juego clásico: la orilla que ve al centro y su línea de casas. */
const STRIPS = QUADS.map((quad, tile) => {
  const [a, b, c, d] = quad as Pair[];
  const [from, to, farFrom, farTo] = tile < 8 ? [a, b, d, c] : tile < 14 ? [a, d, b, c] : tile < 22 ? [d, c, a, b] : [b, c, a, d];
  const deep = tile < 8 ? .2 : tile < 14 || tile > 21 ? .17 : .22;
  const [near, last] = [between(from, farFrom, deep), between(to, farTo, deep)];
  return { band: [from, to, last, near], line: [between(from, farFrom, deep / 2), between(to, farTo, deep / 2)] as [Pair, Pair], edge: [near, last] as [Pair, Pair] };
});
const House = ({ at: [x, y] }: { at: Pair }) => <path className="paint-house" d={`M${x - 10} ${y + 10}v-11l10 -10l10 10v11z`} />;
const Hotel = ({ at: [x, y] }: { at: Pair }) => <g className="paint-hotel"><path d={`M${x - 25} ${y + 11}v-15l9 -8h32l9 8v15z`} /><path className="is-mark" d={`M${x - 5} ${y - 6}v13M${x + 5} ${y - 6}v13M${x - 5} ${y + .5}h10`} /></g>;
/** Lo pintado de cada ciudad: toda del color de quien la tiene, con la franja de su grupo y lo construido encima. */
const Paint = memo(function Paint({ tile, zone, color, level, loan }: { tile: number; zone: string; color: string | null; level: number; loan: boolean }) {
  const quad = QUADS[tile] as Pair[];
  const { band, line: [from, to], edge } = STRIPS[tile];
  return <g className={`paint${color ? ' is-owned' : ''}`}><polygon className="paint-fill" points={points(quad)} style={{ fill: color ?? '#f4f1e8' }} />{loan && <polygon points={points(quad)} fill="url(#paint-loan)" />}<polygon points={points(band)} fill={zone} /><path className="paint-edge" d={`M${edge[0].join(' ')}L${edge[1].join(' ')}`} />
    {level > 4 ? <Hotel at={between(from, to, .5)} /> : Array.from({ length: level }, (_, index) => <House key={index} at={between(from, to, .5 + (index - (level - 1) / 2) * .22)} />)}<polygon className="paint-line" points={points(quad)} /></g>;
});
function Paints({ scene, rules, people }: { scene: CityScene; rules: number; people: Citizen[] }) {
  return <svg className="city-paint" viewBox="0 0 1672 941" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="paint-loan" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="rgba(255,255,255,.35)" /><rect width="7" height="16" fill="rgba(20,24,26,.3)" /></pattern></defs>
    {CITY_RULES[rules].board.map((info, tile) => info.kind === 'city' && <Paint key={tile} tile={tile} zone={zoneColor(rules, info.district)} color={scene.owner[tile] === null ? null : people[scene.owner[tile]!].color} level={scene.level[tile]} loan={scene.loan[tile]} />)}</svg>;
}

interface TileProps { tile: number; rules: number; owner: Citizen | null; /** Lo que se paga hoy por caer aquí. */ rent: number; level: number; loan: boolean; taken: boolean; here: boolean; glow: boolean; pick: boolean; onOpen(tile: number): void }
const Tile = memo(function Tile({ tile, rules, owner, rent, level, loan, taken, here, glow, pick, onOpen }: TileProps) {
  const { u, sx } = useRoom();
  const box = BOXES[tile];
  const info = CITY_RULES[rules].board[tile];
  const price = info.kind === 'city' ? cash(info.price) : info.kind === 'tax' ? cash(info.amount) : info.kind === 'start' ? `+${cash(CITY_RULES[rules].award)}` : '';
  const says = [info.name, price, owner ? t`de ${owner.name}` : '', owner && !loan ? t`renta ${cash(rent)}` : '', level ? CITY_RULES[rules].build.names[level] : '', loan ? 'hipotecada' : ''].filter(Boolean).join(', ');
  return <button type="button" className={`city-tile is-${info.kind} at-${tile > 21 ? 'west' : tile > 14 ? 'north' : tile > 7 ? 'east' : 'south'}${SIDE.includes(tile) ? ' is-side' : ''}${shortName(info.name).length > 7 && !SIDE.includes(tile) ? ' is-long' : ''}${taken ? tile > 21 ? ' is-taken is-west' : tile > 7 && tile < 14 ? ' is-taken is-east' : ' is-taken' : ''}${owner ? ' is-owned' : ''}${loan ? ' is-loan' : ''}${glow ? ' is-glow' : ''}${here ? ' is-here' : ''}${pick ? ' is-pick' : ''}`} aria-label={says} onClick={() => onOpen(tile)}
    style={{ left: box.x * sx, top: box.y * u, width: box.w * sx, height: box.h * u, } as CSSProperties}>
    <Landmark icon={info.icon} />
    <span className="city-label"><b translate={info.kind === 'city' ? 'no' : undefined}>{shortName(info.name)}</b>{owner ? <em className="is-rent">{loan ? 'Hipoteca' : cash(rent)}</em> : price && <em>{price}</em>}</span>
  </button>;
});
export function Tiles({ scene, state, people, glow, pick, onOpen }: { scene: CityScene; state: CityState; people: Citizen[]; glow: number | null; pick: number[]; onOpen(tile: number): void }) {
  const at = new Set(scene.pos.filter((_, seat) => !scene.out[seat]));
  const holdings = { rules: state.rules, owner: scene.owner, level: scene.level, loan: scene.loan };
  return <><Paints scene={scene} rules={state.rules} people={people} />{BOXES.map((_, tile) => <Tile key={tile} tile={tile} rules={state.rules} owner={scene.owner[tile] === null ? null : people[scene.owner[tile]!]} rent={scene.owner[tile] === null ? 0 : rentOf(holdings, tile)} level={scene.level[tile]} loan={scene.loan[tile]} taken={at.has(tile)} here={scene.pos[scene.seat] === tile} glow={glow === tile} pick={pick.includes(tile)} onOpen={onOpen} />)}</>;
}

/** Varias fichas en la misma casilla se acomodan sin tapar el nombre ni el precio. */
const SPREAD: Array<Array<[x: number, y: number, size: number]>> = [[], [[0, 0, 1]], [[-27, 0, .82], [27, 0, .82]], [[-36, 2, .7], [0, -8, .7], [36, 2, .7]], [[-44, 2, .62], [-15, -9, .62], [15, -9, .62], [44, 2, .62]]];
export function Tokens({ scene, people }: { scene: CityScene; people: Citizen[] }) {
  const { u, sx } = useRoom();
  return <>{people.map((person) => {
    const { seat } = person;
    if (scene.out[seat]) return null;
    const tile = scene.pos[seat];
    const walking = scene.walking === seat;
    // Quien va de paso no mueve a quienes ya estaban.
    const group = people.filter((other) => !scene.out[other.seat] && scene.pos[other.seat] === tile && (other.seat === seat || scene.walking !== other.seat)).map((other) => other.seat);
    const [spread, dy, one] = walking ? [0, -10, 1] : SPREAD[group.length][group.indexOf(seat)];
    const box = BOXES[tile];
    // En los lados la ficha se para en la orilla de afuera, y arriba en el borde: el nombre y el precio nunca se tapan.
    const [west, east, north] = [tile > 21, tile > 7 && tile < 14, tile > 13 && tile < 22];
    const corner = tile === 0 || tile === 7;
    const size = one * (west || east ? .74 : north ? .78 : corner ? .86 : 1);
    const out = walking ? 0 : group.indexOf(seat) * 34;
    const edge = SIDE.includes(tile) ? .6 : .57;
    const dx = west ? -box.w * edge - out : east ? box.w * edge + out : spread * (north ? .86 : 1);
    const foot = box.y + box.h * (west || east ? .24 : north ? -.44 : corner ? -.1 : -.2);
    return <div key={seat} className={`city-token${walking ? ' is-walking' : ''}${scene.jail[seat] ? ' is-jailed' : ''}`} style={{ transform: `translate3d(${((box.x + dx) * sx).toFixed(1)}px, ${((foot + dy) * u).toFixed(1)}px, 0)`, zIndex: 20 + Math.round(foot + dy), '--size': `${size}`, '--own': person.color } as CSSProperties} role="img" aria-label={`${person.name}: ${TOKEN_NAMES[person.token]}`}><img key={walking ? `${tile}` : 'still'} src={media(`token-${person.token}`)} alt="" draggable={false} /></div>;
  })}</>;
}

const FACES: number[][] = [[], [5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
/** Hacia dónde gira el cubo para que ese número quede arriba, de frente a la mesa. */
const TURNS: Record<number, [number, number]> = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [180, 0] };
function Die({ value, rolling, late, turn }: { value: number; rolling: boolean; late: boolean; turn: number }) {
  const [x, y] = TURNS[value];
  // Cada tiro da vueltas completas de más y cae siempre en el número que salió.
  const spin = turn * 720;
  return <div className={`city-die${rolling ? ' is-rolling' : ''}${late ? ' is-late' : ''}`}><div className="die-cube" style={{ transform: `rotateX(-22deg) rotateY(${late ? -24 : 24}deg) rotateX(${x + spin}deg) rotateY(${y + spin * (late ? -1 : 1)}deg)` }}>{[1, 2, 3, 4, 5, 6].map((face) => <span key={face} className={`die-face is-${face}`}>{Array.from({ length: 9 }, (_, dot) => <i key={dot} className={FACES[face].includes(dot + 1) ? 'is-dot' : ''} />)}</span>)}</div></div>;
}
export function Dice({ scene, turn }: { scene: CityScene; turn: number }) {
  const dice = scene.dice ?? [6, 6];
  return <At {...DICE} className="city-dice" role="img" aria-label={scene.dice && !scene.rolling ? t`Dados: ${dice[0]} y ${dice[1]}` : 'Dados'}><Die value={dice[0]} rolling={scene.rolling} late={false} turn={turn} /><Die value={dice[1]} rolling={scene.rolling} late turn={turn} />{scene.dice && !scene.rolling && <b className="dice-sum">{dice[0] + dice[1]}</b>}</At>;
}
export function Center({ scene }: { scene: CityScene }) {
  return <><At {...BANK} className="city-bank" role="status" aria-label={t`Botín disponible: ${cash(scene.pot)}`}><span>Botín disponible</span><b key={scene.pot}>{cash(scene.pot)}</b></At>
    <At {...DECKS.opportunity} className="city-deck"><img src={media('deck-opportunity')} alt="Oportunidades" draggable={false} /></At><At {...DECKS.event} className="city-deck"><img src={media('deck-event')} alt="Eventos" draggable={false} /></At></>;
}

/** Monedas que cruzan la mesa entre personas, el Banco Central y el botín. */
export function Coins({ flights, place }: { flights: CityScene['flights']; place(name: string): Point }) {
  const { u, sx } = useRoom();
  const layer = useRef<HTMLDivElement>(null);
  const sent = useRef(new Set<string>());
  useLayoutEffect(() => {
    if (reducedMotion()) return;
    for (const { id, from, to, amount } of flights) {
      if (sent.current.has(id)) continue;
      sent.current.add(id);
      const [a, b] = [place(from), place(to)];
      const many = Math.max(2, Math.min(6, Math.round(amount / 60)));
      for (let index = 0; index < many; index += 1) {
        const coin = document.createElement('img');
        coin.src = media('coins'); coin.alt = ''; coin.className = 'city-coin';
        layer.current?.append(coin);
        const at = (point: Point, lift: number, size: number) => `translate3d(${point.x * sx + (index % 3 - 1) * 16 * u}px, ${(point.y - lift) * u}px, 0) translate(-50%, -50%) scale(${size})`;
        coin.animate([{ transform: at(a, 0, .5), opacity: 0 }, { opacity: 1, offset: .12 }, { transform: at({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 110, 1.1), offset: .5 }, { opacity: 1, offset: .86 }, { transform: at(b, 0, .55), opacity: 0 }], { duration: 640, delay: index * 60, easing: 'cubic-bezier(.35,.6,.35,1)', fill: 'both' }).finished.catch(() => undefined).finally(() => coin.remove());
      }
    }
  }, [flights, place, sx, u]);
  return <div ref={layer} className="stage-flights" aria-hidden="true" />;
}
