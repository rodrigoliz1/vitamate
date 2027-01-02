import { ARM_LEFT, ARM_RIGHT, ARM_WIDTH, GREEN, LETTERS } from '../../../apps/app/src/brand/paths.js';
import type { Pdf } from './pdf.js';

const color = (hex: string) => [1, 3, 5].map((at) => (parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(3)).join(' ');
const stroke = (path: string) => path.replace(/M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)/, '$1 $2 m $3 $4 l');
/** Las letras sólo usan M, L, C y Z: se traducen una a una. */
const shape = (path: string) => path.replace(/([MLCZ])([^MLCZ]*)/g, (_all, command: string, numbers: string) => `${numbers.trim()} ${command.toLowerCase().replace('z', 'h')} `).replace(/,/g, ' ');
/** La silueta del brazo izquierdo: dos lados rectos y dos medias vueltas. */
function capsule(path: string, radius: number): string {
  const [x1, y1, x2, y2] = path.match(/[\d.]+/g)!.map(Number), long = Math.hypot(x2 - x1, y2 - y1), u = [(x2 - x1) / long * radius, (y2 - y1) / long * radius], v = [-u[1], u[0]], k = 0.5523, p = (x: number, y: number, a: number, b: number) => `${(x + u[0] * a + v[0] * b).toFixed(2)} ${(y + u[1] * a + v[1] * b).toFixed(2)}`;
  return `${p(x1, y1, 0, 1)} m ${p(x2, y2, 0, 1)} l ${p(x2, y2, k, 1)} ${p(x2, y2, 1, k)} ${p(x2, y2, 1, 0)} c ${p(x2, y2, 1, -k)} ${p(x2, y2, k, -1)} ${p(x2, y2, 0, -1)} c ${p(x1, y1, 0, -1)} l ${p(x1, y1, -k, -1)} ${p(x1, y1, -1, -k)} ${p(x1, y1, -1, 0)} c ${p(x1, y1, -1, k)} ${p(x1, y1, -k, 1)} ${p(x1, y1, 0, 1)} c h`;
}
function arms(pdf: Pdf): void {
  pdf.raw(`1 J ${ARM_WIDTH} w ${color(GREEN.left)} RG ${stroke(ARM_LEFT)} S ${color(GREEN.right)} RG ${stroke(ARM_RIGHT)} S`);
  pdf.raw(`q ${capsule(ARM_LEFT, ARM_WIDTH / 2)} W n ${color(GREEN.join)} RG ${stroke(ARM_RIGHT)} S Q`);
}
/** La V sola, de `size` puntos por lado. */
export const isotype = (pdf: Pdf, x: number, y: number, size: number): void => { const scale = size / 256; pdf.drawing(x - 491.5 * scale, y - 234 * scale, scale, () => arms(pdf)); };
/** Logotipo completo. Regresa lo que mide de alto. */
export function lockup(pdf: Pdf, x: number, y: number, width: number, ink: string): number {
  const scale = width / 1232;
  pdf.drawing(x - 472 * scale, y - 229 * scale, scale, () => { arms(pdf); pdf.raw(`q 1 0 0 1 755 282 cm ${color(ink)} rg`); for (const letter of LETTERS) pdf.raw(`${shape(letter)} f*`); pdf.raw('Q'); });
  return 266 * scale;
}
