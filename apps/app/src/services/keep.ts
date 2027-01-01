/** Guarda en el teléfono sin interrumpir lo que la persona hacía: sin espacio, sólo avisa a quien llama. */
export function keepLocal(key: string, value: string): boolean {
  try { window.localStorage.setItem(key, value); return true; } catch { return false; }
}
