import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';

const waiting: Array<() => Promise<unknown>> = [];

/** Una línea discreta, y sólo si de verdad tarda. No es una página: si lo fuera, Ionic animaría dos entradas seguidas. */
function Arriving() {
  const [late, setLate] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setLate(true), 250); return () => window.clearTimeout(timer); }, []);
  return late ? createPortal(<div className="page-arriving" role="status" aria-label="Cargando" />, document.body) : null;
}

/** Página que viaja aparte del arranque. Se trae sola poco después de abrir la app; al visitarla ya está lista y entra de una vez. */
export function later<Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> {
  let ready: ComponentType<Props> | null = null;
  const bring = () => load().then((page) => { ready = page; return page; });
  waiting.push(bring);
  const Coming = lazy(() => bring().then((page) => ({ default: page }))) as unknown as ComponentType<Props>;
  return function Later(props: Props) {
    // La que se eligió al entrar se queda: cambiarla a medias volvería a montar la pantalla.
    const [Page] = useState(() => ready ?? Coming);
    return Page === Coming ? <Suspense fallback={<Arriving />}><Coming {...props} /></Suspense> : <Page {...props} />;
  };
}

/** Trae las pantallas que faltan, una por una y con pausas, para no estorbarle a lo que la persona está haciendo. */
export function bringPages(): () => void {
  let stopped = false;
  void (async () => {
    while (waiting.length && !stopped) {
      if (!navigator.onLine) return;
      await waiting.shift()!().catch(() => undefined);
      await new Promise((resolve) => { window.setTimeout(resolve, 40); });
    }
  })();
  return () => { stopped = true; };
}
