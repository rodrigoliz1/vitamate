import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isUsername, normalizeUsername } from '@vitamate/domain';
import { escapeHtml } from '../services/html.js';

/** Página que abre la app. Con username, la app manda la solicitud al abrirse.
 * No consulta si la cuenta existe: el enlace no sirve para averiguarlo. */
export function openAppPage(username: string | null, english: boolean): string {
  const appUrl = `mx.vitamate://social${username ? `?amigo=${username}` : ''}`;
  const copy = english
    ? { title: username ? `@${username} is on VITAMATE` : 'Your friends on VITAMATE', text: username ? 'Open the app and we’ll send your friend request.' : 'Open the app to see your friend requests.', button: 'Open VITAMATE', missing: username ? `Don’t have the app on this device? Once you do, search for @${username} in Friends.` : 'Open this link on the iPhone where you have VITAMATE.', site: 'Discover VITAMATE' }
    : { title: username ? `@${username} está en VITAMATE` : 'Tus amigos en VITAMATE', text: username ? 'Abre la app y mandamos tu solicitud de amistad.' : 'Abre la app para ver tus solicitudes.', button: 'Abrir VITAMATE', missing: username ? `¿No tienes la app en este dispositivo? Cuando la tengas, busca a @${username} en Amigos.` : 'Abre este enlace en el iPhone donde tienes VITAMATE.', site: 'Conoce VITAMATE' };
  const e = escapeHtml;
  return `<!doctype html><html lang="${english ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${e(copy.title)}</title><meta name="robots" content="noindex"><meta name="description" content="${e(copy.text)}"><meta property="og:title" content="${e(copy.title)}"><meta property="og:description" content="${e(copy.text)}"><meta property="og:site_name" content="VITAMATE"><meta property="og:image" content="https://www.vitamate.mx/opengraph-image"><meta name="theme-color" content="#2f5233"><style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));font:17px/1.45 -apple-system,system-ui,sans-serif;color:#fff;background:#2f5233}
main{width:min(100%,380px);text-align:center}b{display:block;margin-bottom:40px;letter-spacing:.16em}h1{margin:0 0 10px;font-size:1.9rem;line-height:1.15;letter-spacing:-.02em;overflow-wrap:anywhere}p{margin:0 0 28px;color:#dfe9df}
.open{display:block;padding:16px;border-radius:16px;color:#1f3a24;background:#fff;font-weight:650;text-decoration:none;-webkit-tap-highlight-color:transparent;transition:transform .1s ease-out}.open:active{transform:scale(.97)}small{display:block;margin:28px 0 8px;color:#c9d8ca;font-size:.9rem}small+a{color:#fff;font-size:.9rem}</style></head><body><main><b>VITAMATE</b><h1>${e(copy.title)}</h1><p>${e(copy.text)}</p><a class="open" href="${e(appUrl)}">${e(copy.button)}</a><small>${e(copy.missing)}</small><a href="https://www.vitamate.mx">${e(copy.site)}</a></main><script>if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&!sessionStorage.opened){sessionStorage.opened=1;location.href=${JSON.stringify(appUrl)}}</script></body></html>`;
}

export async function linkRoutes(app: FastifyInstance) {
  const english = (request: FastifyRequest) => /^en\b/i.test(request.headers['accept-language'] ?? '');
  const page = (request: FastifyRequest, username: string | null) => openAppPage(username, english(request));
  app.get('/amigos', async (request, reply) => reply.type('text/html; charset=utf-8').header('vary', 'Accept-Language').send(page(request, null)));
  app.get('/amigo/:username', async (request, reply) => {
    const username = normalizeUsername((request.params as { username: string }).username);
    return reply.type('text/html; charset=utf-8').header('vary', 'Accept-Language').send(page(request, isUsername(username) ? username : null));
  });
}
