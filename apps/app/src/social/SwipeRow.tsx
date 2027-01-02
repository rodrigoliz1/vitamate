import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { workoutHaptics } from '../services/workoutActivity';

const WIDTH = 92;
const WIDE = 148;
const SETTLE = 'transform 300ms cubic-bezier(.32, .72, 0, 1)';

/** Deslizar a la izquierda descubre «Eliminar»; el primer toque pregunta y el segundo borra. */
export function SwipeRow({ open, onOpen, onDelete, children }: { open: boolean; onOpen(open: boolean): void; onDelete(): void; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const gesture = useRef({ on: false, side: false, x: 0, y: 0, from: 0, dx: 0, at: 0, speed: 0 });
  /** El toque con el que termina un deslizamiento no abre el aviso. */
  const moved = useRef(false);
  const [sure, setSure] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const rest = open ? sure ? -WIDE : -WIDTH : 0;
  const place = (x: number, animate: boolean) => { if (!face.current) return; face.current.style.transition = animate ? SETTLE : 'none'; face.current.style.transform = x ? `translate3d(${x}px, 0, 0)` : ''; };
  useEffect(() => { place(rest, true); }, [rest]);
  useEffect(() => { if (!open) setSure(false); }, [open]);

  const down = (event: ReactPointerEvent) => { moved.current = false; gesture.current = { on: event.isPrimary, side: false, x: event.clientX, y: event.clientY, from: rest, dx: rest, at: event.timeStamp, speed: 0 }; };
  const move = (event: ReactPointerEvent) => {
    const now = gesture.current;
    if (!now.on) return;
    const dx = event.clientX - now.x;
    const dy = event.clientY - now.y;
    if (!now.side) {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx) || (dx > 0 && !now.from)) { now.on = false; return; }
      now.side = true;
      moved.current = true;
      face.current?.setPointerCapture(event.pointerId);
    }
    const wanted = Math.min(0, now.from + dx);
    const next = wanted < -WIDE ? -WIDE + (wanted + WIDE) * .3 : wanted;
    const time = event.timeStamp - now.at;
    if (time > 0) now.speed = (next - now.dx) / time;
    now.at = event.timeStamp;
    now.dx = next;
    place(next, false);
  };
  const up = () => {
    const now = gesture.current;
    if (!now.on || !now.side) { now.on = false; return; }
    now.on = false;
    // Cuenta a dónde iba el dedo, no sólo dónde se soltó.
    const shows = now.dx + now.speed * 160 < -WIDTH / 2;
    if (shows === open) { place(rest, true); return; }
    if (shows) workoutHaptics.tap();
    onOpen(shows);
  };
  const remove = () => {
    if (!sure) { workoutHaptics.tap(); setSure(true); return; }
    const element = row.current;
    if (!element || leaving) return;
    setLeaving(true);
    workoutHaptics.done();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onDelete(); return; }
    element.animate([{ height: `${element.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 240, easing: 'cubic-bezier(.32, .72, 0, 1)', fill: 'forwards' }).onfinish = onDelete;
  };
  return <div ref={row} className={`swipe-row${open ? ' is-open' : ''}`}>
    <button type="button" className={`swipe-delete${sure ? ' is-sure' : ''}`} style={{ width: WIDE }} tabIndex={open ? 0 : -1} aria-hidden={!open} onClick={remove}><span style={{ width: sure ? WIDE : WIDTH }}>{sure ? '¿Seguro? Eliminar' : 'Eliminar'}</span></button>
    <div ref={face} className="swipe-face" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={(event) => { if (!moved.current && !open) return; event.preventDefault(); event.stopPropagation(); if (!moved.current) onOpen(false); moved.current = false; }}>{children}</div>
  </div>;
}
