import { songLink, type SongResult } from '@vitamate/domain';

const KEEP_MS = 6 * 3_600_000;
const known = new Map<string, { at: number; songs: SongResult[] }>();
const down = () => Object.assign(new Error('El buscador de canciones está ocupado. Espera un momento o escribe la canción a mano.'), { statusCode: 503, code: 'SONGS_UNAVAILABLE', exposeMessage: true });

export const readSongs = (value: unknown): SongResult[] => {
  const results = (value as { results?: unknown[] } | null)?.results;
  const seen = new Set<string>();
  return (Array.isArray(results) ? results : []).flatMap((item) => {
    const { trackName, artistName, trackViewUrl } = (item ?? {}) as Record<string, unknown>;
    const link = typeof trackViewUrl === 'string' ? songLink(trackViewUrl) : null;
    if (typeof trackName !== 'string' || typeof artistName !== 'string' || !trackName || !artistName || !link) return [];
    const song = { title: trackName.slice(0, 120), artist: artistName.slice(0, 120), link };
    const key = `${song.title}|${song.artist}`.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [song];
  });
};

/** Nombre, artista y enlace. Nunca el audio ni la portada: sus condiciones no permiten ponerlos en fotos o videos. */
export async function searchSongs(query: string, allowed: () => Promise<boolean>): Promise<SongResult[]> {
  const term = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const saved = known.get(term);
  if (saved && Date.now() - saved.at < KEEP_MS) return saved.songs;
  if (!await allowed()) throw down();
  let songs: SongResult[];
  try {
    const response = await fetch(`https://itunes.apple.com/search?${new URLSearchParams({ media: 'music', entity: 'song', country: 'MX', limit: '20', term })}`, { signal: AbortSignal.timeout(6_000) });
    if (!response.ok) throw new Error(String(response.status));
    songs = readSongs(await response.json());
  } catch (error) { console.warn('song search unavailable', (error as Error).message); throw down(); }
  if (known.size > 400) known.delete(known.keys().next().value as string);
  known.set(term, { at: Date.now(), songs });
  return songs;
}
