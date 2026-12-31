import { allowPersistentRequest } from './rateLimit.js';
import { randomUUID } from 'node:crypto';
import { networkRepository } from '../repositories/networkRepository.js';
import { requireSupabase } from './supabase.js';

const BUCKET = 'social-media';
const LINK_SECONDS = 24 * 3_600;
const MAX_BYTES = 3_500_000;
export const MAX_VIDEO_BYTES = 45_000_000;
const MAX_VOICE_BYTES = 12_000_000;
const badPhoto = () => Object.assign(new Error('No pudimos leer esa foto. Prueba con otra.'), { statusCode: 400, code: 'PHOTO_INVALID' });

export function decodePhoto(dataUrl: string): Buffer {
  const base64 = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)?.[1];
  const bytes = base64 ? Buffer.from(base64, 'base64') : null;
  if (!bytes || bytes.length < 100 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw badPhoto();
  return bytes;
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
  const path = `${user}/${randomUUID()}.${overlay ? 'png' : 'jpg'}`;
  const { error } = await requireSupabase().storage.from(BUCKET).upload(path, bytes, { contentType: overlay ? 'image/png' : 'image/jpeg', cacheControl: '31536000' });
  if (error) throw Object.assign(new Error('No pudimos subir la foto. Inténtalo de nuevo.'), { statusCode: 503, code: 'PHOTO_UPLOAD_FAILED', exposeMessage: true, cause: error });
  return path;
}

/** Permiso para subir un solo video directo al almacén. */
export async function videoTicket(user: string): Promise<{ path: string; url: string }> {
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

/** Permiso para subir un archivo de chat, ya cerrado en el teléfono: aquí no se sabe ni qué es. */
export async function sealedTicket(user: string): Promise<{ path: string; url: string }> {
  const path = `${user}/${randomUUID()}.bin`;
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) throw Object.assign(new Error('No pudimos subir el archivo. Inténtalo de nuevo.'), { statusCode: 503, code: 'FILE_UPLOAD_FAILED', exposeMessage: true, cause: error });
  return { path, url: data.signedUrl };
}
export async function confirmSealed(paths: string[]): Promise<void> {
  await Promise.all(paths.map(async (path) => {
    const [folder, name] = path.split('/');
    const { data, error } = await requireSupabase().storage.from(BUCKET).list(folder, { limit: 1, search: name });
    if (error || !data?.some((item) => item.name === name)) throw Object.assign(new Error('El archivo no terminó de subir. Inténtalo de nuevo.'), { statusCode: 409, code: 'FILE_MISSING' });
  }));
}

export async function fileLink(path: string, seconds = 3_600): Promise<string> {
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUrl(path, seconds);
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

const MEDIA_KEYS = new Set(['avatar', 'photo', 'photos', 'video', 'overlay', 'clip', 'front', 'files']);
const isPath = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|mp4|m4a|wav|bin)$/.test(value);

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
      // Los archivos de un sobre se abren por su lugar en la lista: uno que falte no recorre a los demás.
      if (Array.isArray(item)) { const links = item.map((path) => isPath(path) ? visit(path) : null); return [key, key === 'files' ? links : links.filter(Boolean)]; }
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
