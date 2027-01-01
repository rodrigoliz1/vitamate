import { useEffect, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { pause, play, stop } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t } from '@vitamate/domain';
import { BREATHS, breathOf, PAUSES, SOUNDS, type SoundMix, type SoulVault } from '@vitamate/domain/soul';
import { useBack } from '../services/useBack';
import { keepAwake } from '../social/calls';
import { useToast } from '../social/page';
import { Breather } from './Breather';
import { sound } from './player';
import { usePlayer } from './playing';
import { soul } from './store';
import { Night, pick, Shell, useSeen, type SoulProps } from './shell';

const Safe = () => <p className="so-safe">Respira cómodo, sin forzar. Si te mareas, detente. No lo hagas mientras manejas.</p>;

export function BreathePage({ userId }: SoulProps) {
  const [kind, setKind] = useState('calma');
  const [minutes, setMinutes] = useState(2);
  const [state, setState] = useState<'ready' | 'on' | 'paused' | 'done'>('ready');
  const goBack = useBack();
  const seen = useSeen();
  return <Night label="Respirar" userId={userId}>{() => <>
    {state === 'done' ? <div className="so-center"><h2>Bien hecho</h2><p>Quédate un momento con esta calma.</p></div> : <Breather key={`${kind}${minutes}`} beat={breathOf(kind).beat} seconds={minutes * 60} running={state === 'on' && seen} onDone={() => setState('done')} />}
    {state === 'ready' && <>
      <div className="so-chips" role="radiogroup" aria-label="Ritmo">{BREATHS.map((breath) => <button type="button" key={breath.id} role="radio" aria-checked={kind === breath.id} onClick={() => setKind(breath.id)}><strong>{pick(breath.title)}</strong><small>{pick(breath.about)}</small></button>)}</div>
      <div className="so-times" role="radiogroup" aria-label="Duración">{[1, 2, 5, 10].map((value) => <button type="button" key={value} role="radio" aria-checked={minutes === value} onClick={() => setMinutes(value)}>{t`${value} min`}</button>)}</div>
      <Safe />
    </>}
    <footer>{state === 'done' ? <><button type="button" className="so-go" onClick={() => goBack('/vitasoul')}>Listo</button><button type="button" className="so-plain" onClick={() => setState('ready')}>Repetir</button></>
      : state === 'ready' ? <button type="button" className="so-go" onClick={() => setState('on')}>Empezar</button>
        : <><button type="button" className="so-go" onClick={() => setState(state === 'on' ? 'paused' : 'on')}>{state === 'on' ? 'Pausar' : 'Continuar'}</button><button type="button" className="so-plain" onClick={() => setState('ready')}>Terminar</button></>}</footer>
  </>}</Night>;
}

export function PausePage({ userId }: SoulProps) {
  const { id } = useParams<{ id: string }>();
  const guide = PAUSES.find((item) => item.id === id) ?? PAUSES[0]!;
  return <Night label={pick(guide.title)} userId={userId}>{() => <Guide steps={guide.steps} />}</Night>;
}
function Guide({ steps }: { steps: (typeof PAUSES)[number]['steps'] }) {
  const [step, setStep] = useState(0);
  const [on, setOn] = useState(true);
  const goBack = useBack();
  const seen = useSeenNow();
  useEffect(() => {
    if (!on || !seen || step >= steps.length) return undefined;
    keepAwake(true);
    const timer = window.setTimeout(() => setStep(step + 1), steps[step]![0] * 1_000);
    return () => { window.clearTimeout(timer); keepAwake(false); };
  }, [on, seen, step, steps]);
  const ended = step >= steps.length;
  return <>
    <div className="so-center"><p className="so-guide" key={step} aria-live="polite">{ended ? 'Eso es todo. Vuelve cuando quieras.' : pick(steps[step]![1])}</p>{!ended && <span className="so-steps" aria-hidden="true">{steps.map((_, index) => <i key={index} className={index <= step ? 'is-on' : ''} />)}</span>}</div>
    <footer>{ended ? <button type="button" className="so-go" onClick={() => goBack('/vitasoul')}>Listo</button> : <><button type="button" className="so-go" onClick={() => setOn(!on)}>{on ? 'Pausar' : 'Continuar'}</button><button type="button" className="so-plain" onClick={() => setStep(step + 1)}>Siguiente</button></>}</footer>
  </>;
}
/** Dentro de una página ya abierta: sólo interesa si la app está al frente. */
function useSeenNow(): boolean {
  const [seen, setSeen] = useState(!document.hidden);
  useEffect(() => { const change = () => setSeen(!document.hidden); document.addEventListener('visibilitychange', change); return () => document.removeEventListener('visibilitychange', change); }, []);
  return seen;
}

const LIMITS: Array<number | null> = [15, 30, 60, null];
function Timer({ value, onPick }: { value: number | null; onPick(minutes: number | null): void }) {
  return <div className="so-times" role="radiogroup" aria-label="Apagar en">{LIMITS.map((minutes) => <button type="button" key={minutes ?? 0} role="radio" aria-checked={value === minutes} onClick={() => onPick(minutes)}>{minutes ? t`${minutes} min` : 'Sin límite'}</button>)}</div>;
}
const until = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function SoundsPage({ userId }: SoulProps) {
  return <Shell title="Sonidos" userId={userId}>{(vault) => <Mixer vault={vault} />}</Shell>;
}
function Mixer({ vault }: { vault: SoulVault }) {
  const player = usePlayer();
  const [say, toast] = useToast();
  const [limit, setLimit] = useState<number | null>(null);
  const [name, setName] = useState('');
  const change = useRef<number>();
  const mix = vault.mix as SoundMix;
  const active = SOUNDS.filter(({ id }) => (mix[id] ?? 0) > 0);
  const sounding = player.state !== 'stopped';
  const start = (next: SoundMix) => sound.play(next).catch(() => say('No pudimos reproducir el sonido.'));
  const set = (next: SoundMix) => {
    soul.set(() => ({ mix: next as Record<string, number> }));
    // Al arrastrar el volumen se espera a que la mano se detenga.
    window.clearTimeout(change.current);
    if (sounding) change.current = window.setTimeout(() => void start(next), 350);
  };
  useEffect(() => () => window.clearTimeout(change.current), []);
  const held = player.state === 'paused';
  const toggle = () => { if (held) { void sound.resume(); return; } if (sounding) { void sound.stop(); return; } void start(mix).then(() => sound.timer(limit)); };
  return <>
    <div className="so-sounds">{SOUNDS.map(({ id, icon, name: label }) => { const level = mix[id] ?? 0; return <div key={id} className={level ? 'is-on' : ''}>
      <button type="button" aria-pressed={level > 0} onClick={() => set({ ...mix, [id]: level ? 0 : 50 })}><span aria-hidden="true">{icon}</span><strong>{pick(label)}</strong></button>
      {level > 0 && <input type="range" min={5} max={100} step={5} value={level} aria-label={t`Volumen de ${pick(label)}`} onChange={(event) => set({ ...mix, [id]: Number(event.target.value) })} />}
    </div>; })}</div>
    <section><h2>Apagar en</h2><Timer value={limit} onPick={(minutes) => { setLimit(minutes); if (sounding) void sound.timer(minutes); }} />{player.endsAt && <p className="so-muted">{t`Se apaga poco a poco y termina a las ${until(player.endsAt)}`}</p>}</section>
    {active.length > 0 && <form className="so-save" onSubmit={(event) => { event.preventDefault(); const clean = name.trim(); if (!clean) return; soul.set((old) => ({ mixes: [{ name: clean, mix: old.mix }, ...old.mixes.filter((item) => item.name !== clean)].slice(0, 20) })); setName(''); say('Mezcla guardada'); }}><input value={name} maxLength={30} aria-label="Nombre de la mezcla" placeholder="Ponle nombre a tu mezcla" onChange={(event) => setName(event.target.value)} /><button type="submit" className="pill-button" disabled={!name.trim()}>Guardar</button></form>}
    {vault.mixes.length > 0 && <section><h2>Mis mezclas</h2><div className="so-list">{vault.mixes.map((item) => <div key={item.name}><button type="button" onClick={() => { soul.set(() => ({ mix: item.mix })); void start(item.mix as SoundMix).then(() => sound.timer(limit)); }}><strong translate="no">{item.name}</strong><small>{SOUNDS.filter(({ id }) => item.mix[id]).map((entry) => pick(entry.name)).join(', ')}</small></button><button type="button" className="so-plain" aria-label={t`Borrar ${item.name}`} onClick={() => soul.set((old) => ({ mixes: old.mixes.filter((other) => other.name !== item.name) }))}>Borrar</button></div>)}</div></section>}
    <p className="so-muted">Sonidos creados por VITAMATE. Funcionan sin conexión.</p>
    <button type="button" className="so-play" disabled={!active.length && !sounding} onClick={toggle}><IonIcon icon={sounding && !held ? pause : play} />{held ? 'Continuar' : sounding ? 'Apagar' : 'Escuchar'}</button>
    {toast}
  </>;
}

/** Pantalla casi negra para dejar el teléfono en el buró. */
export function SleepPage({ userId }: SoulProps) {
  return <Night label="Dormir" userId={userId}>{(vault) => <Sleep vault={vault} />}</Night>;
}
export function Sleep({ vault }: { vault: SoulVault }) {
  const player = usePlayer();
  const [say, toast] = useToast();
  const [limit, setLimit] = useState<number | null>(30);
  const sounding = player.state !== 'stopped';
  const mix = vault.mix as SoundMix;
  const active = SOUNDS.filter(({ id }) => (mix[id] ?? 0) > 0);
  const [choice, setChoice] = useState<SoundMix>(active.length ? mix : { lluvia: 60 });
  const options: Array<[string, SoundMix]> = [...(active.length ? [['Mi ambiente', mix] as [string, SoundMix]] : []), ['Lluvia', { lluvia: 60 }], ['Mar', { mar: 65 }], ['Noche de campo', { noche: 35, viento: 30 }], ['Ruido grave', { grave: 60 }]];
  const same = (a: SoundMix, b: SoundMix) => JSON.stringify(a) === JSON.stringify(b);
  const begin = () => void sound.play(choice).then(() => sound.timer(limit)).catch(() => say('No pudimos reproducir el sonido.'));
  return <>
    <div className="so-center so-moon"><i aria-hidden="true" /><h2>{sounding ? 'Descansa' : 'Hora de dormir'}</h2><p>{sounding ? player.endsAt ? t`El sonido se irá apagando y termina a las ${until(player.endsAt)}` : 'El sonido seguirá hasta que lo apagues.' : 'Elige un sonido. Puedes apagar la pantalla.'}</p></div>
    {!sounding && <><div className="so-times" role="radiogroup" aria-label="Sonido">{options.map(([label, value]) => <button type="button" key={label} role="radio" aria-checked={same(choice, value)} onClick={() => setChoice(value)}>{label}</button>)}</div><Timer value={limit} onPick={setLimit} /></>}
    <footer>{player.state === 'paused' && <button type="button" className="so-go" onClick={() => void sound.resume()}><IonIcon icon={play} />Continuar</button>}{sounding ? <button type="button" className="so-go is-dim" onClick={() => void sound.stop()}><IonIcon icon={stop} />Apagar</button> : <button type="button" className="so-go" onClick={begin}><IonIcon icon={play} />Escuchar</button>}</footer>
    {toast}
  </>;
}
