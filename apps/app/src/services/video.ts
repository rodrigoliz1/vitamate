import { Capacitor, registerPlugin } from '@capacitor/core';
import { STORY_SECONDS } from '@vitamate/domain';
import { networkApi } from './network';

interface VideoToolsPlugin {
  recent(options: { ask?: boolean; limit?: number }): Promise<{ state: 'ok' | 'ask' | 'denied'; items: RecentItem[] }>; openRecent(options: { id: string }): Promise<{ path: string }>;
  trim(options: { path: string; start: number; duration: number; muted: boolean }): Promise<{ path: string }>; append(options: { path?: string; data: string }): Promise<{ path: string }>; discard(options: { path: string }): Promise<void>;
  savePhoto(options: { data: string }): Promise<void>;
  saveVideo(options: { path: string; start: number; duration: number; muted: boolean; flip: boolean; x: number; y: number; scale: number; rotation: number; colors: [string, string]; matrix?: number[]; overlay?: string; music?: { url: string; start: number } }): Promise<void> }
/** Lo último del carrete. `ask`: todavía no se ha pedido permiso. */
export interface RecentItem { id: string; thumb: string; video: boolean; seconds: number }
export const VideoTools = registerPlugin<VideoToolsPlugin>('VideoTools');
const MAX_BYTES = 45_000_000;
export interface VideoClip { url: string; path?: string; file?: Blob; width: number; height: number; duration: number; flip?: boolean; /** Ampliación con la que se grabó, si la cámara no la aplicó. */ zoom?: number }

const waitFor = (video: HTMLVideoElement, event: string, ms: number) => new Promise<void>((resolve, reject) => {
  const done = (action: () => void) => () => { window.clearTimeout(timer); video.removeEventListener(event, ok); video.removeEventListener('error', bad); action(); };
  const ok = done(resolve);
  const bad = done(() => reject(new Error('No pudimos abrir ese video. Prueba con otro.')));
  const timer = window.setTimeout(bad, ms);
  video.addEventListener(event, ok);
  video.addEventListener('error', bad);
});

async function openVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = url;
  const ready = waitFor(video, 'loadeddata', 15_000);
  video.load();
  await ready;
  if (!Number.isFinite(video.duration)) {
    // Una grabación recién hecha puede no traer su duración hasta recorrerla.
    const known = waitFor(video, 'durationchange', 4_000).catch(() => undefined);
    video.currentTime = 1e7;
    await known;
    video.currentTime = 0;
  }
  return video;
}

export async function readClip(source: Pick<VideoClip, 'url' | 'path' | 'file' | 'flip' | 'zoom'>): Promise<VideoClip> {
  const video = await openVideo(source.url);
  const { videoWidth: width, videoHeight: height, duration } = video;
  video.removeAttribute('src');
  video.load();
  if (!width || !height) throw new Error('No pudimos abrir ese video. Prueba con otro.');
  return { ...source, width, height, duration: Number.isFinite(duration) ? duration : STORY_SECONDS };
}

/** Cuadros del video en esos segundos, para la tira de recorte y la portada. */
export async function grabFrames(url: string, times: number[], side = 640, each?: (frame: HTMLCanvasElement, index: number) => void): Promise<HTMLCanvasElement[]> {
  const video = await openVideo(url);
  const frames: HTMLCanvasElement[] = [];
  for (const [index, time] of times.entries()) {
    const target = Math.min(Math.max(0, video.duration - .05), Math.max(.01, time));
    if (Math.abs(video.currentTime - target) > .01) { const ready = waitFor(video, 'seeked', 6_000); video.currentTime = target; await ready; }
    const scale = Math.min(1, side / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    frames.push(canvas);
    each?.(canvas, index);
  }
  video.removeAttribute('src');
  video.load();
  return frames;
}

/** Fetch original: el de la app pasa los datos como texto y un video no cabe. */
export const plainFetch: typeof fetch = (input, init) => ((window as { CapacitorWebFetch?: typeof fetch }).CapacitorWebFetch ?? window.fetch).call(window, input, init);

/** Pasa una grabación hecha en la app a un archivo temporal, por partes para no llenar la memoria. */
export async function stageVideo(file: Blob): Promise<string> {
  let path: string | undefined;
  for (let from = 0; from < file.size; from += 1_500_000) {
    const part = file.slice(from, from + 1_500_000);
    const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.onerror = () => reject(new Error('No pudimos preparar el video.')); reader.readAsDataURL(part); });
    ({ path } = await VideoTools.append({ path, data }));
  }
  if (!path) throw new Error('No pudimos preparar el video.');
  return path;
}

/** Recorta y comprime en el teléfono. Lo recortado y el sonido que se quitó no salen de él. */
export async function prepareVideo(clip: VideoClip, start: number, duration: number, muted = false): Promise<{ body: Blob; start: number }> {
  let body = clip.file;
  let from = start;
  const temporary: string[] = [];
  try {
    if (Capacitor.isNativePlatform()) {
      let source = clip.path;
      if (!source) { source = await stageVideo(clip.file ?? await (await plainFetch(clip.url)).blob()); temporary.push(source); }
      const trimmed = (await VideoTools.trim({ path: source, start, duration, muted })).path;
      temporary.push(trimmed);
      // Se lee completo aquí: el archivo temporal se borra al salir.
      body = new Blob([await (await plainFetch(Capacitor.convertFileSrc(trimmed))).arrayBuffer()]);
      from = 0;
    }
    body ??= await (await plainFetch(clip.url)).blob();
    if (body.size > MAX_BYTES) throw new Error('El video pesa demasiado. Recórtalo o elige uno más corto.');
    return { body: new Blob([body], { type: 'video/mp4' }), start: from };
  } finally { for (const path of temporary) void VideoTools.discard({ path }).catch(() => undefined); }
}

/** Pide permiso para subir el video de una publicación y lo manda directo al almacén. */
export async function uploadVideo(clip: VideoClip, start: number, duration: number, muted = false): Promise<{ path: string; start: number; body: Blob }> {
  const { body, start: from } = await prepareVideo(clip, start, duration, muted);
  return { path: await sendVideo(body), start: from, body };
}
export async function sendVideo(body: Blob): Promise<string> {
  const ticket = await networkApi.videoTicket();
  const answer = await plainFetch(ticket.url, { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body }).catch(() => null);
  if (!answer?.ok) throw new Error('No pudimos subir el video. Revisa tu conexión e inténtalo de nuevo.');
  return ticket.path;
}
