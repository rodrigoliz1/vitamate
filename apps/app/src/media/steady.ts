/** Lo último que vio cada cámara, muy pequeño y sólo en memoria: se muestra borroso mientras vuelve a encender. */
const looks = new Map<string, HTMLCanvasElement>();
export const lastLook = (facing: string) => looks.get(facing);
export function keepLook(video: HTMLVideoElement | null, facing: string): void {
  if (!video?.videoWidth || video.readyState < 2) return;
  const look = document.createElement('canvas');
  look.width = 72;
  look.height = Math.round(72 * video.videoHeight / video.videoWidth);
  try { look.getContext('2d')?.drawImage(video, 0, 0, look.width, look.height); looks.set(facing, look); } catch { /* Sin imagen previa sólo se ve el fondo. */ }
}

const SETTLE_MS = 700;

/**
 * iOS dibuja el video en una capa propia que al empezar todavía no tiene su tamaño: se ve un rectángulo chico que salta.
 * Mientras se acomoda, encima va un lienzo con los mismos cuadros, ya del tamaño correcto. Se quita solo.
 * `onFirst` avisa cuando la primera imagen ya está a la vista.
 */
export function steadyVideo(video: HTMLVideoElement, onFirst?: () => void): () => void {
  let frame = 0;
  let until = 0;
  const cover = document.createElement('canvas');
  cover.className = 'video-cover';
  cover.setAttribute('aria-hidden', 'true');
  const stop = () => { cancelAnimationFrame(frame); cover.remove(); };
  const paint = () => {
    frame = requestAnimationFrame(paint);
    const { videoWidth, videoHeight, offsetWidth: width, offsetHeight: height } = video;
    if (video.readyState < 2 || !videoWidth || !width || !height) return;
    const look = getComputedStyle(video);
    const density = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * density);
    const h = Math.round(height * density);
    if (cover.width !== w || cover.height !== h) { cover.width = w; cover.height = h; }
    Object.assign(cover.style, { left: `${video.offsetLeft}px`, top: `${video.offsetTop}px`, width: `${width}px`, height: `${height}px`, transform: look.transform, scale: look.scale, borderRadius: look.borderRadius });
    const fit = (look.objectFit === 'contain' ? Math.min : Math.max)(w / videoWidth, h / videoHeight);
    const context = cover.getContext('2d');
    if (!context) return;
    if (look.objectFit === 'contain') { context.fillStyle = '#0b0d0c'; context.fillRect(0, 0, w, h); }
    context.drawImage(video, (w - videoWidth * fit) / 2, (h - videoHeight * fit) / 2, videoWidth * fit, videoHeight * fit);
    if (!until) { video.after(cover); until = performance.now() + SETTLE_MS; onFirst?.(); } else if (performance.now() > until) stop();
  };
  frame = requestAnimationFrame(paint);
  return stop;
}

/** Espera a que la pantalla de la cámara esté dibujada y quieta: encenderla antes congela la animación al abrir. */
export function whenStill(element: () => HTMLElement | null, alive: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    const limit = performance.now() + 700;
    let before = '';
    let calm = 0;
    const look = () => {
      const box = element()?.getBoundingClientRect();
      const now = box ? `${Math.round(box.left)}:${Math.round(box.top)}:${Math.round(box.width)}:${Math.round(box.height)}` : '';
      calm = box?.width && now === before ? calm + 1 : 0;
      before = now;
      if (calm >= 2 || !alive() || performance.now() > limit) resolve(); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}
