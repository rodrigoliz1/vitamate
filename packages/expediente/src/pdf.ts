/** Un PDF mínimo y propio: texto, trazos y páginas. Se arma en el dispositivo, así ningún expediente pasa por otro servicio. */

// Anchos de Helvetica, por mil, del carácter 32 al 255 en la codificación de Windows.
const REGULAR = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 0 556 0 222 556 333 1000 556 556 333 1000 667 333 1000 0 611 0 0 222 222 333 333 350 556 1000 333 1000 500 333 944 0 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 552 400 549 333 333 333 576 537 333 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 549 611 556 556 556 556 500 556 500';
const BOLD = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 0 556 0 278 556 500 1000 556 556 333 1000 667 333 1000 0 611 0 0 278 278 500 500 350 556 1000 333 1000 556 333 944 0 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 552 400 549 333 333 333 576 556 333 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 549 611 611 611 611 611 556 611 556';
const WIDTHS = { regular: REGULAR.split(' ').map(Number), bold: BOLD.split(' ').map(Number) };
export type Face = keyof typeof WIDTHS;
const HIGH = '€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•–—˜™š›œ\u0000žŸ';
const SWAP: Record<string, string> = { '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '−': '-', '≈': '~', '≠': '!=', '✓': 'Sí', '✔': 'Sí', '\u2009': ' ', '\u202f': ' ', '\u2011': '-', '\t': '  ' };
/** Lo que la letra del PDF no tiene se escribe lo más parecido posible; los emojis se omiten. */
export function encode(text: string): number[] {
  const out: number[] = [];
  for (const char of text.normalize('NFC')) {
    const code = char.codePointAt(0)!, high = HIGH.indexOf(char);
    if ((code >= 32 && code < 127) || (code >= 160 && code < 256)) out.push(code);
    else if (high >= 0 && code > 0) out.push(128 + high);
    else if (SWAP[char]) out.push(...[...SWAP[char]].map((one) => one.charCodeAt(0)));
    else if (code < 32 || /\p{M}|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f/u.test(char)) continue;
    else { const plain = [...char.normalize('NFKD')].filter((one) => one.charCodeAt(0) < 127); out.push(...(plain.length ? plain.map((one) => one.charCodeAt(0)) : [63])); }
  }
  return out;
}
export const measure = (text: string, size: number, face: Face = 'regular'): number => encode(text).reduce((sum, code) => sum + (WIDTHS[face][code - 32] ?? 556), 0) * size / 1000;
/** Parte en renglones. Respeta los saltos escritos y corta una palabra sólo si no cabe entera. */
export function wrap(text: string, width: number, size: number, face: Face = 'regular'): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r/g, '').split('\n')) {
    let line = '';
    for (let word of paragraph.split(/ +/)) {
      if (measure(line ? `${line} ${word}` : word, size, face) <= width) { line = line ? `${line} ${word}` : word; continue; }
      if (line) { lines.push(line); line = ''; }
      while (measure(word, size, face) > width && word.length > 1) { const letters = [...word]; let fit = 1; while (fit < letters.length && measure(letters.slice(0, fit + 1).join(''), size, face) <= width) fit += 1; lines.push(letters.slice(0, fit).join('')); word = letters.slice(fit).join(''); }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

const n = (value: number) => String(Math.round(value * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map((at) => n(parseInt(hex.slice(at, at + 2), 16) / 255)).join(' ');
const ROUND = 0.5523;
async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
const latin = (text: string): Uint8Array => { const bytes = new Uint8Array(text.length); for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at); return bytes; };

export const PAGE = { width: 612, height: 792 } as const;
/** Las medidas van en puntos y desde arriba, como en una pantalla. */
export class Pdf {
  private pages: string[][] = [];
  private at = -1;
  get count(): number { return this.pages.length; }
  page(): void { this.pages.push([]); this.at = this.pages.length - 1; }
  /** Vuelve a una página ya hecha: los pies se escriben al final, cuando se sabe cuántas son. */
  go(index: number): void { this.at = index; }
  raw(line: string): void { this.pages[this.at].push(line); }
  text(x: number, y: number, text: string, { size = 10, face = 'regular', color = '#101214', align = 'left' }: { size?: number; face?: Face; color?: string; align?: 'left' | 'right' | 'center' } = {}): void {
    const codes = encode(text); if (!codes.length) return;
    const left = align === 'left' ? x : x - measure(text, size, face) / (align === 'right' ? 1 : 2);
    this.raw(`BT ${rgb(color)} rg /${face === 'bold' ? 'B' : 'R'} ${n(size)} Tf ${n(left)} ${n(PAGE.height - y)} Td <${codes.map((code) => code.toString(16).padStart(2, '0')).join('')}> Tj ET`);
  }
  box(x: number, y: number, width: number, height: number, { fill, stroke, radius = 0, line = 0.75 }: { fill?: string; stroke?: string; radius?: number; line?: number }): void {
    const r = Math.min(radius, width / 2, height / 2), k = r * (1 - ROUND), top = PAGE.height - y, low = top - height, right = x + width;
    this.raw(`q ${fill ? `${rgb(fill)} rg ` : ''}${stroke ? `${rgb(stroke)} RG ${n(line)} w ` : ''}${r ? `${n(x + r)} ${n(low)} m ${n(right - r)} ${n(low)} l ${n(right - k)} ${n(low)} ${n(right)} ${n(low + k)} ${n(right)} ${n(low + r)} c ${n(right)} ${n(top - r)} l ${n(right)} ${n(top - k)} ${n(right - k)} ${n(top)} ${n(right - r)} ${n(top)} c ${n(x + r)} ${n(top)} l ${n(x + k)} ${n(top)} ${n(x)} ${n(top - k)} ${n(x)} ${n(top - r)} c ${n(x)} ${n(low + r)} l ${n(x)} ${n(low + k)} ${n(x + k)} ${n(low)} ${n(x + r)} ${n(low)} c h` : `${n(x)} ${n(low)} ${n(width)} ${n(height)} re`} ${fill && stroke ? 'B' : fill ? 'f' : 'S'} Q`);
  }
  line(points: Array<[number, number]>, color: string, width = 0.75): void { this.raw(`q ${rgb(color)} RG ${n(width)} w 1 J 1 j ${points.map(([x, y], index) => `${n(x)} ${n(PAGE.height - y)} ${index ? 'l' : 'm'}`).join(' ')} S Q`); }
  dot(x: number, y: number, r: number, color: string): void { this.box(x - r, y - r, r * 2, r * 2, { fill: color, radius: r }); }
  /** Dibuja en las medidas de un SVG (eje hacia abajo) colocado en `x`, `y` y con esa escala. */
  drawing(x: number, y: number, scale: number, draw: () => void): void { this.raw(`q ${n(scale * 1000) === '0' ? '0' : String(Math.round(scale * 1e5) / 1e5)} 0 0 ${String(-Math.round(scale * 1e5) / 1e5)} ${n(x)} ${n(PAGE.height - y)} cm`); draw(); this.raw('Q'); }

  async bytes(title: string): Promise<Uint8Array> {
    const objects: Uint8Array[] = [], add = (body: Uint8Array | string) => { objects.push(typeof body === 'string' ? latin(body) : body); return objects.length; };
    const hex = (text: string) => `<feff${[...Array(text.length).keys()].map((at) => text.charCodeAt(at).toString(16).padStart(4, '0')).join('')}>`;
    add('<< /Type /Catalog /Pages 2 0 R /Lang (es-MX) /ViewerPreferences << /DisplayDocTitle true >> >>'); add('');
    for (const name of ['Helvetica', 'Helvetica-Bold']) add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
    const info = add(`<< /Title ${hex(title)} /Creator ${hex('VITAMATE PRO')} /Producer ${hex('VITAMATE')} /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`), kids: number[] = [];
    for (const page of this.pages) {
      const plain = latin(page.join('\n')), packed = await deflate(plain), data = packed ?? plain, head = latin(`<< /Length ${data.length}${packed ? ' /Filter /FlateDecode' : ''} >>\nstream\n`), tail = latin('\nendstream');
      const stream = new Uint8Array(head.length + data.length + tail.length); stream.set(head); stream.set(data, head.length); stream.set(tail, head.length + data.length);
      const content = add(stream); kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${content} 0 R >>`));
    }
    objects[1] = latin(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((kid) => `${kid} 0 R`).join(' ')}] >>`);
    const parts: Uint8Array[] = [latin('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')], offsets: number[] = []; let size = parts[0].length;
    const push = (bytes: Uint8Array) => { parts.push(bytes); size += bytes.length; };
    objects.forEach((body, index) => { offsets.push(size); push(latin(`${index + 1} 0 obj\n`)); push(body); push(latin('\nendobj\n')); });
    const start = size; push(latin(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${start}\n%%EOF`));
    const all = new Uint8Array(size); let at = 0; for (const part of parts) { all.set(part, at); at += part.length; } return all;
  }
}
