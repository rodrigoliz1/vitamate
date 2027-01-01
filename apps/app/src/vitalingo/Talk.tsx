/** Practicar de verdad: conversar con Pico por escenas y leer historias a tu nivel. */
import { useEffect, useRef, useState } from 'react';
import { IonIcon, IonSpinner, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { send, volumeHigh } from 'ionicons/icons';
import { t, uiLanguage } from '@vitamate/domain';
import { courseLangs, LINGO_LEVELS, lingoNext, lingoUnits, type LingoCourseId, type LingoLevel, type LingoProgress } from '@vitamate/domain/lingo';
import { hush, say } from './audio';
import { Shell, type LingoProps } from './Home';
import { Pico } from './Pico';
import { lingoActions, lingoApi, useLingo } from './store';
import './vitalingo.css';

const SCENES = [
  ['cafe', '☕', 'En el café', 'At the café'], ['hotel', '🏨', 'Llegada al hotel', 'Hotel check-in'], ['city', '🗺️', 'Pedir indicaciones', 'Asking the way'],
  ['market', '🛍️', 'De compras', 'Shopping'], ['friends', '🫂', 'Hacer un amigo', 'Making a friend'], ['doctor', '🩺', 'En el médico', 'At the doctor'],
  ['interview', '💼', 'Entrevista de trabajo', 'Job interview'], ['debate', '🎤', 'Un debate', 'A debate'], ['free', '💬', 'Charla libre', 'Free talk'],
] as const;

/** El nivel en el que va la persona en este curso. */
export const levelOf = (course: LingoCourseId, progress: LingoProgress): LingoLevel => {
  const next = lingoNext(course, progress);
  return lingoUnits(course).find((unit) => unit.id === next?.unit)?.level ?? 'C2';
};
const Levels = ({ value, onPick }: { value: LingoLevel; onPick(level: LingoLevel): void }) => <div className="lg-chips" role="group" aria-label="Nivel">{LINGO_LEVELS.map(({ id }) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onPick(id)}>{id}</button>)}</div>;
const Privacy = () => <p className="lg-muted">Pico puede equivocarse. VITAMATE no guarda lo que escribes aquí.</p>;

/** Cuenta como práctica del día: XP, racha y una vida. */
const reward = (course: LingoCourseId, correct: number, mistakes: number, seconds: number) => { lingoActions.record({ course, kind: 'practice', done: true, correct, mistakes, strong: [], weak: [], seconds: Math.min(3_600, seconds) }); };

interface Line { role: 'user' | 'pico'; text: string; reading?: string; translation?: string; correction?: string }

export function LingoTalk({ userId }: LingoProps) {
  const state = useLingo(userId);
  const { course } = state.profile;
  const { to } = courseLangs(course);
  const [picked, setPicked] = useState<LingoLevel | null>(null);
  const level = picked ?? levelOf(course, state.progress);
  const [scene, setScene] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(-1);
  const started = useRef(Date.now());
  const paid = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  // Una respuesta que llega tarde no habla en otra pantalla ni se mete en otra escena.
  const turn = useRef(0);
  const away = useRef(false);
  useIonViewWillEnter(() => { away.current = false; });
  useIonViewWillLeave(() => { away.current = true; hush(); });
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [lines, busy]);

  const ask = async (current: string, history: Line[]) => {
    turn.current += 1;
    const mine = turn.current;
    setBusy(true); setProblem('');
    try {
      const { reply, reading, translation, correction, suggestions } = (await lingoApi.ai<{ reply: string; reading?: string; translation: string; correction: string; suggestions: string[] }>({ task: 'chat', course, level, scene: current, messages: history.slice(-20).map((line) => ({ role: line.role, text: line.text.slice(0, 400) })) })).result;
      if (mine !== turn.current) return;
      // La corrección es de lo último que escribió la persona.
      const next: Line[] = [...history.map((line, index) => index === history.length - 1 && line.role === 'user' ? { ...line, correction } : line), { role: 'pico', text: reply, reading, translation }];
      setLines(next); setIdeas(suggestions); if (!away.current) say(reply, to);
      if (!paid.current && next.filter((line) => line.role === 'user').length >= 4) { paid.current = true; reward(course, 4, 0, Math.round((Date.now() - started.current) / 1_000)); }
    } catch (error) { if (mine !== turn.current) return; setProblem(error instanceof Error ? error.message : 'Pico no puede responder ahora. Inténtalo en un momento.'); }
    setBusy(false);
  };
  const begin = (next: string) => { setScene(next); setLines([]); setIdeas([]); paid.current = false; started.current = Date.now(); void ask(next, []); };
  const answer = (value: string) => {
    const said = value.trim();
    if (!said || busy || !scene) return;
    const history: Line[] = [...lines, { role: 'user', text: said }];
    setLines(history); setText(''); setIdeas([]); void ask(scene, history);
  };
  const mine = lines.filter((line) => line.role === 'user').length;

  return <Shell title="Conversar">
    {!scene ? <>
      <div className="lg-hello"><Pico size={90} mood="happy" /><p>Elige una escena. Yo hago el otro papel y te corrijo con cariño.</p></div>
      <Levels value={level} onPick={setPicked} />
      <div className="lg-scenes">{SCENES.map(([id, icon, es, en]) => <button type="button" key={id} onClick={() => begin(id)}><span aria-hidden="true">{icon}</span><strong translate="no">{uiLanguage() === 'en' ? en : es}</strong></button>)}</div>
      <Privacy />
    </> : <>
      <p className="lg-muted">{paid.current ? '¡Práctica contada! +10 XP' : t`Responde ${Math.max(0, 4 - mine)} veces más para ganar XP.`}</p>
      <div className="lg-talk" aria-live="polite">
        {lines.map((line, index) => line.role === 'pico' ? <div key={index} className="lg-bubble is-pico">
          <button type="button" aria-label="Escuchar" onClick={() => say(line.text, to)}><IonIcon icon={volumeHigh} /></button>
          <p translate="no"><span lang={to}>{line.text}</span>{line.reading && <small className="lg-reading">{line.reading}</small>}{open === index && <small>{line.translation}</small>}</p>
          <button type="button" className="lg-translate" aria-expanded={open === index} onClick={() => setOpen(open === index ? -1 : index)}>Traducir</button>
        </div> : <div key={index} className="lg-mine"><div className="lg-bubble"><p translate="no" lang={to}>{line.text}</p></div>{line.correction && <p className="lg-fix" translate="no">✏️ {line.correction}</p>}</div>)}
        {busy && <div className="lg-bubble is-pico"><IonSpinner name="dots" /></div>}
        <div ref={end} />
      </div>
      {problem && <p role="alert" className="lg-note">{problem} <button type="button" className="lg-link" onClick={() => void ask(scene, lines)}>Reintentar</button></p>}
      {ideas.length > 0 && <div className="lg-ideas" translate="no" lang={to}>{ideas.map((idea) => <button type="button" key={idea} onClick={() => answer(idea)}>{idea}</button>)}</div>}
      <form className="lg-send" onSubmit={(event) => { event.preventDefault(); answer(text); }}>
        <input value={text} maxLength={300} lang={to} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="Tu respuesta" placeholder="Escribe tu respuesta" enterKeyHint="send" onChange={(event) => setText(event.target.value)} />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Enviar"><IonIcon icon={send} /></button>
      </form>
      <button type="button" className="lg-quiet" onClick={() => { turn.current += 1; hush(); setBusy(false); setProblem(''); setScene(null); }}>Otra escena</button>
    </>}
  </Shell>;
}

interface Story { title: string; lines: Array<{ text: string; reading?: string; translation: string }>; questions: Array<{ question: string; options: string[]; answer: number }> }

export function LingoStories({ userId }: LingoProps) {
  const state = useLingo(userId);
  const { course } = state.profile;
  const { to } = courseLangs(course);
  const key = `vitamate.lingo.story.${userId ?? 'local'}.${course}`;
  const [picked, setPicked] = useState<LingoLevel | null>(null);
  const level = picked ?? levelOf(course, state.progress);
  // La última historia queda guardada para releerla sin conexión.
  const stored = (): Story | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as Story | null; } catch { return null; } };
  const [story, setStory] = useState<Story | null>(stored);
  const [shown, setShown] = useState<number[]>([]);
  const [given, setGiven] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const started = useRef(Date.now());
  useEffect(() => { setStory(stored()); setShown([]); setGiven([]); }, [course]);
  useIonViewWillLeave(() => hush());
  const make = async () => {
    setBusy(true); setProblem(''); hush();
    try {
      const next = (await lingoApi.ai<Story>({ task: 'story', course, level })).result;
      localStorage.setItem(key, JSON.stringify(next));
      setStory(next); setShown([]); setGiven([]); started.current = Date.now();
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Pico no puede responder ahora. Inténtalo en un momento.'); }
    setBusy(false);
  };
  const answer = (question: number, option: number) => {
    if (!story || given[question] !== undefined) return;
    const next = [...given]; next[question] = option; setGiven(next);
    if (story.questions.every((_, index) => next[index] !== undefined)) {
      const right = story.questions.filter((item, index) => next[index] === item.answer).length;
      reward(course, right, story.questions.length - right, Math.round((Date.now() - started.current) / 1_000));
    }
  };
  const done = Boolean(story) && story!.questions.every((_, index) => given[index] !== undefined);

  return <Shell title="Historias">
    <Levels value={level} onPick={setPicked} />
    <button type="button" className="lg-main" disabled={busy} onClick={() => void make()}>{busy ? 'Pico está escribiendo…' : story ? 'Otra historia' : 'Escribe una historia para mí'}</button>
    {problem && <p role="alert" className="lg-note">{problem}</p>}
    {story && !busy && <>
      <h2 translate="no" lang={to}>{story.title}</h2>
      <button type="button" className="lg-quiet" onClick={() => say(story.lines.map((line) => line.text).join(' '), to)}>Escuchar todo</button>
      <ul className="lg-story">{story.lines.map((line, index) => <li key={index}>
        <button type="button" aria-label="Escuchar" onClick={() => say(line.text, to)}><IonIcon icon={volumeHigh} /></button>
        <button type="button" aria-expanded={shown.includes(index)} onClick={() => setShown((now) => now.includes(index) ? now.filter((item) => item !== index) : [...now, index])}><span translate="no" lang={to}>{line.text}</span>{line.reading && <small className="lg-reading" translate="no">{line.reading}</small>}{shown.includes(index) && <small translate="no">{line.translation}</small>}</button>
      </li>)}</ul>
      <p className="lg-muted">Toca una línea para ver su traducción.</p>
      {story.questions.map((item, question) => <section key={item.question}><h3 translate="no">{item.question}</h3><div className="lg-options">{item.options.map((option, index) => <button type="button" key={option} translate="no" disabled={given[question] !== undefined} className={given[question] === undefined ? '' : index === item.answer ? 'is-right' : index === given[question] ? 'is-wrong' : ''} onClick={() => answer(question, index)}>{option}</button>)}</div></section>)}
      {done && <p className="lg-note" role="status">{t`Acertaste ${story.questions.filter((item, index) => given[index] === item.answer).length} de ${story.questions.length}.`}</p>}
    </>}
    <Privacy />
  </Shell>;
}
