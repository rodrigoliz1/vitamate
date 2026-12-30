import { randomUUID } from 'node:crypto';
import type { ProgressPhoto, ProgressPose } from '@vitamate/domain';
import { callSocial } from '../repositories/socialRepository.js';
import { decodePhoto } from './socialMedia.js';
import { requireSupabase } from './supabase.js';

/** Almacén aparte del social: nada de aquí se puede publicar, mandar ni revisar con IA. */
export const PROGRESS_BUCKET = 'progress-photos';
const LINK_SECONDS = 3_600;
const folder = () => requireSupabase().storage.from(PROGRESS_BUCKET);
type Row = Omit<ProgressPhoto, 'url'> & { path: string };

async function withLinks(rows: Row[]): Promise<ProgressPhoto[]> {
  if (!rows.length) return [];
  const { data, error } = await folder().createSignedUrls(rows.map(({ path }) => path), LINK_SECONDS);
  if (error) throw Object.assign(new Error('No pudimos abrir tus fotos. Inténtalo de nuevo.'), { statusCode: 503, code: 'PROGRESS_LINKS', exposeMessage: true, cause: error });
  const links = new Map(data.map((item) => [item.path, item.signedUrl]));
  return rows.flatMap(({ path, ...row }) => { const url = links.get(path); return url ? [{ ...row, url }] : []; });
}

export const listProgressPhotos = async (user: string): Promise<ProgressPhoto[]> => withLinks(await callSocial<Row[]>('social_progress_photos', { p_user: user }));

export async function addProgressPhoto(user: string, day: string, pose: ProgressPose, photo: string): Promise<ProgressPhoto> {
  const bytes = decodePhoto(photo);
  const id = randomUUID();
  const path = `${user}/${id}.jpg`;
  const { error } = await folder().upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '3600' });
  if (error) throw Object.assign(new Error('No pudimos guardar la foto. Inténtalo de nuevo.'), { statusCode: 503, code: 'PHOTO_UPLOAD_FAILED', exposeMessage: true, cause: error });
  let replaced: string | null;
  try { replaced = await callSocial<string | null>('social_progress_add', { p_user: user, p_id: id, p_day: day, p_pose: pose, p_path: path }); }
  catch (reason) { await folder().remove([path]).catch(() => undefined); throw reason; }
  if (replaced) await erase(replaced);
  return (await withLinks([{ id, day, pose, path }]))[0];
}

async function erase(path: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { error } = await folder().remove([path]);
    if (!error) return true;
    console.warn('progress photo removal failed', error.name);
  }
  return false;
}
export async function deleteProgressPhoto(user: string, id: string): Promise<void> {
  // Primero el archivo: si no se pudo quitar, la foto sigue en la lista y se puede volver a intentar.
  const row = (await callSocial<Row[]>('social_progress_photos', { p_user: user })).find((photo) => photo.id === id);
  if (!row) return;
  if (!await erase(row.path)) throw Object.assign(new Error('No pudimos eliminar la foto. Inténtalo de nuevo.'), { statusCode: 503, code: 'PROGRESS_DELETE', exposeMessage: true });
  await callSocial('social_progress_delete', { p_user: user, p_id: id });
}
