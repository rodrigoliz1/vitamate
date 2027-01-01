import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// La app importa sin extensión; Node la necesita.
registerHooks({ resolve: (name, context, next) => next(name.startsWith('.') && !name.endsWith('.ts') ? `${name}.ts` : name, context) });

const store = new Map<string, string>();
const fake = new Proxy({ getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } }, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
Object.assign(globalThis, { localStorage: fake, window: { localStorage: fake } });
const { forgetDrafts, keepDraft, readDraft } = await import('../src/social/drafts.ts');

test('cada chat guarda su borrador, por cuenta, y se olvida al vaciarlo o al salir', () => {
  keepDraft('ana', 'c1', 'Hola, ¿cómo'); keepDraft('ana', 'c2', 'Mañana'); keepDraft('luis', 'c1', 'Otro');
  assert.equal(readDraft('ana', 'c1'), 'Hola, ¿cómo');
  assert.equal(readDraft('luis', 'c1'), 'Otro');
  keepDraft('ana', 'c1', '   ');
  assert.equal(readDraft('ana', 'c1'), ''); assert.equal(readDraft('ana', 'c2'), 'Mañana');
  assert.equal(readDraft('', 'c2'), '');
  forgetDrafts();
  assert.equal(store.size, 0);
});
