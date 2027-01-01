/** Baja con calma hasta un elemento dentro de su pantalla. En cuanto la persona toca o mueve algo, se detiene. */
export function slideTo(find: () => HTMLElement | null, fromTop: boolean): () => void {
  let frame = 0;
  let timer = 0;
  let box: HTMLElement | null = null;
  const stop = () => {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    for (const event of ['touchstart', 'pointerdown', 'wheel', 'keydown']) window.removeEventListener(event, stop, true);
  };
  for (const event of ['touchstart', 'pointerdown', 'wheel', 'keydown']) window.addEventListener(event, stop, { capture: true, passive: true });
  const begin = async () => {
    const target = find();
    box = await target?.closest('ion-content')?.getScrollElement() ?? null;
    if (!target?.isConnected || !box) { stop(); return; }
    const scroller = box;
    const seat = target.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const start = scroller.scrollTop;
    const end = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, start + seat.top + seat.height / 2 - view.top - view.height / 2));
    const distance = end - start;
    if (Math.abs(distance) < 24) { stop(); return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { scroller.scrollTop = end; stop(); return; }
    const length = Math.min(1_500, 650 + Math.abs(distance) * .35);
    const from = performance.now();
    const step = (now: number) => {
      const at = Math.min(1, Math.max(0, (now - from) / length));
      const eased = at < .5 ? 4 * at ** 3 : 1 - (-2 * at + 2) ** 3 / 2;
      scroller.scrollTop = start + distance * eased;
      if (at < 1) frame = window.requestAnimationFrame(step); else stop();
    };
    frame = window.requestAnimationFrame(step);
  };
  const top = async () => { const scroller = await find()?.closest('ion-content')?.getScrollElement(); if (scroller) scroller.scrollTop = 0; };
  if (fromTop) void top();
  timer = window.setTimeout(() => void begin(), fromTop ? 550 : 250);
  return stop;
}
