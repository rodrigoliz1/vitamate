/** Un ZIP sin comprimir (los PDF y las fotos ya lo están) y un lector que también entiende los comprimidos. */
const TABLE = Uint32Array.from({ length: 256 }, (_, index) => { let value = index; for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1; return value >>> 0; });
export function crc32(bytes: Uint8Array): number { let value = 0xffffffff; for (const byte of bytes) value = TABLE[(value ^ byte) & 255] ^ (value >>> 8); return (value ^ 0xffffffff) >>> 0; }
export interface ZipFile { name: string; bytes: Uint8Array }

export function zip(files: readonly ZipFile[], now = new Date()): Uint8Array {
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const names = files.map(({ name }) => new TextEncoder().encode(name)), size = files.reduce((sum, { bytes }, index) => sum + 30 + 46 + names[index].length * 2 + bytes.length, 22);
  if (size > 0xfffffffe || files.length > 0xfffe) throw new Error('Son demasiados archivos para un solo ZIP. Exporta por partes.');
  const out = new Uint8Array(size), view = new DataView(out.buffer), central: Array<{ at: number; crc: number }> = []; let at = 0;
  const common = (crc: number, length: number, name: number) => { view.setUint16(at, 20, true); view.setUint16(at + 2, 0x0800, true); view.setUint16(at + 4, 0, true); view.setUint16(at + 6, time, true); view.setUint16(at + 8, date, true); view.setUint32(at + 10, crc, true); view.setUint32(at + 14, length, true); view.setUint32(at + 18, length, true); view.setUint16(at + 22, name, true); at += 26; };
  files.forEach(({ bytes }, index) => { const crc = crc32(bytes); central.push({ at, crc }); view.setUint32(at, 0x04034b50, true); at += 4; common(crc, bytes.length, names[index].length); out.set(names[index], at); at += names[index].length; out.set(bytes, at); at += bytes.length; });
  const start = at;
  files.forEach(({ bytes }, index) => { view.setUint32(at, 0x02014b50, true); view.setUint16(at + 4, 20, true); at += 6; common(central[index].crc, bytes.length, names[index].length); at += 10; view.setUint32(at, 0, true); view.setUint32(at, central[index].at, true); at += 4; out.set(names[index], at); at += names[index].length; });
  view.setUint32(at, 0x06054b50, true); view.setUint16(at + 8, files.length, true); view.setUint16(at + 10, files.length, true); view.setUint32(at + 12, at - start, true); view.setUint32(at + 16, start, true);
  return out;
}

const BAD = 'Este archivo no es un respaldo de VITAMATE o está dañado.';
export async function unzip(bytes: Uint8Array, wanted: (name: string) => boolean = () => true): Promise<ZipFile[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error(BAD);
  const files: ZipFile[] = []; let at = view.getUint32(end + 16, true);
  try {
    for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
      if (view.getUint32(at, true) !== 0x02014b50) throw new Error(BAD);
      const method = view.getUint16(at + 10, true), crc = view.getUint32(at + 16, true), packed = view.getUint32(at + 20, true), full = view.getUint32(at + 24, true), length = view.getUint16(at + 28, true), skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true), from = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length)); at += 46 + length + skip;
      if (name.endsWith('/') || !wanted(name)) continue;
      const data = from + 30 + view.getUint16(from + 26, true) + view.getUint16(from + 28, true), slice = bytes.subarray(data, data + packed);
      const plain = method === 0 ? slice : method === 8 ? new Uint8Array(await new Response(new Blob([slice as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : null;
      if (!plain || plain.length !== full || crc32(plain) !== crc) throw new Error(BAD);
      files.push({ name, bytes: plain });
    }
  } catch { throw new Error(BAD); }
  return files;
}
