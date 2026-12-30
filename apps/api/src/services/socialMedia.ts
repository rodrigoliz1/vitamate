import { allowPersistentRequest } from './rateLimit.js';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { networkRepository } from '../repositories/networkRepository.js';
import { requireSupabase } from './supabase.js';

const BUCKET = 'social-media';
const LINK_SECONDS = 24 * 3_600;
const MAX_BYTES = 3_500_000;
export const MAX_VIDEO_BYTES = 45_000_000;
const MAX_VOICE_BYTES = 12_000_000;
/** Categorías que no se publican. Lo demás se deja a los reportes, para no censurar de más. */
const REFUSED = ['sexual', 'sexual/minors', 'violence/graphic', 'hate/threatening', 'harassment/threatening', 'self-harm/instructions', 'self-harm/intent', 'illicit/violent'];

const refused = () => Object.assign(new Error('Esto no se puede publicar en VITAMATE. Prueba con otra foto o texto.'), { statusCode: 422, code: 'CONTENT_REFUSED' });
const badPhoto = () => Object.assign(new Error('No pudimos leer esa foto. Prueba con otra.'), { statusCode: 400, code: 'PHOTO_INVALID' });

export function decodePhoto(dataUrl: string): Buffer {
  const base64 = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)?.[1];
  const bytes = base64 ? Buffer.from(base64, 'base64') : null;
  if (!bytes || bytes.length < 100 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw badPhoto();
  return bytes;
}

/** Revisión automática de lo que otras personas van a ver. Si el servicio no
 * responde no bloquea: siguen existiendo reportar y bloquear. */
export async function checkContent(input: { text?: string; photo?: string }): Promise<void> {
  const text = input.text?.trim();
  if (!config.OPENAI_API_KEY || (!text && !input.photo)) return;
  let flagged = false;
  try {
    const response = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: [...(text ? [{ type: 'text', text }] : []), ...(input.photo ? [{ type: 'image_url', image_url: { url: input.photo } }] : [])] }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) { console.warn('moderation unavailable', response.status); return; }
    const { results } = await response.json() as { results?: Array<{ categories: Record<string, boolean> }> };
    flagged = Boolean(results?.some(({ categories }) => REFUSED.some((name) => categories[name])));
  } catch (error) { console.warn('moderation unavailable', (error as Error).name); return; }
  if (flagged) throw refused();
}

/** Capa transparente con el texto y los dibujos que van sobre un video. */
function decodeOverlay(dataUrl: string): Buffer {
  const base64 = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)?.[1];
  const bytes = base64 ? Buffer.from(base64, 'base64') : null;
  if (!bytes || bytes.length < 60 || bytes.length > MAX_BYTES || !bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) throw badPhoto();
  return bytes;
}

export async function storePhoto(user: string, dataUrl: string): Promise<string> {
  const overlay = dataUrl.startsWith('data:image/png');
  const bytes = overlay ? decodeOverlay(dataUrl) : decodePhoto(dataUrl);
  await checkContent({ photo: dataUrl });
  const path = `${user}/${randomUUID()}.${overlay ? 'png' : 'jpg'}`;
  const { error } = await requireSupabase().storage.from(BUCKET).upload(path, bytes, { contentType: overlay ? 'image/png' : 'image/jpeg', cacheControl: '31536000' });
  if (error) throw Object.assign(new Error('No pudimos subir la foto. Inténtalo de nuevo.'), { statusCode: 503, code: 'PHOTO_UPLOAD_FAILED', exposeMessage: true, cause: error });
  return path;
}

/** Permiso para subir un solo video directo al almacén. Antes se revisan cuadros del video. */
export async function videoTicket(user: string, frames: string[]): Promise<{ path: string; url: string }> {
  await Promise.all(frames.map((frame) => { decodePhoto(frame); return checkContent({ photo: frame }); }));
  const path = `${user}/${randomUUID()}.mp4`;
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) throw Object.assign(new Error('No pudimos subir el video. Inténtalo de nuevo.'), { statusCode: 503, code: 'VIDEO_UPLOAD_FAILED', exposeMessage: true, cause: error });
  return { path, url: data.signedUrl };
}

/** Permiso para subir una sola nota de voz. */
export async function voiceTicket(user: string, kind: 'm4a' | 'wav'): Promise<{ path: string; url: string }> {
  const path = `${user}/${randomUUID()}.${kind}`;
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) throw Object.assign(new Error('No pudimos subir tu nota de voz. Inténtalo de nuevo.'), { statusCode: 503, code: 'VOICE_UPLOAD_FAILED', exposeMessage: true, cause: error });
  return { path, url: data.signedUrl };
}

export async function fileLink(path: string): Promise<string> {
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUrl(path, 3_600);
  if (error || !data) throw Object.assign(new Error('Ese archivo ya no está disponible.'), { statusCode: 404, code: 'FILE_MISSING', cause: error });
  return data.signedUrl;
}

export async function readFile(path: string): Promise<Buffer> {
  const { data, error } = await requireSupabase().storage.from(BUCKET).download(path);
  if (error || !data) throw Object.assign(new Error('Ese archivo ya no está disponible.'), { statusCode: 404, code: 'FILE_MISSING', cause: error });
  return Buffer.from(await data.arrayBuffer());
}

export async function confirmVoice(path: string): Promise<void> {
  const [folder, name] = path.split('/');
  const { data, error } = await requireSupabase().storage.from(BUCKET).list(folder, { limit: 1, search: name });
  const file = data?.find((item) => item.name === name);
  const { size = 0, mimetype = '' } = (file?.metadata ?? {}) as { size?: number; mimetype?: string };
  if (!error && file && size > 200 && size <= MAX_VOICE_BYTES && mimetype.startsWith('audio/')) return;
  if (file) await removePhotos([path]);
  throw Object.assign(new Error('Tu nota de voz no terminó de subir. Inténtalo de nuevo.'), { statusCode: 409, code: 'VOICE_MISSING' });
}

/** El video lo subió el teléfono: aquí se confirma que llegó, que es video y que cabe. */
export async function confirmVideo(path: string): Promise<void> {
  const [folder, name] = path.split('/');
  const { data, error } = await requireSupabase().storage.from(BUCKET).list(folder, { limit: 1, search: name });
  const file = data?.find((item) => item.name === name);
  const { size = 0, mimetype = '' } = (file?.metadata ?? {}) as { size?: number; mimetype?: string };
  if (!error && file && size > 1_000 && size <= MAX_VIDEO_BYTES && mimetype.startsWith('video/')) return;
  if (file) await removePhotos([path]);
  throw Object.assign(new Error('El video no terminó de subir. Inténtalo de nuevo.'), { statusCode: 409, code: 'VIDEO_MISSING' });
}

export async function removePhotos(paths: Array<string | null | undefined>): Promise<void> {
  const present = paths.filter((path): path is string => Boolean(path));
  if (!present.length) return;
  const { error } = await requireSupabase().storage.from(BUCKET).remove(present);
  if (error) console.warn('social photo removal failed', error.name);
}

/** Archivos que se subieron y nunca se publicaron (o cuya publicación falló), después de un día. */
const SWEEP_MS = 12 * 3_600_000;
export async function sweepUnused(user: string): Promise<void> {
  // Revisa todos sus archivos: dos veces al día bastan, no en cada publicación.
  if (!await allowPersistentRequest(`social-sweep:${user}`, 1, SWEEP_MS)) return;
  const { data, error } = await requireSupabase().storage.from(BUCKET).list(user, { limit: 1_000, sortBy: { column: 'created_at', order: 'desc' } });
  if (error || !data?.length) return;
  const old = data.filter(({ created_at: at }) => at && Date.now() - Date.parse(at) > 24 * 3_600_000).map(({ name }) => `${user}/${name}`);
  if (old.length) await removePhotos(await networkRepository.unusedFiles(user, old));
}

/** Si algo no se puede borrar, falla: la cuenta no se elimina dejando fotos sin dueño. */
export async function removeAllPhotos(user: string, bucket = BUCKET): Promise<void> {
  const folder = requireSupabase().storage.from(bucket);
  for (let turn = 0; turn < 50; turn += 1) {
    const { data, error } = await folder.list(user, { limit: 1_000 });
    if (error) throw error;
    if (!data.length) return;
    const { error: failed } = await folder.remove(data.map(({ name }) => `${user}/${name}`));
    if (failed) throw failed;
    if (data.length < 1_000) return;
  }
}

const MEDIA_KEYS = new Set(['avatar', 'photo', 'photos', 'video', 'overlay', 'clip', 'front']);
const isPath = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|mp4|m4a|wav)$/.test(value);

/** Las pistas son públicas: su enlace no vence. */
const trackUrl = (file: unknown) => typeof file === 'string' && /^[a-z0-9-]+\.m4a$/.test(file) ? requireSupabase().storage.from('music').getPublicUrl(file).data.publicUrl : null;

/** Cambia cada ruta privada por un enlace temporal. Todo lo que sale al teléfono pasa por aquí. */
export async function withPhotos<T>(value: T): Promise<T> {
  const paths = new Set<string>();
  const walk = (node: unknown, visit: (path: string) => string | null): unknown => {
    if (Array.isArray(node)) return node.map((item) => walk(item, visit));
    if (!node || typeof node !== 'object') return node;
    return Object.fromEntries(Object.entries(node).map(([key, item]) => {
      if (key === 'audio') return [key, trackUrl(item)];
      // En una llamada, «video» sólo dice si lleva cámara.
      if (!MEDIA_KEYS.has(key) || typeof item === 'boolean') return [key, walk(item, visit)];
      if (Array.isArray(item)) return [key, item.map((path) => isPath(path) ? visit(path) : null).filter(Boolean)];
      return [key, isPath(item) ? visit(item) : null];
    }));
  };
  walk(value, (path) => { paths.add(path); return path; });
  if (!paths.size) return walk(value, () => null) as T;
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUrls([...paths], LINK_SECONDS);
  if (error) console.warn('social photo links failed', error.name);
  const links = new Map((data ?? []).map((item) => [item.path, item.signedUrl]));
  return walk(value, (path) => links.get(path) || null) as T;
}
