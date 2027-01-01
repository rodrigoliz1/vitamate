/** Practicar de verdad: conversar con Pico por escenas y leer historias. Todo viene en la app y funciona sin internet. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon, useIonViewWillLeave } from '@ionic/react';
import { mic, volumeHigh } from 'ionicons/icons';
import { t, uiLanguage } from '@vitamate/domain';
import { courseLangs, LINGO_SCENES, lingoHear, lingoReading, lingoScene, lingoStories, lingoStory, type LingoCourseId, type LingoLine } from '@vitamate/domain/lingo';
import { feedback } from '../vitalearn/feedback';
import { canListen, hush, listen, say, wordsOf } from './audio';
import { useVoices } from './useVoices';
import { Shell, type LingoProps } from './Home';
import { Pico } from './Pico';
import { lingoActions, useLingo } from './store';
import { useGlossary, Words } from './Words';
import './vitalingo.css';

/** Cuenta como práctica del día: XP, racha y una vida. */
const reward = (course: LingoCourseId, correct: number, mistakes: number, from: number) => { lingoActions.record({ course, kind: 'practice', done: true, correct, mistakes, strong: [], weak: [], seconds: Math.min(3_600, Math.round((Date.now() - from) / 1_000)) }); };
const seed = () => Math.floor(Math.random() * 1_000_000);

export function LingoTalk({ userId }: LingoProps) {
  const { profile } = useLingo(userId);
  const { course } = profile, { to } = courseLangs(course);
  const glossary = useGlossary(course);
  const [scene, setScene] = useState<{ id: string; seed: number } | null>(null);
  const turns = useMemo(() => scene ? lingoScene(course, scene.id, scene.seed) : [], [course, scene]);
  const [said, setSaid] = useState<number[]>([]);
  const [miss, setMiss] = useState<number[]>([]);
  const [shown, setShown] = useState(-1);
  const [live, setLive] = useState(false);
  const [note, setNote] = useState('');
  const tally = useRef({ mistakes: 0, from: 0 });
  const stop = useRef<(() => void) | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const quiet = () => { stop.current?.(); stop.current = null; setLive(false); };
  useIonViewWillLeave(quiet);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => setScene(null), [course]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [said.length, scene]);
  const turn = turns[said.length];
  const coming = turns.slice(said.length);
  useVoices(to, [...coming.slice(0, 2).flatMap((item) => [item.pico.text, ...item.options.map((option) => option.text)]), ...coming.slice(2).map((item) => item.pico.text)]);
  useEffect(() => { if (!turn) return undefined; const timer = window.setTimeout(() => say(turn.pico.text, to), said.length ? 900 : 250); return () => window.clearTimeout(timer); }, [turn]);

  const begin = (id: string) => { tally.current = { mistakes: 0, from: Date.now() }; setSaid([]); setMiss([]); setNote(''); setShown(-1); setScene({ id, seed: seed() }); };
  const choose = (option: number) => {
    if (!turn || miss.includes(option)) return;
    quiet();
    if (!turn.right[option]) { tally.current.mistakes += 1; setMiss([...miss, option]); setNote('Eso se dice en otro momento. Prueba otra.'); feedback('wrong', profile.sound); return; }
    say(turn.options[option].text, to); feedback('right', profile.sound, said.length + 1);
    setNote(''); setMiss([]); setShown(-1); setSaid([...said, option]);
    if (said.length + 1 === turns.length) { reward(course, turns.length, tally.current.mistakes, tally.current.from); window.setTimeout(() => feedback('done', profile.sound), 900); }
  };
  /** También se puede contestar hablando: gana la respuesta que más se parezca. */
  const speak = () => {
    if (live) { quiet(); return; }
    if (!turn) return;
    setNote(''); setLive(true);
    let timer = 0;
    const close = listen(to, turn.options.map((option) => option.text).join(' '), {
      onText: (text) => {
        const scores = turn.options.map((option) => lingoHear(text, option.words, to).score), best = scores.indexOf(Math.max(...scores));
        window.clearTimeout(timer);
        timer = window.setTimeout(() => { if (!stop.current) return; if (scores[best] >= .6) choose(best); else { quiet(); setNote('Casi. Dilo otra vez, un poco más claro.'); } }, scores[best] >= .95 ? 150 : 1_200);
      },
      onLevel: () => undefined,
      onEnd: (problem) => { window.clearTimeout(timer); stop.current = null; setLive(false); if (problem) setNote(problem === 'denied' ? 'Permite el micrófono y el reconocimiento de voz en Ajustes para poder escucharte.' : 'No pudimos escucharte ahora. Toca tu respuesta.'); },
    });
    stop.current = () => { window.clearTimeout(timer); close(); };
  };
  const Pair = ({ line, index }: { line: LingoLine; index: number }) => <div className="lg-bubble is-pico">
    <button type="button" aria-label="Escuchar" onClick={() => say(line.text, to)}><IonIcon icon={volumeHigh} /></button>
    <div><Words text={line.text} tokens={line.words} course={course} glossary={glossary} />{lingoReading(to, line.text) && <small className="lg-reading" translate="no">{lingoReading(to, line.text)}</small>}{shown === index && <small translate="no">{line.translation}</small>}</div>
    <button type="button" className="lg-translate" aria-expanded={shown === index} onClick={() => setShown(shown === index ? -1 : index)}>Traducir</button>
  </div>;

  return <Shell title="Conversar">
    {!scene ? <>
      <div className="lg-hello"><Pico size={90} mood="happy" /><p>Elige una escena. Yo hago el otro papel y tú contestas.</p></div>
      <div className="lg-scenes">{LINGO_SCENES.map(({ id, icon, level, title }) => <button type="button" key={id} onClick={() => begin(id)}><span aria-hidden="true">{icon}</span><strong translate="no">{title[uiLanguage() === 'en' ? 1 : 0]}</strong><small>{level}</small></button>)}</div>
    </> : <>
      <i className="lg-bar" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={turns.length} aria-valuenow={said.length}><b style={{ width: `${said.length / turns.length * 100}%` }} /></i>
      <div className="lg-talk" aria-live="polite">
        {turns.slice(0, said.length + 1).map((item, index) => <div key={index} className="lg-turn">
          {Pair({ line: item.pico, index })}
          {said[index] !== undefined && <div className="lg-mine"><div className="lg-bubble"><p translate="no" lang={to}>{item.options[said[index]].text}</p></div></div>}
        </div>)}
        <div ref={end} />
      </div>
      {turn ? <>
        {note && <p className="lg-note" role="status">{note}</p>}
        <div className="lg-options lg-replies">{turn.options.map((option, index) => <button type="button" key={option.text} translate="no" className={miss.includes(index) ? 'is-wrong' : ''} disabled={miss.includes(index)} onClick={() => choose(index)}><span lang={to}>{option.text}</span>{lingoReading(to, option.text) && <small className="lg-reading">{lingoReading(to, option.text)}</small>}{shown === said.length && <small>{option.translation}</small>}</button>)}</div>
        {canListen && profile.speak && <button type="button" className={`lg-quiet lg-dictate${live ? ' is-on' : ''}`} aria-pressed={live} onClick={speak}><IonIcon icon={mic} />{live ? 'Te escucho…' : 'Contestar hablando'}</button>}
      </> : <section className="lg-note lg-done"><strong>¡Qué buena plática!</strong><span>Práctica contada: +10 XP.</span><button type="button" className="lg-main" onClick={() => begin(scene.id)}>Repetir con otras respuestas</button></section>}
      <button type="button" className="lg-quiet" onClick={() => { quiet(); hush(); setScene(null); }}>Otra escena</button>
    </>}
  </Shell>;
}

export function LingoStories({ userId }: LingoProps) {
  const { profile } = useLingo(userId);
  const { course } = profile, { to } = courseLangs(course);
  const glossary = useGlossary(course);
  const [picked, setPicked] = useState<{ id: string; seed: number } | null>(null);
  const story = useMemo(() => picked && lingoStory(course, picked.id, picked.seed), [course, picked]);
  const [shown, setShown] = useState<number[]>([]);
  const [given, setGiven] = useState<number[]>([]);
  const started = useRef(0);
  useEffect(() => setPicked(null), [course]);
  const lines = story ? story.lines.map((line) => line.text) : [];
  useVoices(to, story ? [...lines, lines.join(' '), ...story.lines.flatMap((line) => wordsOf(line.text, line.words))] : []);
  const open = (id: string) => { hush(); setShown([]); setGiven([]); started.current = Date.now(); setPicked({ id, seed: seed() }); };
  const answer = (question: number, option: number) => {
    if (!story || given[question] !== undefined) return;
    const next = [...given]; next[question] = option; setGiven(next);
    feedback(option === story.questions[question].answer ? 'right' : 'wrong', profile.sound, 1);
    if (story.questions.every((_, index) => next[index] !== undefined)) {
      const right = story.questions.filter((item, index) => next[index] === item.answer).length;
      reward(course, right, story.questions.length - right, started.current);
    }
  };
  const done = story?.questions.every((_, index) => given[index] !== undefined);

  return <Shell title="Historias">
    {!story ? <>
      <div className="lg-hello"><Pico size={90} mood="happy" /><p>Historias cortas para leer y escuchar. Toca una palabra para saber qué significa.</p></div>
      <ul className="lg-shelf">{lingoStories(course).map(({ id, icon, level, title }) => <li key={id}><button type="button" onClick={() => open(id)}><span aria-hidden="true">{icon}</span><span translate="no"><strong lang={to}>{title.text}</strong><small>{title.translation}</small></span><b>{level}</b></button></li>)}</ul>
    </> : <>
      <h2 translate="no" lang={to}>{story.icon} {story.title.text}</h2>
      <button type="button" className="lg-quiet" onClick={() => say(story.lines.map((line) => line.text).join(' '), to)}>Escuchar todo</button>
      <ul className="lg-story">{story.lines.map((line, index) => <li key={index}>
        <button type="button" aria-label="Escuchar" onClick={() => say(line.text, to)}><IonIcon icon={volumeHigh} /></button>
        <div><Words text={line.text} tokens={line.words} course={course} glossary={glossary} />{lingoReading(to, line.text) && <small className="lg-reading" translate="no">{lingoReading(to, line.text)}</small>}{shown.includes(index) && <small translate="no">{line.translation}</small>}</div>
        <button type="button" className="lg-translate" aria-expanded={shown.includes(index)} onClick={() => setShown((now) => now.includes(index) ? now.filter((item) => item !== index) : [...now, index])}>Traducir</button>
      </li>)}</ul>
      {story.questions.map((item, question) => <section key={item.kind}><h3 translate="no">{item.kind === 'meaning' ? t`¿Qué significa «${item.line.text}»?` : t`¿Qué pasa después de «${item.line.text}»?`}</h3><div className="lg-options">{item.options.map((option, index) => <button type="button" key={option} translate="no" disabled={given[question] !== undefined} className={given[question] === undefined ? '' : index === item.answer ? 'is-right' : index === given[question] ? 'is-wrong' : ''} onClick={() => answer(question, index)}>{option}</button>)}</div></section>)}
      {done && <p className="lg-note" role="status">{t`Acertaste ${story.questions.filter((item, index) => given[index] === item.answer).length} de ${story.questions.length}.`}</p>}
      <button type="button" className={done ? 'lg-main' : 'lg-quiet'} onClick={() => { hush(); setPicked(null); }}>Otra historia</button>
    </>}
  </Shell>;
}
