import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { IonIcon } from '@ionic/react';
import { hourglassOutline } from 'ionicons/icons';
import { useMotion } from '../media/spring';
import { workoutHaptics } from '../services/workoutActivity';

const REACH = 96;
/**
 * Seguir deslizando cuando ya no hay más mensajes enciende o apaga el chat temporal.
 * Vale pasando el final y también jalando hacia abajo desde el principio. La lista está
 * anclada abajo: su final es scrollTop 0 y hacia arriba es negativo.
 */
export function usePullToToggle(list: RefObject<HTMLDivElement>, enabled: boolean, onToggle: () => void, onlyEnd = false): { element(on: boolean): ReactNode } {
  // El avance se pinta directo: la conversación no se vuelve a dibujar con cada movimiento del dedo.
  const [side, setSide] = useState<'end' | 'start' | null>(null);
  const [ready, setReady] = useState(false);
  const mark = useRef<HTMLDivElement | null>(null);
  const motion = useMotion((value) => mark.current?.style.setProperty('--pull', String(Math.min(1, Math.max(0, value)))), 0, .004);
  const latest = useRef(onToggle);
  latest.current = onToggle;
  useEffect(() => {
    const element = list.current;
    if (!element || !enabled) return undefined;
    let origin: { x: number; y: number } | null = null;
    let from: 'end' | 'start' | null = null;
    let amount = 0;
    const down = (event: TouchEvent) => { origin = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; from = null; amount = 0; };
    const move = (event: TouchEvent) => {
      if (!origin) return;
      const { clientX, clientY } = event.touches[0];
      const dy = clientY - origin.y;
      if (!from) {
        const atEnd = element.scrollTop >= -1;
        const atStart = element.scrollHeight + element.scrollTop - element.clientHeight <= 1;
        const next = dy < 0 && atEnd ? 'end' : dy > 0 && atStart && !onlyEnd ? 'start' : null;
        // Mientras la lista todavía se mueve, el jalón empieza a contar donde se acaba.
        if (!next) { origin = { x: clientX, y: clientY }; return; }
        if (Math.abs(clientX - origin.x) > Math.abs(dy) || Math.abs(dy) < 12) return;
        from = next;
      }
      const before = amount;
      amount = Math.max(0, Math.min(1, (from === 'end' ? -dy - 12 : dy - 12) / REACH));
      if (before < 1 && amount === 1) workoutHaptics.tap();
      if (before !== amount) { setSide(from); setReady(amount === 1); motion.set(amount); }
    };
    const up = () => { if (amount === 1) latest.current(); origin = null; from = null; amount = 0; setReady(false); motion.to(0, 0, () => setSide(null)); };
    element.addEventListener('touchstart', down, { passive: true });
    element.addEventListener('touchmove', move, { passive: true });
    element.addEventListener('touchend', up);
    element.addEventListener('touchcancel', up);
    return () => { element.removeEventListener('touchstart', down); element.removeEventListener('touchmove', move); element.removeEventListener('touchend', up); element.removeEventListener('touchcancel', up); };
  }, [list, enabled, onlyEnd, motion]);
  return { element: (on) => side && <div ref={(node) => { mark.current = node; node?.style.setProperty('--pull', String(Math.min(1, Math.max(0, motion.get())))); }} className={`chat-pull is-${side}${ready ? ' is-ready' : ''}`} role="status"><span><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength="1" strokeDasharray="1" /></svg><IonIcon icon={hourglassOutline} /></span><small>{ready ? on ? 'Suelta para salir del chat temporal' : 'Suelta para el chat temporal' : on ? 'Sigue deslizando para salir del chat temporal' : 'Sigue deslizando para el chat temporal'}</small></div> };
}

/** Vaciar el chat temporal: hay que deslizar hacia abajo y sostener. */
const PULL_DOWN = 70;
const STEADY = 44;
const WARN_MS = 1_500;
const CLEAR_MS = 5_000;
export function useHoldToClear(list: RefObject<HTMLDivElement>, enabled: boolean, onClear: () => void): ReactNode {
  /** Segundos que faltan; cero mientras no se sostiene. */
  const [left, setLeft] = useState(0);
  const latest = useRef(onClear);
  latest.current = onClear;
  useEffect(() => {
    const element = list.current;
    if (!element || !enabled) return undefined;
    let from: { x: number; y: number } | null = null;
    let steady = 0;
    let since = 0;
    let timer = 0;
    let beat = 0;
    const stop = () => { window.clearInterval(timer); timer = 0; since = 0; beat = 0; setLeft(0); };
    const tick = () => {
      const time = performance.now() - since;
      if (time < WARN_MS) return;
      const second = Math.floor((time - WARN_MS) / 1_000) + 1;
      if (second !== beat && time < CLEAR_MS) { beat = second; workoutHaptics.tap(); }
      if (time < CLEAR_MS) { setLeft(Math.ceil((CLEAR_MS - time) / 1_000)); return; }
      stop();
      from = null;
      workoutHaptics.set();
      latest.current();
    };
    const down = (event: TouchEvent) => { stop(); from = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; };
    const move = (event: TouchEvent) => {
      if (!from) return;
      const { clientX, clientY } = event.touches[0];
      const ready = clientY - from.y > PULL_DOWN && Math.abs(clientX - from.x) < clientY - from.y;
      if (!ready) { if (timer) stop(); return; }
      // Quien sólo está leyendo sigue moviendo el dedo: la cuenta empieza cuando lo sostiene.
      if (timer && Math.abs(clientY - steady) < STEADY) return;
      stop();
      steady = clientY;
      since = performance.now();
      timer = window.setInterval(tick, 50);
    };
    const up = () => { from = null; stop(); };
    element.addEventListener('touchstart', down, { passive: true });
    element.addEventListener('touchmove', move, { passive: true });
    element.addEventListener('touchend', up);
    element.addEventListener('touchcancel', up);
    return () => { stop(); element.removeEventListener('touchstart', down); element.removeEventListener('touchmove', move); element.removeEventListener('touchend', up); element.removeEventListener('touchcancel', up); };
  }, [list, enabled]);
  if (!left) return null;
  return <div className="chat-wipe" role="status"><span><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" /><circle cx="60" cy="60" r="54" pathLength="1" strokeDasharray="1" style={{ animationDuration: `${CLEAR_MS - WARN_MS}ms` }} /></svg><b>{left}</b></span><strong>Sigue así para vaciar el chat temporal</strong><small>Suelta para cancelar</small></div>;
}
