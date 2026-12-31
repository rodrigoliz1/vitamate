import { useEffect, useRef, useState } from 'react';
import { createAnimation, type Animation } from '@ionic/react';
import { reducedMotion } from '../components/Celebration';
import { workoutHaptics } from '../services/workoutActivity';

const EDGE = 34;

/** Deslizar desde la orilla izquierda trae la cámara con el dedo. Sólo cuenta si el gesto nace en la orilla y va hacia la derecha. */
export function useEdgeCamera(active: boolean, ready: boolean, onOpen: () => void) {
  const peek = useRef<HTMLDivElement>(null);
  /** La cámara ya llegó con el dedo: el modal no se anima otra vez. */
  const arrived = useRef(false);
  const open = useRef(onOpen);
  open.current = onOpen;
  const can = useRef(ready);
  can.current = ready;
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    let from: { x: number; y: number; at: number } | null = null;
    let going = false;
    const width = () => window.innerWidth;
    const show = (x: number) => { if (peek.current) peek.current.style.transform = `translateX(${Math.min(0, x - width())}px)`; };
    const start = (event: TouchEvent) => {
      const [touch] = event.touches;
      const edge = event.touches.length === 1 && touch.clientX <= EDGE;
      const covered = document.querySelector('ion-modal.show-modal, ion-action-sheet:not(.overlay-hidden), ion-alert:not(.overlay-hidden), .live, .celebration');
      // En esta pantalla la orilla es de la cámara: que no regrese a la sección anterior, ni siquiera mientras termina de cargar.
      if (edge && !covered) event.stopPropagation();
      from = edge && !covered && can.current ? { x: touch.clientX, y: touch.clientY, at: performance.now() } : null;
      going = false;
    };
    const move = (event: TouchEvent) => {
      if (!from) return;
      const [touch] = event.touches;
      const dx = touch.clientX - from.x;
      const dy = Math.abs(touch.clientY - from.y);
      if (!going) { if (dy > 12 && dy > dx) { from = null; return; } if (dx < 8) return; going = true; setSettling(false); }
      event.preventDefault();
      show(dx);
    };
    const end = (event: TouchEvent) => {
      if (!from || !going) { from = null; return; }
      const [touch] = event.changedTouches;
      const dx = touch.clientX - from.x;
      const fast = dx / Math.max(1, performance.now() - from.at) > .45;
      const yes = event.type === 'touchend' && (dx > width() * .34 || (fast && dx > 50));
      from = null;
      setSettling(true);
      show(yes ? width() : 0);
      if (yes) { workoutHaptics.tap(); window.setTimeout(() => { arrived.current = true; open.current(); window.setTimeout(() => { setSettling(false); show(0); }, 500); }, reducedMotion() ? 0 : 230); }
    };
    // Se escucha antes que la página para que las tiras que se deslizan no se queden con el gesto.
    document.addEventListener('touchstart', start, { passive: true, capture: true });
    document.addEventListener('touchmove', move, { passive: false, capture: true });
    document.addEventListener('touchend', end, true);
    document.addEventListener('touchcancel', end, true);
    return () => { document.removeEventListener('touchstart', start, true); document.removeEventListener('touchmove', move, true); document.removeEventListener('touchend', end, true); document.removeEventListener('touchcancel', end, true); show(0); };
  }, [active]);
  const slide = (base: HTMLElement, away: boolean): Animation => {
    const root = base.shadowRoot ?? base;
    const still = arrived.current && !away;
    if (!away) arrived.current = false;
    const places = away ? ['translateX(0)', 'translateX(-100%)'] : ['translateX(-100%)', 'translateX(0)'];
    const panel = createAnimation().addElement(root.querySelector('.modal-wrapper')!).beforeStyles({ opacity: 1 }).fromTo('transform', still ? 'translateX(0)' : places[0], places[1]);
    const shade = createAnimation().addElement(root.querySelector('ion-backdrop')!).fromTo('opacity', away ? 'var(--backdrop-opacity)' : '0.01', away ? '0' : 'var(--backdrop-opacity)');
    return createAnimation().addElement(base).easing('cubic-bezier(.22, .8, .24, 1)').duration(still || reducedMotion() ? 0 : 300).addAnimation([panel, shade]);
  };
  return { peek, settling, enter: (base: HTMLElement) => slide(base, false), leave: (base: HTMLElement) => slide(base, true) };
}
