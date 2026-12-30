import { Capacitor } from '@capacitor/core';
import type { Placement, TrackClip } from '@vitamate/domain';
import { lookMatrix, PLAIN, type FilterId } from '../media/look';
import { stageVideo, plainFetch, VideoTools, type VideoClip } from './video';

/** Guarda en Fotos (iPhone) o descarga (web). Devuelve lo que hay que decirle a la persona. */
export async function savePhoto(image: string): Promise<string> {
  if (Capacitor.isNativePlatform()) { await VideoTools.savePhoto({ data: image.slice(image.indexOf(',') + 1) }); return 'Guardada en Fotos.'; }
  const [head, body] = image.split(',');
  download(new Blob([Uint8Array.from(atob(body), (letter) => letter.charCodeAt(0))], { type: head.slice(5).split(';')[0] }), head.includes('png') ? 'png' : 'jpg');
  return 'Descargada.';
}

export interface FinishedVideo { video: Pick<VideoClip, 'url' | 'path' | 'file' | 'flip'>; start: number; duration: number; muted: boolean; frame: Placement; colors: [string, string]; filter: FilterId; overlay: string | null; music: TrackClip | null }
/** El teléfono arma el video con filtro, textos y música. En la web se descarga el original. */
export async function saveVideo({ video, start, duration, muted, frame, colors, filter, overlay, music }: FinishedVideo): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    download(video.file ?? await (await fetch(video.url)).blob(), 'mp4');
    return 'Descargamos el video. Desde el iPhone se guarda también con textos y música.';
  }
  const remote = /^https:/.test(video.url) && !video.path && !video.url.startsWith(window.location.origin);
  const own = !video.path && !remote;
  const path = video.path ?? (remote ? video.url : await stageVideo(video.file ?? await (await plainFetch(video.url)).blob()));
  try {
    await VideoTools.saveVideo({
      path, start, duration, muted, flip: Boolean(video.flip), x: frame.x, y: frame.y, scale: frame.scale, rotation: frame.rotation, colors,
      matrix: filter === 'normal' ? undefined : lookMatrix({ ...PLAIN, filter }), overlay: overlay ? overlay.slice(overlay.indexOf(',') + 1) : undefined, music: music?.audio ? { url: music.audio, start: music.start } : undefined,
    });
  } finally { if (own) void VideoTools.discard({ path }).catch(() => undefined); }
  return 'Guardado en Fotos.';
}

function download(blob: Blob, extension: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `vitamate-${Date.now()}.${extension}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 20_000);
}
