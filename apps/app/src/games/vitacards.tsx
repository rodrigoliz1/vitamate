import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { refreshOutline } from 'ionicons/icons';
import { CARD_COLORS, cardPoints, cardsShow, playable, t, type CardColor, type CardsMove, type CardsScene, type CardsState, type VitaCard } from '@vitamate/domain';
import { At, Flights, Piece, Sitter, Stage, StageTop, around, dragTo, useRoom, useShow, type Point } from './stage';
import { CARD_NAMES, CardFace, ColorSign, cardName } from './art';
import type { StageProps } from './poker';
import { Face } from './Face';
import { sound } from './sound';

const DECK: Point = { x: 702, y: 382 };
const PILE: Point = { x: 945, y: 382 };
const HAND: Point = { x: 825, y: 742 };
interface Seat { face: Point; fan: Point; turn: number; flip?: boolean }
const N: Seat = { face: { x: 760, y: 74 }, fan: { x: 836, y: 204 }, turn: 0 };
const W: Seat = { face: { x: 162, y: 319 }, fan: { x: 262, y: 474 }, turn: -4 };
const E: Seat = { face: { x: 1510, y: 319 }, fan: { x: 1396, y: 476 }, turn: 4, flip: true };
const NW: Seat = { face: { x: 520, y: 84 }, fan: { x: 590, y: 208 }, turn: -2 };
const NE: Seat = { face: { x: 1000, y: 84 }, fan: { x: 1076, y: 208 }, turn: 2 };
/** Los demás, en el orden en que juegan después de ti. */
const PLACES: Record<number, Seat[]> = { 1: [N], 2: [N, E], 3: [W, N, E], 4: [W, NW, NE, E] };
const SAYS: Record<string, string> = { skip: 'Pierde el turno', keep: 'Pasó', vita: '¡VITA!', caught: '¡Lo cacharon!', draw: 'Robó' };
const tilt = (id: number) => (Math.abs(id) * 37 % 15) - 7;
const never = (_: CardsScene) => false;
const order = (hand: VitaCard[]) => [...hand].sort((a, b) => (a.color ? CARD_COLORS.indexOf(a.color) : 9) - (b.color ? CARD_COLORS.indexOf(b.color) : 9) || cardPoints(a) - cardPoints(b) || a.id - b.id);

export function CardsTable({ state, seat, locked, players, frame, clock, onMove, onCalm }: StageProps<CardsState, CardsMove>) {
  const { sideways } = useRoom();
  const { scene, quiet, pause, skip } = useShow(cardsShow, state, seat, never);
  const [asking, setAsking] = useState<VitaCard | null>(null);
  const [armed, setArmed] = useState(false);
  /** La carta que acabas de poner y el servidor todavía no confirma: ya se ve en el centro. */
  const [sent, setSent] = useState<{ id: number; count: number } | null>(null);
  const rivals = around(players, seat);
  const seats = PLACES[rivals.length] ?? PLACES[4];
  const placeOf = useCallback((who: number): Seat => seats[(who - seat + players.length) % players.length - 1] ?? N, [seats, seat, players.length]);
  useEffect(() => { if (quiet) onCalm(state.count); }, [quiet, state.count, onCalm]);
  useEffect(() => { setAsking(null); setArmed(false); }, [state.turn, state.round]);
  useEffect(() => { if (sent && (state.count !== sent.count || !locked)) { const timer = window.setTimeout(() => setSent(null), state.count !== sent.count ? 0 : 500); return () => window.clearTimeout(timer); } return undefined; }, [sent, state.count, locked]);
  const mine = quiet && !state.over && state.turn === seat;
  const active = mine && !locked;
  useEffect(() => { if (mine) sound('turn'); /* sólo al empezar tu turno */ }, [mine]);
  const { closed, sweep } = scene;
  const hand = useMemo(() => order(scene.hands[seat] ?? []).filter(({ id }) => id !== sent?.id), [scene.hands, seat, sent]);
  const usable = (card: VitaCard) => active && playable(card, state);
  const due = scene.due;
  const put = (card: VitaCard, color?: CardColor) => { setAsking(null); setArmed(false); setSent({ id: card.id, count: state.count }); onMove({ type: 'card', id: card.id, ...(color ? { color } : {}), ...(armed && hand.length === 2 ? { vita: true } : {}) }); };
  const touch = (card: VitaCard) => { if (!usable(card)) return; if (card.color) put(card); else setAsking(asking?.id === card.id ? null : card); };
  const nameOf = (who: number) => who === seat ? 'Tú' : players.find((player) => player.seat === who)?.name ?? '';
  const say = (who: number): string => { const said = scene.said[who]; return !said ? '' : said.say === 'due' ? t`Roba ${said.many}` : said.say === 'draw' && said.many > 1 ? t`Robó ${said.many}` : who === seat && said.say === 'skip' ? 'Pierdes el turno' : who === seat && said.say === 'caught' ? '¡Te cacharon!' : SAYS[said.say]; };
  const gap = hand.length > 1 ? Math.min(134, 940 / (hand.length - 1)) : 0;
  const can = hand.some(usable);
  const top = scene.pile[scene.pile.length - 1]?.card;
  const waiting = sent ? (state.hands[seat] ?? []).find(({ id }) => id === sent.id) : undefined;
  const pile = [...scene.pile, ...(waiting && !scene.pile.some(({ card }) => card.id === waiting.id) && !scene.hands[seat]?.every(({ id }) => id !== waiting.id) ? [{ card: waiting, by: seat }] : [])];
  const danger = quiet && !state.over && state.risk !== null ? state.risk : null;
  const word = mine ? due ? t`Responde con +2 o +4, o llévate ${due}` : state.drew !== null ? 'Puedes poner la que robaste' : can ? 'Tu turno' : 'No tienes: roba una' : quiet && !state.over && state.turn >= 0 ? t`Juega ${nameOf(state.turn)}` : '';
  const goal = Math.max(1, state.goal);
  return <><Stage game="cards" label="Mesa de VitaCards" onTap={pause ? skip : undefined}>
    <At x={823} y={392} className={`play-way${scene.way === 1 ? '' : ' is-back'} is-${scene.color}`} aria-label={scene.way === 1 ? 'Se juega hacia la derecha' : 'Se juega hacia la izquierda'} role="img"><IonIcon icon={refreshOutline} aria-hidden="true" /></At>
    <button type="button" className={`draw-pile${active && state.drew === null && !can ? ' is-ready' : ''}`} disabled={!active || state.drew !== null} aria-label={due ? t`Llevarte las ${due} cartas acumuladas` : t`Robar una carta. Quedan ${state.stock}`} onClick={() => onMove({ type: 'draw' })}><CardFace back /></button>
    <At x={DECK.x} y={532} className="table-pill is-soft"><span>Robar</span><b>{scene.stock}</b></At><At x={PILE.x} y={532} className={`table-pill is-color is-${scene.color}`}>{top && <><ColorSign color={scene.color} /><span>{CARD_NAMES[scene.color]}</span></>}</At>
    <i className="drop-zone" data-drop aria-hidden="true" />
    {due > 0 && <At key={due} x={1086} y={300} className="due-badge"><b aria-label={t`Van ${due} cartas acumuladas`}>+{due}</b></At>}
    <p className="sr-only" aria-live="polite">{top ? t`Arriba hay ${cardName(top)}. Color: ${CARD_NAMES[scene.color]}` : ''}</p>
    {rivals.map((player) => { const who = player.seat; const place = placeOf(who); const cards = scene.hands[who] ?? []; const step = Math.min(38, 150 / Math.max(1, cards.length - 1)); return <div key={who} className="seat-group">
      <Sitter player={player} me={false} {...place.face} size={132} flip={place.flip} icon={<i className="mini-cards" aria-hidden="true" />} value={<>{cards.length}{state.goal > 0 && <small>{t`${scene.scores[who]} pts`}</small>}</>} turn={quiet && !state.over && state.turn === who} won={closed?.winner === who} note={say(who)} tone={scene.said[who]?.say === 'vita' ? 'is-win' : 'is-soft'} clock={clock} />
      {cards.map((card, index) => { const middle = index - (cards.length - 1) / 2; const open = !!closed && card.id >= 0; return <Piece key={`${scene.round}-${who}-${index}`} x={sweep ? DECK.x : place.fan.x + middle * step} y={sweep ? DECK.y : place.fan.y + Math.abs(middle) * 3} turn={sweep ? 0 : place.turn + middle * 3.2} width={88} ratio={1.4} up={open} from={DECK} front={<CardFace card={card} />} back={<CardFace back />} z={8 + index} gone={sweep} />; })}</div>; })}
    {[...pile.map(({ card, by }, index) => <Piece key={`${scene.round}-c${card.id}`} x={PILE.x} y={PILE.y} turn={index === pile.length - 1 && pile.length < 2 ? 0 : tilt(card.id)} scale={PILE_SIZE} width={150} ratio={1.4} up={!sweep} from={by === seat ? null : by < 0 ? { ...DECK, scale: PILE_SIZE } : { ...placeOf(by).fan, scale: .6 }} front={<CardFace card={card} color={index === pile.length - 1 ? scene.color : undefined} />} back={<CardFace back />} z={30 + index} gone={sweep} flight={540} />),
      // Tu mano y el descarte son la misma lista: la carta que pones es la misma que llega al centro.
      ...hand.map((card, index) => { const middle = index - (hand.length - 1) / 2; const ready = usable(card); const picked = asking?.id === card.id; const bend = hand.length > 1 ? middle / ((hand.length - 1) / 2) : 0;
        return <Piece key={`${scene.round}-c${card.id}`} x={sweep ? DECK.x : HAND.x + middle * gap} y={sweep ? DECK.y : HAND.y + bend * bend * 26 - (picked ? 46 : ready ? 16 : 0)} turn={sweep ? 0 : bend * Math.min(9, hand.length * 1.4)} width={150} ratio={1.4} z={picked ? 90 : 50 + index} from={DECK} up={!sweep} gone={sweep} dim={active && !ready} className={`hand-card${ready ? ' is-ready' : ''}${picked ? ' is-picked' : ''}`} front={<CardFace card={card} />} back={<CardFace back />}><button type="button" aria-label={cardName(card)} disabled={!ready} onClick={() => touch(card)} {...(ready ? dragTo('[data-drop]', sideways, () => { if (card.color) put(card); else setAsking(card); }) : {})} /></Piece>; })]}
    <Sitter player={players.find((player) => player.seat === seat)!} me x={ME.x} y={ME.y} size={104} turn={mine} won={closed?.winner === seat} value={state.goal > 0 ? t`${scene.scores[seat]} pts` : undefined} note={say(seat)} tone={scene.said[seat]?.say === 'vita' ? 'is-win' : 'is-soft'} clock={clock} />
    {word && <At key={word} x={834} y={586} className={`turn-word${mine ? ' is-mine' : ''}`}><i /><b role="status">{word}</b><i /></At>}
    <Flights flights={scene.flights} place={() => PILE} />
    <div className="vita-acts is-left">{danger === seat ? <button type="button" className="is-hot" disabled={locked} onClick={() => onMove({ type: 'vita' })}>¡VITA!</button> : danger !== null && state.hands[seat] ? <button type="button" className="is-hot" disabled={locked} onClick={() => onMove({ type: 'catch' })}>{t`¡Te caché, ${nameOf(danger)}!`}</button> : active && hand.length === 2 && can ? <button type="button" className={armed ? 'is-on' : 'is-hot'} aria-pressed={armed} onClick={() => setArmed(!armed)}>¡VITA!</button> : null}</div>
    <div className="vita-acts">{mine ? state.drew !== null ? <button type="button" disabled={locked} onClick={() => onMove({ type: 'keep' })}>Quedármela</button> : <button type="button" className={can && !due ? '' : 'is-lime'} disabled={locked} onClick={() => onMove({ type: 'draw' })}><i className="mini-cards" aria-hidden="true" />{due ? t`Robar ${due}` : 'Robar carta'}</button> : null}</div>
    {asking && <div className="color-pick" role="dialog" aria-label="Elige el color"><p>Elige el color</p><div>{CARD_COLORS.map((color) => <button key={color} type="button" className={`is-${color}`} onClick={() => put(asking, color)}><ColorSign color={color} />{CARD_NAMES[color]}</button>)}</div></div>}
    {closed && state.goal > 0 && <div className="round-card" role="status"><strong>{closed.winner === seat ? 'Ganaste esta mano' : t`Esta mano la ganó ${nameOf(closed.winner)}`}</strong><span>{t`+${closed.points} puntos`}</span><ul>{[...players].sort((a, b) => scene.scores[b.seat] - scene.scores[a.seat]).map((player) => <li key={player.seat}><Face player={player} size={24} /><span translate="no">{player.name}</span><i><b style={{ transform: `scaleX(${Math.min(1, scene.scores[player.seat] / goal)})` } as CSSProperties} /></i><em>{scene.scores[player.seat]}</em></li>)}</ul></div>}
  </Stage>
  <StageTop game="cards" name="VitaCards" frame={frame} pill={state.goal ? <><span>{t`Ronda ${Math.max(0, scene.round) + 1}`}</span> <b>{t`a ${state.goal}`}</b></> : <span>Una mano</span>} /></>;
}
const PILE_SIZE = 1.08;
const ME: Point = { x: 740, y: 884 };
