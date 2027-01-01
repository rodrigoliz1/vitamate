/** Código QR en modo bytes, corrección M, versiones 1 a 10. Alcanza para un enlace de hasta 213 letras. */
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS: number[][] = [[], [16], [28], [44], [32, 32], [43, 43], [27, 27, 27, 27], [31, 31, 31, 31], [38, 38, 39, 39], [36, 36, 36, 37, 37], [43, 43, 43, 43, 44]], ALIGN: number[][] = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP: number[] = [], LOG: number[] = [];
for (let index = 0, value = 1; index < 255; index += 1) { EXP[index] = value; LOG[value] = index; value = value << 1 ^ (value > 127 ? 0x11d : 0); }
const times = (a: number, b: number) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function correction(data: number[], size: number): number[] {
  let poly = [1];
  for (let index = 0; index < size; index += 1) { const next = new Array<number>(poly.length + 1).fill(0); poly.forEach((value, at) => { next[at] ^= value; next[at + 1] ^= times(value, EXP[index]); }); poly = next; }
  const rest = [...data, ...new Array<number>(size).fill(0)];
  for (let index = 0; index < data.length; index += 1) { const lead = rest[index]; if (lead) poly.forEach((value, at) => { rest[index + at] ^= times(value, lead); }); }
  return rest.slice(data.length);
}
const remainder = (value: number, poly: number, bits: number) => { let rest = value << bits; for (let at = 31; at >= bits; at -= 1) if (rest >>> at & 1) rest ^= poly << at - bits; return rest; };
const MASKS = [(r: number, c: number) => (r + c) % 2, (r: number) => r % 2, (_r: number, c: number) => c % 3, (r: number, c: number) => (r + c) % 3, (r: number, c: number) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r: number, c: number) => r * c % 2 + r * c % 3, (r: number, c: number) => (r * c % 2 + r * c % 3) % 2, (r: number, c: number) => ((r + c) % 2 + r * c % 3) % 2];

export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)], room = (version: number) => BLOCKS[version].reduce((sum, one) => sum + one, 0), version = BLOCKS.findIndex((_, at) => at > 0 && room(at) >= bytes.length + (at > 9 ? 3 : 2));
  if (version < 0) throw new Error('El texto no cabe en el código.');
  const bits: number[] = [], put = (value: number, size: number) => { for (let at = size - 1; at >= 0; at -= 1) bits.push(value >>> at & 1); };
  put(4, 4); put(bytes.length, version > 9 ? 16 : 8); bytes.forEach((one) => put(one, 8)); const total = room(version) * 8; put(0, Math.min(4, total - bits.length)); while (bits.length % 8) bits.push(0); for (let pad = 0xec; bits.length < total; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = Array.from({ length: total / 8 }, (_, at) => bits.slice(at * 8, at * 8 + 8).reduce((sum, bit) => sum * 2 + bit, 0)); let from = 0;
  const blocks = BLOCKS[version].map((size) => data.slice(from, from += size)), checks = blocks.map((block) => correction(block, EC[version])), stream: number[] = [];
  for (let at = 0; at < Math.max(...BLOCKS[version]); at += 1) for (const block of blocks) if (at < block.length) stream.push(block[at]);
  for (let at = 0; at < EC[version]; at += 1) for (const block of checks) stream.push(block[at]);
  const size = version * 4 + 17, grid: Array<Array<boolean | null>> = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null)), set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < size && c < size) grid[r][c] = on; };
  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]]) for (let r = -1; r < 8; r += 1) for (let c = -1; c < 8; c += 1) set(top + r, left + c, r >= 0 && r < 7 && c >= 0 && c < 7 && (r % 6 === 0 || c % 6 === 0 || (r > 1 && r < 5 && c > 1 && c < 5)));
  for (const r of ALIGN[version]) for (const c of ALIGN[version]) if (grid[r][c] === null) for (let y = -2; y < 3; y += 1) for (let x = -2; x < 3; x += 1) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  for (let at = 8; at < size - 8; at += 1) { if (grid[6][at] === null) grid[6][at] = at % 2 === 0; if (grid[at][6] === null) grid[at][6] = at % 2 === 0; }
  const format = (mask: number) => { const value = (mask << 10 | remainder(mask, 0x537, 10)) ^ 0x5412, bit = (at: number) => (value >>> at & 1) === 1; for (let at = 0; at < 6; at += 1) { grid[at][8] = bit(at); grid[8][at] = bit(14 - at); } grid[7][8] = bit(6); grid[8][8] = bit(7); grid[8][7] = bit(8); for (let at = 0; at < 8; at += 1) grid[8][size - 1 - at] = bit(at); for (let at = 0; at < 7; at += 1) grid[size - 1 - at][8] = bit(14 - at); grid[size - 8][8] = true; };
  format(0);
  if (version > 6) { const value = version << 12 | remainder(version, 0x1f25, 12); for (let at = 0; at < 18; at += 1) { const on = (value >>> at & 1) === 1, r = Math.floor(at / 3), c = size - 11 + at % 3; grid[r][c] = on; grid[c][r] = on; } }
  const free: Array<[number, number]> = []; for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) { if (right === 6) right = 5; for (let step = 0; step < size; step += 1) for (const c of [right, right - 1]) { const r = up ? size - 1 - step : step; if (grid[r][c] === null) free.push([r, c]); } }
  const penalty = () => { let score = 0; const line = (get: (at: number) => boolean | null) => { for (let at = 1, run = 1; at <= size; at += 1) if (at < size && get(at) === get(at - 1)) run += 1; else { if (run > 4) score += run - 2; run = 1; } const text = Array.from({ length: size }, (_, at) => get(at) ? 1 : 0).join(''); score += 40 * ((text.match(/(?=10111010000)/g) ?? []).length + (text.match(/(?=00001011101)/g) ?? []).length); }; for (let at = 0; at < size; at += 1) { line((c) => grid[at][c]); line((r) => grid[r][at]); } for (let r = 1; r < size; r += 1) for (let c = 1; c < size; c += 1) if (grid[r][c] === grid[r - 1][c] && grid[r][c] === grid[r][c - 1] && grid[r][c] === grid[r - 1][c - 1]) score += 3; return score + Math.floor(Math.abs(grid.flat().filter(Boolean).length * 20 / (size * size) - 10)) * 10; };
  const draw = (mask: number) => { free.forEach(([r, c], at) => { const bit = at < stream.length * 8 && (stream[at >> 3] >>> 7 - at % 8 & 1) === 1; grid[r][c] = bit !== (MASKS[mask](r, c) === 0); }); format(mask); };
  const best = MASKS.map((_, mask) => { draw(mask); return penalty(); }).reduce((least, score, mask, all) => score < all[least] ? mask : least, 0); draw(best);
  return grid as boolean[][];
}
export function qrPath(text: string): { size: number; path: string } { const grid = qrMatrix(text); return { size: grid.length, path: grid.flatMap((row, r) => row.map((on, c) => on ? `M${c} ${r}h1v1h-1z` : '')).join('') }; }
