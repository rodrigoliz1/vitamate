import assert from 'node:assert/strict';
import test from 'node:test';
import { appModules } from './helpers/modules.ts';

const app = await appModules();
test.after(() => app.close());
const { clampView, coverScale, fitFrame, START, zoomAt } = await app.load<typeof import('../src/media/geometry.ts')>('/src/media/geometry.ts');
const { isPlain, lookMatrix, PLAIN } = await app.load<typeof import('../src/media/look.ts')>('/src/media/look.ts');

const photo = { width: 4_000, height: 3_000 };
const frame = { width: 300, height: 300 };

test('la foto siempre cubre el marco, aunque se arrastre de más o se enderece', () => {
  for (const degrees of [0, 7, -20, 45]) {
    const view = clampView({ x: 9, y: -9, zoom: .2 }, photo, frame, degrees);
    assert.equal(view.zoom, 1);
    const scale = coverScale(photo, frame, degrees);
    const angle = degrees * Math.PI / 180;
    for (const [cx, cy] of [[-150, -150], [150, -150], [150, 150], [-150, 150]]) {
      const dx = cx - view.x * 300; const dy = cy - view.y * 300;
      const along = (dx * Math.cos(angle) + dy * Math.sin(angle)) / scale;
      const across = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / scale;
      assert.ok(Math.abs(along) <= photo.width / 2 + .01 && Math.abs(across) <= photo.height / 2 + .01, `${degrees}°`);
    }
  }
});

test('acercar deja quieto el punto bajo los dedos', () => {
  const view = zoomAt(START, 2, { x: 60, y: -30 }, 300);
  assert.deepEqual(view, { x: -.2, y: .1, zoom: 2 });
});

test('el marco cabe en el espacio con su proporción', () => {
  assert.deepEqual(fitFrame(4 / 5, { width: 400, height: 400 }), { width: 320, height: 400 });
});

test('sin filtro ni ajustes los colores no cambian', () => {
  assert.ok(isPlain(PLAIN));
  lookMatrix(PLAIN).forEach((value, index) => assert.ok(Math.abs(value - (index % 5 === 0 ? 1 : 0)) < 1e-6));
});
