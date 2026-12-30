import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { prepareFoodPhoto } from '../services/imageCompression';
import { networkApi } from '../services/network';
import { pickNativePhoto, type NativePhotoSource } from '../services/nativeCamera';

/** Lo último que respondió el servidor, para abrir cada pantalla sin espera. */
const cache = new Map<string, unknown>();
export const forgetSocial = (): void => cache.clear();

export function useRemote<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>(() => ({ key, data: (cache.get(key) as T) ?? null, error: '' }));
  const turn = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await loader.current();
      if (mine !== turn.current) return;
      cache.set(key, data);
      setState({ key, data, error: '' });
    } catch (reason) {
      if (mine === turn.current) setState((current) => ({ key, data: current.key === key ? current.data : null, error: reason instanceof Error ? reason.message : 'No pudimos cargar esto. Inténtalo de nuevo.' }));
    }
  }, [key]);
  useEffect(() => { void refresh(); return () => { turn.current += 1; }; }, [refresh]);
  const update = useCallback((change: (data: T) => T) => setState((current) => {
    if (!current.data) return current;
    const data = change(current.data);
    cache.set(key, data);
    return { ...current, data };
  }), [key]);
  const current = state.key === key ? state : { key, data: (cache.get(key) as T) ?? null, error: '' };
  return { data: current.data, error: current.error, refresh, update };
}

// Cada respuesta trae un enlace temporal distinto para la misma foto. Se conserva
// el primero mientras sirva, para que la imagen no parpadee al actualizar.
const LINK_MS = 20 * 3_600_000;
const links = new Map<string, { url: string; at: number }>();
export function stableUrl(url: string): string {
  if (url.startsWith('data:')) return url;
  const [path] = url.split('?');
  const known = links.get(path);
  if (known && Date.now() - known.at < LINK_MS) return known.url;
  links.set(path, { url, at: Date.now() });
  return url;
}

/** Abre cámara o fotos. Al volver a dibujarla se pierde la ubicación que trae el archivo. */
export async function pickPhoto(source: NativePhotoSource = 'photos', max = 1_440): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const picked = await pickNativePhoto(source);
      return picked ? await prepareFoodPhoto(await (await fetch(picked)).blob(), max) : null;
    } catch (reason) {
      if (String(reason).toLocaleLowerCase('es-MX').includes('cancel')) return null;
      throw reason;
    }
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      return prepareFoodPhoto(file, max).then(resolve, reject);
    };
    input.click();
  });
}

export const uploadPhoto = networkApi.uploadPhoto;

/** Recorta al centro en cuadro: así se ve la foto de perfil en todos lados. */
export async function squarePhoto(dataUrl: string, size = 512): Promise<string> {
  const image = new Image();
  await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('No pudimos preparar la fotografía.')); image.src = dataUrl; });
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')?.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', .85);
}
