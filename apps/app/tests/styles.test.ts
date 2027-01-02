import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../src/', import.meta.url);
/** Las hojas de siempre se corrigen entre sí a propósito; las de cada sección no deben tocar nada ajeno. */
const BASE = new Set(['App.css', 'features.css', 'native.css', 'wide.css', 'index.css', 'pages/hoy.css', 'pages/calendario.css']);

function selectors(css: string): string[] {
  const found: string[] = [];
  for (const [, head = ''] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) {
    let depth = 0; let part = '';
    for (const letter of `${head},`) {
      if (letter === '(') depth += 1;
      if (letter === ')') depth -= 1;
      if (letter === ',' && !depth) { found.push(part.trim()); part = ''; } else part += letter;
    }
  }
  return found;
}

test('una sección no cambia el aspecto de otra: su hoja llega tarde y pisaría lo que ya se ve', () => {
  const owners = new Map<string, Set<string>>();
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.css') && !BASE.has(name))) {
    const section = file.includes('/') ? file.slice(0, file.indexOf('/')) : file;
    for (const selector of selectors(readFileSync(new URL(file, root), 'utf8'))) {
      if (/^\.[\w-]+$/.test(selector)) owners.set(selector, (owners.get(selector) ?? new Set()).add(section));
    }
  }
  assert.ok(owners.size > 500);
  assert.deepEqual([...owners].filter(([, sections]) => sections.size > 1).map(([selector, sections]) => `${selector}: ${[...sections].join(', ')}`), []);
});
