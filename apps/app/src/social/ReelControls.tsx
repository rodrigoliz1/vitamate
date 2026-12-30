import { useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref, type RefObject } from 'react';
import { IonIcon } from '@ionic/react';
import { closeOutline, flagOutline, eyeOffOutline, trashOutline } from 'ionicons/icons';
import { REEL_SPEEDS, t, type SocialPost } from '@vitamate/domain';
import { clock } from '../media/MusicPicker';
import { workoutHaptics } from '../services/workoutActivity';
import { Switch } from '../shop/parts';
import { SheetFrame } from './ui';

export const speedName = (speed: number) => `${speed}x`;

export function Speeds({ value, onChange }: { value: number; onChange(speed: number): void }) {
  return <div className="reel-speeds" role="radiogroup" aria-label="Velocidad">{REEL_SPEEDS.map((speed) => <button type="button" key={speed} role="radio" translate="no" aria-checked={value === speed} onClick={() => { workoutHaptics.tap(); onChange(speed); }}>{speedName(speed)}</button>)}</div>;
}

/** Pantalla despejada: sólo queda el video, su velocidad y cómo volver. */
export function CleanBar({ speed, onSpeed, onClose }: { speed: number; onSpeed(speed: number): void; onClose(): void }) {
  return <div className="reel-clean"><Speeds value={speed} onChange={onSpeed} /><button type="button" className="reel-round" aria-label="Volver a mostrar todo" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>;
}

export function ReelMenu({ post, mine, speed, clean, auto, onSpeed, onClean, onAuto, onHide, onReport, onDelete, onClose }: { post: SocialPost; mine: boolean; speed: number; clean: boolean; auto: boolean; onSpeed(speed: number): void; onClean(on: boolean): void; onAuto(on: boolean): void; onHide(): void; onReport(): void; onDelete(): void; onClose(): void }) {
  const [sure, setSure] = useState(false);
  return <SheetFrame title="Opciones" onClose={onClose}>
    <h3 className="reel-menu-title">Velocidad</h3><Speeds value={speed} onChange={onSpeed} />
    <p className="social-note">Mantén presionado el video para verlo a 2x. Si bajas el dedo antes de soltar, se queda así.</p>
    <div className="settings-group"><Switch label="Pantalla despejada" hint="También separando dos dedos sobre el video." on={clean} onChange={onClean} /><Switch label="Pasar solo al siguiente" hint="Cuando termina uno, empieza el que sigue." on={auto} onChange={onAuto} /></div>
    {mine ? <div className="settings-group">{Boolean(post.products?.length) && <div className="settings-row"><span className="social-setting"><strong>{post.productOpens === 1 ? '1 persona abrió el producto' : t`${post.productOpens ?? 0} personas abrieron el producto`}</strong></span></div>}<button type="button" className="settings-row sell-link reel-danger" onClick={() => sure ? onDelete() : setSure(true)}><IonIcon icon={trashOutline} /><span className="social-setting"><strong>{sure ? 'Toca otra vez para eliminarlo' : 'Eliminar reel'}</strong>{sure && <small>No se puede deshacer.</small>}</span></button></div>
      : <div className="settings-group"><button type="button" className="settings-row sell-link" onClick={onHide}><IonIcon icon={eyeOffOutline} /><span className="social-setting"><strong>No me interesa</strong></span></button><button type="button" className="settings-row sell-link reel-danger" onClick={onReport}><IonIcon icon={flagOutline} /><span className="social-setting"><strong>Reportar</strong></span></button></div>}
  </SheetFrame>;
}

export interface ReelBar { show(now: number, total: number): void }
/** Avance del video. Se arrastra para ir a cualquier parte, con el tiempo a la vista. */
export function Scrubber({ video, control, onHeld }: { video: RefObject<HTMLVideoElement>; control: Ref<ReelBar>; onHeld(held: boolean): void }) {
  const line = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const [time, setTime] = useState<[number, number] | null>(null);
  const paint = (now: number, total: number) => {
    if (!total) return;
    if (line.current) line.current.style.transform = `scaleX(${now / total})`;
    root.current?.setAttribute('aria-valuenow', String(Math.round(now)));
    root.current?.setAttribute('aria-valuemax', String(Math.round(total)));
    root.current?.setAttribute('aria-valuetext', `${clock(now)} / ${clock(total)}`);
  };
  useImperativeHandle(control, () => ({ show: (now, total) => { if (!held.current) paint(now, total); } }));
  const go = (event: PointerEvent) => {
    const element = video.current;
    const box = root.current?.getBoundingClientRect();
    if (!element || !box || !Number.isFinite(element.duration)) return;
    const total = element.duration;
    const now = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * total;
    element.currentTime = Math.min(now, Math.max(0, total - .05));
    paint(now, total);
    setTime([now, total]);
  };
  const end = () => { if (!held.current) return; held.current = false; setTime(null); onHeld(false); };
  const key = (event: KeyboardEvent) => {
    const element = video.current;
    if (!element || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    element.currentTime = Math.min(element.duration || 0, Math.max(0, element.currentTime + (event.key === 'ArrowRight' ? 3 : -3)));
  };
  return <>{time && <span className="reel-time" translate="no" aria-hidden="true"><b>{clock(time[0])}</b> / {clock(time[1])}</span>}
    <div ref={root} className={`reel-scrub${time ? ' is-held' : ''}`} role="slider" tabIndex={0} aria-label="Avance del video" aria-valuemin={0} aria-valuemax={0} aria-valuenow={0} onKeyDown={key}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); held.current = true; workoutHaptics.tap(); onHeld(true); go(event); }} onPointerMove={(event) => { if (held.current) go(event); }} onPointerUp={end} onPointerCancel={end}><i><b ref={line} /></i></div></>;
}
