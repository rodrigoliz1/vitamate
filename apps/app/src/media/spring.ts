import { useMemo, useRef } from 'react';
import { reducedMotion } from '../components/Celebration';

/** Un valor que se pega al dedo y se asienta como resorte. Siempre parte de donde se ve, así que se puede agarrar a medio camino. */
export interface Motion {
  get(): number; moving(): boolean;
  set(value: number): void;
  /** `velocity`: con la que se soltó, en unidades por segundo. `done` sólo corre si llega. */
  to(target: number, velocity?: number, done?: () => void): void;
  /** Termina de inmediato lo que estaba en camino. */
  finish(): void; stop(): void;
}

/** Posición y velocidad de un resorte sin rebote, `t` segundos después. */
export function settle(from: number, target: number, velocity: number, t: number, pace = 21): { value: number; velocity: number } {
  const away = from - target;
  const push = velocity + pace * away;
  const fade = Math.exp(-pace * t);
  return { value: target + (away + push * t) * fade, velocity: (push - pace * (away + push * t)) * fade };
}

export function createMotion(paint: (value: number) => void, start = 0, close = 1): Motion {
  let value = start;
  let frame = 0;
  let going: { target: number; done?: () => void } | null = null;
  const show = (next: number) => { value = next; paint(next); };
  const stop = () => { cancelAnimationFrame(frame); going = null; };
  const finish = () => { if (!going) return; const { target, done } = going; stop(); show(target); done?.(); };
  return {
    get: () => value, moving: () => going !== null, stop, finish,
    set: (next) => { stop(); show(next); },
    to: (target, velocity = 0, done) => {
      stop();
      going = { target, done };
      if (reducedMotion()) { finish(); return; }
      const from = value;
      let began = 0;
      const step = (now: number) => {
        began ||= now - 8;
        const at = settle(from, target, velocity, (now - began) / 1_000);
        if (Math.abs(at.value - target) < close && Math.abs(at.velocity) < close * 60) { finish(); return; }
        show(at.value);
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
  };
}

/** `close`: a qué distancia ya se considera que llegó. */
export function useMotion(paint: (value: number) => void, start = 0, close = 1): Motion {
  const latest = useRef(paint);
  latest.current = paint;
  return useMemo(() => createMotion((value) => latest.current(value), start, close), [start, close]);
}

/** Resistencia al jalar más allá de lo que hay. */
export const rubber = (over: number, size: number): number => (over * size * .5) / (size + .5 * Math.abs(over));

/** Velocidad de los últimos instantes, en pixeles por segundo. */
export interface Trail { add(x: number, y: number): void; speed(): { vx: number; vy: number } }
export function createTrail(): Trail {
  let points: Array<{ x: number; y: number; at: number }> = [];
  return {
    add: (x, y) => { points = [...points.slice(-7), { x, y, at: performance.now() }]; },
    speed: () => {
      const last = points[points.length - 1];
      const first = points.find(({ at }) => performance.now() - at < 100);
      if (!first || !last || first === last) return { vx: 0, vy: 0 };
      const time = Math.max(8, performance.now() - first.at) / 1_000;
      return { vx: (last.x - first.x) / time, vy: (last.y - first.y) / time };
    },
  };
}
