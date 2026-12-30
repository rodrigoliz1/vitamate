import type { ReactNode } from "react";

/** Aparece al entrar en pantalla. Es sólo CSS: sin soporte o con movimiento reducido, se ve igual desde el inicio. */
export function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`reveal ${className}`}>{children}</div>;
}
