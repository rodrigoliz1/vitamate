import { removeAllPhotos } from './socialMedia.js';
import { requireSupabase } from './supabase.js';

const BUCKET = 'pro-files';
/** Ya borrado el expediente, sus archivos no deben quedarse. Si el almacén falla se reintenta una vez y se avisa. */
export async function dropFiles(paths: string[]): Promise<void> {
  for (let at = 0; at < paths.length; at += 500) {
    const some = paths.slice(at, at + 500), remove = () => requireSupabase().storage.from(BUCKET).remove(some);
    if ((await remove()).error && (await remove()).error) console.warn('pro files left behind', some.length);
  }
}
export async function proTraces(user: string): Promise<{ cases: number; links: string[] }> {
  const { data, error } = await requireSupabase().rpc('pro_traces', { p_user: user, p: {} });
  if (error) throw error;
  return data as { cases: number; links: string[] };
}
/** Al borrar una cuenta: documentos del alta, foto, respaldos y los archivos de cada relación en la que estuvo. */
export async function removeProFiles(user: string, links: string[]): Promise<void> {
  for (const folder of [...['credential', 'photo', 'archive'].map((name) => `${name}/${user}`), ...links.map((link) => `link/${link}`)]) await removeAllPhotos(folder, BUCKET);
}
