import { createClient } from '@supabase/supabase-js';
import { proClient } from '@vitamate/domain/pro';
import type { FoodCatalogItem } from '@vitamate/domain';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '', key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';
export const configured = Boolean(url && key);
/** La misma identidad que la app. La sesión vive en esta pestaña: al cerrarla hay que volver a entrar. */
export const auth = createClient(url || 'http://localhost', key || 'x', { auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage, storageKey: 'vitamate-pro' } }).auth;
const base = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error { constructor(message: string, readonly code: string, readonly status: number) { super(message); } }
async function request<T>(path: string, init: RequestInit): Promise<T> {
  const { data } = await auth.getSession();
  let answer: Response;
  try { answer = await fetch(`${base}${path}`, { ...init, headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), authorization: `Bearer ${data.session?.access_token ?? ''}` } }); }
  catch { throw new ApiError('Sin conexión. Revisa tu internet e inténtalo de nuevo.', 'OFFLINE', 0); }
  const body = await answer.json().catch(() => ({})) as T & { message?: string; code?: string };
  if (answer.ok) return body;
  if (answer.status === 401 || body.code === 'PRO_MFA') window.dispatchEvent(new Event('vitamate-pro-auth'));
  throw new ApiError(body.code?.startsWith('PRO_') || ['RATE_LIMITED', 'SHOP_OPEN_SALES'].includes(body.code ?? '') ? body.message ?? '' : 'No se pudo completar. Inténtalo de nuevo.', body.code ?? 'ERROR', answer.status);
}
export const api = proClient((path, body) => request(path, { method: 'POST', body: JSON.stringify(body ?? {}) }));
/** La pantalla ya ofreció exportar y pidió dos confirmaciones. */
export const deleteAccount = () => request<{ deleted: true }>('/v1/auth/account?expedientes=borrar', { method: 'DELETE' });
export const searchFoods = async (query: string): Promise<FoodCatalogItem[]> => (await request<{ items: FoodCatalogItem[] }>(`/v1/foods/search?q=${encodeURIComponent(query)}`, { method: 'GET' })).items;

/** Las fotos se reducen antes de subir; los PDF van tal cual. */
export async function prepareFile(file: File): Promise<{ type: string; data: string }> {
  const encode = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.onerror = () => reject(new ApiError('No se pudo leer el archivo.', 'FILE', 0)); reader.readAsDataURL(blob); });
  if (file.type === 'application/pdf') { if (file.size > 3_000_000) throw new ApiError('El PDF debe pesar menos de 3 MB.', 'FILE', 0); return { type: file.type, data: await encode(file) }; }
  const image = await createImageBitmap(file).catch(() => { throw new ApiError('Usa una imagen o un PDF.', 'FILE', 0); }), scale = Math.min(1, 1800 / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale); canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { type: 'image/jpeg', data: await encode(await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.85))) };
}
