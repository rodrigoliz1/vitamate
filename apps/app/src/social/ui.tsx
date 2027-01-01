import { errorText } from '../services/errorText';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IonActionSheet, IonIcon } from '@ionic/react';
import { barbell, closeOutline, flame, happy, heart, thumbsUp } from 'ionicons/icons';
import { uiLocale, type ReactionKind, type SocialPerson } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import type { NativePhotoSource } from '../services/nativeCamera';
import { stableUrl } from './data';

/** Cámara o álbum: la misma pregunta en todos los lugares donde se sube una foto. */
export function PhotoSourceSheet({ isOpen, onClose, onPick }: { isOpen: boolean; onClose(): void; onPick(source: NativePhotoSource): void }) {
  return <IonActionSheet isOpen={isOpen} onDidDismiss={onClose} buttons={[
    { text: 'Tomar foto', handler: () => { onPick('camera'); } },
    { text: 'Elegir foto', handler: () => { onPick('photos'); } },
    { text: 'Cancelar', role: 'cancel' },
  ]} />;
}

/** Color estable por persona, para reconocerla sin foto. */
export const toneOf = (id: string): number => [...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 6;

export function Avatar({ person, size, ring }: { person: Pick<SocialPerson, 'id' | 'name' | 'avatar'>; size?: number; ring?: 'new' | 'seen' }) {
  const [broken, setBroken] = useState('');
  const url = person.avatar ? stableUrl(person.avatar) : '';
  const face = <span className={`social-avatar tone-${toneOf(person.id)}`} style={size ? { width: size, height: size, fontSize: size * .42 } : undefined} aria-hidden="true" translate="no">
    {url && url !== broken ? <img src={url} alt="" draggable={false} onError={() => setBroken(url)} /> : person.name.slice(0, 1).toUpperCase()}</span>;
  return ring ? <span className={`story-ring is-${ring}`}>{face}</span> : face;
}

/** Sello de VITAMATE para cuentas verificadas. */
export function Verified({ person }: { person: Pick<SocialPerson, 'verified'> | undefined }) {
  return person?.verified ? <svg className="verified" viewBox="0 0 24 24" role="img" aria-label="Cuenta verificada"><path className="verified-seal" d="M12 1.2l2.7 2 3.3-.3 1.3 3 3 1.4-.4 3.3L24 12l-2.100 2.700.3 3.300-3 1.300-1.400 3-3.300-.4L12 23.900l-2.500-2-3.300.4-1.400-3-3-1.300.3-3.300L0 12l2.100-1.400-.4-3.300 3-1.400 1.300-3 3.300.3z" /><path className="verified-check" d="M7.200 12.300l3.300 3.300 6.300-6.800" /></svg> : null;
}

export function Name({ person, children }: { person: SocialPerson; children?: ReactNode }) {
  return <span><strong translate="no">{person.name}<Verified person={person} /></strong><small>{children ?? <span translate="no">{`@${person.username}`}</span>}</small></span>;
}

export function Bar({ ratio }: { ratio: number }) {
  return <span className="progress-bar"><i style={{ transform: `scaleX(${Math.min(1, Math.max(0, ratio))})` }} /></span>;
}

/** Anillo que se llena desde donde estaba. */
export function Ring({ ratio, size, stroke = 5, children }: { ratio: number; size: number; stroke?: number; children?: ReactNode }) {
  const [shown, setShown] = useState(0);
  useEffect(() => { const frame = requestAnimationFrame(() => setShown(Math.min(1, Math.max(0, ratio)))); return () => cancelAnimationFrame(frame); }, [ratio]);
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return <span className={`ring${ratio >= 1 ? ' is-full' : ''}`} style={{ width: size, height: size }}>
    <svg width={size} height={size} aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} /><circle className="ring-value" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} strokeDasharray={length} strokeDashoffset={length * (1 - shown)} opacity={shown ? 1 : 0} /></svg>
    {children}</span>;
}

/** Cuenta hasta el número nuevo partiendo del que se veía. */
export function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(() => reducedMotion() ? value : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return undefined; }
    const origin = from.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / 800);
      const next = Math.round(origin + (value - origin) * (1 - (1 - progress) ** 3));
      from.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString(uiLocale())}{suffix}</>;
}

export const REACTIONS: Record<ReactionKind, { icon: string; label: string }> = {
  heart: { icon: heart, label: 'Me encanta' },
  strong: { icon: barbell, label: 'Qué fuerza' },
  fire: { icon: flame, label: 'En llamas' },
  like: { icon: thumbsUp, label: 'De acuerdo' },
  happy: { icon: happy, label: 'Me alegra' },
};

/** Partículas que suben desde un punto; se quitan solas. */
export function burst(origin: { x: number; y: number }, icon: string, tone = '#d9534a'): void {
  if (reducedMotion()) return;
  const layer = document.createElement('div');
  layer.className = 'burst';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = `left:${origin.x}px;top:${origin.y}px;color:${tone}`;
  for (let index = 0; index < 9; index += 1) {
    const piece = document.createElement('ion-icon') as HTMLElement & { icon: string };
    piece.icon = icon;
    const angle = -Math.PI / 2 + (index - 4) * .28 + (Math.random() - .5) * .2;
    const reach = 70 + Math.random() * 90;
    piece.style.cssText = `--dx:${Math.cos(angle) * reach}px;--dy:${Math.sin(angle) * reach}px;--turn:${(Math.random() - .5) * 80}deg;--size:${14 + Math.random() * 14}px;animation-delay:${Math.random() * 70}ms`;
    layer.append(piece);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 1_200);
}
export const centerOf = (element: Element): { x: number; y: number } => { const box = element.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; };

export function SheetFrame({ title, onClose, children, action }: { title: string; onClose(): void; children: ReactNode; action?: ReactNode }) {
  return <div className="modal-card social-form"><header><div><h2>{title}</h2></div>{action}<button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>{children}</div>;
}

/** Envía una vez y muestra el error donde se escribió. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); } catch (reason) { setError(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); } finally { setBusy(false); }
  };
  return { busy, error, setError, submit };
}

export function Segments<T extends string>({ value, options, label, onChange }: { value: T; options: Array<{ value: T; label: string; count?: number }>; label: string; onChange(value: T): void }) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  return <div className={`slide-tabs${options.length > 3 ? ' is-many' : ''}`} role="tablist" aria-label={label} style={{ '--count': options.length, '--index': index } as CSSProperties}><i aria-hidden="true" />
    {options.map((option) => <button type="button" role="tab" key={option.value} aria-selected={option.value === value} onClick={() => onChange(option.value)}>{option.label}{option.count ? <b>{option.count}</b> : null}</button>)}</div>;
}
