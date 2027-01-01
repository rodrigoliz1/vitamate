import { useState, type ReactNode } from 'react';
import { HELP_LINES, helpRegion, localDateKey } from '@vitamate/domain';
import { breathOf, EXAMEN, isChurch, TRADITIONS, type SoulVault } from '@vitamate/domain/soul';
import { useBack } from '../services/useBack';
import { Breather } from './Breather';
import { Sleep } from './Calm';
import { MOODS } from './Diary';
import { Daily } from './Home';
import { soul } from './store';
import { Night, useSeen, type SoulProps } from './shell';

const Foot = ({ onNext, next = 'Continuar', onSkip }: { onNext(): void; next?: string; onSkip?(): void }) => <footer><button type="button" className="so-go" onClick={onNext}>{next}</button>{onSkip && <button type="button" className="so-plain" onClick={onSkip}>Omitir</button>}</footer>;

function Breath({ onNext }: { onNext(): void }) {
  const [on, setOn] = useState(false);
  return <><div className="so-center is-tight"><h2>Un minuto de calma</h2><p>Respira cómodo, sin forzar.</p></div><Breather beat={breathOf('calma').beat} seconds={60} running={on} onDone={onNext} />
    {on ? <footer><button type="button" className="so-plain" onClick={onNext}>Omitir</button></footer> : <Foot next="Empezar" onNext={() => setOn(true)} onSkip={onNext} />}</>;
}

/** Comienza tu día: idea o pasaje, intención y un minuto de respiración. */
export function MorningPage({ userId }: SoulProps) {
  const [step, setStep] = useState(0);
  const [text, setText] = useState('');
  const goBack = useBack();
  const today = localDateKey();
  const finish = () => { soul.moment(today, 'manana'); setStep(3); };
  return <Night label="Comienza tu día" step={step} steps={4} userId={userId}>{(vault) => step === 0 ? <><div className="so-read"><Daily vault={vault} today={today} bare /></div><Foot onNext={() => setStep(1)} /></>
    : step === 1 ? <><div className="so-center"><h2>¿Cuál es tu intención para hoy?</h2><p>Algo pequeño y tuyo. Se guarda en tu diario.</p><textarea rows={3} maxLength={500} value={text} aria-label="Mi intención" placeholder="Hoy quiero…" onChange={(event) => setText(event.target.value)} /></div><Foot onNext={() => { soul.note('intencion', text); setStep(2); }} /></>
      : step === 2 ? <Breath onNext={finish} />
        : <><div className="so-center"><span className="so-sun" aria-hidden="true" /><h2>Listo. Que tengas un buen día</h2>{text.trim() && <p className="so-quote" translate="no">{text.trim()}</p>}</div><Foot next="Terminar" onNext={() => goBack('/vitasoul')} /></>}</Night>;
}

/** Cierra tu día: ánimo, agradecimiento o examen, respiración y sonido para dormir. */
export function EveningPage({ userId }: SoulProps) {
  const [step, setStep] = useState(0);
  useSeen();
  return <Night label="Cierra tu día" step={step} steps={4} userId={userId}>{(vault) => <Evening vault={vault} step={step} setStep={setStep} />}</Night>;
}
function Evening({ vault, step, setStep }: { vault: SoulVault; step: number; setStep(step: number): void }) {
  const [today] = useState(() => { const now = new Date(); if (now.getHours() < 4) now.setDate(now.getDate() - 1); return localDateKey(now); });
  const [thanks, setThanks] = useState(['', '', '']);
  const mood = vault.moods[today];
  if (step === 0) return <><div className="so-center"><h2>¿Cómo te sientes hoy?</h2><p>No hay respuestas buenas ni malas.</p><div className="so-moods" role="radiogroup" aria-label="Mi ánimo">{MOODS.map(([face, name], index) => <button type="button" key={name} role="radio" aria-checked={mood === index + 1} aria-label={name} onClick={() => soul.set((old) => ({ moods: { ...old.moods, [today]: index + 1 } }))}><span aria-hidden="true">{face}</span><small>{name}</small></button>)}</div>{mood && mood <= 2 && <Help />}</div><Foot onNext={() => setStep(1)} /></>;
  if (step === 1) return <><Thanks vault={vault} thanks={thanks} onChange={setThanks} /><Foot onNext={() => { soul.note('gratitud', thanks.map((line) => line.trim()).filter(Boolean).join('\n')); setStep(2); }} /></>;
  if (step === 2) return <Breath onNext={() => { soul.moment(today, 'noche'); setStep(3); }} />;
  return <Sleep vault={vault} />;
}
function Thanks({ vault, thanks, onChange }: { vault: SoulVault; thanks: string[]; onChange(value: string[]): void }): ReactNode {
  return <div className="so-center">{vault.path !== 'secular' && <ol className="so-examen" translate="no" lang="es">{(isChurch(vault.path) ? EXAMEN[vault.path] : TRADITIONS[vault.path].examen).map(([title, about]) => <li key={title}><strong>{title}</strong><span>{about}</span></li>)}</ol>}
    <h2>Tres cosas que agradeces</h2><p>Pueden ser pequeñas. Se guardan en tu diario.</p>{thanks.map((line, index) => <input key={index} value={line} maxLength={200} aria-label={`${index + 1}`} placeholder={`${index + 1}.`} onChange={(event) => onChange(thanks.map((old, at) => at === index ? event.target.value : old))} />)}</div>;
}
/** Sin alarma ni diagnóstico: sólo a quién llamar. */
function Help() {
  const region = helpRegion();
  return <aside className="so-help"><p>Gracias por decirlo. Si quieres hablar con alguien, hay personas listas para escucharte.</p>{region ? HELP_LINES[region].map((line) => <a key={line.phone} href={`tel:${line.phone}`}><strong>{line.name}</strong><small>{line.detail}</small></a>) : <p>Busca la línea de ayuda de tu país o llama a emergencias.</p>}</aside>;
}
