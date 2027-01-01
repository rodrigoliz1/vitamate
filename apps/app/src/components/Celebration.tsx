import { t } from '@vitamate/domain';
import { useEffect, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { shareOutline } from 'ionicons/icons';
import { setNativeTheme } from '../services/nativePlatform';
import { shareCard, type ShareCard } from '../services/share';
import { feedback } from '../vitalearn/feedback';
import { Flame, Medal } from './Medal';

export interface CelebrationItem {
  id: string;
  eyebrow: string;
  title: string;
  detail: string;
  art: ShareCard['art'];
  share: ShareCard;
}

const COLORS = ['#AFD83A', '#C6E372', '#FFFFFF', '#FFB570', '#A9CCF0', '#E2AE3A'];
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Estallido con gravedad y resistencia; se dibuja en un solo canvas y termina solo. */
export function Confetti({ burst }: { burst: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || reducedMotion()) return undefined;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const pieces = Array.from({ length: 90 }, (_, index) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 260 + Math.random() * 620;
      return { x: width / 2, y: height * .34, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 260, size: 5 + Math.random() * 6, spin: Math.random() * 6, turn: (Math.random() - .5) * 12, color: COLORS[index % COLORS.length], round: index % 4 === 0 };
    });
    let frame = 0;
    let last = performance.now();
    const start = last + 240; // sale cuando la medalla termina de llegar
    const draw = (now: number) => {
      const step = Math.min(.032, Math.max(0, now - Math.max(last, start)) / 1000);
      last = now;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const life = (now - start) / 2600;
      if (life >= 0) for (const piece of pieces) {
        const drag = Math.exp(-1.9 * step);
        piece.vx *= drag;
        piece.vy = piece.vy * drag + 620 * step;
        piece.x += piece.vx * step;
        piece.y += piece.vy * step;
        piece.spin += piece.turn * step;
        context.save();
        context.globalAlpha = Math.min(1, Math.max(0, (1 - life) * 3));
        context.translate(piece.x, piece.y);
        context.rotate(piece.spin);
        context.fillStyle = piece.color;
        if (piece.round) { context.beginPath(); context.arc(0, 0, piece.size / 2, 0, Math.PI * 2); context.fill(); }
        else context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, (piece.size / 2) * Math.abs(Math.cos(piece.spin * 1.7)) + 1);
        context.restore();
      }
      if (life < 1) frame = window.requestAnimationFrame(draw);
      else context.clearRect(0, 0, width, height);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [burst]);
  return <canvas ref={ref} className="celebrate-confetti" aria-hidden="true" />;
}

export function Celebration({ items, onDone, sound = true }: { items: CelebrationItem[]; onDone(): void; sound?: boolean }) {
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState('');
  const next = useRef<HTMLButtonElement>(null);
  const item = items[Math.min(index, items.length - 1)];
  const last = index >= items.length - 1;

  useEffect(() => {
    const timer = window.setTimeout(() => feedback(item.art === 'flame' ? 'streak' : 'award', sound), reducedMotion() ? 0 : 240);
    next.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(timer);
  }, [item.id]);

  // Si lo compartido lleva a otra pantalla, el festejo no debe taparla.
  const leave = useRef(onDone);
  leave.current = onDone;
  useEffect(() => { const go = () => leave.current(); window.addEventListener('vitamate:share-leave', go); return () => window.removeEventListener('vitamate:share-leave', go); }, []);

  // Fondo siempre oscuro: la hora y la batería deben verse claras.
  useEffect(() => {
    setNativeTheme('dark');
    return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  }, []);

  return <section className="celebrate" role="dialog" aria-modal="true" aria-labelledby="celebrate-title">
    <Confetti burst={item.id} />
    <div className="celebrate-body" key={item.id}>
      <div className="celebrate-art"><i className="celebrate-rays" aria-hidden="true" />{item.art === 'flame' ? <Flame lit size={190} /> : <Medal icon={item.art.icon} tier={item.art.tier} size={190} />}</div>
      <p className="celebrate-eyebrow">{item.eyebrow}</p>
      <h1 id="celebrate-title">{item.title}</h1>
      <p className="celebrate-detail">{item.detail}</p>
    </div>
    {message && <p className="celebrate-message" role="status">{message}</p>}
    <footer>
      {items.length > 1 && <span className="celebrate-dots" aria-label={t`${index + 1} de ${items.length}`}>{items.map(({ id }, position) => <i key={id} className={position === index ? 'is-active' : ''} />)}</span>}
      <button ref={next} type="button" className="celebrate-primary" onClick={() => { setMessage(''); if (last) onDone(); else setIndex(index + 1); }}>{last ? 'Continuar' : 'Ver el siguiente'}</button>
      <button type="button" className="celebrate-share" onClick={() => { setMessage(''); void shareCard(item.share).catch(() => setMessage('No pudimos abrir el menú para compartir.')); }}><IonIcon icon={shareOutline} />Compartir</button>
    </footer>
  </section>;
}
