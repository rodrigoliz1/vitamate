import { useId } from 'react';
import { ARM_LEFT, ARM_LEFT_SHAPE, ARM_RIGHT, ARM_WIDTH, GREEN, ISOTYPE_VIEWBOX, LETTERS, LOCKUP_VIEWBOX, WORDMARK_OFFSET } from './paths';

const strokes = { fill: 'none', strokeLinecap: 'round', strokeWidth: ARM_WIDTH } as const;

export const LeftArm = () => <path {...strokes} d={ARM_LEFT} stroke={GREEN.left} />;

/** El brazo derecho con la unión de dos verdes del original. */
export function RightArm() {
  const clip = `arm${useId().replace(/\W/g, '')}`;
  return <>
    <defs><clipPath id={clip} clipPathUnits="userSpaceOnUse"><path d={ARM_LEFT_SHAPE} /></clipPath></defs>
    <path {...strokes} d={ARM_RIGHT} stroke={GREEN.right} />
    <path {...strokes} d={ARM_RIGHT} stroke={GREEN.join} clipPath={`url(#${clip})`} />
  </>;
}

/** La V sola. Decorativa: quien la usa pone el nombre accesible. */
export function Isotype({ className }: { className?: string }) {
  return <svg className={className} viewBox={ISOTYPE_VIEWBOX} aria-hidden="true"><LeftArm /><RightArm /></svg>;
}

/** Logotipo completo. El texto toma el color de donde se coloque. */
export function Lockup({ className }: { className?: string }) {
  return <svg className={className} viewBox={LOCKUP_VIEWBOX} role="img" aria-label="VITAMATE">
    <LeftArm /><RightArm />
    <g transform={WORDMARK_OFFSET} fill="currentColor" fillRule="evenodd">{LETTERS.map((d) => <path key={d.slice(0, 24)} d={d} />)}</g>
  </svg>;
}
