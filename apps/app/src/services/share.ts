import { Capacitor, registerPlugin } from '@capacitor/core';
import { friendInviteUrl, translate } from '@vitamate/domain';
import { medalSvg, flameSvg } from '../components/medalArt';
import { lockupSvg } from '../brand/lockupSvg';
import { GRAPHITE, GREEN } from '../brand/paths';

interface ShareSheetPlugin { shareLink(options: { url: string; text: string }): Promise<{ completed: boolean }>; shareImage(options: { base64: string; text: string }): Promise<{ completed: boolean }>; shareFile(options: { name: string; text?: string; base64?: string }): Promise<{ completed: boolean }> }
const ShareSheet = registerPlugin<ShareSheetPlugin>('ShareSheet');

export interface ShareCard {
  /** Dibujo principal: medalla de una serie o la flama de la racha. */
  art: { icon: string; tier: number } | 'flame';
  value: string;
  title: string;
  detail?: string;
  stats?: Array<{ value: string; label: string }>;
}

const localized = (card: ShareCard): ShareCard => ({
  ...card,
  value: translate(card.value),
  title: translate(card.title),
  detail: card.detail && translate(card.detail),
  stats: card.stats?.map(({ value, label }) => ({ value: translate(value), label: translate(label) })),
});

const WIDTH = 1080;
const HEIGHT = 1350;
const FONT = '-apple-system, "SF Pro Display", system-ui, sans-serif';

const loadSvg = (svg: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('No pudimos preparar la imagen.'));
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
});

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** Imagen 4:5 lista para historias y publicaciones. No incluye peso corporal ni datos de salud. */
export async function renderShareCard(source: ShareCard): Promise<HTMLCanvasElement> {
  const card = localized(source);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d')!;
  const background = context.createLinearGradient(0, 0, 0, HEIGHT);
  background.addColorStop(0, '#23282C');
  background.addColorStop(1, GRAPHITE);
  context.fillStyle = background;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = context.createRadialGradient(WIDTH / 2, 430, 0, WIDTH / 2, 430, 760);
  glow.addColorStop(0, 'rgba(175, 216, 58, .26)');
  glow.addColorStop(1, 'rgba(175, 216, 58, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  // Rayos suaves detrás de la medalla.
  context.save();
  context.translate(WIDTH / 2, 430);
  context.fillStyle = 'rgba(255, 255, 255, .045)';
  for (let index = 0; index < 14; index += 1) {
    context.rotate((Math.PI * 2) / 14);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(-120, -1300);
    context.lineTo(120, -1300);
    context.fill();
  }
  context.restore();

  const size = 460;
  const art = await loadSvg(card.art === 'flame' ? flameSvg(true, size) : medalSvg(card.art.icon, card.art.tier, size));
  context.shadowColor = 'rgba(0, 0, 0, .35)';
  context.shadowBlur = 60;
  context.shadowOffsetY = 26;
  context.drawImage(art, (WIDTH - size) / 2, 200, size, size);
  context.shadowColor = 'transparent';

  context.textAlign = 'center';
  context.fillStyle = '#FFFFFF';
  let valueSize = 132;
  do { context.font = `800 ${valueSize}px ${FONT}`; valueSize -= 6; } while (context.measureText(card.value).width > WIDTH - 140 && valueSize > 60);
  context.fillText(card.value, WIDTH / 2, 830);
  context.font = `600 54px ${FONT}`;
  context.fillStyle = GREEN.right;
  let y = 912;
  for (const line of wrap(context, card.title, WIDTH - 180).slice(0, 2)) { context.fillText(line, WIDTH / 2, y); y += 64; }
  if (card.detail) {
    context.font = `400 40px ${FONT}`;
    context.fillStyle = 'rgba(255, 255, 255, .8)';
    for (const line of wrap(context, card.detail, WIDTH - 220).slice(0, 2)) { context.fillText(line, WIDTH / 2, y); y += 52; }
  }
  if (card.stats?.length) {
    const width = (WIDTH - 160) / card.stats.length;
    card.stats.forEach((stat, index) => {
      const x = 80 + width * (index + .5);
      context.fillStyle = '#FFFFFF';
      context.font = `700 62px ${FONT}`;
      context.fillText(stat.value, x, 1110);
      context.fillStyle = 'rgba(255, 255, 255, .7)';
      context.font = `400 34px ${FONT}`;
      context.fillText(stat.label, x, 1160);
    });
  }
  const logo = await loadSvg(lockupSvg());
  context.drawImage(logo, (WIDTH - 300) / 2, HEIGHT - 148, 300, 300 * 266 / 1232);
  context.fillStyle = 'rgba(255, 255, 255, .62)';
  context.font = `400 30px ${FONT}`;
  context.fillText('vitamate.mx', WIDTH / 2, HEIGHT - 42);
  return canvas;
}

/** Lo que la hoja de VITAMATE ofrece compartir: a la historia, a un chat o a otra app. */
export interface ShareOffer { blob: Blob; text: string; elsewhere(): Promise<void> }
export const SHARE_OFFER = 'vitamate:share-offer';

export async function shareCard(source: ShareCard): Promise<void> {
  const card = localized(source);
  await shareImage(await renderShareCard(card), `${card.value} · ${card.title}`);
}

/** Pregunta primero si va a la historia o a alguien en VITAMATE; «Otra app» abre el menú del teléfono. */
export async function shareImage(canvas: HTMLCanvasElement, text: string): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('No pudimos preparar la imagen.');
  const offer: ShareOffer = { blob, text, elsewhere: () => sendOut(canvas, blob, text) };
  if (window.dispatchEvent(new CustomEvent(SHARE_OFFER, { detail: offer, cancelable: true }))) await offer.elsewhere();
}

async function sendOut(canvas: HTMLCanvasElement, blob: Blob, text: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await ShareSheet.shareImage({ base64: canvas.toDataURL('image/png').split(',')[1], text });
    return;
  }
  const file = new File([blob], 'vitamate.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text }).catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) throw error; });
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Entrega un archivo de texto: en iPhone con el menú de compartir; en la web, como descarga. */
export async function shareFile(name: string, text: string): Promise<void> {
  if (Capacitor.isNativePlatform()) { await ShareSheet.shareFile({ name, text }); return; }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/plain;charset=utf-8' }));
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Igual que `shareFile`, para archivos que no son texto (un PDF). */
export async function shareBytes(name: string, bytes: Uint8Array, type: string): Promise<void> {
  if (Capacitor.isNativePlatform()) { let binary = ''; for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000)); await ShareSheet.shareFile({ name, base64: btoa(binary) }); return; }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Abre el menú del teléfono con un enlace. Devuelve true si sólo se pudo copiar. */
async function shareLink(url: string, text: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) { await ShareSheet.shareLink({ url, text }); return false; }
  if (navigator.share) {
    await navigator.share({ url, text }).catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) throw error; });
    return false;
  }
  await navigator.clipboard.writeText(url);
  return true;
}
export const shareInvite = (username: string): Promise<boolean> => shareLink(friendInviteUrl(username), translate('Agrégame en VITAMATE y entrenemos juntos.'));
export const shareLive = (id: string): Promise<boolean> => shareLink(`https://app.vitamate.mx/social/en-vivo/${id}`, translate('Mira esta transmisión en vivo en VITAMATE.'));
export const shareProduct = (id: string): Promise<boolean> => shareLink(`https://app.vitamate.mx/social/tienda/p/${id}`, translate('Mira este producto en VITASHOP.'));
export const shareStore = (id: string): Promise<boolean> => shareLink(`https://app.vitamate.mx/social/tienda/t/${id}`, translate('Visita esta tienda en VITASHOP.'));
/** El enlace sólo abre la publicación a quien ya tiene permiso de verla. */
export const sharePost = (id: string): Promise<boolean> => shareLink(`https://app.vitamate.mx/social/publicacion/${id}`, translate('Mira esto en VITAMATE.'));
