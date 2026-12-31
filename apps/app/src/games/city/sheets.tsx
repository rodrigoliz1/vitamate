import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, checkmarkOutline, closeOutline, lockClosedOutline, removeOutline, swapHorizontal } from 'ionicons/icons';
import { active, buildCost, canBuild, canLoan, canRepay, canSell, citiesOf, cityTurn, districtTiles, estateOf, fullDistrict, GROUP_NAMES, creditOf, groupBuilt, shortOf, loanOf, minBid, refundOf, rentOf, repayCost, rulesOf, t, tileAt, tradeOk, translate, worthOf, type CityMove, type CityState, type Trade } from '@vitamate/domain';
import { Isotype } from '../../brand/Logo';
import { Face } from '../Face';
import { Landmark, cash, media, shortName, zoneColor, type Citizen } from './board';
import { movements, sideText } from './words';

export interface SheetProps { state: CityState; seat: number; people: Citizen[]; /** Me toca y ya se vio todo. */ mine: boolean; onMove(move: CityMove): void; onClose(): void }

/** La cuenta atrás de quien le toca, a la vista también con un panel abierto. */
export const Ticking = createContext<ReactNode>(null);
/** Panel oscuro de borde dorado: lo comparten todas las pantallas de VITACITY. */
export function Panel({ title, wide, tag, onClose, foot, children }: { title: string; wide?: boolean; tag?: ReactNode; onClose?: () => void; foot?: ReactNode; children: ReactNode }) {
  const ticking = useContext(Ticking);
  return <div className="city-veil" role="dialog" aria-modal="true" aria-label={title}><section className={`city-panel${wide ? ' is-wide' : ''}`}>
    <header><span className="city-brand" translate="no"><Isotype />VITA<b>CITY</b></span><h2>{title}</h2><span className="city-side">{tag}{ticking}{onClose && <button type="button" className="city-x" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} aria-hidden="true" /></button>}</span></header>
    <div className="city-body">{children}</div>{foot && <footer>{foot}</footer>}</section></div>;
}
export const Portrait = ({ person, size = 40 }: { person: Citizen; size?: number }) => <Face player={person} size={size} />;
const Who = ({ person, me, children }: { person: Citizen; me: boolean; children?: ReactNode }) => <span className="city-who"><Portrait person={person} size={34} /><span><strong translate="no">{me ? 'Tú' : person.name}</strong>{children}</span></span>;

/** Una casilla suelta, como se ve en el tablero. */
function Plot({ state, tile, on, ready, disabled, note, onClick }: { state: CityState; tile: number; on?: boolean; /** Ya se puede construir aquí. */ ready?: boolean; disabled?: boolean; note?: string; onClick?: () => void }) {
  const info = tileAt(state, tile);
  if (info.kind !== 'city') return null;
  return <button type="button" style={{ '--zone': zoneColor(state.rules, info.district) } as CSSProperties} className={`city-plot${on ? ' is-on' : ''}${state.loan[tile] ? ' is-loan' : ''}${ready ? ' is-ready' : ''}`} aria-pressed={on} disabled={disabled} onClick={onClick}><Landmark icon={info.icon} /><strong translate="no">{shortName(info.name)}</strong><small>{note ?? cash(info.price)}</small>{state.level[tile] > 0 && <i className="city-levels" role="img" aria-label={rulesOf(state).build.names[state.level[tile]]}>{state.level[tile] > 4 ? <b>H</b> : Array.from({ length: state.level[tile] }, (_, index) => <u key={index} />)}</i>}{on && <IonIcon icon={checkmarkOutline} aria-hidden="true" />}</button>;
}
/** Todo lo que hay que saber de una ciudad antes de decidir. */
function Deed({ state, tile, people, seat }: { state: CityState; tile: number; people: Citizen[]; seat: number }) {
  const info = tileAt(state, tile);
  if (info.kind !== 'city') return null;
  const rules = rulesOf(state);
  const owner = state.owner[tile];
  const group = districtTiles(state, tile);
  const full = fullDistrict(state, tile);
  const have = owner === null ? group.filter((item) => state.owner[item] === seat).length : group.filter((item) => state.owner[item] === owner).length;
  return <div className="city-deed"><div className="deed-art" style={{ '--zone': zoneColor(state.rules, info.district) } as CSSProperties}><Landmark icon={info.icon} /><strong translate="no">{shortName(info.name)}</strong><span>{info.country}</span></div>
    <div className="deed-facts"><p className="deed-price"><b>{cash(info.price)}</b><small><i style={{ background: zoneColor(state.rules, info.district) }} />{rules.classic ? t`Color ${translate(GROUP_NAMES[info.district])}` : t`Distrito ${info.district}`} · {have}/{group.length}</small></p>
      <ul>{rules.build.names.map((name, level) => <li key={name} className={owner !== null && state.level[tile] === level ? 'is-now' : ''}><span>{name}</span><small>{level ? t`cuesta ${cash(buildCost(state, tile, level))}` : !info.rents ? '' : full ? 'color completo' : t`color completo ${cash(info.rents[0] * 2)}`}</small><b>{cash(info.rents ? info.rents[level] * (level || !full ? 1 : 2) : rentOf(owner === null ? { ...state, owner: state.owner.map((item, at) => at === tile ? seat : item) } : { ...state, loan: state.loan.map((on, at) => at === tile ? false : on) }, tile, level))}</b></li>)}</ul>
      <p className="deed-note">{owner === null ? 'Libre' : owner === seat ? state.loan[tile] ? 'Tuya, hipotecada: no cobra renta' : 'Tuya' : t`De ${people[owner].name}`}{state.level[tile] > 0 && owner !== null ? ` · ${rules.build.names[state.level[tile]]}` : ''}</p></div></div>;
}

export function BuySheet({ state, seat, people, mine, onMove, onClose }: SheetProps) {
  const tile = state.pos[seat];
  const info = tileAt(state, tile);
  if (info.kind !== 'city') return null;
  const rest = state.cash[seat] - info.price;
  return <Panel title="Propiedad" onClose={onClose} foot={<><button type="button" disabled={!mine} onClick={() => onMove({ type: 'pass' })}>A subasta</button><button type="button" className="is-lime" disabled={!mine || rest < 0} onClick={() => onMove({ type: 'buy' })}>{t`Comprar ${cash(info.price)}`}</button></>}>
    <Deed state={state} tile={tile} people={people} seat={seat} /><p className="city-hint">{t`Tienes ${cash(state.cash[seat])}. Te quedarían ${cash(Math.max(0, rest))}.`}</p></Panel>;
}

/** La ficha de una casilla cualquiera, con lo que puedes hacer en ella si es tuya. */
export function TileSheet({ tile, ...props }: SheetProps & { tile: number }) {
  const { state, seat, people, onClose } = props;
  const info = tileAt(state, tile);
  if (info.kind === 'city') return <Panel title="Propiedad" onClose={onClose} foot={state.owner[tile] === seat ? <TileActs {...props} tile={tile} /> : undefined}><Deed state={state} tile={tile} people={people} seat={seat} /></Panel>;
  const rules = rulesOf(state);
  const text = info.kind === 'start' ? t`Cada vez que pasas o caes aquí recibes ${cash(rules.award)}.` : info.kind === 'free' ? rules.classic ? 'Te llevas todo el botín del Banco Central.' : 'Te llevas todo el botín del Banco Central y puedes negociar con los demás.' : info.kind === 'jail' ? rules.classic ? t`Si caes aquí, te quedas en la cárcel. Sales con dobles, pagando ${cash(rules.jail.fine)} o con una carta. Tienes tres turnos para sacar dobles: si al tercero no salen, pagas y avanzas.` : t`Si caes por tu tirada, sólo estás de visita. Se entra con una carta. Se sale con dobles, pagando ${cash(rules.jail.fine)} o con una carta de liberación.` : info.kind === 'travel' ? t`Avanzas hasta ${rules.travel} casillas, las que tú elijas, y juegas donde caigas.` : info.kind === 'tax' ? t`Pagas ${cash(info.amount)} y se suman al botín.` : info.kind === 'event' && info.deck === 'opportunity' ? 'Tomas una carta de Oportunidad.' : 'Tomas una carta de Evento.';
  return <Panel title={info.name} onClose={onClose}><div className="city-place"><Landmark icon={info.icon} /><p>{text}</p></div></Panel>;
}
function TileActs({ state, seat, mine, tile, onMove }: SheetProps & { tile: number }) {
  const { build, classic } = rulesOf(state);
  const level = state.level[tile];
  const group = districtTiles(state, tile).filter((item) => state.owner[item] === seat).length;
  const [up, down, loan, back] = [canBuild(state, seat, tile) && state.phase !== 'debt', canSell(state, seat, tile), canLoan(state, seat, tile), canRepay(state, seat, tile) && state.phase !== 'debt'];
  const open = mine && !state.trade && ['roll', 'market', 'manage', 'debt'].includes(state.phase);
  const info = tileAt(state, tile);
  const color = info.kind === 'city' ? translate(GROUP_NAMES[info.district]) : '';
  const [house, hotel] = [level < 4, level === 5];
  const blocked = level > 4 ? 'Ya tiene hotel.' : !fullDistrict(state, tile) ? t`Para construir necesitas todas las ciudades del color ${color}.` : districtTiles(state, tile).some((item) => state.loan[item]) ? 'Para construir, libera primero las hipotecas de este color.' : districtTiles(state, tile).some((item) => state.level[item] < level) ? 'Se construye parejo: primero las otras de este color.' : !up && state.phase !== 'debt' ? 'No te alcanza para construir.' : '';
  const why = open && state.phase === 'debt' ? '' : open && classic ? blocked : !open ? 'Puedes hacer cambios en tu turno.' : state.loan[tile] ? '' : level >= build.costs.length - 1 ? 'Ya tiene todas sus mejoras.' : group < build.need ? 'Para mejorarla necesitas dos ciudades del mismo distrito.' : !up && state.phase !== 'debt' && state.jail[seat] === null ? 'No te alcanza para la siguiente mejora.' : '';
  return <>{why && <p className="city-hint">{why}</p>}{open && <>{back && <button type="button" onClick={() => onMove({ type: 'repay', tile })}>{t`Liberar por ${cash(repayCost(state, tile))}`}</button>}{loan && <button type="button" onClick={() => onMove({ type: 'loan', tile })}>{t`Hipotecar +${cash(loanOf(state, tile))}`}</button>}{down && <button type="button" onClick={() => onMove({ type: 'sell', tile })}>{classic ? hotel ? t`Vender hotel +${cash(refundOf(state, tile, level))}` : t`Vender casa +${cash(refundOf(state, tile, level))}` : t`Vender mejora +${cash(refundOf(state, tile, level))}`}</button>}{up && <button type="button" className="is-lime" onClick={() => onMove({ type: 'build', tile })}>{classic ? house ? t`Comprar casa ${cash(buildCost(state, tile, level + 1, state.discount[seat]))}` : t`Comprar hotel ${cash(buildCost(state, tile, level + 1, state.discount[seat]))}` : t`Mejorar ${cash(buildCost(state, tile, level + 1, state.discount[seat]))}`}</button>}</>}</>;
}

/** Tu dinero, tus ciudades y qué hacer con ellas. */
export function PortfolioSheet(props: SheetProps) {
  const { state, seat, people, onClose } = props;
  const cities = citiesOf(state, seat);
  const debt = state.debt?.seat === seat ? state.debt : null;
  const [view, setView] = useState<'cities' | 'log'>('cities');
  const [picked, setPicked] = useState<number | null>(() => (rulesOf(state).classic && !debt ? cities.find((item) => canBuild(state, seat, item)) : undefined) ?? null);
  const useful = (item: number) => canLoan(state, seat, item) || canSell(state, seat, item);
  // Con una deuda pendiente siempre queda elegida una ciudad que sirva para juntar dinero.
  const tile = picked !== null && state.owner[picked] === seat && (!debt || useful(picked)) ? picked : (debt ? cities.find(useful) : undefined) ?? cities[0] ?? null;
  const rents = cities.reduce((sum, item) => sum + rentOf(state, item), 0);
  return <Panel wide title={debt ? t`Debes ${cash(debt.amount)}` : 'Mi portafolio'} onClose={onClose} tag={!debt && <span className="city-tabs"><button type="button" aria-pressed={view === 'cities'} onClick={() => setView('cities')}>Ciudades</button><button type="button" aria-pressed={view === 'log'} onClick={() => setView('log')}>Historial</button></span>}
    foot={view === 'cities' && tile !== null ? <TileActs {...props} tile={tile} /> : undefined}>
    {view === 'log' ? <Movements state={state} people={people} seat={seat} /> : <>
      <dl className="city-sums"><div><dt>Saldo</dt><dd className={state.cash[seat] < 0 ? 'is-owing' : undefined}>{cash(state.cash[seat])}</dd></div><div><dt>Patrimonio</dt><dd className="is-lime">{cash(worthOf(state, seat))}</dd></div><div><dt>Rentas</dt><dd>{cash(rents)}</dd></div><div><dt>{debt ? 'Te falta' : 'Ciudades'}</dt><dd>{debt ? cash(shortOf(state)) : cities.length}</dd></div></dl>
      {!debt && state.cash[seat] < 0 && <p className="city-hint">{t`Estás debiendo. Puedes deber hasta ${cash(creditOf(state))}: vende, hipoteca o cobra rentas para recuperarte.`}</p>}
      {debt && <p className="city-hint">{creditOf(state) ? t`Vende lo construido o hipoteca ciudades. En cuanto puedas pagar sin deber más de ${cash(creditOf(state))}, la partida sigue.` : 'Vende lo construido o hipoteca ciudades. En cuanto te alcance, se paga y la partida sigue.'}</p>}
      {(state.discount[seat] || state.passes[seat].length > 0 || state.slump[seat]) && <p className="city-hint">{[state.discount[seat] ? rulesOf(state).classic ? 'Tu próxima casa u hotel cuesta 25% menos.' : 'Tu próxima mejora cuesta 25% menos.' : '', state.passes[seat].length ? 'Guardas una carta para salir de la cárcel.' : '', state.slump[seat] ? 'La próxima renta que cobres será de la mitad.' : ''].filter(Boolean).map((text) => <span key={text}>{text} </span>)}</p>}
      {cities.length ? <div className="city-plots">{cities.map((item) => <Plot key={item} state={state} tile={item} on={item === tile} ready={!debt && canBuild(state, seat, item)} note={state.loan[item] ? 'Hipotecada' : t`Renta ${cash(rentOf(state, item))}`} onClick={() => setPicked(item)} />)}</div> : <p className="city-empty">Todavía no tienes ciudades. Cae en una libre y cómprala.</p>}
    </>}</Panel>;
}
function Movements({ state, people, seat }: Pick<SheetProps, 'state' | 'people' | 'seat'>) {
  return <ol className="city-log">{movements(state, people, seat).map(({ n, text, seat: who }) => <li key={n}><i style={{ background: who === null ? undefined : people[who]?.color }} aria-hidden="true" /><span>{text}</span></li>)}</ol>;
}
/** Cómo va alguien más. */
export function PersonSheet({ state, seat, who, people, onClose }: SheetProps & { who: number }) {
  const person = people[who];
  const cities = citiesOf(state, who);
  return <Panel title={who === seat ? 'Tú' : person.name} onClose={onClose}><div className="city-person"><Portrait person={person} size={56} /><img src={media(`token-${person.token}`)} alt="" /><dl className="city-sums"><div><dt>Saldo</dt><dd className={!state.out[who] && state.cash[who] < 0 ? 'is-owing' : undefined}>{cash(state.out[who] ? 0 : state.cash[who])}</dd></div><div><dt>Patrimonio</dt><dd className="is-lime">{cash(state.out[who] ? 0 : worthOf(state, who))}</dd></div><div><dt>En ciudades</dt><dd>{cash(estateOf(state, who))}</dd></div></dl></div>
    {state.out[who] ? <p className="city-empty">{state.out[who] === 'broke' ? 'Quedó en bancarrota.' : state.out[who] === 'idle' ? 'Salió por inactividad.' : 'Dejó la partida.'}</p> : cities.length ? <div className="city-plots">{cities.map((item) => <Plot key={item} state={state} tile={item} note={state.loan[item] ? 'Hipotecada' : t`Renta ${cash(rentOf(state, item))}`} />)}</div> : <p className="city-empty">Todavía no tiene ciudades.</p>}</Panel>;
}

const Stepper = ({ value, step, min = 0, max, label, onChange }: { value: number; step: number; min?: number; max: number; label: string; onChange(value: number): void }) => <span className="city-step" role="group" aria-label={label}><button type="button" aria-label="Menos" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><IonIcon icon={removeOutline} aria-hidden="true" /></button><b>{cash(value)}</b><button type="button" aria-label="Más" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}><IonIcon icon={addOutline} aria-hidden="true" /></button></span>;

export function AuctionSheet({ state, seat, people, mine, onMove, onClose }: SheetProps) {
  const auction = state.auction!;
  const info = tileAt(state, auction.tile);
  const need = minBid(state);
  const [bid, setBid] = useState(need);
  useEffect(() => setBid(need), [need, state.count]);
  if (info.kind !== 'city') return null;
  const step = rulesOf(state).auction.step;
  const free = state.cash[seat];
  const mineNow = mine && auction.seat === seat;
  return <Panel title="Subasta" onClose={onClose} foot={mineNow ? <><button type="button" onClick={() => onMove({ type: 'drop' })}>No ofrecer</button><Stepper label="Tu oferta" value={bid} step={step} min={need} max={free} onChange={setBid} /><button type="button" className="is-lime" disabled={bid > free} onClick={() => onMove({ type: 'bid', amount: bid })}>{t`Pujar ${cash(bid)}`}</button></> : <p className="city-hint">{auction.leader === seat ? 'Tu oferta va ganando' : !auction.live.includes(seat) ? 'Ya no participas en esta subasta' : t`Ofrece ${people[auction.seat]?.name ?? ''}`}</p>}>
    <div className="city-deed"><div className="deed-art" style={{ '--zone': zoneColor(state.rules, info.district) } as CSSProperties}><Landmark icon={info.icon} /><strong translate="no">{shortName(info.name)}</strong><span>{t`Vale ${cash(info.price)}`}</span></div>
      <div className="deed-facts"><p className="deed-price"><small>{auction.leader === null ? 'Empieza en' : 'Oferta actual'}</small><b key={auction.bid}>{cash(auction.bid)}</b></p>
        <ul className="city-bidders">{people.filter(({ seat: who }) => !state.out[who]).map((person) => <li key={person.seat} className={`${auction.leader === person.seat ? 'is-now' : ''}${auction.live.includes(person.seat) ? '' : ' is-out'}`}><Who person={person} me={person.seat === seat}><small>{auction.leader === person.seat ? 'Va ganando' : !auction.live.includes(person.seat) ? 'Fuera' : auction.seat === person.seat ? 'Le toca' : cash(state.cash[person.seat])}</small></Who></li>)}</ul></div></div></Panel>;
}

export function TravelSheet({ state, seat, mine, onMove, onClose }: SheetProps) {
  const size = rulesOf(state).board.length;
  return <Panel title="Viaje global" onClose={onClose}><p className="city-hint">Elige hasta dónde llegar. Juegas en la casilla donde caigas.</p><div className="city-trips">{Array.from({ length: rulesOf(state).travel + 1 }, (_, steps) => { const at = (state.pos[seat] + steps) % size; const info = tileAt(state, at); const owner = state.owner[at];
    return <button key={steps} type="button" disabled={!mine} onClick={() => onMove({ type: 'go', steps })}><Landmark icon={info.icon} /><strong>{steps ? shortName(info.name) : 'Quedarme aquí'}</strong><small>{!steps ? 'Sin moverte' : info.kind !== 'city' ? '' : owner === null ? cash(info.price) : owner === seat ? 'Tuya' : t`Renta ${cash(rentOf(state, at))}`}</small><em>{steps ? `+${steps}` : '0'}</em></button>; })}</div></Panel>;
}
export function JailSheet({ state, seat, mine, onMove, onClose }: SheetProps) {
  const { jail } = rulesOf(state);
  const tries = jail.tries - (state.jail[seat] ?? 0);
  return <Panel title="Estás en la cárcel" onClose={onClose} foot={<>{state.passes[seat].length > 0 && <button type="button" disabled={!mine} onClick={() => onMove({ type: 'bail', how: 'card' })}>Usar mi carta</button>}{state.cash[seat] >= jail.fine && <button type="button" disabled={!mine} onClick={() => onMove({ type: 'bail', how: 'pay' })}>{t`Pagar ${cash(jail.fine)}`}</button>}<button type="button" className="is-lime" disabled={!mine} onClick={() => onMove({ type: 'roll' })}>Buscar dobles</button></>}>
    <div className="city-place"><IonIcon icon={lockClosedOutline} aria-hidden="true" /><p>{tries === 1 ? t`Es tu último intento: si no salen dobles, pagas ${cash(jail.fine)} y avanzas.` : t`Con dobles sales y avanzas. Te quedan ${tries} intentos, uno por turno.`} Tus ciudades siguen cobrando renta.</p></div></Panel>;
}

/** Un lado de la mesa de tratos. */
function Offering({ state, person, me, side, onChange }: { state: CityState; person: Citizen; me: boolean; side: Trade['give']; onChange(side: Trade['give']): void }) {
  const cities = citiesOf(state, person.seat);
  return <div className="city-half"><Who person={person} me={me}><small>{t`Tiene ${cash(state.cash[person.seat])}`}</small></Who>
    <Stepper label="Dinero" value={side.cash} step={50} max={Math.max(0, Math.floor(state.cash[person.seat] / 10) * 10)} onChange={(money) => onChange({ ...side, cash: money })} />
    <div className="city-plots is-small">{cities.length ? cities.map((tile) => <Plot key={tile} state={state} tile={tile} on={side.tiles.includes(tile)} disabled={groupBuilt(state, tile)} note={groupBuilt(state, tile) ? 'Con casas' : state.loan[tile] ? 'Hipotecada' : undefined} onClick={() => onChange({ ...side, tiles: side.tiles.includes(tile) ? side.tiles.filter((item) => item !== tile) : [...side.tiles, tile] })} />) : <p className="city-empty">Sin ciudades</p>}</div></div>;
}
const NONE: Trade['give'] = { tiles: [], cash: 0 };
/** Armar una propuesta, o una contraoferta. */
export function OfferSheet({ state, seat, people, mine, onMove, onClose, counter }: SheetProps & { counter?: Trade }) {
  const others = active(state).filter((who) => who !== seat);
  const [to, setTo] = useState(counter ? counter.from === seat ? counter.to : counter.from : others[0]);
  const [give, setGive] = useState(counter ? counter.from === seat ? counter.give : counter.take : NONE);
  const [take, setTake] = useState(counter ? counter.from === seat ? counter.take : counter.give : NONE);
  if (!people[to] || state.out[to]) return null;
  const left = rulesOf(state).offers - state.offers;
  const ok = mine && left > 0 && tradeOk(state, { from: seat, to, give, take });
  return <Panel wide title={counter ? 'Contraoferta' : 'Negociación'} onClose={onClose} tag={!counter && others.length > 1 ? <span className="city-tabs">{others.map((who) => <button key={who} type="button" aria-pressed={who === to} onClick={() => { setTo(who); setTake(NONE); }} translate="no">{people[who].name}</button>)}</span> : undefined}
    foot={<><p className="city-hint">{left > 0 ? ok ? t`Das ${sideText(give, state.rules)} y recibes ${sideText(take, state.rules)}` : 'Los dos lados tienen que poner algo.' : 'Ya no te quedan propuestas en este turno.'}</p><button type="button" className="is-lime" disabled={!ok} onClick={() => onMove({ type: 'offer', to, give, take })}>Proponer</button></>}>
    <div className="city-table"><Offering state={state} person={people[seat]} me side={give} onChange={setGive} /><IonIcon className="city-swap" icon={swapHorizontal} aria-hidden="true" /><Offering state={state} person={people[to]} me={false} side={take} onChange={setTake} /></div></Panel>;
}
function Half({ state, person, me, side }: { state: CityState; person: Citizen; me: boolean; side: Trade['give'] }) {
  return <div className="city-half"><Who person={person} me={me}><small>{me ? 'Entregas' : 'Entrega'}</small></Who><div className="city-plots is-small">{side.tiles.map((tile) => <Plot key={tile} state={state} tile={tile} note={state.loan[tile] ? 'Hipotecada' : undefined} />)}</div>{side.cash > 0 && <p className="city-cash"><img src={media('coins')} alt="" />{cash(side.cash)}</p>}</div>;
}
/** Una propuesta sobre la mesa. */
export function TradeSheet(props: SheetProps) {
  const { state, seat, people, mine, onMove, onClose } = props;
  const [counter, setCounter] = useState(false);
  const deal = state.trade!;
  if (counter) return <OfferSheet {...props} counter={deal} onClose={() => setCounter(false)} />;
  const answering = deal.by === seat;
  const [mineSide, theirSide, other] = deal.from === seat ? [deal.give, deal.take, deal.to] : [deal.take, deal.give, deal.from];
  const involved = deal.from === seat || deal.to === seat;
  return <Panel wide title="Negociación" onClose={onClose} foot={answering ? <><button type="button" disabled={!mine} onClick={() => onMove({ type: 'refuse' })}>Rechazar</button>{state.offers < rulesOf(state).offers && <button type="button" disabled={!mine} onClick={() => setCounter(true)}>Contraoferta</button>}<button type="button" className="is-lime" disabled={!mine || !tradeOk(state, deal)} onClick={() => onMove({ type: 'agree' })}>Aceptar</button></> : <><p className="city-hint">{t`Esperando a ${people[deal.by].name}`}</p>{involved && <button type="button" onClick={() => onMove({ type: 'cancel' })}>Retirar la propuesta</button>}</>}>
    <div className="city-table">{involved ? <><Half state={state} person={people[seat]} me side={mineSide} /><IonIcon className="city-swap" icon={swapHorizontal} aria-hidden="true" /><Half state={state} person={people[other]} me={false} side={theirSide} /></> : <><Half state={state} person={people[deal.from]} me={false} side={deal.give} /><IonIcon className="city-swap" icon={swapHorizontal} aria-hidden="true" /><Half state={state} person={people[deal.to]} me={false} side={deal.take} /></>}</div></Panel>;
}
/** De quién es el turno en serio, para no ofrecer botones que no valen. */
export const myTurn = (state: CityState, seat: number) => cityTurn(state) === seat && !state.out[seat];
