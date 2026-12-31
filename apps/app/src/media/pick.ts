import { Camera, MediaType, MediaTypeSelection } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import type { NativePhotoSource } from '../services/nativeCamera';
import { galleryReady, openGallery } from './choose';

/** Archivo elegido. En el teléfono `path` permite recortar el video sin cargarlo completo. */
export interface Picked { kind: 'photo' | 'video'; url: string; path?: string; file?: Blob }
const MAX_SIDE = 2_160;
const PHOTO = { quality: 92, targetWidth: MAX_SIDE, targetHeight: MAX_SIDE, correctOrientation: true };
const cancelled = (reason: unknown) => /cancel/i.test(String((reason as Error)?.message ?? reason));

export async function pickMedia({ source = 'photos', videos = false, limit = 1 }: { source?: NativePhotoSource | 'video'; videos?: boolean | 'only'; limit?: number } = {}): Promise<Picked[]> {
  if (source === 'photos' && galleryReady()) return openGallery({ videos, limit });
  if (Capacitor.isNativePlatform()) {
    try {
      if (source !== 'photos' && (await Camera.requestPermissions({ permissions: ['camera'] })).camera === 'denied') throw new Error('Permite el acceso a Cámara para VITAMATE en Ajustes.');
      const results = source === 'camera' ? [await Camera.takePhoto(PHOTO)]
        : source === 'video' ? [await Camera.recordVideo({ isPersistent: false })]
        : (await Camera.chooseFromGallery({ ...PHOTO, mediaType: videos === 'only' ? MediaTypeSelection.Video : videos ? MediaTypeSelection.All : MediaTypeSelection.Photo, allowMultipleSelection: limit > 1, limit })).results;
      return results.flatMap((item) => item?.webPath ? [{ kind: item.type === MediaType.Video ? 'video' as const : 'photo' as const, url: item.webPath, path: item.uri }] : []);
    } catch (reason) {
      if (cancelled(reason)) return [];
      throw reason;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = source === 'video' || videos === 'only' ? 'video/*' : videos ? 'image/*,video/mp4,video/quicktime' : 'image/*';
    input.multiple = limit > 1;
    if (source !== 'photos') input.capture = 'environment';
    // Safari no abre el selector de un campo que no está en la página.
    input.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(input);
    const finish = (files: Picked[]) => { input.remove(); resolve(files); };
    input.oncancel = () => finish([]);
    input.onchange = () => finish([...(input.files ?? [])].slice(0, limit).map((file) => ({ kind: file.type.startsWith('video/') ? 'video' : 'photo', url: URL.createObjectURL(file), file })));
    input.click();
  });
}

/** Foto lista para dibujar, con un tamaño que no agota la memoria del teléfono. Al redibujarla se pierde la ubicación. */
export async function readPhoto(url: string, max = MAX_SIDE): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('No pudimos abrir esa foto. Prueba con otra.')); image.src = url; });
  return shrink(image, image.naturalWidth, image.naturalHeight, max);
}
export function shrink(source: CanvasImageSource, width: number, height: number, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: max <= 900 });
  if (!context) throw new Error('Este dispositivo no pudo procesar la fotografía.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
