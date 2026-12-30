import { useEffect, useRef, useState, type RefObject } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { chevronBack, chevronForward, closeOutline } from 'ionicons/icons';
import { setNativeTheme } from '../services/nativePlatform';
import { useGesture } from './gesture';

const SPRING = 'transform 320ms cubic-bezier(.32,.72,0,1)';
const MAX = 5;

/** La foto se despega con dos dedos, sigue la mano y regresa a su lugar. La página no se mueve. */
export function useLiftZoom(target: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = target.current;
    if (!element) return undefined;
    let ghost: HTMLImageElement | null = null;
    let shade: HTMLElement | null = null;
    let source: HTMLImageElement | null = null;
    let origin = { x: 0, y: 0, distance: 1, left: 0, top: 0 };
    const read = (touches: TouchList) => ({ x: (touches[0].clientX + touches[1].clientX) / 2, y: (touches[0].clientY + touches[1].clientY) / 2, distance: Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY) || 1 });
    const start = (event: TouchEvent) => {
      if (event.touches.length !== 2 || ghost) return;
      const image = event.target instanceof HTMLImageElement ? event.target : null;
      if (!image?.complete || !image.naturalWidth) return;
      event.preventDefault();
      const box = image.getBoundingClientRect();
      source = image;
      origin = { ...read(event.touches), left: box.left, top: box.top };
      shade = document.createElement('div');
      shade.className = 'lift-shade';
      ghost = image.cloneNode() as HTMLImageElement;
      ghost.removeAttribute('loading');
      ghost.className = 'lift-photo';
      ghost.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;transform-origin:${origin.x - box.left}px ${origin.y - box.top}px`;
      document.body.append(shade, ghost);
      image.style.visibility = 'hidden';
    };
    const move = (event: TouchEvent) => {
      if (!ghost) return;
      event.preventDefault();
      if (event.touches.length < 2) return;
      const now = read(event.touches);
      const scale = Math.min(MAX, Math.max(1, now.distance / origin.distance));
      ghost.style.transform = `translate(${now.x - origin.x}px, ${now.y - origin.y}px) scale(${scale})`;
      if (shade) shade.style.opacity = String(Math.min(.75, (scale - 1) * .6));
    };
    const end = (event: TouchEvent) => {
      if (!ghost || event.touches.length > 1) return;
      const [photo, dark, image] = [ghost, shade, source];
      ghost = null;
      photo.style.transition = SPRING;
      photo.style.transform = 'none';
      if (dark) { dark.style.transition = 'opacity 260ms'; dark.style.opacity = '0'; }
      window.setTimeout(() => { photo.remove(); dark?.remove(); if (image) image.style.visibility = ''; }, 320);
    };
    element.addEventListener('touchstart', start, { passive: false });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
    return () => {
      element.removeEventListener('touchstart', start);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
      ghost?.remove();
      shade?.remove();
      if (source) source.style.visibility = '';
    };
  }, [target]);
}

/** Lugar dentro de un álbum. */
export interface AlbumPlace { index: number; count: number; onStep(by: number): void }
function Viewer({ photo, alt, place, onClose }: { photo: string; alt: string; place?: AlbumPlace; onClose(): void }) {
  const surface = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const view = useRef({ x: 0, y: 0, scale: 1 });
  const lastTap = useRef(0);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  const paint = (smooth = false) => {
    const { x, y, scale } = view.current;
    if (!image.current || !surface.current) return;
    image.current.style.transition = smooth ? SPRING : 'none';
    image.current.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    const away = scale <= 1 ? Math.min(1, Math.abs(y) / 420) : 0;
    surface.current.style.backgroundColor = `rgba(0, 0, 0, ${1 - away * .7})`;
  };
  /** Hasta dónde se puede mover sin dejar huecos. */
  const settle = () => {
    const box = surface.current?.getBoundingClientRect();
    const photoBox = image.current;
    if (!box || !photoBox) return;
    const current = view.current;
    const scale = Math.min(MAX, Math.max(1, current.scale));
    const fit = Math.min(box.width / (photoBox.naturalWidth || 1), box.height / (photoBox.naturalHeight || 1));
    const roomX = Math.max(0, (photoBox.naturalWidth * fit * scale - box.width) / 2);
    const roomY = Math.max(0, (photoBox.naturalHeight * fit * scale - box.height) / 2);
    view.current = { scale, x: Math.min(roomX, Math.max(-roomX, current.x)), y: Math.min(roomY, Math.max(-roomY, current.y)) };
    setZoomed(scale > 1.01);
    paint(true);
  };
  const zoomBy = (factor: number, x: number, y: number) => {
    const box = surface.current?.getBoundingClientRect();
    if (!box) return;
    const point = { x: x - box.left - box.width / 2, y: y - box.top - box.height / 2 };
    const { x: vx, y: vy, scale } = view.current;
    const next = Math.min(MAX * 1.3, Math.max(.7, scale * factor));
    const real = next / scale;
    view.current = { scale: next, x: point.x - (point.x - vx) * real, y: point.y - (point.y - vy) * real };
  };
  const wheel = useRef(0);
  useGesture(surface, {
    onMove: ({ dx, dy, scale, x, y, fingers }) => {
      if (scale !== 1) zoomBy(scale, x, y);
      const loose = view.current.scale > 1.01 || fingers > 1;
      view.current = { ...view.current, x: view.current.x + (loose ? dx : dx * .35), y: view.current.y + dy };
      paint();
    },
    onEnd: ({ moved, held, x, y, vy }) => {
      if (moved < 8 && held < 280) {
        const now = performance.now();
        if (now - lastTap.current < 320) {
          lastTap.current = 0;
          if (view.current.scale > 1.01) view.current = { x: 0, y: 0, scale: 1 }; else zoomBy(2.5, x, y);
        } else lastTap.current = now;
        return settle();
      }
      const { x: side, y: rise, scale: size } = view.current;
      // Con una sola foto a tamaño normal el arrastre lateral pesa; en un álbum cambia de foto.
      if (place && size <= 1.01 && Math.abs(side) > 28 && Math.abs(side) > Math.abs(rise)) place.onStep(side < 0 ? 1 : -1);
      else if (view.current.scale <= 1.01 && (Math.abs(view.current.y) > 120 || Math.abs(vy) > 700)) {
        view.current = { ...view.current, y: Math.sign(view.current.y || vy) * window.innerHeight };
        paint(true);
        window.setTimeout(onClose, 160);
        return undefined;
      }
      return settle();
    },
    onWheel: (factor, x, y) => { zoomBy(factor, x, y); paint(); window.clearTimeout(wheel.current); wheel.current = window.setTimeout(settle, 140); },
  });
  return <div className={`photo-viewer${zoomed ? ' is-zoomed' : ''}`} ref={surface}><img ref={image} src={photo} alt={alt} draggable={false} /><button type="button" className="media-round" aria-label="Cerrar" onPointerDown={(event) => event.stopPropagation()} onClick={onClose}><IonIcon icon={closeOutline} /></button>
    {place && <><b className="viewer-count" translate="no">{`${place.index + 1}/${place.count}`}</b>{place.index > 0 && <button type="button" className="post-step is-back" aria-label="Foto anterior" onPointerDown={(event) => event.stopPropagation()} onClick={() => place.onStep(-1)}><IonIcon icon={chevronBack} /></button>}{place.index < place.count - 1 && <button type="button" className="post-step" aria-label="Foto siguiente" onPointerDown={(event) => event.stopPropagation()} onClick={() => place.onStep(1)}><IonIcon icon={chevronForward} /></button>}</>}</div>;
}

/** Foto a pantalla completa: pellizco, doble toque y arrastrar para cerrar. */
export function PhotoViewer({ photo, alt, place, onClose }: { photo: string | null; alt: string; place?: AlbumPlace; onClose(): void }) {
  return <IonModal className="full-modal is-photo" isOpen={Boolean(photo)} onDidDismiss={onClose}>{photo && <Viewer key={photo} photo={photo} alt={alt} place={place} onClose={onClose} />}</IonModal>;
}
