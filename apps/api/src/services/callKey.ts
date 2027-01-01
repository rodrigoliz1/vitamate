import { createHmac, timingSafeEqual } from 'node:crypto';

/** El teléfono recibe la llamada antes de abrir la app, sin sesión a la mano. Con esta llave sólo puede
 * saber si esa llamada sigue sonando y rechazarla. */
const sealOf = (secret: string, callee: string, call: string) => createHmac('sha256', secret).update(`vitamate.call:${callee}:${call}`).digest('base64url');

export const callKey = (secret: string, callee: string, call: string): string => `${callee}.${sealOf(secret, callee, call)}`;

/** De quién es la llave, o nulo si no corresponde a esa llamada. */
export function callKeyOwner(secret: string, key: unknown, call: string): string | null {
  const [, callee, seal] = typeof key === 'string' ? /^([0-9a-f-]{36})\.([\w-]{43})$/.exec(key) ?? [] : [];
  if (!callee || !seal) return null;
  return timingSafeEqual(Buffer.from(seal), Buffer.from(sealOf(secret, callee, call))) ? callee : null;
}
