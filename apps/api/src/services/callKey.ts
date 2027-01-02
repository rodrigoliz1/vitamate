import { createHmac, timingSafeEqual } from 'node:crypto';

/** El teléfono recibe la llamada antes de abrir la app, sin sesión a la mano. Con esta llave sólo puede
 * saber si esa llamada sigue sonando y rechazarla. */
const sealOf = (secret: string, person: string, what: string, use: 'call' | 'message') => createHmac('sha256', secret).update(`vitamate.${use}:${person}:${what}`).digest('base64url');

export const callKey = (secret: string, callee: string, call: string): string => `${callee}.${sealOf(secret, callee, call, 'call')}`;

/** De quién es la llave, o nulo si no corresponde a esa llamada. */
export const callKeyOwner = (secret: string, key: unknown, call: string): string | null => ownerOf(secret, key, call, 'call');

/** Viaja con la notificación de un mensaje. Sólo sirve para decir «ya llegó a este teléfono». */
export const messageKey = (secret: string, recipient: string, message: string): string => `${recipient}.${sealOf(secret, recipient, message, 'message')}`;
export const messageKeyOwner = (secret: string, key: unknown, message: string): string | null => ownerOf(secret, key, message, 'message');

function ownerOf(secret: string, key: unknown, what: string, use: 'call' | 'message'): string | null {
  const [, person, seal] = typeof key === 'string' ? /^([0-9a-f-]{36})\.([\w-]{43})$/.exec(key) ?? [] : [];
  if (!person || !seal) return null;
  return timingSafeEqual(Buffer.from(seal), Buffer.from(sealOf(secret, person, what, use))) ? person : null;
}
