import type { SocialAudience } from './network.js';
import type { SocialPerson } from './social.js';
import type { ShopCard } from './shop.js';

/** Transmisiones en vivo. No se graban. */
export interface LiveCard { id: string; host: SocialPerson; title: string; audience: SocialAudience; startedAt: string; mine: boolean; route: 'direct' | 'network'; on: boolean; /** Cambia cuando quien transmite se reconecta al servidor de medios. */ feed?: string | null; viewers: number; hearts: number; products: number; pinned: ShopCard | null; cover?: string | null; near?: boolean }
export interface LiveComment { n: number; id: string; kind: 'text' | 'join'; body: string; person: SocialPerson; mine: boolean; host: boolean }
export interface LiveState extends LiveCard { comments: LiveComment[]; gone: string[]; signals: Array<{ n: number; from: string; data: unknown }> }
export interface LiveSummary { seconds: number; people: number; peak: number; hearts: number; comments: number; opened: number }
/** Sin servidor de medios, el video sale del teléfono hacia cada persona: con más, se traba. */
export const LIVE_DIRECT_LIMIT = 8;
export const LIVE_TITLE = 80;
export const LIVE_COMMENT = 200;
export const LIVE_PRODUCTS = 30;

/** Calidad por persona cuando el video sale directo del teléfono: entre más ven, más ligero va cada uno. */
export function liveQuality(viewers: number): { bitrate: number; shrink: number } {
  const bitrate = Math.round(Math.min(1_500_000, Math.max(350_000, 4_000_000 / Math.max(1, viewers))));
  return { bitrate, shrink: bitrate >= 1_000_000 ? 1 : bitrate >= 600_000 ? 1.5 : 2 };
}
