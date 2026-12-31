import { useEffect, useState } from 'react';
import { t } from '@vitamate/domain';
import { coachPhotoLinks } from '../services/api';

const links = new Map<string, { url: string; until: number }>();

/** Fotos de un mensaje a VITACOACH, con la misma forma que en los chats. */
export function CoachPhotos({ photos, fresh, onOpen }: { photos?: string[]; fresh?: string[]; onOpen(list: string[], index: number): void }) {
  const key = photos?.join() ?? '';
  const [urls, setUrls] = useState<string[] | null>(null);
  useEffect(() => {
    if (fresh || !key) return undefined;
    let live = true;
    const paths = key.split(',');
    const known = paths.map((path) => links.get(path)).filter((item) => item && item.until > Date.now());
    if (known.length === paths.length) { setUrls(known.map((item) => item!.url)); return undefined; }
    void coachPhotoLinks(paths).then((next) => {
      next.forEach((url, index) => { if (url) links.set(paths[index], { url, until: Date.now() + 50 * 60_000 }); });
      if (live) setUrls(next.filter((url): url is string => Boolean(url)));
    }).catch(() => { if (live) setUrls([]); });
    return () => { live = false; };
  }, [key, fresh]);
  const shown = fresh ?? urls;
  if (!fresh && !key) return null;
  if (!shown) return <div className="bubble-photo is-waiting" aria-hidden="true" />;
  if (!shown.length) return <p>La foto ya no está disponible.</p>;
  if (shown.length === 1) return <button type="button" className="bubble-photo" aria-label="Ver foto" onClick={() => onOpen(shown, 0)}><img src={shown[0]} alt="" /></button>;
  return <div className={`bubble-album is-${shown.length}`}>{shown.map((url, index) => <button type="button" key={url} aria-label={t`Foto ${index + 1} de ${shown.length}`} onClick={() => onOpen(shown, index)}><img src={url} alt="" /></button>)}</div>;
}
