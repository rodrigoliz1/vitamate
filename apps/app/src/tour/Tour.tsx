import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IonIcon } from '@ionic/react';
import { chevronBack, pause, play } from 'ionicons/icons';
import { t, translate } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { closeSheets, openPath } from '../services/navigate';
import { placeOf, readingTime, type TourStep } from './steps';
import './tour.css';

const ROOM = 8;
/** Lo señalado en la pantalla que está al frente; Ionic conserva las anteriores escondidas. */
const find = (selector: string): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(selector)].find((element) => !element.closest('.ion-page-hidden, .ion-page-invisible') && element.getBoundingClientRect().width > 0) ?? null;
const sameBox = (a: DOMRect, b: DOMRect) => Math.abs(a.top - b.top) < 1 && Math.abs(a.left - b.left) < 1 && Math.abs(a.height - b.height) < 1 && Math.abs(a.width - b.width) < 1;

/** Recorre las pantallas de verdad, ilumina cada parte y la explica. Avanza solo. */
export function Tour({ steps, premium, ready, onDone }: { steps: TourStep[]; premium: boolean; ready: boolean; onDone(): void }) {
  const [at, setAt] = useState(0);
  const [settled, setSettled] = useState(false);
  const [paused, setPaused] = useState(reducedMotion);
  const [awake, setAwake] = useState(!document.hidden);
  const [high, setHigh] = useState(false);
  const hole = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  /** Separación de la tarjeta con el borde de abajo. */
  const base = useRef(74);
  const step = steps[at];
  const last = at === steps.length - 1;
  const { path, target } = placeOf(step, premium);
  const time = readingTime(translate(step.text));

  const finish = useCallback(() => { openPath('/hoy', true); onDone(); }, [onDone]);
  const go = (by: number) => { if (at + by >= steps.length) return finish(); if (at + by >= 0) { setSettled(false); setAt(at + by); } };
  const move = useRef(go);
  move.current = go;

  useEffect(() => { const change = () => setAwake(!document.hidden); document.addEventListener('visibilitychange', change); return () => document.removeEventListener('visibilitychange', change); }, []);

  // Abre la pantalla, espera a que lo señalado exista y lo acerca; después sigue su lugar por si algo termina de cargar.
  useLayoutEffect(() => {
    if (!ready) return undefined;
    let frame = 0;
    let before: DOMRect | null = null;
    let calm = 0;
    let brought = false;
    const limit = performance.now() + 2_600;
    closeSheets();
    openPath(path, true);
    const show = (box: DOMRect | null) => {
      const mark = hole.current;
      if (!mark) return;
      mark.dataset.on = box ? 'yes' : '';
      if (!box) { Object.assign(mark.style, { top: '40%', left: '50%', width: '0px', height: '0px' }); return; }
      // La tarjeta va abajo; si lo señalado está ahí y no cabe arriba de ella, sube. Lo muy alto se corta antes de la tarjeta.
      const tall = card.current?.offsetHeight ?? 0;
      const up = box.top > window.innerHeight * .45 && box.bottom > window.innerHeight - tall - 120 && box.top > tall + 90;
      const wide = window.innerWidth >= 900;
      const floor = up || wide ? window.innerHeight - 4 : window.innerHeight - tall - base.current - 12;
      const top = Math.max(4, box.top - ROOM), left = Math.max(4, box.left - ROOM);
      Object.assign(mark.style, { top: `${top}px`, left: `${left}px`, width: `${Math.min(window.innerWidth - 4, box.right + ROOM) - left}px`, height: `${Math.max(40, Math.min(floor, box.bottom + ROOM) - top)}px` });
      setHigh(up);
    };
    const look = () => {
      frame = requestAnimationFrame(look);
      const element = target && window.location.pathname === path ? find(target) : null;
      if (!element) {
        if (!target || performance.now() > limit) { if (!before) show(null); setSettled(true); if (!target) cancelAnimationFrame(frame); }
        return;
      }
      if (!brought) {
        brought = true;
        const scroller = element.closest('ion-content');
        void scroller?.getScrollElement().then((area) => {
          const box = element.getBoundingClientRect();
          // Lo alto se enseña desde su inicio; lo que no cabe bajo la tarjeta se acerca arriba.
          area.scrollTo({ top: Math.max(0, area.scrollTop + box.top - Math.min(150, window.innerHeight * .17)), behavior: reducedMotion() ? 'auto' : 'smooth' });
        });
        return;
      }
      const box = element.getBoundingClientRect();
      const still = before && sameBox(before, box);
      calm = still ? calm + 1 : 0;
      before = box;
      if (calm === 6) { show(box); setSettled(true); }
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [path, target, ready, at]);

  const moving = ready && settled && awake && !paused && !last;
  useEffect(() => { if (!moving) return undefined; const timer = window.setTimeout(() => move.current(1), time); return () => window.clearTimeout(timer); }, [moving, at, time]);
  useLayoutEffect(() => { const element = card.current; if (!ready || !element) return; base.current = window.innerHeight - element.getBoundingClientRect().bottom; element.focus({ preventScroll: true }); }, [ready]);
  useEffect(() => {
    if (!ready) return undefined;
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') finish(); else if (event.key === 'ArrowRight') move.current(1); else if (event.key === 'ArrowLeft') move.current(-1); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [ready, finish]);

  if (!ready) return null;
  return createPortal(<div className={`tour${settled && !target ? ' is-plain' : ''}`} role="dialog" aria-modal="true" aria-label="Recorrido por VITAMATE">
    <i ref={hole} className={`tour-hole${settled ? '' : ' is-moving'}`} aria-hidden="true" />
    <div ref={card} tabIndex={-1} className={`tour-card${high ? ' is-high' : ''}`}>
      <div className="tour-bar" role="progressbar" aria-label="Avance del recorrido" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1}><b style={{ transform: `scaleX(${(at + 1) / steps.length})` }} /></div>
      <div className="tour-text" key={step.id} aria-live="polite"><h2>{step.title}</h2><p>{step.text}</p></div>
      <footer>
        {last ? <span /> : <button type="button" className="tour-skip" onClick={finish}>Saltar</button>}
        {at > 0 && <button type="button" className="tour-round" aria-label="Anterior" onClick={() => go(-1)}><IonIcon icon={chevronBack} /></button>}
        {!last && <button type="button" className="tour-round" aria-label={paused ? 'Continuar' : 'Pausar'} onClick={() => setPaused(!paused)}><IonIcon icon={paused ? play : pause} />{moving && <svg key={step.id} viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20.500" pathLength="1" style={{ animationDuration: `${time}ms` }} /></svg>}</button>}
        <button type="button" className="tour-next" onClick={() => go(1)}>{last ? steps[0]?.since === 1 ? 'Empezar' : 'Entendido' : 'Siguiente'}</button>
      </footer>
      <small className="tour-count">{t`${at + 1} de ${steps.length}`}</small>
    </div>
  </div>, document.body);
}
