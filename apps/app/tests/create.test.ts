import assert from 'node:assert/strict';
import test from 'node:test';
import { appModules } from './helpers/modules.ts';

const app = await appModules();
test.after(() => app.close());
const { FORMATS, GAPS, LAYOUTS, cellBox, fitCells } = await app.load<typeof import('../src/media/collage.ts')>('/src/media/collage.ts');
// El módulo consulta la ventana al cargar; aquí sólo se prueban sus cuentas.
Object.assign(globalThis, { window: globalThis, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const { DRAFT_DAYS, draftDays, isAlive } = await app.load<typeof import('../src/media/draftStore.ts')>('/src/media/draftStore.ts');

test('cada diseño de collage llena la imagen sin encimar fotos', () => {
  for (const { id, cells } of LAYOUTS) {
    assert.ok(cells.length >= 2 && cells.length <= 6, id);
    assert.ok(Math.abs(cells.reduce((sum, { w, h }) => sum + w * h, 0) - 1) < 1e-6, `${id} deja huecos`);
    for (const [index, a] of cells.entries()) for (const b of cells.slice(index + 1)) assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6, `${id} encima fotos`);
    for (const { ratio } of FORMATS) for (const gap of GAPS) for (const cell of cells) { const box = cellBox(cell, { width: 1_080, height: 1_080 / ratio }, gap); assert.ok(box.width > 60 && box.height > 60 && box.left >= 0 && box.top >= 0 && box.left + box.width <= 1_080.5, id); }
  }
});
test('al cambiar de diseño no se pierden fotos que caben', () => {
  assert.deepEqual(fitCells(['a', null, 'b'], 2), ['a', 'b']);
  assert.equal(fitCells(['a', 'b'], 4).filter(Boolean).length, 2);
});
test('un borrador dura siete días', () => {
  const day = 86_400_000; const now = Date.UTC(2027, 0, 10);
  assert.equal(DRAFT_DAYS, 7);
  assert.equal(draftDays(now, now), 7);
  assert.ok(isAlive(now - 7 * day + 1, now)); assert.ok(!isAlive(now - 7 * day, now));
});
