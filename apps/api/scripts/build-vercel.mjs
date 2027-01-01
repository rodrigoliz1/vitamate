// Genera .vercel/output (Build Output API v3) con la API en un solo archivo.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = `${root}.vercel/output`;
const func = `${output}/functions/index.func`;

await rm(output, { recursive: true, force: true });
await mkdir(func, { recursive: true });
await build({
  entryPoints: [`${root}src/vercel.ts`],
  outfile: `${func}/index.js`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  footer: { js: 'module.exports = module.exports.default;' },
  logLevel: 'warning',
});
await writeFile(`${func}/package.json`, JSON.stringify({ type: 'commonjs' }));
await writeFile(`${func}/.vc-config.json`, JSON.stringify({
  runtime: 'nodejs22.x', handler: 'index.js', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60,
}, null, 2));
await writeFile(`${output}/config.json`, JSON.stringify({ version: 3, routes: [{ src: '/.*', dest: '/index' }], crons: [{ path: '/v1/shop/tick', schedule: '0 15 * * *' }, { path: '/v1/coach/checkin', schedule: '0 18 * * *' }] }, null, 2));
console.log('Listo: apps/api/.vercel/output');
