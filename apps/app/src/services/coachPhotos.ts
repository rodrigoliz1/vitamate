import { readPhoto } from '../media/pick';

/** Lo que cabe en una petición, en texto base64, con margen para el resto del mensaje. */
const ROOM = 3_300_000;

/** Prepara las fotos para que VITACOACH las lea bien sin pasarse del tamaño de una petición. */
export async function fitPhotos(photos: string[]): Promise<string[]> {
  const each = ROOM / photos.length;
  return Promise.all(photos.map(async (photo) => {
    for (const [side, quality] of [[1_568, .84], [1_280, .8], [1_024, .74], [800, .68]] as const) {
      const next = (await readPhoto(photo, side)).toDataURL('image/jpeg', quality);
      if (next.length <= each || side === 800) return next;
    }
    return photo;
  }));
}

/** Texto de un mensaje que sólo lleva fotos: sirve para el historial, no se muestra junto a ellas. */
export const photoText = (count: number): string => count > 1 ? `${count} fotos` : 'Foto';
export const isPhotoText = (text: string): boolean => /^(?:Foto|\d fotos)$/.test(text);
