import { reducedMotion } from '../components/Celebration';

/** Un lugar de la mesa: el selector de lo que hay ahí, o el rectángulo donde estaba. */
type Spot = string | DOMRect | null | undefined;
const boxOf = (root: HTMLElement, spot: Spot): DOMRect | null => typeof spot === 'string' ? root.querySelector(spot)?.getBoundingClientRect() ?? null : spot ?? null;
export const copyOf = (root: HTMLElement | null, selector: string) => (): HTMLElement => (root?.querySelector(selector)?.cloneNode(true) as HTMLElement | undefined) ?? document.createElement('span');

interface Flight { delay?: number; time?: number; /** Cuánto sube a medio camino. */ arc?: number; spin?: number; fade?: boolean; }
/** Lleva una pieza de un lugar a otro por encima de la mesa. */
export function fly(root: HTMLElement | null, from: Spot, to: Spot, node: () => HTMLElement, { delay = 0, time = 380, arc = 0, spin = -8, fade = false }: Flight = {}): void {
  if (!root || reducedMotion()) return;
  const [a, b] = [boxOf(root, from), boxOf(root, to)];
  if (!a?.width || !b) return;
  const home = root.getBoundingClientRect();
  const piece = node();
  piece.classList.add('table-flying');
  root.append(piece);
  const at = (x: number, y: number) => `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  const [ax, ay, bx, by] = [a.left + a.width / 2 - home.left, a.top + a.height / 2 - home.top, b.left + b.width / 2 - home.left, b.top + b.height / 2 - home.top];
  piece.animate([
    { transform: `${at(ax, ay)} rotate(${spin}deg) scale(.8)`, opacity: 0 }, { opacity: 1, offset: .12 },
    { transform: `${at((ax + bx) / 2, (ay + by) / 2 - arc)} rotate(${spin / 2}deg) scale(1.08)`, offset: .5 }, { opacity: 1, offset: .86 },
    { transform: `${at(bx, by)} rotate(0deg) scale(1)`, opacity: fade ? 0 : 1 },
  ], { duration: time, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' }).finished.catch(() => undefined).finally(() => piece.remove());
}
