import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const migrations = new URL('../../../supabase/migrations/', import.meta.url);

/** Una migración que quita permisos en bloque dejó sin tiempo real a toda la app, sin ningún error visible. */
test('ninguna migración deja a las sesiones sin permiso para los canales en vivo', () => {
  let allowed = false;
  for (const name of readdirSync(migrations).sort()) {
    const sql = readFileSync(new URL(name, migrations), 'utf8');
    for (const line of sql.split('\n')) {
      if (/proname like 'social\\_%'/.test(line) && !/<> 'social_can_join'/.test(line)) allowed = false;
      if (/grant execute on function public\.social_can_join\(text\) to authenticated/.test(line)) allowed = true;
    }
  }
  assert.equal(allowed, true);
});

test('las secciones de la app se abren desde un enlace', () => {
  const site = JSON.parse(readFileSync(new URL('../public/.well-known/apple-app-site-association', import.meta.url), 'utf8')) as { applinks: { details: Array<{ components: Array<{ '/': string }> }> } };
  const open = site.applinks.details[0].components.map((item) => item['/'].replace(/\*$/, ''));
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const routes = [...app.matchAll(/<Route\s+exact\s+path="(\/[^"]+)"/g)].map(([, path]) => path);
  assert.ok(routes.length > 40);
  assert.deepEqual(routes.filter((path) => !open.some((start) => path.startsWith(start))), []);
});
