/** Reconocimiento interno de finalización, como imagen y como PDF de una página. */
import { translate, uiLocale } from '@vitamate/domain';
import { lockupSvg } from '../brand/lockupSvg';

export interface CertificateData { name: string; course: string; day: string; minutes: number; score: number; code: string }
const WIDTH = 1600;
const HEIGHT = 1130;

export async function drawCertificate(data: CertificateData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#14171a'; context.fillRect(0, 0, WIDTH, HEIGHT);
  context.strokeStyle = '#c8f250'; context.lineWidth = 6; context.strokeRect(40, 40, WIDTH - 80, HEIGHT - 80);
  context.textAlign = 'center';
  const line = (text: string, y: number, size: number, color = '#ffffff', weight = 400) => {
    context.fillStyle = color;
    let fit = size;
    do { context.font = `${weight} ${fit}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif`; fit -= 2; } while (context.measureText(text).width > WIDTH - 200 && fit > 18);
    context.fillText(text, WIDTH / 2, y);
  };
  line('VITALEARN', 180, 46, '#c8f250', 700);
  line(translate('Reconocimiento de finalización'), 262, 40, '#c9ced3');
  line(data.name, 420, 96, '#ffffff', 700);
  line(translate('completó el curso'), 500, 36, '#c9ced3');
  line(translate(data.course), 596, 64, '#c8f250', 700);
  const date = new Date(`${data.day}T12:00:00`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  line(`${date} · ${Math.round(data.minutes / 6) / 10} h · ${translate('Evaluación final')}: ${Math.round(data.score * 100)} %`, 700, 34);
  line(`${translate('Identificador')}: ${data.code}`, 764, 30, '#c9ced3');
  line(translate('Reconocimiento interno de VITAMATE. No equivale a una acreditación académica,'), 1010, 26, '#8f979d');
  line(translate('una licencia profesional ni una certificación oficial.'), 1048, 26, '#8f979d');
  const logo = new Image();
  logo.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(lockupSvg())}`;
  await logo.decode().then(() => context.drawImage(logo, (WIDTH - 420) / 2, 830, 420, 420 * 266 / 1232), () => undefined);
  return canvas;
}

/** PDF mínimo: una página horizontal con la imagen en JPEG. */
export function pdfOf(canvas: HTMLCanvasElement): Uint8Array {
  const jpeg = Uint8Array.from(atob(canvas.toDataURL('image/jpeg', .92).split(',')[1]), (char) => char.charCodeAt(0));
  const [width, height] = [842, Math.round(842 * canvas.height / canvas.width)];
  const draw = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;
  const encode = (text: string) => new TextEncoder().encode(text);
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const add = (chunk: Uint8Array) => { chunks.push(chunk); size += chunk.length; };
  const object = (body: string) => { offsets.push(size); add(encode(`${offsets.length} 0 obj\n${body}\nendobj\n`)); };
  add(encode('%PDF-1.4\n'));
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets.push(size);
  add(encode(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`));
  add(jpeg);
  add(encode('\nendstream\nendobj\n'));
  object(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = size;
  add(encode(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
