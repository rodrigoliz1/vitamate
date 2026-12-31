import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronBack, closeOutline, ellipsisHorizontal, flagOutline, helpCircleOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { t, type Cue, type Flight, type GameId, type Show, type Step } from '@vitamate/domain';
import { Isotype, Lockup } from '../brand/Logo';
import { reducedMotion } from '../components/Celebration';
import { workoutHaptics } from '../services/workoutActivity';
import { RULES } from './rules';
import { setSound, sound, soundOn } from './sound';
import { Face, type Player } from './Face';
import './stage.css';

/** Las mesas se dibujan sobre una hoja de 1672 × 941: cada pieza dice en qué punto de esa hoja va. */
const WIDE = 1672;
const HIGH = 941;
interface Room { /** Pantalla completa. */ width: number; height: number; /** Lo que mide la mesa dentro de ella. */ w: number; h: number; u: number; sx: number; sideways: boolean }
const RoomContext = createContext<Room>({ width: WIDE, height: HIGH, w: WIDE, h: HIGH, u: 1, sx: 1, sideways: false });
export const useRoom = () => useContext(RoomContext);
export interface Point { x: number; y: number }
const native = Capacitor.getPlatform() === 'ios';

/** La pantalla de la mesa: siempre acostada. Con el teléfono de pie, la mesa se dibuja girada. */
export function StageScreen({ game, children }: { game: GameId; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number; pad: [number, number, number] } | null>(null);
  // En iPhone la pantalla se acuesta sola: se le da un momento antes de girar el dibujo.
  const [patient, setPatient] = useState(native);
  useEffect(() => { const timer = window.setTimeout(() => setPatient(false), 1_400); return () => window.clearTimeout(timer); }, []);
  useLayoutEffect(() => {
    const box = outer.current;
    if (!box) return undefined;
    const measure = () => { const style = getComputedStyle(box); const [side, top, bottom] = [Math.max(parseFloat(style.paddingLeft), parseFloat(style.paddingRight)), parseFloat(style.paddingTop), parseFloat(style.paddingBottom)]; setSize({ width: box.clientWidth, height: box.clientHeight, pad: [side || 0, top || 0, bottom || 0] }); };
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    measure();
    return () => watch.disconnect();
  }, []);
  const room = useMemo<Room | null>(() => {
    if (!size?.width || !size.height) return null;
    const sideways = !patient && size.height > size.width && size.width < 700;
    const [width, height] = sideways ? [size.height, size.width] : [size.width, size.height];
    const side = Math.max(0, (sideways ? Math.max(size.pad[1], size.pad[2]) : size.pad[0]) - 18);
    const low = sideways ? 0 : Math.max(0, size.pad[2] - 14);
    const h = Math.min(height - low, (width - side * 2) / (WIDE / HIGH * .9));
    const w = Math.min(width - side * 2, h * WIDE / HIGH * 1.16);
    return { width, height, w, h, u: h / HIGH, sx: w / WIDE, sideways };
  }, [size, patient]);
  return <div ref={outer} className={`stage-screen is-${game}`}>{room && <RoomContext.Provider value={room}><div className={`stage-turn${room.sideways ? ' is-sideways' : ''}${room.sx / room.u < 1.12 ? ' is-tight' : ''}`} style={{ width: room.width, height: room.height, ...(room.sideways ? { transform: `translateX(${room.height}px) rotate(90deg)` } : {}), '--u': `${room.u}px`, '--sx': `${room.sx}px` } as CSSProperties}><i className="stage-room" aria-hidden="true" />{children}</div></RoomContext.Provider>}</div>;
}
const SetContext = createContext({ ready: true });
/** La mesa misma, centrada. `data-stage` es la referencia para arrastrar. */
export function Stage({ game, label, onTap, children }: { game: string; label: string; onTap?: () => void; children: ReactNode }) {
  const { w, h, width, height } = useRoom();
  // Al volver a una partida, lo que ya estaba en la mesa aparece en su lugar.
  const [set] = useState<{ ready: boolean }>({ ready: false });
  useEffect(() => { set.ready = true; return () => { set.ready = false; }; }, [set]);
  const above = Math.max(0, (height - h) / 2 - 20);
  return <SetContext.Provider value={set}><section data-stage className={`mesa is-${game}`} aria-label={label} style={{ top: above, width: w, height: h, '--bleed': `${(width - w) / 2}px`, '--rise': `${above}px` } as CSSProperties} onPointerDown={onTap}><i className="stage-felt" aria-hidden="true" />{children}</section></SetContext.Provider>;
}
/** Algo fijo en un punto de la mesa. */
export function At({ x, y, className = '', style, children, ...rest }: Point & { className?: string; style?: CSSProperties; children?: ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, 'style' | 'className'>) {
  const { u, sx } = useRoom();
  return <div {...rest} className={`stage-at ${className}`} style={{ left: x * sx, top: y * u, ...style }}>{children}</div>;
}

const GLIDE = 'cubic-bezier(.22,.72,.24,1)';
/** Una carta física: viaja desde donde estaba y se voltea por sus dos caras. */
export function Piece({ x, y, width, ratio = 1.3, turn = 0, scale = 1, from, up, front, back, z = 1, gone, dim, glow, flight = 470, className = '', children }: Point & { width: number; ratio?: number; turn?: number; scale?: number; /** De dónde sale al aparecer. */ from?: (Point & { turn?: number; scale?: number }) | null; up: boolean; front: ReactNode; back: ReactNode; z?: number; gone?: boolean; dim?: boolean; glow?: boolean; flight?: number; className?: string; children?: ReactNode }) {
  const { u, sx } = useRoom();
  const table = useContext(SetContext);
  const node = useRef<HTMLDivElement>(null);
  const sides = useRef<HTMLSpanElement>(null);
  const place = (at: Point & { turn?: number; scale?: number }) => `translate3d(${(at.x * sx).toFixed(2)}px, ${(at.y * u).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${at.turn ?? 0}deg) scale(${at.scale ?? 1})`;
  const rest = place({ x, y, turn, scale });
  useLayoutEffect(() => {
    if (!from || !table.ready || reducedMotion()) return;
    node.current?.animate([{ transform: place({ scale: .72, turn: -28, ...from }) }, { transform: rest }], { duration: flight, easing: GLIDE });
    // Llega tapada y se voltea al final del viaje.
    if (up) sides.current?.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: .5 }, { transform: 'rotateY(0deg)' }], { duration: flight + 260, easing: 'ease-in-out' });
    // sólo al aparecer: después se mueve con la transición
  }, []);
  return <div ref={node} className={`piece${gone ? ' is-gone' : ''}${dim ? ' is-dim' : ''}${glow ? ' is-glow' : ''} ${className}`} style={{ width: width * u, height: width * ratio * u, zIndex: z, transform: rest }}><span ref={sides} className={`piece-sides${up ? ' is-up' : ''}`}><span className="piece-front">{front}</span><span className="piece-back">{back}</span></span>{children}</div>;
}

/** Un número que espera a que lleguen las fichas antes de crecer. */
export function useLate(value: number, wait = 380): number {
  const [seen, setSeen] = useState(value);
  useEffect(() => { if (value <= seen || reducedMotion()) { setSeen(value); return undefined; } const timer = window.setTimeout(() => setSeen(value), wait); return () => window.clearTimeout(timer); }, [value, wait, seen]);
  return value < seen ? value : seen;
}

/** Un valor que se cree hasta que la pieza terminó de moverse. */
export function useSettled(value: number, wait = 620, first = value): number {
  const [seen, setSeen] = useState(first);
  useEffect(() => { const timer = window.setTimeout(() => setSeen(value), value < seen ? 0 : wait); return () => window.clearTimeout(timer); }, [value, wait, seen]);
  return seen;
}

// ---------- Fichas ----------

export type Tone = 'black' | 'lime' | 'white';
/** Una torre de fichas vista de lado, con la V en la de arriba. */
function Tower({ tone, count, x }: { tone: Tone; count: number; x: number }) {
  const top = 74 - (count - 1) * 8;
  return <g className={`chip-tower is-${tone}`} transform={`translate(${x} 0)`}><ellipse className="tower-shade" cx="25" cy="84" rx="25" ry="10" />
    {Array.from({ length: count }, (_, index) => { const y = 74 - index * 8; return <g key={index}><path className="tower-body" d={`M1 ${y}v7c0 6 11 10 24 10s24-4 24-10v-7z`} /><path className="tower-mark" d={`M9 ${y + 6}v8l7 2v-8zM33 ${y + 8}v8l7-2v-8z`} /></g>; })}
    <ellipse className="tower-top" cx="25" cy={top} rx="24" ry="11" /><ellipse className="tower-notch" cx="25" cy={top} rx="20.500" ry="9" pathLength="16" /><ellipse className="tower-face" cx="25" cy={top} rx="15.500" ry="6.800" /><path className="tower-v" d={`M18.500 ${top - 3}l6.500 6 6.500-6`} /></g>;
}
/** Entre más vale, más altas las torres. */
export function Pile({ chips, base, wide = 100, max = 6 }: { chips: number; base: number; wide?: number; max?: number }) {
  const { u } = useRoom();
  if (chips <= 0) return null;
  const size = Math.max(0, Math.log2(Math.max(1, chips / Math.max(1, base))));
  const high = (share: number) => Math.max(1, Math.min(max, Math.round(size * share)));
  const towers: Array<[Tone, number]> = size < 1.5 ? [['white', high(1)]] : size < 3.5 ? [['lime', high(.7)], ['white', high(.5)]] : [['black', high(.62)], ['lime', high(.8)], ['white', high(.42)]];
  const width = towers.length * 50;
  return <svg className="pile" viewBox={`0 ${64 - max * 8} ${width} ${32 + max * 8}`} style={{ width: wide * u * towers.length / 3 }} aria-hidden="true">{towers.map(([tone, count], index) => <Tower key={tone} tone={tone} count={count} x={index * 50} />)}</svg>;
}
/** Ficha vista de frente, para apostar y para volar. */
export const Coin = ({ tone }: { tone: Tone }) => <svg viewBox="0 0 48 48" className={`flat-chip is-${tone}`} aria-hidden="true"><circle className="flat-body" cx="24" cy="24" r="23" /><circle className="flat-notch" cx="24" cy="24" r="19.500" pathLength="16" /><circle className="flat-face" cx="24" cy="24" r="14.500" /><path className="flat-v" d="M17 18.500l7 11 7-11" /></svg>;
const TONES: Tone[] = ['black', 'lime', 'white'];
/** Las fichas que van cruzando la mesa. Cada viaje vive por su cuenta, aunque la mesa ya vaya en el paso que sigue. */
export function Flights({ flights, place }: { flights: Flight[]; place(name: string): Point }) {
  const { u, sx } = useRoom();
  const layer = useRef<HTMLDivElement>(null);
  const sent = useRef(new Set<string>());
  useLayoutEffect(() => {
    if (reducedMotion()) return;
    for (const { id, from, to } of flights) {
      if (sent.current.has(id)) continue;
      sent.current.add(id);
      const [a, b] = [place(from), place(to)];
      layer.current?.querySelectorAll<HTMLElement>('.stage-stock > *').forEach((node, index) => {
        const copy = node.cloneNode(true) as HTMLElement;
        copy.classList.add('stage-flying');
        layer.current!.append(copy);
        const at = (point: Point, lift = 0) => `translate3d(${point.x * sx + (index - 1) * 9 * u}px, ${point.y * u - lift * u - index * 5 * u}px, 0) translate(-50%, -50%)`;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        copy.animate([{ transform: `${at(a)} rotate(0deg)`, opacity: 0 }, { opacity: 1, offset: .1 }, { transform: `${at(mid, 34)} rotate(110deg)`, offset: .5 }, { opacity: 1, offset: .88 }, { transform: `${at(b)} rotate(200deg)`, opacity: 0 }], { duration: 480, delay: index * 65, easing: 'cubic-bezier(.35,.6,.35,1)', fill: 'both' }).finished.catch(() => undefined).finally(() => copy.remove());
      });
    }
  }, [flights, place, sx, u]);
  return <div ref={layer} className="stage-flights" aria-hidden="true"><i className="stage-stock">{TONES.map((tone) => <Coin key={tone} tone={tone} />)}</i></div>;
}

// ---------- Contar lo que pasó ----------

const CUES: Record<Cue, () => void> = { card: () => sound('card'), flip: () => sound('flip'), chip: () => sound('chip'), collect: () => sound('stack'), knock: () => sound('knock'), fold: () => sound('slide'), win: () => sound('gain'), bad: () => sound('bad'), hit: () => sound('take'), vita: () => sound('turn'), ...Object.fromEntries((['cityTurn', 'cityDice', 'cityStep', 'cityBuy', 'cityCoins', 'cityRent', 'cityBank', 'cityPot', 'cityCard', 'cityDeal', 'cityBuild', 'cityJail', 'cityFree', 'cityGavel', 'cityBid', 'cityBroke'] as const).map((cue) => [cue, () => sound(cue)])) as Record<Extract<Cue, `city${string}`>, () => void> };
interface Tellable { trail?: Array<{ n: number }>; told?: number; count: number }
interface View<S> { scene: S; /** Hasta qué evento se ha contado; -1 mientras se cuenta. */ calm: number; pause: boolean }
/**
 * La mesa va contando los eventos uno por uno, a paso de mesa. `quiet` dice cuándo ya se vio todo: hasta entonces nadie juega.
 * Si se entra a media partida, o la pantalla estuvo oculta, se muestra directo como va.
 */
export function useShow<S extends { flights: Flight[]; sweep: boolean }, G extends Tellable, E>(show: Show<S, G, E>, state: G, seat: number, hurry: (scene: S) => boolean): { scene: S; quiet: boolean; pause: boolean; skip(): void } {
  const now = useRef(state);
  now.current = state;
  const goal = state.told ?? 0;
  const fresh = state.count === 0 && goal > 0 && !document.hidden;
  const [view, setView] = useState<View<S>>(() => fresh ? { scene: show.empty(state), calm: -1, pause: false } : { scene: show.scene(state), calm: goal, pause: false });
  const line = useRef<{ told: number; events: Array<E & { n: number }>; steps: Array<Step<S>>; scene: S; timer: number; busy: boolean; pause: boolean }>({ told: fresh ? 0 : goal, events: [], steps: [], scene: view.scene, timer: 0, busy: false, pause: false });
  const settle = useCallback(() => { const item = line.current; window.clearTimeout(item.timer); Object.assign(item, { told: now.current.told ?? 0, events: [], steps: [], scene: show.scene(now.current), busy: false, pause: false }); setView({ scene: item.scene, calm: item.told, pause: false }); }, [show]);
  const next = useCallback(() => {
    const item = line.current;
    while (!item.steps.length && item.events.length) item.steps = show.steps(item.scene, item.events.shift()!, seat);
    const step = item.steps.shift();
    if (!step) { item.busy = false; item.pause = false; setView({ scene: item.scene, calm: item.told, pause: false }); return; }
    item.busy = true;
    item.scene = step.scene;
    item.pause = Boolean(step.pause);
    if (step.cue) CUES[step.cue]();
    setView({ scene: step.scene, calm: -1, pause: item.pause });
    // Si ya no juegas esta mano, o se juntaron varias jugadas, la mesa va más ligera.
    const pace = (hurry(step.scene) ? .62 : 1) * (item.events.length > 14 ? .55 : 1) * (reducedMotion() ? .7 : 1);
    item.timer = window.setTimeout(next, step.hold * pace);
  }, [show, seat, hurry]);
  useLayoutEffect(() => {
    const item = line.current;
    if (goal === item.told) return;
    const news = (now.current.trail ?? []).filter(({ n }) => n > item.told) as Array<E & { n: number }>;
    if (document.hidden || goal < item.told || news.length !== goal - item.told) { settle(); return; }
    item.told = goal;
    item.events.push(...news);
    if (!item.busy) next();
    // cada estado nuevo trae sus eventos
  }, [state]);
  useEffect(() => {
    const wake = () => { if (!document.hidden && line.current.busy) settle(); };
    document.addEventListener('visibilitychange', wake);
    return () => { document.removeEventListener('visibilitychange', wake); };
  }, [settle]);
  // Si la mesa se desmonta y vuelve, la cola sigue donde iba: nunca se queda a medias sin reloj.
  useEffect(() => { const item = line.current; if (item.busy && !item.timer) next(); return () => { window.clearTimeout(item.timer); item.timer = 0; }; }, [next]);
  const skip = useCallback(() => { const item = line.current; if (!item.busy || !item.pause) return; window.clearTimeout(item.timer); next(); }, [next]);
  return { scene: view.scene, quiet: view.calm === goal, pause: view.pause, skip };
}

// ---------- Personas ----------

/** Hasta qué hora tiene quien juega, y cuántos segundos son en total. */
export interface Clock { until: number; of: number }
/** El aro que se va vaciando. Se dibuja con lo que de verdad queda cuando aparece. */
export function TurnRing({ clock }: { clock: Clock }) {
  const [left] = useState(() => Math.max(1, Math.min(clock.of, (clock.until - Date.now()) / 1_000)));
  return <svg className="sitter-clock" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" pathLength="100" style={{ '--from': 100 - left / clock.of * 100, animationDuration: `${left}s` } as CSSProperties} /></svg>;
}

/** Cuenta atrás en segundos, para lo que se decide contra reloj. */
export function Seconds({ clock }: { clock: Clock }) {
  const left = () => Math.max(0, Math.min(Math.ceil(clock.of), Math.ceil((clock.until - Date.now()) / 1_000)));
  const [seen, setSeen] = useState(left);
  useEffect(() => { setSeen(left()); const timer = window.setInterval(() => setSeen(left()), 500); return () => window.clearInterval(timer); /* sólo cambia con el turno */ }, [clock.until]);
  return <span className={`turn-seconds${seen <= 5 ? ' is-short' : ''}`} role="timer">{seen} s</span>;
}
/** Quién está sentado: su cara, su nombre, lo que trae y si le toca. */
export function Sitter({ player, me, x, y, value, icon, turn, out, won, dealer, note, tone = '', flip, clock, size = 112 }: Point & { player: Player; me: boolean; value?: ReactNode; icon?: ReactNode; turn: boolean; out?: boolean; won?: boolean; dealer?: boolean; note?: string; tone?: string; /** El nombre va a la izquierda. */ flip?: boolean; /** Segundos que quedan para jugar y cuántos son en total. */ clock?: Clock | null; size?: number }) {
  const { u } = useRoom();
  const face = Math.round(size * u);
  return <At x={x} y={y} className={`sitter${me ? ' is-me' : ''}${turn ? ' is-turn' : ''}${out ? ' is-out' : ''}${won ? ' is-won' : ''}${flip ? ' is-flip' : ''}`} style={{ '--face': `${face}px` } as CSSProperties} data-seat={player.seat}>
    <span className="sitter-tag"><strong translate="no">{me ? 'Tú' : player.name}</strong>{value !== undefined && <span>{icon}{value}</span>}</span>
    <span className="sitter-face"><Face player={player} size={face} />{turn && clock && <TurnRing key={clock.until} clock={clock} />}{dealer && <b className="sitter-dealer" aria-label="Reparte">D</b>}</span>
    {note && <em key={note} className={`sitter-note ${tone}`}>{note}</em>}</At>;
}
/** Los demás, en el orden en que juegan después de ti: la mesa corre como el reloj. */
export const around = (players: Player[], seat: number): Player[] => players.filter((player) => player.seat !== seat).sort((a, b) => (a.seat - seat + players.length) % players.length - (b.seat - seat + players.length) % players.length);

// ---------- Marco ----------

export interface Frame { onExit(): void; onQuit?: () => void; quit: string; /** Con quién se juega, o qué se apuesta. */ about: string }
export function StageTop({ game, name, pill, frame }: { game: GameId; name: string; pill: ReactNode; frame: Frame }) {
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState(false);
  const [on, setOn] = useState(soundOn);
  return <><header className="stage-top"><button type="button" className="stage-back" aria-label="Salir" onClick={frame.onExit}><IonIcon icon={chevronBack} aria-hidden="true" /></button>
    <h1>{game === 'cards' ? <Isotype className="stage-mark" /> : <Lockup className="stage-lockup" />}<span translate="no">{name}</span></h1><small>{frame.about}</small>
    <span className="stage-pill">{pill}</span><button type="button" className="stage-back" aria-label="Opciones del juego" aria-expanded={open} onClick={() => setOpen(!open)}><IonIcon icon={ellipsisHorizontal} aria-hidden="true" /></button>
    {open && <><button type="button" className="stage-away" aria-label="Cerrar" onClick={() => setOpen(false)} /><div className="stage-menu" role="menu" onClick={() => setOpen(false)}><button type="button" role="menuitem" onClick={() => setRules(true)}><IonIcon icon={helpCircleOutline} />Cómo se juega</button><button type="button" role="menuitem" onClick={() => { setSound(!on); setOn(!on); }}><IonIcon icon={on ? volumeHighOutline : volumeMuteOutline} />{on ? 'Quitar sonido' : 'Poner sonido'}</button>{frame.onQuit && <button type="button" role="menuitem" className="is-danger" onClick={frame.onQuit}><IonIcon icon={flagOutline} />{frame.quit}</button>}</div></>}</header>
    {rules && <div className="stage-ask" role="dialog" aria-modal="true" aria-label={t`Cómo se juega ${name}`}><div className="stage-rules"><header><h2>Cómo se juega</h2><button type="button" className="stage-back" aria-label="Cerrar" onClick={() => setRules(false)}><IonIcon icon={closeOutline} /></button></header><ol>{RULES[game].map((rule) => <li key={rule}>{rule}</li>)}</ol></div></div>}</>;
}
/** Una pregunta sobre la mesa. */
export function StageAsk({ open, title, text, yes, no, danger, onYes, onNo }: { open: boolean; title: string; text: string; yes: string; no: string; danger?: boolean; onYes(): void; onNo(): void }) {
  if (!open) return null;
  return <div className="stage-ask" role="alertdialog" aria-modal="true" aria-label={title}><div className="stage-question"><h2>{title}</h2>{text && <p>{text}</p>}<footer><button type="button" onClick={onNo}>{no}</button><button type="button" className={danger ? 'is-danger' : 'is-lime'} onClick={() => { onNo(); onYes(); }}>{yes}</button></footer></div></div>;
}

const REACH = 34;
/** Arrastrar una pieza hasta `target`. Un toque sin mover sigue siendo un toque; si se suelta fuera, regresa. */
export function dragTo(target: string, sideways: boolean, onDrop: () => void): { onPointerDown(event: ReactPointerEvent<HTMLElement>): void } {
  return { onPointerDown: (event) => {
    if (event.button !== 0) return;
    const node = event.currentTarget.closest<HTMLElement>('.piece') ?? event.currentTarget;
    const root = node.closest<HTMLElement>('[data-stage]');
    const goal = root?.querySelector<HTMLElement>(target);
    if (!root || !goal) return;
    const { pointerId, clientX: x0, clientY: y0 } = event;
    let moving = false;
    let over = false;
    const move = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const [dx, dy] = [now.clientX - x0, now.clientY - y0];
      if (!moving) { if (Math.hypot(dx, dy) < 9) return; moving = true; node.setPointerCapture(pointerId); node.dataset.dragged = ''; root.dataset.dragging = ''; }
      // Con la mesa girada, lo que en la pantalla baja, en la mesa va a la derecha.
      node.style.translate = sideways ? `${dy}px ${-dx}px` : `${dx}px ${dy}px`;
      const box = goal.getBoundingClientRect();
      const inside = now.clientX > box.left - REACH && now.clientX < box.right + REACH && now.clientY > box.top - REACH && now.clientY < box.bottom + REACH;
      if (inside !== over) { over = inside; if (inside) { goal.dataset.over = ''; workoutHaptics.tap(); } else delete goal.dataset.over; }
    };
    const end = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      for (const [name, hear] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]] as const) window.removeEventListener(name, hear);
      if (!moving) return;
      const way = node.style.translate;
      node.style.translate = '';
      delete node.dataset.dragged; delete root.dataset.dragging; delete goal.dataset.over;
      const still = (click: Event) => { click.stopPropagation(); click.preventDefault(); };
      node.addEventListener('click', still, true);
      window.setTimeout(() => node.removeEventListener('click', still, true), 60);
      // Desde donde se soltó sigue su camino: al centro si se jugó, o de vuelta a la mano.
      if (!reducedMotion()) node.animate([{ translate: way }, { translate: '0px 0px' }], { duration: 380, easing: GLIDE });
      if (over && now.type === 'pointerup') onDrop();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  } };
}
export const amountText = (chips: number): string => Math.round(chips).toLocaleString('es-MX');
