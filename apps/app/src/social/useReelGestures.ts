import { useEffect, useRef, useState, type RefObject } from 'react';
import { workoutHaptics } from '../services/workoutActivity';

const HOLD_MS = 340;
const LOCK_AT = 64;
const STILL = 10;

interface Point { x: number; y: number }
interface Actions { /** Hay algo corriendo que acelerar. */ canHold(): boolean; onTap(): void; onDouble(point: Point): void; onLock(): void; onClean(on: boolean): void }

/**
 * Toques sobre un video: uno pausa, dos dan me gusta, sostener acelera a 2x mientras
 * se sostiene, y sostener y bajar el dedo lo deja fijo. Separar dos dedos acerca y
 * despeja la pantalla; juntarlos la regresa.
 */
export function useReelGestures(target: RefObject<HTMLVideoElement>, ready: boolean, actions: Actions): 'idle' | 'fast' | 'lock' {
  const [hold, setHold] = useState<'idle' | 'fast' | 'lock'>('idle');
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const element = target.current;
    if (!ready || !element) return undefined;
    const fingers = new Map<number, Point>();
    let start: Point = { x: 0, y: 0 };
    let mode: 'none' | 'fast' | 'lock' | 'pinch' = 'none';
    let timer = 0;
    let tapTimer = 0;
    let tapAt = 0;
    let ignore = false;
    let pinch = { gap: 1, x: 0, y: 0, scale: 1 };
    const set = (next: 'fast' | 'lock' | 'none') => { mode = next; setHold(next === 'none' ? 'idle' : next); };
    const two = () => { const [a, b] = [...fingers.values()]; return { gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const release = () => {
      element.style.transition = 'transform 320ms cubic-bezier(.32, .72, 0, 1)';
      element.style.transform = '';
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (!fingers.size) ignore = false;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      window.clearTimeout(timer);
      if (fingers.size === 1) {
        start = { x: event.clientX, y: event.clientY };
        element.setPointerCapture(event.pointerId);
        timer = window.setTimeout(() => { if (!latest.current.canHold()) return; ignore = true; set('fast'); workoutHaptics.tap(); }, HOLD_MS);
      } else if (fingers.size === 2 && mode === 'none') {
        ignore = true;
        mode = 'pinch';
        pinch = { ...two(), scale: 1 };
        const box = element.getBoundingClientRect();
        element.style.transition = 'none';
        element.style.transformOrigin = `${pinch.x - box.left}px ${pinch.y - box.top}px`;
      }
    };
    const move = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (mode === 'pinch' && fingers.size === 2) {
        const now = two();
        pinch.scale = Math.min(4, Math.max(.8, now.gap / pinch.gap));
        element.style.transform = `translate(${now.x - pinch.x}px, ${now.y - pinch.y}px) scale(${Math.max(.94, pinch.scale)})`;
        return;
      }
      const drop = event.clientY - start.y;
      if (mode === 'none' && Math.hypot(event.clientX - start.x, drop) > STILL) window.clearTimeout(timer);
      // Se decide al soltar: subir el dedo antes lo cancela.
      if ((mode === 'fast' && drop > LOCK_AT) || (mode === 'lock' && drop < LOCK_AT - 16)) { set(mode === 'fast' ? 'lock' : 'fast'); workoutHaptics.tap(); }
    };
    const up = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId)) return;
      window.clearTimeout(timer);
      if (mode === 'pinch') {
        mode = 'none';
        release();
        if (event.type === 'pointerup') { if (pinch.scale > 1.15) latest.current.onClean(true); else if (pinch.scale < .92) latest.current.onClean(false); }
      } else if (mode !== 'none') {
        const keep = mode === 'lock' && event.type === 'pointerup';
        set('none');
        if (keep) latest.current.onLock();
      }
    };
    const click = (event: MouseEvent) => {
      if (ignore) { ignore = false; return; }
      const now = Date.now();
      window.clearTimeout(tapTimer);
      if (now - tapAt < 300) { tapAt = 0; latest.current.onDouble({ x: event.clientX, y: event.clientY }); return; }
      tapAt = now;
      tapTimer = window.setTimeout(() => latest.current.onTap(), 300);
    };
    // Mientras se sostiene o se pellizca, la lista no se mueve.
    const still = (event: TouchEvent) => { if (event.cancelable && (mode !== 'none' || event.touches.length > 1)) event.preventDefault(); };
    const menu = (event: Event) => event.preventDefault();
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('click', click);
    element.addEventListener('contextmenu', menu);
    element.addEventListener('touchmove', still, { passive: false });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(tapTimer);
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('click', click);
      element.removeEventListener('contextmenu', menu);
      element.removeEventListener('touchmove', still);
      setHold('idle');
    };
  }, [target, ready]);
  return hold;
}
