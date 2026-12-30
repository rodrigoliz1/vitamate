import { useMemo } from 'react';
import { flameSvg, medalSvg } from './medalArt';

export function Medal({ icon, tier, size = 72 }: { icon: string; tier: number; size?: number }) {
  const markup = useMemo(() => medalSvg(icon, tier, size), [icon, tier, size]);
  return <span className="medal" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: markup }} />;
}

export function Flame({ lit, size = 72 }: { lit: boolean; size?: number }) {
  const markup = useMemo(() => flameSvg(lit, size), [lit, size]);
  return <span className={`flame${lit ? ' is-lit' : ''}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: markup }} />;
}
