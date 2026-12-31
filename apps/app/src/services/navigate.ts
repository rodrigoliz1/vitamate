let go: ((path: string, replace: boolean) => void) | null = null;
export function setNavigator(next: typeof go): void { go = next; }
/** Abre una pantalla desde fuera de React: avisos, enlaces y servicios. Avisarle al navegador «volviste» hacía que Ionic enseñara la pantalla anterior. */
export function openPath(path: string, replace = false): void {
  if (`${window.location.pathname}${window.location.search}` === path) return;
  if (go) { go(path, replace); return; }
  // La app todavía no pinta: al arrancar leerá esta dirección.
  window.history.replaceState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
