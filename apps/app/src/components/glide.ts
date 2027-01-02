import { createAnimation, type AnimationBuilder } from '@ionic/react';

const DURATION = 420;
const EASING = 'cubic-bezier(.32, .72, 0, 1)';

/**
 * Entrar y salir de una pantalla, como en iOS: la de enfrente se desliza completa y la de atrás la acompaña un tercio.
 * Sólo se mueven, nunca se transparentan: con opacidad de por medio, WebKit dejaba en blanco la pantalla de atrás hasta terminar.
 */
export const glide: AnimationBuilder = (_outlet, { enteringEl, leavingEl, direction, duration }) => {
  const back = direction === 'back';
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pages = createAnimation().duration(still ? 1 : duration || DURATION).easing(EASING).fill('both');
  const entering = createAnimation().addElement(enteringEl).beforeRemoveClass('ion-page-invisible');
  const front = (page: ReturnType<typeof createAnimation>) => page.beforeStyles({ 'box-shadow': '-10px 0 34px rgba(0, 0, 0, .16)' }).afterClearStyles(['box-shadow']);
  if (back) entering.fromTo('transform', 'translate3d(-30%, 0, 0)', 'translate3d(0, 0, 0)');
  else front(entering).fromTo('transform', 'translate3d(100%, 0, 0)', 'translate3d(0, 0, 0)');
  pages.addAnimation(entering);
  if (leavingEl) {
    const leaving = createAnimation().addElement(leavingEl);
    if (back) {
      front(leaving).fromTo('transform', 'translate3d(0, 0, 0)', 'translate3d(100%, 0, 0)');
      // Si el gesto se arrepiente, la pantalla sigue ahí.
      pages.afterAddWrite(() => { if (pages.getDirection() === 'normal') leavingEl.style.setProperty('display', 'none'); });
    } else leaving.fromTo('transform', 'translate3d(0, 0, 0)', 'translate3d(-30%, 0, 0)');
    pages.addAnimation(leaving);
  }
  return pages;
};
