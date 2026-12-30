/** Música en historias y publicaciones: pistas propias que suenan, y canciones conocidas que sólo se mencionan. */
export const MUSIC_MOODS = { energia: 'Energía', fiesta: 'Fiesta', enfoque: 'Enfoque', calma: 'Calma' } as const;
export type MusicMood = keyof typeof MUSIC_MOODS;

export interface MusicTrack {
  id: string; title: string; artist: string; mood: MusicMood; seconds: number;
  /** Segundo donde empieza su mejor parte. */
  hook: number;
  /** Volumen por tramo, de 0 a 100, para dibujarla. */
  peaks: number[]; audio: string;
}
/** Tramo elegido de una pista. El título y el archivo los pone el servidor: si se retira, deja de sonar en todos lados. */
export interface TrackClip { kind: 'track'; id: string; start: number; seconds: number; title?: string; artist?: string; audio?: string | null }
/** Canción de otra persona: se escribe su nombre y se enlaza a donde sí tiene licencia para sonar. */
export interface SongMention { kind: 'song'; title: string; artist: string; link: string }
export type PostMusic = TrackClip | SongMention;
export interface SongResult { title: string; artist: string; link: string }

/** Duración del tramo en una historia con foto, y en una publicación. */
export const STORY_MUSIC_SECONDS = 15;
export const POST_MUSIC_SECONDS = 30;

/** Sólo Apple Music: así nadie esconde otro sitio detrás del nombre de una canción. */
export function songLink(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'music.apple.com' || url.port || url.username || url.password) return null;
    const track = url.searchParams.get('i');
    const term = url.pathname.endsWith('/search') ? url.searchParams.get('term') : null;
    return `https://music.apple.com${url.pathname}${track && /^\d{1,20}$/.test(track) ? `?i=${track}` : term ? `?term=${encodeURIComponent(term.slice(0, 200))}` : ''}`;
  } catch { return null; }
}

/** Para una canción escrita a mano: la busca en Apple Music. */
export const songSearchLink = (title: string, artist: string) => `https://music.apple.com/search?term=${encodeURIComponent(`${title} ${artist}`.trim())}`;

/** El inicio más cercano que deja completo el tramo. */
export const clipStart = (start: number, seconds: number, total: number) => Math.round(Math.max(0, Math.min(start, total - seconds)) * 100) / 100;
/** Cuánto dura el tramo sin pasarse de la pista. */
export const clipLength = (wanted: number, total: number) => Math.round(Math.max(1, Math.min(wanted, total)) * 10) / 10;
