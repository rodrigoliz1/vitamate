import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { verifySupabaseAccessToken } from './supabase.js';

export async function requireUser(request: FastifyRequest): Promise<{ userId: string; token: string }> {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) throw Object.assign(new Error('Inicia sesión para continuar.'), { statusCode: 401, code: 'AUTH_REQUIRED' });
  const userId = await verifySupabaseAccessToken(token);
  if (!userId) throw Object.assign(new Error('Tu sesión venció. Vuelve a iniciar sesión.'), { statusCode: 401, code: 'INVALID_SESSION' });
  return { userId, token };
}

/** Tareas internas. Se compara en tiempo constante para no revelar la llave letra por letra. */
export function requireAdmin(request: FastifyRequest): void {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '';
  if (!config.ADMIN_BOOTSTRAP_TOKEN || !timingSafeEqual(hash(token), hash(config.ADMIN_BOOTSTRAP_TOKEN))) throw Object.assign(new Error('No autorizado.'), { statusCode: 401 });
}
