import { useEffect, useRef, useState } from 'react';
import { hideNativeSplash, setSplashShown } from '../services/nativePlatform';
import { LeftArm, RightArm } from './Logo';
import { LETTERS, LOCKUP_VIEWBOX, WORDMARK_OFFSET } from './paths';
import './splash.css';

/** Duración completa del trazo y el texto; splash.css usa los mismos tiempos. */
const FULL_MS = 1400;
/** Al volver a cargar (entrar a la cuenta) basta con que la V termine. */
const AGAIN_MS = 820;
const REDUCED_MS = 500;
const LEAVE_MS = 420;
const SLOW_MS = 7000;
const SEEN_KEY = 'vitamate.splash-seen.v1';

type Phase = 'hold' | 'play' | 'leave' | 'gone';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Con la pantalla apagada no hay cuadros: el tope evita quedarse esperando.
const nextPaint = () => new Promise<void>((resolve) => { window.setTimeout(resolve, 250); window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())); });

/** Recargar la página web no repite la animación; abrir la app en iOS sí la muestra. */
function seenThisSession(): boolean {
  try {
    const seen = window.sessionStorage.getItem(SEEN_KEY) === '1';
    window.sessionStorage.setItem(SEEN_KEY, '1');
    return seen;
  } catch { return false; }
}
const still = seenThisSession();

/** Los brazos y las letras son capas propias que sólo se mueven y cambian de
 * opacidad: iOS las anima aparte y no se traban mientras la app carga. */
export function BrandSplash({ ready, onGone }: { ready: boolean; onGone(gone: boolean): void }) {
  const [phase, setPhase] = useState<Phase>('hold');
  const [slow, setSlow] = useState(false);
  const [again, setAgain] = useState(false);
  const turn = useRef(0);
  const playedAt = useRef(0);
  const report = useRef(onGone);
  report.current = onGone;

  // Cada vez que la app deja de estar lista (arranque o entrada a la cuenta) empieza una vuelta.
  useEffect(() => {
    if (ready) return;
    const mine = turn.current += 1;
    setSlow(false);
    setSplashShown(true);
    report.current(false);
    setPhase('hold');
    void (async () => {
      await nextPaint();
      // La animación arranca cuando el fondo nativo ya se quitó, para no perder cuadros.
      await hideNativeSplash();
      if (turn.current !== mine) return;
      playedAt.current = performance.now();
      setPhase('play');
    })();
  }, [ready]);

  useEffect(() => {
    if (phase !== 'play') return;
    if (!ready) {
      const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
      return () => window.clearTimeout(timer);
    }
    let cancelled = false;
    const wanted = again ? AGAIN_MS : still ? 0 : reducedMotion() ? REDUCED_MS : FULL_MS;
    const timer = window.setTimeout(() => {
      // La pantalla de destino ya debe estar pintada debajo.
      void nextPaint().then(() => { if (!cancelled) setPhase('leave'); });
    }, Math.max(0, wanted - (performance.now() - playedAt.current)));
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [phase, ready, again]);

  useEffect(() => {
    if (phase !== 'leave') return;
    setSplashShown(false);
    const timer = window.setTimeout(() => { setPhase('gone'); setAgain(true); report.current(true); }, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === 'gone') return null;
  return (
    <div className={`splash is-${phase}${again ? ' is-again' : still ? ' is-still' : ''}`} role="status" aria-label="Preparando VITAMATE">
      <div className="splash-stage" aria-hidden="true">
        <div className="splash-v">
          <Arm side="left" /><Arm side="right" />
        </div>
        {LETTERS.map((d, index) => (
          <div key={index} className="splash-letter" style={{ animationDelay: `${900 + index * 24}ms` }}>
            <svg viewBox={LOCKUP_VIEWBOX}><path transform={WORDMARK_OFFSET} fill="#fff" fillRule="evenodd" d={d} /></svg>
          </div>
        ))}
      </div>
      <div className="splash-wait" aria-hidden="true"><i /></div>
      <p className={slow ? 'is-visible' : ''}>{slow ? 'Tu conexión va lenta. Seguimos cargando.' : ''}</p>
    </div>
  );
}

/** Ventana redondeada que avanza sobre el trazo original; el dibujo no se mueve ni se deforma. */
function Arm({ side }: { side: 'left' | 'right' }) {
  return (
    <div className={`splash-arm splash-arm--${side}`}>
      <div className="splash-window"><div className="splash-counter">
        <svg viewBox={LOCKUP_VIEWBOX}>{side === 'left' ? <LeftArm /> : <RightArm />}</svg>
      </div></div>
    </div>
  );
}
