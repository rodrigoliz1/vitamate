import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ARM_LEFT, ARM_LEFT_SHAPE, ARM_RIGHT, ARM_WIDTH, GREEN, ISOTYPE_VIEWBOX, LETTERS, LOCKUP_VIEWBOX, WORDMARK_OFFSET } from '../src/brand/paths.ts';

const file = (name: string) => readFileSync(new URL(`../resources/brand/${name}.svg`, import.meta.url), 'utf8');
const plain = (value: string) => value.replace(/\s+/g, '');

test('la V de la app es la del archivo oficial', () => {
  for (const svg of [file('isotipo'), file('logotipo')]) {
    for (const piece of [`d="${ARM_LEFT}" stroke="${GREEN.left}"`, `d="${ARM_RIGHT}" stroke="${GREEN.right}"`, `d="${ARM_RIGHT}" stroke="${GREEN.join}" clip-path`, `d="${ARM_LEFT_SHAPE}"`, `stroke-width="${ARM_WIDTH}"`]) assert.ok(svg.includes(piece), piece);
  }
  assert.ok(file('isotipo').includes(`viewBox="${ISOTYPE_VIEWBOX}"`));
});

test('las letras separadas suman el texto original, sin cambios', () => {
  const svg = file('logotipo');
  assert.equal(LETTERS.length, 8);
  assert.equal(plain(LETTERS.join(' ')), plain(/fill-rule="evenodd" d="([^"]*)"/.exec(svg)![1]!));
  assert.ok(svg.includes(`viewBox="${LOCKUP_VIEWBOX}"`) && svg.includes(`transform="${WORDMARK_OFFSET}"`));
});
