import { useEffect, useRef, useState } from 'react';
import { breathAt, type BreathPhase } from '@vitamate/domain/soul';
import { t } from '@vitamate/domain';
import { keepAwake } from '../social/calls';
import { workoutHaptics } from '../services/workoutActivity';

const SAY: Record<BreathPhase, string> = { inhala: 'Inhala', sosten: 'Sostén', suelta: 'Suelta', pausa: 'Descansa' };
const ease = (x: number) => 0.5 - Math.cos(Math.PI * x) / 2;

/** La guía se abre al inhalar y se cierra al soltar. Si la app pasa a segundo plano, espera. */
export function Breather({ beat, seconds, running, onDone }: { beat: readonly [number, number, number, number]; seconds: number; running: boolean; onDone(): void }) {
  const orb = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const passed = useRef(0);
  const [view, setView] = useState({ phase: 'inhala' as BreathPhase, left: beat[0], rest: seconds });
  useEffect(() => { passed.current = 0; setView({ phase: 'inhala', left: beat[0], rest: seconds }); }, [beat, seconds]);
  useEffect(() => {
    if (!running) return undefined;
    keepAwake(true);
    let frame = 0, before = performance.now(), last = '';
    const draw = (now: number) => {
      passed.current += Math.min(0.1, (now - before) / 1_000);
      before = now;
      if (passed.current >= seconds) { workoutHaptics.done(); done.current(); return; }
      const { phase, progress, left } = breathAt(beat, passed.current);
      const open = phase === 'inhala' ? ease(progress) : phase === 'sosten' ? 1 : phase === 'suelta' ? 1 - ease(progress) : 0;
      orb.current?.style.setProperty('--open', String(open));
      const rest = Math.ceil(seconds - passed.current);
      const key = `${phase}${left}${rest}`;
      if (key !== last) {
        if (!last.startsWith(phase)) workoutHaptics.tap();
        last = key;
        setView({ phase, left, rest });
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); keepAwake(false); };
  }, [beat, seconds, running]);
  const time = `${Math.floor(view.rest / 60)}:${String(view.rest % 60).padStart(2, '0')}`;
  return <div className="so-breather">
    <div className="so-orb" ref={orb}><i /><i /><i /><span><strong aria-live="polite">{SAY[view.phase]}</strong><b aria-hidden="true">{view.left}</b></span></div>
    <small role="timer" aria-label={t`Faltan ${time}`}>{time}</small>
  </div>;
}
