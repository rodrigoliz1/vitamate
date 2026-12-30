import { createServer, type Plugin } from 'vite';

/** Carga módulos de la app como los arma Vite, con reemplazos para lo que habla con el exterior. */
export async function appModules(replace: Record<string, string> = {}) {
  const plugin: Plugin = { name: 'reemplazos', enforce: 'pre', load(id) { const key = Object.keys(replace).find((path) => id.split('?')[0].endsWith(path)); return key ? replace[key] : undefined; } };
  const server = await createServer({ configFile: false, root: new URL('../..', import.meta.url).pathname, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', plugins: [plugin] });
  return { load: <T>(path: string) => server.ssrLoadModule(path) as Promise<T>, close: () => server.close() };
}
