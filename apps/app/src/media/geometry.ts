/** Encuadre: posición en anchos de marco y acercamiento sobre lo mínimo que lo llena. */
export interface View { x: number; y: number; zoom: number }
export interface Size { width: number; height: number }
export const MAX_ZOOM = 6;
export const START: View = { x: 0, y: 0, zoom: 1 };
const RAD = Math.PI / 180;

/** Caja que ocupa el marco visto desde los ejes de la foto girada. */
function turned(frame: Size, degrees: number): Size {
  const cos = Math.abs(Math.cos(degrees * RAD));
  const sin = Math.abs(Math.sin(degrees * RAD));
  return { width: frame.width * cos + frame.height * sin, height: frame.width * sin + frame.height * cos };
}

/** Escala con la que la foto, girada, cubre el marco sin dejar huecos. */
export function coverScale(image: Size, frame: Size, degrees: number): number {
  const box = turned(frame, degrees);
  return Math.max(box.width / image.width, box.height / image.height);
}

/** Regresa la foto al marco si se arrastró o se alejó de más. */
export function clampView(view: View, image: Size, frame: Size, degrees: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const scale = coverScale(image, frame, degrees) * zoom;
  const box = turned(frame, degrees);
  const cos = Math.cos(degrees * RAD);
  const sin = Math.sin(degrees * RAD);
  const x = view.x * frame.width;
  const y = view.y * frame.width;
  const limit = (value: number, room: number) => Math.min(Math.max(value, -room), room);
  const along = limit(x * cos + y * sin, Math.max(0, (image.width * scale - box.width) / 2));
  const across = limit(-x * sin + y * cos, Math.max(0, (image.height * scale - box.height) / 2));
  return { x: (along * cos - across * sin) / frame.width, y: (along * sin + across * cos) / frame.width, zoom };
}

/** Acerca dejando quieto el punto bajo los dedos (medido desde el centro del marco). */
export function zoomAt(view: View, factor: number, point: { x: number; y: number }, width: number): View {
  const px = point.x / width;
  const py = point.y / width;
  return { x: px - (px - view.x) * factor, y: py - (py - view.y) * factor, zoom: view.zoom * factor };
}

/** El marco más grande con esa proporción que cabe en el espacio. */
export function fitFrame(ratio: number, space: Size): Size {
  const width = Math.min(space.width, space.height * ratio);
  return { width, height: width / ratio };
}
