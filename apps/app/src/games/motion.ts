import type { PointerEvent as ReactPointerEvent } from 'react';
import { reducedMotion } from '../components/Celebration';
import { workoutHaptics } from '../services/workoutActivity';

/** Un lugar de la mesa: el selector de lo que hay ahí, o el rectángulo donde estaba. */
export type Spot = string | DOMRect | null | undefined;
const boxOf = (root: HTMLElement, spot: Spot): DOMRect | null => typeof spot === 'string' ? root.querySelector(spot)?.getBoundingClientRect() ?? null : spot ?? null;
export const copyOf = (root: HTMLElement | null, selector: string) => (): HTMLElement => (root?.querySelector(selector)?.cloneNode(true) as HTMLElement | undefined) ?? document.createElement('span');

interface Flight { delay?: number; time?: number; /** Cuánto sube a medio camino. */ arc?: number; spin?: number; fade?: boolean; kind?: string; nudge?: number }
/** Lleva una pieza de un lugar a otro por encima de la mesa. */
export function fly(root: HTMLElement | null, from: Spot, to: Spot, node: () => HTMLElement, { delay = 0, time = 380, arc = 0, spin = -8, fade = false, kind = '', nudge = 0 }: Flight = {}): void {
  if (!root || reducedMotion()) return;
  const [a, b] = [boxOf(root, from), boxOf(root, to)];
  if (!a?.width || !b) return;
  const home = root.getBoundingClientRect();
  const piece = node();
  piece.classList.add('table-flying');
  if (kind) piece.classList.add(kind);
  root.append(piece);
  const at = (x: number, y: number) => `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  const [ax, ay, bx, by] = [a.left + a.width / 2 - home.left, a.top + a.height / 2 - home.top, b.left + b.width / 2 - home.left + nudge, b.top + b.height / 2 - home.top - Math.abs(nudge) / 2];
  piece.animate([
    { transform: `${at(ax, ay)} rotate(${spin}deg) scale(.8)`, opacity: 0 }, { opacity: 1, offset: .12 },
    { transform: `${at((ax + bx) / 2, (ay + by) / 2 - arc)} rotate(${spin / 2}deg) scale(1.08)`, offset: .5 }, { opacity: 1, offset: .86 },
    { transform: `${at(bx, by)} rotate(0deg) scale(1)`, opacity: fade ? 0 : 1 },
  ], { duration: time, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' }).finished.catch(() => undefined).finally(() => piece.remove());
}
/** Unas fichas que cruzan la mesa, una detrás de otra. */
export function flyChips(root: HTMLElement | null, from: Spot, to: Spot, { delay = 0, count = 3 }: { delay?: number; count?: number } = {}): void {
  for (let index = 0; index < count; index += 1) fly(root, from, to, copyOf(root, `.chip-stock > :nth-child(${index % 5 + 1})`), { delay: delay + index * 70, time: 460, arc: 34, spin: 140, kind: 'is-chip', nudge: (index % 3 - 1) * 7 });
}
/** La carta sale del mazo hacia su lugar. */
export function dealFrom(deck: Element | null | undefined, node: HTMLElement, delay: number): void {
  if (!deck || reducedMotion()) return;
  const [a, b] = [deck.getBoundingClientRect(), node.getBoundingClientRect()];
  if (!a.width || !b.width) return;
  const start = `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) rotate(-150deg) scale(${Math.min(1, a.width / b.width)})`;
  node.animate([{ transform: start, opacity: 0 }, { opacity: 1, offset: .14 }, { transform: 'none', opacity: 1 }], { duration: 430, delay, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
}
export function turnOver(node: HTMLElement, delay: number): void {
  if (!reducedMotion()) node.animate([{ transform: 'perspective(600px) rotateY(92deg) scale(1.08)' }, { transform: 'none' }], { duration: 340, delay, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
}

const REACH = 26;
/** Arrastrar con el dedo o el ratón hasta `target`. Si se suelta fuera, regresa a su lugar; un toque sin mover sigue siendo un toque. */
export function dragTo(target: string, onDrop: (box: DOMRect) => void): { onPointerDown(event: ReactPointerEvent<HTMLElement>): void } {
  return { onPointerDown: (event) => {
    if (event.button !== 0) return;
    const node = event.currentTarget;
    const root = node.closest<HTMLElement>('[data-table]');
    const goal = root?.querySelector<HTMLElement>(target);
    if (!root || !goal) return;
    const { pointerId, clientX: x0, clientY: y0 } = event;
    let moving = false;
    let over = false;
    const move = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const [dx, dy] = [now.clientX - x0, now.clientY - y0];
      if (!moving) { if (Math.hypot(dx, dy) < 9) return; moving = true; node.setPointerCapture(pointerId); node.dataset.dragged = ''; root.dataset.dragging = ''; }
      node.style.translate = `${dx}px ${dy}px`;
      const box = goal.getBoundingClientRect();
      const inside = now.clientX > box.left - REACH && now.clientX < box.right + REACH && now.clientY > box.top - REACH && now.clientY < box.bottom + REACH;
      if (inside !== over) { over = inside; if (inside) { goal.dataset.over = ''; workoutHaptics.tap(); } else delete goal.dataset.over; }
    };
    const end = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      for (const [name, hear] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]] as const) window.removeEventListener(name, hear);
      if (!moving) return;
      const [box, way] = [node.getBoundingClientRect(), node.style.translate];
      node.style.translate = '';
      delete node.dataset.dragged; delete root.dataset.dragging; delete goal.dataset.over;
      // Soltar después de arrastrar no cuenta como toque.
      const quiet = (click: Event) => { click.stopPropagation(); click.preventDefault(); };
      node.addEventListener('click', quiet, true);
      window.setTimeout(() => node.removeEventListener('click', quiet, true), 60);
      if (over && now.type === 'pointerup') onDrop(box);
      else if (!reducedMotion()) node.animate([{ translate: way }, { translate: '0px 0px' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.1)' });
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  } };
}

/** Los lugares de los demás, en el orden en que juegan después de ti: la mesa corre como el reloj y tú siempre estás al sur. */
export type Place = 'w' | 'nw' | 'n' | 'ne' | 'e';
export const CARD_PLACES: Record<number, Place[]> = { 1: ['n'], 2: ['n', 'e'], 3: ['w', 'n', 'e'], 4: ['w', 'nw', 'ne', 'e'] };
export const POKER_PLACES: Record<number, Place[]> = { 1: ['n'], 2: ['nw', 'ne'], 3: ['w', 'n', 'e'], 4: ['w', 'nw', 'ne', 'e'] };
/** En blackjack el norte es de la casa. */
export const HOUSE_PLACES: Record<number, Place[]> = { 1: ['w'], 2: ['w', 'e'], 3: ['w', 'nw', 'e'], 4: ['w', 'nw', 'ne', 'e'] };
