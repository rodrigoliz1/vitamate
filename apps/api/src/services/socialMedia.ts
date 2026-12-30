import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { requireSupabase } from './supabase.js';

const BUCKET = 'social-media';
const LINK_SECONDS = 24 * 3_600;
const MAX_BYTES = 3_500_000;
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

export async function storePhoto(user: string, dataUrl: string): Promise<string> {
  const bytes = decodePhoto(dataUrl);
  await checkContent({ photo: dataUrl });
  const path = `${user}/${randomUUID()}.jpg`;
  const { error } = await requireSupabase().storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw Object.assign(new Error('No pudimos subir la foto. Inténtalo de nuevo.'), { statusCode: 503, code: 'PHOTO_UPLOAD_FAILED', exposeMessage: true, cause: error });
  return path;
}

export async function removePhotos(paths: Array<string | null | undefined>): Promise<void> {
  const present = paths.filter((path): path is string => Boolean(path));
  if (!present.length) return;
  const { error } = await requireSupabase().storage.from(BUCKET).remove(present);
  if (error) console.warn('social photo removal failed', error.name);
}

export async function removeAllPhotos(user: string): Promise<void> {
  const folder = requireSupabase().storage.from(BUCKET);
  for (let turn = 0; turn < 50; turn += 1) {
    const { data, error } = await folder.list(user, { limit: 1_000 });
    if (error) { console.warn('social photo listing failed', error.name); return; }
    if (!data.length) return;
    await removePhotos(data.map(({ name }) => `${user}/${name}`));
    if (data.length < 1_000) return;
  }
}

const MEDIA_KEYS = new Set(['avatar', 'photo', 'photos']);
const isPath = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(value);

/** Cambia cada ruta privada por un enlace temporal. Todo lo que sale al teléfono pasa por aquí. */
export async function withPhotos<T>(value: T): Promise<T> {
  const paths = new Set<string>();
  const walk = (node: unknown, visit: (path: string) => string | null): unknown => {
    if (Array.isArray(node)) return node.map((item) => walk(item, visit));
    if (!node || typeof node !== 'object') return node;
    return Object.fromEntries(Object.entries(node).map(([key, item]) => {
      if (!MEDIA_KEYS.has(key)) return [key, walk(item, visit)];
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
