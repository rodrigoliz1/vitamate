import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronBack, ellipsisHorizontal, flagOutline, helpCircleOutline, listOutline, lockClosed, musicalNotesOutline, phonePortraitOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { CITY_FULL, CITY_MODES, CITY_OPEN, active, canBuild, canOffer, cardOf, citiesOf, cityShow, cityTurn, rulesOf, t, tileAt, translate, type CityMove, type CityRounds, type CityScene, type CityState } from '@vitamate/domain';
import { Lockup } from '../../brand/Logo';
import { CITY_RULES_BEFORE, RULES } from '../rules';
import type { StageProps } from '../poker';
import { buzz, setSound, soundOn, tune } from '../sound';
import { At, Seconds, Stage, TurnRing, useLate, useRoom, useShow, type Clock, type Frame, type Point } from '../stage';
import { BANK, Center, Coins, DECKS, Dice, SEATS_AT, Tiles, Tokens, cash, citizens, media, zoneColor, type Citizen } from './board';
import { restMusic, startMusic, stopMusic } from './music';
import { AuctionSheet, BuySheet, JailSheet, OfferSheet, Panel, PersonSheet, Portrait, PortfolioSheet, Ticking, TileSheet, TradeSheet, TravelSheet } from './sheets';
import { newsText } from './words';
import './city.css';

type Open = { kind: 'tile'; tile: number } | { kind: 'person'; who: number } | { kind: 'portfolio' | 'rules' | 'offer' } | null;
/** Lo que se le pregunta a cada quien según cómo va la partida. */
type Ask = 'trade' | 'auction' | 'buy' | 'travel' | 'jail' | 'debt' | 'market' | null;
function asking(state: CityState, seat: number): Ask {
  if (state.phase === 'over' || state.out[seat]) return null;
  if (state.trade) return state.trade.from === seat || state.trade.to === seat ? 'trade' : null;
  if (state.phase === 'auction') return 'auction';
  if (cityTurn(state) !== seat) return null;
  if (state.phase === 'roll') return state.jail[seat] !== null ? 'jail' : null;
  return state.phase === 'buy' || state.phase === 'travel' || state.phase === 'debt' ? state.phase : state.phase === 'market' && active(state).length > 1 && state.offers === 0 && active(state).some((who) => citiesOf(state, who).length > 0) ? 'market' : null;
}
function Profile({ person, scene, rules, me, turn, clock, onOpen }: { person: Citizen; scene: CityScene; rules: number; me: boolean; turn: boolean; clock?: Clock | null; onOpen(): void }) {
  const { seat } = person;
  const amount = useLate(scene.cash[seat], 420);
  const out = scene.out[seat];
  // Sus ciudades de un vistazo: una marca por cada una, del color de su grupo.
  const deeds = scene.owner.flatMap((owner, tile) => { const info = tileAt({ rules }, tile); return owner === seat && info.kind === 'city' ? [{ tile, color: zoneColor(rules, info.district) }] : []; });
  return <At {...SEATS_AT[person.corner]} className={`city-who-at is-${person.corner}`}><button type="button" className={`city-profile${turn ? ' is-turn' : ''}${out ? ' is-out' : ''}`} style={{ '--own': person.color } as CSSProperties} onClick={onOpen} aria-label={`${me ? 'Tú' : person.name}, ${cash(scene.cash[seat])}, ${t`${deeds.length} ciudades`}`}>
    <span className="profile-face"><Portrait person={person} size={48} />{turn && clock && <TurnRing key={clock.until} clock={clock} />}{scene.jail[seat] && <i className="profile-jail"><IonIcon icon={lockClosed} aria-label="En la cárcel" /></i>}</span>
    <span className="profile-text"><strong translate="no">{me ? 'Tú' : person.name}</strong><b className={!out && amount < 0 ? 'is-owing' : undefined}>{out ? out === 'broke' ? 'Bancarrota' : 'Salió' : cash(amount)}</b>{!out && <span className="profile-deeds" aria-hidden="true">{deeds.map(({ tile, color }) => <i key={tile} style={{ background: color }} />)}</span>}</span>
    <img className="profile-token" src={media(`token-${person.token}`)} alt="" />
    {!me && !out && <i className={`profile-signal${person.bot || person.here ? ' is-on' : ''}`} role="img" aria-label={person.bot || person.here ? 'En la mesa' : 'Sin conexión'}><u /><u /><u /></i>}</button></At>;
}
/** La carta sale del mazo, se voltea en el centro y se queda para que todos la lean. */
function Reveal({ card, state, people, seat }: { card: NonNullable<CityScene['card']>; state: CityState; people: Citizen[]; seat: number }) {
  const { u, sx } = useRoom();
  const info = cardOf(card.id, state.rules);
  if (!info) return null;
  const from = DECKS[info.deck];
  return <div className={`city-reveal is-${info.deck}`} role="status" style={{ '--from-x': `${(from.x - 836) * sx}px`, '--from-y': `${(from.y - 470) * u}px` } as CSSProperties}><i className="reveal-rays" aria-hidden="true" /><div className="reveal-card"><span className="reveal-back" aria-hidden="true"><img src={media(`deck-${info.deck}`)} alt="" /></span><span className="reveal-front"><small>{info.deck === 'opportunity' ? 'Oportunidad' : 'Evento'}</small><strong>{info.title}</strong><p>{info.text}</p><em>{card.seat === seat ? 'Para ti' : t`Para ${people[card.seat].name}`}</em></span></div></div>;
}
/** Qué edificio se levanta: con casas crece, y el hotel es el más grande. */
const raised = (rules: number, level: number) => RAISED[rules === 1 ? level : level > 4 ? 3 : level > 2 ? 2 : 1];
const RAISED: Record<number, string[]> = { 1: ['cafe', 'boutique', 'market', 'kiosk'], 2: ['office', 'commercial-complex', 'fitness-studio', 'transit-station'], 3: ['tower', 'solar', 'plaza', 'park'] };

function CityTop({ state, scene, frame, onRules, onLog }: { state: CityState; scene: CityScene; frame: Frame; onRules(): void; onLog(): void }) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState({ sound: soundOn(), music: tune.on(), buzz: buzz.on() });
  const last = state.goal !== CITY_OPEN && scene.round >= state.goal;
  const flip = (key: keyof typeof on) => { const next = !on[key]; if (key === 'sound') setSound(next); else if (key === 'music') { tune.set(next); if (next) startMusic(); else stopMusic(); } else buzz.set(next); setOn({ ...on, [key]: next }); };
  return <header className="stage-top city-top"><button type="button" className="stage-back" aria-label="Salir" onClick={frame.onExit}><IonIcon icon={chevronBack} aria-hidden="true" /></button>
    <h1 className="city-logo"><Lockup className="stage-lockup" /><b translate="no">VITA<i>CITY</i></b></h1>
    <span className={`stage-pill${last ? ' is-last' : ''}`}><span>{state.goal === CITY_FULL || state.goal === CITY_OPEN ? t`Ronda ${scene.round}` : last ? 'Última ronda' : t`Ronda ${scene.round} de ${state.goal}`}</span></span><button type="button" className="stage-back" aria-label="Opciones del juego" aria-expanded={open} onClick={() => setOpen(!open)}><IonIcon icon={ellipsisHorizontal} aria-hidden="true" /></button>
    {open && <><button type="button" className="stage-away" aria-label="Cerrar" onClick={() => setOpen(false)} /><div className="stage-menu" role="menu"><button type="button" role="menuitem" onClick={() => { setOpen(false); onRules(); }}><IonIcon icon={helpCircleOutline} />Cómo se juega</button><button type="button" role="menuitem" onClick={() => { setOpen(false); onLog(); }}><IonIcon icon={listOutline} />Mi portafolio</button>
      <button type="button" role="menuitemcheckbox" aria-checked={on.sound} onClick={() => flip('sound')}><IonIcon icon={on.sound ? volumeHighOutline : volumeMuteOutline} />Sonidos<em>{on.sound ? 'Sí' : 'No'}</em></button><button type="button" role="menuitemcheckbox" aria-checked={on.music} onClick={() => flip('music')}><IonIcon icon={musicalNotesOutline} />Música<em>{on.music ? 'Sí' : 'No'}</em></button><button type="button" role="menuitemcheckbox" aria-checked={on.buzz} onClick={() => flip('buzz')}><IonIcon icon={phonePortraitOutline} />Vibración<em>{on.buzz ? 'Sí' : 'No'}</em></button>
      {frame.onQuit && <button type="button" role="menuitem" className="is-danger" onClick={() => { setOpen(false); frame.onQuit!(); }}><IonIcon icon={flagOutline} />{frame.quit}</button>}</div></>}</header>;
}
/** Se apura cuando no queda nada tuyo en juego. */
const hurry = (seat: number) => (scene: CityScene) => Boolean(scene.out[seat]) && !scene.card;

export function CityTable({ state, seat, locked, players, frame, clock, onMove, onCalm }: StageProps<CityState, CityMove>) {
  const people = useMemo(() => citizens(players, seat), [players, seat]);
  const fast = useMemo(() => hurry(seat), [seat]);
  const { scene, quiet } = useShow(cityShow, state, seat, fast);
  const [open, setOpen] = useState<Open>(null);
  /** La pregunta que se quitó de enfrente para ver el tablero. */
  const [hidden, setHidden] = useState('');
  useEffect(() => { if (quiet) onCalm(state.count); }, [quiet, state.count, onCalm]);
  useEffect(() => { if (tune.on()) startMusic(); const rest = () => restMusic(document.hidden); document.addEventListener('visibilitychange', rest); return () => { document.removeEventListener('visibilitychange', rest); stopMusic(); }; }, []);
  const over = state.phase === 'over';
  const turn = cityTurn(state);
  const mine = quiet && !locked && turn === seat && !state.out[seat];
  const ask = quiet ? asking(state, seat) : null;
  // Con dobles hay más de una decisión en el mismo turno: cada una se pregunta de nuevo.
  const askKey = ask ? `${ask}:${state.round}:${state.at}:${state.doubles ?? 0}:${state.pos[seat]}:${ask === 'trade' ? state.count : ask === 'auction' ? state.auction!.tile : ''}` : '';
  const asked = ask && hidden !== askKey && !open ? ask : null;
  const hide = () => setHidden(askKey);
  // Lo que estuviera abierto se cierra cuando empieza a pasar algo que todos deben ver.
  useEffect(() => { if (scene.card || ask === 'trade' || ask === 'auction' || ask === 'debt') setOpen(null); }, [scene.card, ask]);
  const place = useCallback((name: string): Point => { const [kind, who] = name.split(':'); return kind === 'seat' ? SEATS_AT[people[Number(who)].corner] : { x: BANK.x, y: BANK.y + (kind === 'pot' ? 0 : 60) }; }, [people]);
  const teller = { rules: state.rules, people, seat };
  const { news } = scene;
  const say = scene.card ? '' : news ? newsText(news, teller) : quiet && !over && !state.out[seat] && turn !== seat ? t`${people[turn]?.name ?? ''} está decidiendo` : quiet && !over && state.out[seat] ? 'Sigues la partida como espectador' : '';
  const glow = news && 'tile' in news && news.tile !== undefined ? news.tile : null;
  const rolls = useMemo(() => (state.trail ?? []).filter(({ type }) => type === 'dice').length, [state.trail]);
  const sheet = { state, seat, people, mine, onMove };
  const ticking = clock && quiet ? <Seconds clock={clock} /> : null;
  const { phase } = state;
  const { classic } = rulesOf(state);
  const again = classic && Boolean(state.doubles);
  const deal = mine && classic && canOffer(state) && active(state).length > 1 && state.owner.some((owner) => owner !== null);
  const build = mine && classic && (phase === 'roll' || phase === 'manage') && citiesOf(state, seat).some((tile) => canBuild(state, seat, tile));
  const roll = mine && phase === 'roll' && state.jail[seat] === null;
  return <Ticking.Provider value={ticking}><Stage game="city" label="Tablero de VITACITY">
    <Tiles scene={scene} state={state} people={people} glow={glow} pick={[]} onOpen={(tile) => setOpen({ kind: 'tile', tile })} />
    <Center scene={scene} />
    <Dice scene={scene} turn={rolls} />
    {roll && <At x={836} y={694} className="city-tap"><button type="button" aria-label="Lanzar dados" onClick={() => onMove({ type: 'roll' })} /></At>}
    <Tokens scene={scene} people={people} />
    {news?.kind === 'build' && <At key={`${news.tile}:${news.level}`} x={836} y={470} className="city-raise"><img src={media(`build-${raised(state.rules, news.level)[news.tile % 4]}`)} alt="" /></At>}
    {say && <At key={say} x={836} y={462} className={`city-say${news && 'seat' in news && news.seat === seat ? ' is-mine' : ''}`} role="status">{say}</At>}
    {people.map((person) => <Profile key={person.seat} person={person} scene={scene} rules={state.rules} me={person.seat === seat} turn={!over && (quiet ? turn : scene.seat) === person.seat} clock={quiet ? clock : null} onOpen={() => setOpen(person.seat === seat ? { kind: 'portfolio' } : { kind: 'person', who: person.seat })} />)}
    <Coins flights={scene.flights} place={place} />
    {scene.card && <Reveal key={`${scene.card.seat}${scene.card.id}`} card={scene.card} state={state} people={people} seat={seat} />}
  </Stage>
    <CityTop state={state} scene={scene} frame={frame} onRules={() => setOpen({ kind: 'rules' })} onLog={() => setOpen({ kind: 'portfolio' })} />
    {!over && !state.out[seat] && <div className="city-acts">
      {ask && hidden === askKey && <button type="button" className="is-line" onClick={() => setHidden('')}>{{ trade: 'Ver el trato', auction: 'Ver la subasta', buy: 'Decidir compra', travel: 'Elegir destino', jail: 'Salir de la cárcel', debt: 'Juntar dinero', market: 'Negociar' }[ask]}</button>}
      {mine && phase === 'market' && !state.trade && ask !== 'market' && active(state).length > 1 && <button type="button" className="is-line" onClick={() => setOpen({ kind: 'offer' })}>Negociar</button>}
      {deal && <button type="button" className="is-line" onClick={() => setOpen({ kind: 'offer' })}>Negociar</button>}
      <button type="button" className={build ? 'is-line is-build' : 'is-line'} onClick={() => setOpen({ kind: 'portfolio' })}>{build ? 'Construir' : 'Gestionar'}</button>
      {roll && <button type="button" className="is-lime" onClick={() => onMove({ type: 'roll' })}>{again ? 'Tirar otra vez' : 'Lanzar dados'}</button>}
      {mine && !state.trade && (phase === 'manage' || phase === 'market') && <button type="button" className="is-lime" onClick={() => onMove({ type: 'end' })}>{phase === 'market' && citiesOf(state, seat).length ? 'Seguir' : 'Terminar turno'}</button>}</div>}
    {asked === 'buy' && <BuySheet {...sheet} onClose={hide} />}
    {asked === 'auction' && <AuctionSheet {...sheet} onClose={hide} />}
    {asked === 'travel' && <TravelSheet {...sheet} onClose={hide} />}
    {asked === 'jail' && <JailSheet {...sheet} onClose={hide} />}
    {asked === 'debt' && <PortfolioSheet {...sheet} onClose={hide} />}
    {asked === 'market' && <OfferSheet {...sheet} onClose={hide} />}
    {asked === 'trade' && <TradeSheet key={state.count} {...sheet} onClose={hide} />}
    {open?.kind === 'tile' && <TileSheet {...sheet} tile={open.tile} onClose={() => setOpen(null)} />}
    {open?.kind === 'person' && <PersonSheet {...sheet} who={open.who} onClose={() => setOpen(null)} />}
    {open?.kind === 'portfolio' && <PortfolioSheet {...sheet} onClose={() => setOpen(null)} />}
    {open?.kind === 'offer' && <OfferSheet key={state.count} {...sheet} onClose={() => setOpen(null)} />}
    {open?.kind === 'rules' && <Panel wide title={t`Modo ${translate(CITY_MODES[state.goal as CityRounds] ?? 'Express')}`} onClose={() => setOpen(null)}><ol className="city-rules">{(classic ? RULES.city : CITY_RULES_BEFORE).map((rule) => <li key={rule}>{rule}</li>)}</ol></Panel>}
  </Ticking.Provider>;
}
