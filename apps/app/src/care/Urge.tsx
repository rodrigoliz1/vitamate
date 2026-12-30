import { useEffect, useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { callOutline, checkmark, closeOutline } from 'ionicons/icons';
import { QUIT_ACTIONS, QUIT_KINDS, t, translate, URGE_SECONDS, type Quit, type QuitEvent, type QuitStats } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { callTo, newId } from './actions';
import { HelpLines } from './Help';
import { Chips } from './QuitForm';

/** Compañía mientras bajan las ganas: respirar, recordar por qué y hacer otra cosa. */
export function Urge({ quit, stats, onEvent, onSlip, onClose }: { quit: Quit; stats: QuitStats; onEvent(event: QuitEvent): void; onSlip(): void; onClose(): void }) {
  const [began] = useState(() => Date.now());
  const [now, setNow] = useState(began);
  const [trigger, setTrigger] = useState('');
  const [over, setOver] = useState(false);
  const [helped, setHelped] = useState('');
  const [help, setHelp] = useState(false);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 250); return () => window.clearInterval(timer); }, []);
  const elapsed = Math.floor((now - began) / 1_000);
  const left = Math.max(0, URGE_SECONDS - elapsed);
  // 4 segundos para tomar aire y 6 para soltarlo.
  const inhale = elapsed % 10 < 4;
  useEffect(() => { if (!over) workoutHaptics.tap(); }, [inhale, over]);
  const plan = quit.plans.find((item) => item.trigger === trigger) ?? quit.plans[0];
  const thoughts = useMemo(() => [
    ...quit.reasons.map((reason) => ({ title: 'Lo haces por', text: reason })),
    ...(plan ? [{ title: 'Tu plan', text: plan.action }] : []),
    ...(stats.topHelp ? [{ title: 'Lo que más te ha servido', text: stats.topHelp }] : []),
    ...(stats.resisted ? [{ title: 'Ya lo has logrado', text: stats.resisted === 1 ? '1 vez antes de ésta' : t`${stats.resisted} veces antes de ésta` }] : []),
    { title: 'Las ganas son una ola', text: 'Suben, llegan a su punto más alto y bajan. No tienes que obedecerlas.' },
  ], [quit.reasons, plan, stats]);
  const thought = thoughts[Math.floor(elapsed / 12) % thoughts.length];
  const finish = () => { onEvent({ id: newId(), quitId: quit.id, type: 'urge', at: new Date(began).toISOString(), ...(trigger ? { trigger } : {}), ...(helped ? { helped } : {}) }); workoutHaptics.done(); onClose(); };
  return <div className="urge"><header><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>
    {over ? <div className="urge-body"><span className="urge-done"><IonIcon icon={checkmark} /></span><h1>Pasó. Y no cediste.</h1><p>¿Qué te ayudó? Así sabremos qué ofrecerte la próxima vez.</p><Chips label="Qué ayudó" options={QUIT_ACTIONS} value={[helped]} onToggle={(option) => setHelped(helped === option ? '' : option)} /><button type="button" className="pill-button is-primary is-wide" onClick={finish}>Guardar</button></div>
      : <div className="urge-body"><div className={`urge-wave${inhale ? ' is-in' : ''}`} aria-hidden="true"><i /><i /><b>{inhale ? 'Toma aire' : 'Suéltalo lento'}</b></div>
        <p className="urge-clock" role="timer">{left ? t`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} para que bajen` : 'Ya pasó lo más fuerte'}</p>
        <div className="urge-thought" key={thought.title + thought.text}><small>{thought.title}</small><strong translate="no">{translate(thought.text)}</strong></div>
        <h2>¿Qué lo provocó?</h2><Chips label="Qué lo provocó" options={[...new Set([...quit.plans.map((item) => item.trigger), ...QUIT_KINDS[quit.kind].triggers])].slice(0, 7)} value={[trigger]} onToggle={(option) => setTrigger(trigger === option ? '' : option)} />
        {quit.supportPhone && <a className="pill-button is-wide" href={callTo(quit.supportPhone)}><IonIcon icon={callOutline} />{quit.supportName ? t`Llamar a ${quit.supportName}` : 'Llamar a mi apoyo'}</a>}
        <button type="button" className="pill-button is-primary is-wide" onClick={() => setOver(true)}>Ya pasaron</button>
        <button type="button" className="text-button" onClick={() => { onClose(); onSlip(); }}>Tuve un tropiezo</button>
        <button type="button" className="text-button" aria-expanded={help} onClick={() => setHelp(!help)}>Necesito hablar con alguien</button>{help && <HelpLines />}</div>}</div>;
}
