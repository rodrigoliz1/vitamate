/** Tocar la pestaña en la que ya estás sube hasta el inicio; si ya estabas arriba, la pantalla se actualiza. */
export const TAB_AGAIN = 'vitamate:tab-again';
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const visiblePage = () => [...document.querySelectorAll<HTMLElement>('ion-router-outlet > .ion-page')].find((page) => !page.classList.contains('ion-page-hidden') && !page.classList.contains('ion-page-invisible') && page.getAttribute('aria-hidden') !== 'true');

export async function tapTab(tab: string): Promise<void> {
  // Desde una pantalla interior, la pestaña ya regresa a su inicio.
  if (window.location.pathname !== `/${tab}`) return;
  const page = visiblePage();
  if (!page) return;
  // VITACOACH es una conversación: su lugar natural es el último mensaje, y desde ahí sube al primero.
  const talk = page.querySelector<HTMLElement>('[data-conversation]');
  if (talk) {
    const end = talk.scrollHeight - talk.clientHeight;
    talk.scrollTo({ top: talk.scrollTop < end - 40 ? end : 0, behavior: calm() ? 'auto' : 'smooth' });
    return;
  }
  const content = page.querySelector('ion-content');
  const box = await content?.getScrollElement();
  if (!content || !box) return;
  if (box.scrollTop < 8) { window.dispatchEvent(new CustomEvent(TAB_AGAIN, { detail: tab })); return; }
  await content.scrollToTop(calm() ? 0 : 420);
}
