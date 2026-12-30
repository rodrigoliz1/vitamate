import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('la política de contenido sólo permite el guion de inicio que está en la página', () => {
  const policy = (JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: Array<{ headers: Array<{ key: string; value: string }> }> }).headers[0].headers.find(({ key }) => key === 'Content-Security-Policy')!.value;
  const inline = [...readFileSync('index.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => code);
  assert.equal(inline.length, 1);
  assert.ok(policy.includes(`'sha256-${createHash('sha256').update(inline[0]).digest('base64')}'`), 'cambió el guion de inicio: actualiza su huella en vercel.json');
  assert.ok(!/script-src[^;]*unsafe/.test(policy));
});
