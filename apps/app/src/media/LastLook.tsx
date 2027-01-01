import { useLayoutEffect, useRef } from 'react';
import { lastLook } from './steady';

/** Fondo borroso con lo último que vio la cámara, mientras enciende. */
export function LastLook({ facing }: { facing: 'user' | 'environment' }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const look = lastLook(facing);
    const target = canvas.current;
    if (!target) return;
    target.hidden = !look;
    if (!look) return;
    target.width = look.width;
    target.height = look.height;
    target.getContext('2d')?.drawImage(look, 0, 0);
  }, [facing]);
  return <canvas ref={canvas} className={`camera-last${facing === 'user' ? ' is-mirrored' : ''}`} aria-hidden="true" hidden />;
}
