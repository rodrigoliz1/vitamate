import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { t, uiLanguage } from '@vitamate/domain';
import { phraseFor } from '../data/phrases';
import { useToday } from '../state/today';

const KEY = 'vitamate.phrase.day', OFF = 'vitamate.phrase.off';
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Sin espacio: mañana se vuelve a mostrar. */ } };
export const phraseOn = () => read(OFF) !== '1';
export const setPhraseOn = (on: boolean) => save(OFF, on ? '0' : '1');

/** La primera vez que se entra cada día. No interrumpe una partida, una lección ni una llamada. */
export function DailyPhrase({ ready, name }: { ready: boolean; name: string }) {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!ready || open || read(KEY) === today || !phraseOn()) return undefined;
    const timer = window.setTimeout(() => {
      if (document.hidden || /^\/(?:juegos\/|vitalingo\/(?:leccion|saltar|ubicacion|dorado)|aprende\/|vitasoul)/.test(window.location.pathname) || document.querySelector('ion-modal.show-modal, .call-layer')) return;
      save(KEY, today); setLeaving(false); setOpen(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [ready, today, open]);
  if (!open) return null;
  const phrase = phraseFor(today), hour = new Date().getHours();
  const close = () => { setLeaving(true); window.setTimeout(() => setOpen(false), 220); };
  const hello = hour < 12 ? t`Buenos días, ${name}` : hour < 19 ? t`Buenas tardes, ${name}` : t`Buenas noches, ${name}`;
  return createPortal(<div className={`day-phrase tone-${phrase.index % 5}${leaving ? ' is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Frase del día" onClick={close}>
    <i className="day-sun" aria-hidden="true" />
    <div className="day-body">
      <small>{hello}</small>
      <blockquote translate="no">{phrase[uiLanguage()]}</blockquote>
    </div>
    <button type="button" autoFocus onClick={close}>{hour < 19 ? 'Empezar el día' : 'Continuar'}</button>
  </div>, document.body);
}
