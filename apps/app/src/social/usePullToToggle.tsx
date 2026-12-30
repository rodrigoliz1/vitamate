import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { IonIcon } from '@ionic/react';
import { hourglassOutline } from 'ionicons/icons';
import { workoutHaptics } from '../services/workoutActivity';

const REACH = 96;
/**
 * Seguir deslizando cuando ya no hay más mensajes enciende o apaga el chat temporal.
 * Vale pasando el final y también jalando hacia abajo desde el principio. La lista está
 * anclada abajo: su final es scrollTop 0 y hacia arriba es negativo.
 */
export function usePullToToggle(list: RefObject<HTMLDivElement>, enabled: boolean, onToggle: () => void): { element(on: boolean): ReactNode } {
  const [pull, setPull] = useState({ amount: 0, from: 'end' as 'end' | 'start' });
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
        const next = dy < 0 && atEnd ? 'end' : dy > 0 && atStart ? 'start' : null;
        // Mientras la lista todavía se mueve, el jalón empieza a contar donde se acaba.
        if (!next) { origin = { x: clientX, y: clientY }; return; }
        if (Math.abs(clientX - origin.x) > Math.abs(dy) || Math.abs(dy) < 12) return;
        from = next;
      }
      const before = amount;
      amount = Math.max(0, Math.min(1, (from === 'end' ? -dy - 12 : dy - 12) / REACH));
      if (before < 1 && amount === 1) workoutHaptics.tap();
      if (before !== amount) setPull({ amount, from });
    };
    const up = () => { if (amount === 1) latest.current(); origin = null; from = null; amount = 0; setPull((current) => ({ ...current, amount: 0 })); };
    element.addEventListener('touchstart', down, { passive: true });
    element.addEventListener('touchmove', move, { passive: true });
    element.addEventListener('touchend', up);
    element.addEventListener('touchcancel', up);
    return () => { element.removeEventListener('touchstart', down); element.removeEventListener('touchmove', move); element.removeEventListener('touchend', up); element.removeEventListener('touchcancel', up); };
  }, [list, enabled]);
  return { element: (on) => pull.amount > 0 && <div className={`chat-pull is-${pull.from}${pull.amount === 1 ? ' is-ready' : ''}`} style={{ '--pull': pull.amount } as CSSProperties} role="status"><span><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - pull.amount} /></svg><IonIcon icon={hourglassOutline} /></span><small>{pull.amount === 1 ? on ? 'Suelta para apagar el chat temporal' : 'Suelta para el chat temporal' : on ? 'Sigue deslizando para apagar el chat temporal' : 'Sigue deslizando para el chat temporal'}</small></div> };
}
