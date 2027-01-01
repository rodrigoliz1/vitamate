import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { IonIcon } from '@ionic/react';
import { close, pause, play } from 'ionicons/icons';
import { useHistory, useLocation } from 'react-router-dom';
import { uiLanguage } from '@vitamate/domain';
import { control, playing, usePlayer } from './playing';
import './mini.css';

const KEY = 'vitamate.soul.mini';
/** Lugar dentro del área libre de la pantalla, de 0 a 1, para que siga bien al girar o abrir el teclado. */
interface Spot { x: number; y: number }
const inside = (value: number) => Math.min(1, Math.max(0, value));
const saved = (): Spot => { try { const spot = JSON.parse(localStorage.getItem(KEY) ?? '') as Spot; if (Number.isFinite(spot.x) && Number.isFinite(spot.y)) return { x: inside(spot.x), y: inside(spot.y) }; } catch { /* Sin lugar guardado. */ } return { x: 1, y: 1 }; };

/** El ambiente de VITASOUL mientras se navega por lo demás: pausar, quitar o volver. Se arrastra a donde estorbe menos. */
export function MiniPlayer() {
  const { state, names, from } = usePlayer();
  const { pathname } = useLocation();
  const history = useHistory();
  const [spot, setSpot] = useState(saved);
  const [moving, setMoving] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const release = useRef<(() => void) | null>(null);
  const dragged = useRef(false);
  // Al cerrar sesión no se queda sonando sin forma de apagarlo.
  useEffect(() => () => { release.current?.(); if (playing.get().state !== 'stopped') control('stop'); }, []);
  if (state === 'stopped' || pathname === '/vitasoul' || pathname.startsWith('/vitasoul/')) return null;

  const keep = (next: Spot) => { setSpot(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Sólo se pierde el lugar. */ } };
  const at = (event: PointerEvent, grab: { x: number; y: number }): Spot => {
    const room = area.current!.getBoundingClientRect(), box = pill.current!;
    return { x: inside((event.clientX - grab.x - room.left) / Math.max(1, room.width - box.offsetWidth)), y: inside((event.clientY - grab.y - room.top) / Math.max(1, room.height - box.offsetHeight)) };
  };
  // Se sigue el dedo en toda la ventana: al moverlo rápido se sale de la pastilla.
  const down = (start: ReactPointerEvent) => {
    if (start.button || release.current) return;
    const box = pill.current!.getBoundingClientRect();
    const grab = { x: start.clientX - box.left, y: start.clientY - box.top };
    let moved = false, last = spot;
    dragged.current = false;
    const move = (event: PointerEvent) => {
      if (event.pointerId !== start.pointerId || !pill.current) return;
      if (!moved && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 7) return;
      if (!moved) { moved = true; dragged.current = true; setMoving(true); }
      last = at(event, grab); setSpot(last);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== start.pointerId) return;
      release.current?.();
      if (!moved || !area.current) return;
      setMoving(false);
      keep(area.current.offsetWidth < 700 ? { x: last.x < 0.5 ? 0 : 1, y: last.y } : last);
      window.setTimeout(() => { dragged.current = false; }, 0); // El clic que sigue a soltar no cuenta.
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    release.current = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); release.current = null; };
  };
  const keys = (event: KeyboardEvent) => {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] } as Record<string, [number, number]>)[event.key];
    if (step) { event.preventDefault(); keep({ x: inside(spot.x + step[0]), y: inside(spot.y + step[1]) }); }
  };
  const title = names.map((name) => name[uiLanguage() === 'en' ? 1 : 0]).join(', ');
  const on = state === 'playing';
  return <div className="mini-area" ref={area}>
    <div ref={pill} role="group" aria-label="Ambiente de VITASOUL" className={`mini-player${on ? ' is-on' : ''}${moving ? ' is-moving' : ''}`} style={{ '--x': spot.x, '--y': spot.y } as CSSProperties}
      onPointerDown={down} onKeyDown={keys}
      onClickCapture={(event) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}>
      <button type="button" className="mini-toggle" aria-label={on ? 'Pausar ambiente' : 'Continuar ambiente'} onClick={() => control(on ? 'pause' : 'resume')}><IonIcon icon={on ? pause : play} /></button>
      <button type="button" className="mini-title" onClick={() => history.push(from)}><strong>{title || 'Tu ambiente'}</strong><small>{on ? 'VITASOUL' : 'En pausa'}</small></button>
      <button type="button" className="mini-close" aria-label="Quitar ambiente" onClick={() => control('stop')}><IonIcon icon={close} /></button>
    </div>
  </div>;
}
