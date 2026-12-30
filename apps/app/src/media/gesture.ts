import { useEffect, useRef, type RefObject } from 'react';

/** Cambio desde el último movimiento. `x` y `y` son el centro de los dedos en la pantalla. */
export interface Move { dx: number; dy: number; scale: number; rotation: number; x: number; y: number; fingers: number }
export interface GestureHandlers {
  onStart?(event: PointerEvent, fingers: number): void;
  onMove?(move: Move): void;
  /** `moved`: distancia total; `held`: milisegundos; velocidad en px por segundo. */
  onEnd?(end: { moved: number; held: number; x: number; y: number; vx: number; vy: number; cancelled: boolean }): void;
  /** Rueda o pellizco del trackpad. */
  onWheel?(factor: number, x: number, y: number): void;
}

/** Arrastre, pellizco y giro con uno o dos dedos, siempre pegado a la mano. */
export function useGesture(target: RefObject<HTMLElement | null>, handlers: GestureHandlers, active = true): void {
  const current = useRef(handlers);
  current.current = handlers;
  useEffect(() => {
    const element = target.current;
    if (!element || !active) return undefined;
    const points = new Map<number, { x: number; y: number }>();
    let last = { x: 0, y: 0, distance: 0, angle: 0 };
    let start = { x: 0, y: 0, at: 0 };
    let moved = 0;
    let trail: Array<{ x: number; y: number; at: number }> = [];
    const read = () => {
      const [a, b] = [...points.values()];
      if (!a) return last;
      if (!b) return { x: a.x, y: a.y, distance: 0, angle: 0 };
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
    };
    const down = (event: PointerEvent) => {
      if (event.button > 0 || points.size === 2) return;
      try { element.setPointerCapture(event.pointerId); } catch { /* el dedo ya se levantó */ }
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      last = read();
      if (points.size === 1) { start = { x: last.x, y: last.y, at: performance.now() }; moved = 0; trail = []; } else moved = Math.max(moved, 99);
      current.current.onStart?.(event, points.size);
    };
    const move = (event: PointerEvent) => {
      if (!points.has(event.pointerId)) return;
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const next = read();
      const both = points.size === 2 && last.distance > 0;
      let rotation = both ? next.angle - last.angle : 0;
      if (rotation > 180) rotation -= 360; else if (rotation < -180) rotation += 360;
      moved = Math.max(moved, Math.hypot(next.x - start.x, next.y - start.y));
      trail = [...trail.slice(-5), { x: next.x, y: next.y, at: performance.now() }];
      current.current.onMove?.({ dx: next.x - last.x, dy: next.y - last.y, scale: both ? next.distance / last.distance : 1, rotation, x: next.x, y: next.y, fingers: points.size });
      last = next;
    };
    const up = (event: PointerEvent) => {
      if (!points.delete(event.pointerId)) return;
      const end = last;
      last = read();
      if (points.size) return;
      const first = trail.find(({ at }) => performance.now() - at < 90);
      const time = first ? Math.max(8, performance.now() - first.at) / 1_000 : 1;
      current.current.onEnd?.({ moved, held: performance.now() - start.at, x: end.x, y: end.y, vx: first ? (end.x - first.x) / time : 0, vy: first ? (end.y - first.y) / time : 0, cancelled: event.type === 'pointercancel' });
    };
    const wheel = (event: WheelEvent) => { if (!current.current.onWheel) return; event.preventDefault(); current.current.onWheel(Math.exp(-event.deltaY * (event.ctrlKey ? .01 : .0022)), event.clientX, event.clientY); };
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('wheel', wheel);
    };
  }, [target, active]);
}
