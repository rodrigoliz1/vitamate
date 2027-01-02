import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test, { after } from 'node:test';
import { appModules } from './helpers/modules.ts';

const modules = await appModules();
after(() => modules.close());
const { lingoPacks } = await modules.load<typeof import('../src/vitalingo/packs.ts')>('/src/vitalingo/packs.ts');
const file = (version: number) => JSON.stringify({ schema: 1, edition: 2, lang: 'en', from: 'es', level: 'A1', version, units: [], notes: [] });
const entry = (text: string, version: number, changes = {}) => ({ id: 'es-en-A1', level: 'A1' as const, version, bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex'), url: 'https://ejemplo.test/a1.json', ...changes });
const serve = (text: string, ok = true) => { const log = { calls: 0 }; return { log, get: (async () => { log.calls += 1; return new Response(text, { status: ok ? 200 : 500 }); }) as unknown as typeof fetch }; };

test('un paquete se baja, se comprueba, sirve sin internet, se actualiza y se borra', async () => {
  const one = file(1), two = file(2), { log, get } = serve(one);
  assert.equal((await lingoPacks.install(entry(one, 1), get)).version, 1); await lingoPacks.install(entry(one, 1), get); assert.equal(log.calls, 1, 'no se baja dos veces');
  assert.equal((await lingoPacks.read('es-en-A1'))!.version, 1); assert.equal((await lingoPacks.list())[0]!.bytes, Buffer.byteLength(one));
  // Cortada, alterada, caída o insegura: se queda la que ya servía.
  for (const [body, changes, ok] of [[two.slice(0, -5), {}, true], [two.replace('A1', 'B1'), {}, true], [two, { sha256: 'f'.repeat(64) }, true], [two, {}, false], [two, { url: 'http://ejemplo.test/a1.json' }, true], ['{}', entry('{}', 2), true]] as const) await assert.rejects(lingoPacks.install(entry(two, 2, changes), serve(body, ok).get));
  assert.equal((await lingoPacks.read('es-en-A1'))!.version, 1);
  await lingoPacks.install(entry(two, 2), serve(two).get); assert.equal((await lingoPacks.read('es-en-A1'))!.version, 2); assert.equal((await lingoPacks.list()).length, 1);
  await lingoPacks.remove('es-en-A1'); assert.equal(await lingoPacks.read('es-en-A1'), null); assert.deepEqual(await lingoPacks.list(), []);
});
