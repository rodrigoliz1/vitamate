import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { IonIcon } from '@ionic/react';
import { hourglassOutline } from 'ionicons/icons';
import { useMotion } from '../media/spring';
import { workoutHaptics } from '../services/workoutActivity';

const REACH = 96;
/**
 * Seguir deslizando cuando ya no hay más mensajes enciende o apaga el chat temporal.
 * Sólo de abajo hacia arriba. La lista está anclada abajo: su final es scrollTop 0 y hacia
 * arriba es negativo.
 */
export function usePullToToggle(list: RefObject<HTMLDivElement>, enabled: boolean, onToggle: () => void): { element(on: boolean): ReactNode } {
  // El avance se pinta directo: la conversación no se vuelve a dibujar con cada movimiento del dedo.
  const [side, setSide] = useState<'end' | null>(null);
  const [ready, setReady] = useState(false);
  const mark = useRef<HTMLDivElement | null>(null);
  const motion = useMotion((value) => mark.current?.style.setProperty('--pull', String(Math.min(1, Math.max(0, value)))), 0, .004);
  const latest = useRef(onToggle);
  latest.current = onToggle;
  useEffect(() => {
    const element = list.current;
    if (!element || !enabled) return undefined;
    let origin: { x: number; y: number } | null = null;
    let from: 'end' | null = null;
    let amount = 0;
    const down = (event: TouchEvent) => { origin = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; from = null; amount = 0; };
    const move = (event: TouchEvent) => {
      if (!origin) return;
      const { clientX, clientY } = event.touches[0];
      const dy = clientY - origin.y;
      if (!from) {
        const atEnd = element.scrollTop >= -1;
        const next = dy < 0 && atEnd ? 'end' : null;
        // Mientras la lista todavía se mueve, el jalón empieza a contar donde se acaba.
        if (!next) { origin = { x: clientX, y: clientY }; return; }
        if (Math.abs(clientX - origin.x) > Math.abs(dy) || Math.abs(dy) < 12) return;
        from = next;
      }
      const before = amount;
      amount = Math.max(0, Math.min(1, (-dy - 12) / REACH));
      if (before < 1 && amount === 1) workoutHaptics.tap();
      if (before !== amount) { setSide(from); setReady(amount === 1); motion.set(amount); }
    };
    const up = () => { if (amount === 1) latest.current(); origin = null; from = null; amount = 0; setReady(false); motion.to(0, 0, () => setSide(null)); };
    element.addEventListener('touchstart', down, { passive: true });
    element.addEventListener('touchmove', move, { passive: true });
    element.addEventListener('touchend', up);
    element.addEventListener('touchcancel', up);
    return () => { element.removeEventListener('touchstart', down); element.removeEventListener('touchmove', move); element.removeEventListener('touchend', up); element.removeEventListener('touchcancel', up); };
  }, [list, enabled, motion]);
  return { element: (on) => side && <div ref={(node) => { mark.current = node; node?.style.setProperty('--pull', String(Math.min(1, Math.max(0, motion.get())))); }} className={`chat-pull is-${side}${ready ? ' is-ready' : ''}`} role="status"><span><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength="1" strokeDasharray="1" /></svg><IonIcon icon={hourglassOutline} /></span><small>{ready ? on ? 'Suelta para salir del chat temporal' : 'Suelta para el chat temporal' : on ? 'Sigue deslizando para salir del chat temporal' : 'Sigue deslizando para el chat temporal'}</small></div> };
}

/** Vaciar el chat temporal: deslizar hacia abajo y no soltar. */
const PULL_DOWN = 48;
/** Regresar el dedo cancela; un temblor no. */
const KEEP_DOWN = 20;
/** Quien sólo está leyendo suelta antes de esto. */
const WARN_MS = 450;
export const CLEAR_MS = 5_000;
export function useHoldToClear(list: RefObject<HTMLDivElement>, enabled: boolean, onClear: () => void): ReactNode {
  /** Segundos que faltan; cero mientras no se sostiene. */
  const [left, setLeft] = useState(0);
  const latest = useRef(onClear);
  latest.current = onClear;
  useEffect(() => {
    const element = list.current;
    if (!element || !enabled) return undefined;
    let from: { x: number; y: number } | null = null;
    let since = 0;
    let timer = 0;
    let beat = 0;
    const stop = () => { window.clearInterval(timer); timer = 0; since = 0; beat = 0; setLeft(0); };
    const tick = () => {
      const time = performance.now() - since;
      if (time < WARN_MS) return;
      if (time >= CLEAR_MS) { stop(); from = null; workoutHaptics.set(); latest.current(); return; }
      const second = Math.ceil((CLEAR_MS - time) / 1_000);
      if (second !== beat) { beat = second; workoutHaptics.tap(); setLeft(second); }
    };
    const down = (event: TouchEvent) => { stop(); from = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; };
    const move = (event: TouchEvent) => {
      if (!from) return;
      const dx = Math.abs(event.touches[0].clientX - from.x), dy = event.touches[0].clientY - from.y;
      // Ya empezada, mover el dedo no reinicia la cuenta.
      if (timer) { if (dy < KEEP_DOWN) stop(); return; }
      if (dy < PULL_DOWN || dx > dy) return;
      since = performance.now();
      timer = window.setInterval(tick, 50);
    };
    const up = () => { from = null; stop(); };
    // El gesto sigue aunque el dedo salga de la lista o el mensaje de abajo cambie.
    element.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', up);
    return () => { stop(); element.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', up); window.removeEventListener('touchcancel', up); };
  }, [list, enabled]);
  if (!left) return null;
  return <div className="chat-wipe" role="status"><span><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" /><circle cx="60" cy="60" r="54" pathLength="1" strokeDasharray="1" style={{ animationDuration: `${CLEAR_MS - WARN_MS}ms` }} /></svg><b>{left}</b></span><strong>Sigue así para vaciar el chat temporal</strong><small>Suelta para cancelar</small></div>;
}
