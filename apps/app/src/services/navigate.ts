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

/** Cierra las hojas abiertas para que no tapen el destino. `keep`: la que se cierra por su cuenta. */
export function closeSheets(keep?: string): void {
  for (const sheet of document.querySelectorAll<HTMLIonModalElement>('ion-modal.show-modal')) if (!keep || !sheet.querySelector(keep)) { sheet.animated = false; void sheet.dismiss(); }
}

/** Un enlace o un aviso llevó a otra pantalla. */
export function visit(path: string): void {
  if (`${window.location.pathname}${window.location.search}` !== path) closeSheets();
  openPath(path);
}
