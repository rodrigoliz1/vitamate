import { useEffect, useRef, type ReactNode } from 'react';

/** Páginas que se deslizan con el dedo. La primera es la más reciente y las demás quedan a su izquierda. */
export function Pager({ index, count, onIndex, children }: { index: number; count: number; onIndex(index: number): void; children(index: number): ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const shown = useRef(index);
  const timer = useRef(0);
  useEffect(() => {
    const element = track.current;
    if (!element || shown.current === index) return;
    const smooth = Math.abs(shown.current - index) === 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    shown.current = index;
    element.scrollTo({ left: -index * element.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  }, [index]);
  // Al entrar o girar el teléfono, la página actual queda en su lugar.
  useEffect(() => {
    const element = track.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(() => { element.scrollTo({ left: -shown.current * element.clientWidth, behavior: 'auto' }); });
    observer.observe(element);
    return () => { observer.disconnect(); window.clearTimeout(timer.current); };
  }, []);
  const settle = () => {
    const element = track.current;
    if (!element?.clientWidth) return;
    const next = Math.max(0, Math.min(count - 1, Math.round(-element.scrollLeft / element.clientWidth)));
    if (next === shown.current) return;
    shown.current = next;
    onIndex(next);
  };
  return <div className="calendar-pager" ref={track} onScroll={() => { window.clearTimeout(timer.current); timer.current = window.setTimeout(settle, 90); }}>
    {Array.from({ length: count }, (_, page) => <div key={page} aria-hidden={page !== index} {...(page === index ? {} : { inert: '' })}>{Math.abs(page - index) <= 2 && children(page)}</div>)}</div>;
}

