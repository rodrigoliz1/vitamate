import { useEffect, useMemo, useRef, useState } from 'react';
import { IonContent, IonIcon, IonPage, useIonViewWillEnter } from '@ionic/react';
import { closeOutline, mic, stop, volumeHigh } from 'ionicons/icons';
import { useHistory, useParams } from 'react-router-dom';
import { t } from '@vitamate/domain';
import { courseLangs, gradeLingo, jumpExercises, LINGO_NODES, LINGO_RULES, lessonExercises, lingoDue, lingoProgress, lingoUnits, reviewExercises, type LingoCourseId, type LingoExercise, type LingoVerdict } from '@vitamate/domain/lingo';
import { useBack } from '../services/useBack';
import { feedback } from '../vitalearn/feedback';
import { canRecord, canSay, hush, record, say } from './audio';
import type { LingoProps } from './Home';
import { Pico } from './Pico';
import { lingoActions, lingoApi, useLingo } from './store';
import './vitalingo.css';

type Answer = number | string | number[];
export type PlayKind = 'leccion' | 'saltar' | 'practica';

const Speaker = ({ text, lang }: { text: string; lang: ReturnType<typeof courseLangs>['to'] }) => canSay ? <span className="lg-speakers">
  <button type="button" aria-label="Escuchar" onClick={() => say(text, lang)}><IonIcon icon={volumeHigh} /></button>
  <button type="button" aria-label="Escuchar despacio" onClick={() => say(text, lang, true)}><span aria-hidden="true">🐢</span></button>
</span> : null;

function Speak({ course, value, checked, onChange, onSkip }: { course: LingoCourseId; value: Answer | undefined; checked: boolean; onChange(value: Answer): void; onSkip(): void }) {
  const [state, setState] = useState<'idle' | 'recording' | 'listening'>('idle');
  const [problem, setProblem] = useState('');
  const session = useRef<{ stop(): void } | null>(null);
  useEffect(() => () => session.current?.stop(), []);
  const start = async () => {
    setProblem('');
    try {
      const current = await record();
      session.current = current; setState('recording');
      const audio = await current.audio;
      setState('listening');
      onChange((await lingoApi.speak(audio, course)).text || '…');
    } catch { setProblem('No pudimos escucharte. Revisa el micrófono o salta este ejercicio.'); }
    session.current = null; setState('idle');
  };
  return <div className="lg-mic">
    <button type="button" className={state === 'recording' ? 'is-on' : ''} disabled={checked || state === 'listening'} onClick={() => state === 'recording' ? session.current?.stop() : void start()}><IonIcon icon={state === 'recording' ? stop : mic} />{state === 'recording' ? 'Toca para terminar' : state === 'listening' ? 'Escuchando…' : 'Toca y dilo'}</button>
    {typeof value === 'string' && value && <p>{t`Se oyó: ${value}`}</p>}
    {problem && <p role="alert">{problem}</p>}
    {!checked && <button type="button" className="lg-link" onClick={onSkip}>Ahora no puedo hablar</button>}
  </div>;
}

function Exercise({ exercise, course, value, checked, onChange, onSkip }: { exercise: LingoExercise; course: LingoCourseId; value: Answer | undefined; checked: boolean; onChange(value: Answer): void; onSkip(): void }) {
  const { from, to } = courseLangs(course);
  const [left, setLeft] = useState(-1);
  const [miss, setMiss] = useState(-1);
  const order = useMemo(() => exercise.type === 'match' ? exercise.right.map((_, index) => index).sort((a, b) => exercise.right[a].localeCompare(exercise.right[b])) : [], [exercise]);
  const list = Array.isArray(value) ? value : [];
  const mark = (index: number, right: number) => checked ? index === right ? 'is-right' : index === value ? 'is-wrong' : '' : '';
  switch (exercise.type) {
    case 'picture': return <><h2>{t`¿Cómo se dice «${exercise.prompt}»?`}</h2><div className="lg-pictures">{exercise.options.map((option, index) => <button type="button" key={option} className={mark(index, exercise.answer)} aria-pressed={value === index} disabled={checked} onClick={() => { onChange(index); say(option, to); }}><span aria-hidden="true">{exercise.icons?.[index]}</span><strong translate="no" lang={to}>{option}</strong></button>)}</div></>;
    case 'meaning': return <><h2>¿Qué significa?</h2><p className="lg-prompt"><Speaker text={exercise.prompt} lang={to} /><strong translate="no" lang={to}>{exercise.prompt}</strong></p><div className="lg-options">{exercise.options.map((option, index) => <button type="button" key={option} translate="no" lang={from} className={mark(index, exercise.answer)} aria-pressed={value === index} disabled={checked} onClick={() => onChange(index)}>{option}</button>)}</div></>;
    case 'blank': return <><h2>Completa la frase</h2><p className="lg-muted" translate="no">{exercise.hint}</p><p className="lg-prompt" translate="no" lang={to}><strong>{typeof value === 'number' ? exercise.prompt.replace('_____', exercise.options[value]) : exercise.prompt}</strong></p><div className="lg-options">{exercise.options.map((option, index) => <button type="button" key={option} translate="no" lang={to} className={mark(index, exercise.answer)} aria-pressed={value === index} disabled={checked} onClick={() => onChange(index)}>{option}</button>)}</div></>;
    case 'match': {
      const pair = (right: number) => {
        if (left < 0) return;
        // Una pareja correcta se queda; una equivocada sólo parpadea y se vuelve a intentar.
        if (exercise.right[right] !== exercise.right[left]) { setMiss(right); window.setTimeout(() => setMiss(-1), 500); setLeft(-1); return; }
        const next = exercise.left.map((_, index) => index === left ? right : list[index] ?? -1);
        say(exercise.right[right], to); setLeft(-1); onChange(next);
      };
      return <><h2>Une las parejas</h2><div className="lg-match"><div>{exercise.left.map((text, index) => <button type="button" key={text} translate="no" lang={from} aria-pressed={left === index} disabled={(list[index] ?? -1) >= 0} onClick={() => setLeft(index)}>{text}</button>)}</div>
        <div>{order.map((index) => <button type="button" key={index} translate="no" lang={to} className={miss === index ? 'is-wrong' : ''} disabled={list.includes(index)} onClick={() => pair(index)}>{exercise.right[index]}</button>)}</div></div></>;
    }
    case 'bank': case 'listen': {
      const written = exercise.toTarget ? to : from;
      return <><h2>{exercise.type === 'listen' ? 'Escucha y arma la frase' : 'Traduce esta frase'}</h2>
        <p className="lg-prompt">{exercise.say && <Speaker text={exercise.say} lang={to} />}{exercise.type === 'bank' && <strong translate="no" lang={exercise.toTarget ? from : to}>{exercise.prompt}</strong>}</p>
        <div className="lg-line" translate="no" lang={written} aria-label="Tu frase">{list.map((chip, position) => <button type="button" key={chip} disabled={checked} onClick={() => onChange(list.filter((_, at) => at !== position))}>{exercise.chips[chip]}</button>)}</div>
        <div className="lg-chips" translate="no" lang={written}>{exercise.chips.map((word, index) => <button type="button" key={`${word}-${index}`} disabled={checked || list.includes(index)} onClick={() => { onChange([...list, index]); if (exercise.toTarget) say(word, to); }}>{word}</button>)}</div></>;
    }
    case 'write': case 'dictation': {
      const written = exercise.toTarget ? to : from;
      return <><h2>{exercise.type === 'dictation' ? 'Escribe lo que oyes' : 'Escribe la traducción'}</h2>
        <p className="lg-prompt">{exercise.say && <Speaker text={exercise.say} lang={to} />}{exercise.type === 'write' && <strong translate="no" lang={exercise.toTarget ? from : to}>{exercise.prompt}</strong>}</p>
        <textarea className="lg-text" rows={3} maxLength={200} lang={written} autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={checked} aria-label="Tu respuesta" placeholder={t`Escribe en ${nameIn(written)}`} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)} /></>;
    }
    case 'speak': return <><h2>Di esta frase</h2><p className="lg-prompt"><Speaker text={exercise.say} lang={to} /><strong translate="no" lang={to}>{exercise.prompt}</strong></p><Speak course={course} value={value} checked={checked} onChange={onChange} onSkip={onSkip} /></>;
  }
}
const nameIn = (lang: string) => ({ es: t`español`, en: t`inglés`, fr: t`francés`, it: t`italiano`, pt: t`portugués`, de: t`alemán` })[lang] ?? lang;

const answerOf = (exercise: LingoExercise): string => {
  switch (exercise.type) {
    case 'picture': case 'meaning': case 'blank': return exercise.options[exercise.answer];
    case 'match': return '';
    case 'speak': return exercise.say;
    default: return exercise.accept[0];
  }
};
const ready = (exercise: LingoExercise, value: Answer | undefined) => {
  if (value === undefined) return false;
  if (exercise.type === 'match') return Array.isArray(value) && value.filter((item) => item >= 0).length === exercise.left.length;
  return Array.isArray(value) ? value.length > 0 : value !== '';
};

export function LingoPlay({ userId, kind }: LingoProps & { kind: PlayKind }) {
  const state = useLingo(userId);
  const history = useHistory();
  const goBack = useBack();
  const { unit = '', node = '0' } = useParams<{ unit?: string; node?: string }>();
  const course = state.profile.course;
  const [attempt, setAttempt] = useState(() => Math.floor(Math.random() * 1_000_000));
  const build = (): LingoExercise[] => {
    if (kind === 'leccion') return lessonExercises(course, unit, Number(node), attempt, { speak: state.profile.speak && canRecord, audio: canSay });
    if (kind === 'saltar') return jumpExercises(course, unit, attempt);
    return reviewExercises(course, lingoDue(course, state.progress, state.today), attempt, { audio: canSay });
  };
  // Lo fallado vuelve al final de la lección hasta acertarlo.
  const [queue, setQueue] = useState<Array<{ key: number; exercise: LingoExercise }> | null>(null);
  const [step, setStep] = useState(0);
  const [value, setValue] = useState<Answer>();
  const [verdict, setVerdict] = useState<LingoVerdict | null>(null);
  const [result, setResult] = useState<{ done: boolean; dead: boolean; xp: number; gems: number } | null>(null);
  const tally = useRef({ correct: 0, mistakes: 0, strong: new Set<string>(), weak: new Set<string>(), from: Date.now() });
  useEffect(() => {
    setQueue(build().map((exercise, key) => ({ key, exercise }))); setStep(0); setValue(undefined); setVerdict(null); setResult(null);
    tally.current = { correct: 0, mistakes: 0, strong: new Set(), weak: new Set(), from: Date.now() };
    return hush;
  }, [course, unit, node, kind, attempt]);
  const current = queue?.[step];
  // Ionic guarda la pantalla: al volver a entrar se empieza una lección nueva.
  const finished = useRef(false);
  finished.current = Boolean(result);
  useIonViewWillEnter(() => { if (finished.current) setAttempt((now) => now + 1); });
  const exercise = current?.exercise;
  useEffect(() => { if (exercise && (exercise.type === 'listen' || exercise.type === 'dictation' || exercise.type === 'meaning') && exercise.say) say(exercise.say, courseLangs(course).to); }, [current?.key]);
  const hearts = Math.max(0, state.progress.hearts - (kind === 'practica' ? 0 : tally.current.mistakes));
  const total = queue?.length ?? 0;

  const finish = (done: boolean) => {
    const { correct, mistakes, strong, weak, from } = tally.current;
    const before = state.progress;
    const event = lingoActions.record({ course, kind: kind === 'leccion' ? 'lesson' : kind === 'saltar' ? 'jump' : 'practice', ...(kind === 'practica' ? {} : { unit, ...(kind === 'leccion' ? { node: Number(node) } : {}) }), done, correct: Math.min(30, correct), mistakes: Math.min(40, mistakes), strong: [...strong].filter((id) => !weak.has(id)).slice(0, 30), weak: [...weak].slice(0, 30), seconds: Math.min(3_600, Math.round((Date.now() - from) / 1_000)) });
    const passed = done && (kind !== 'saltar' || mistakes <= LINGO_RULES.jumpMistakes);
    // Se muestra lo que de verdad sumó este suceso.
    const after = lingoProgress([...state.events, event], state.today);
    setResult({ done: passed, dead: kind !== 'practica' && after.hearts <= 0, xp: after.xp - before.xp, gems: after.gems - before.gems });
    if (passed) feedback('done', state.profile.sound);
  };
  const check = () => {
    if (!exercise || value === undefined) return;
    const answer = (exercise.type === 'bank' || exercise.type === 'listen') && Array.isArray(value) ? value.map((chip) => exercise.chips[chip]).join(' ') : value;
    const next = gradeLingo(exercise, answer);
    setVerdict(next);
    const ids = exercise.type === 'match' ? exercise.items : [exercise.item];
    // El reconocimiento de voz puede fallar: hablar nunca cuesta una vida.
    if (next === 'wrong' && exercise.type === 'speak') { feedback('wrong', state.profile.sound); return; }
    if (next === 'wrong') { tally.current.mistakes += 1; ids.forEach((id) => tally.current.weak.add(id)); }
    else { tally.current.correct += 1; ids.forEach((id) => tally.current.strong.add(id)); }
    feedback(next === 'wrong' ? 'wrong' : 'right', state.profile.sound);
  };
  const advance = (skip = false) => {
    hush();
    const wrong = verdict === 'wrong';
    const limit = kind === 'saltar' ? tally.current.mistakes > LINGO_RULES.jumpMistakes : false;
    const dead = kind !== 'practica' && state.progress.hearts - tally.current.mistakes <= 0;
    if (!skip && (limit || dead)) { finish(false); return; }
    const retry = wrong && !skip && kind !== 'saltar' && current && current.key < 100 && current.exercise.type !== 'speak';
    const grown = retry ? [...queue!, { key: current!.key + 100, exercise: current!.exercise }] : queue!;
    if (retry) setQueue(grown);
    if (step + 1 >= grown.length) { finish(true); return; }
    setStep(step + 1); setValue(undefined); setVerdict(null);
  };
  const leave = () => {
    // Salir después de fallar sigue contando los errores.
    if (!result && tally.current.mistakes > 0 && kind !== 'practica') finish(false);
    goBack('/vitalingo');
  };

  const blocked = kind !== 'practica' && state.progress.hearts <= 0 && step === 0 && !verdict && !result;
  const empty = queue?.length === 0 || blocked || (kind === 'leccion' && !lingoUnits(course).some((item) => item.id === unit && Number(node) < LINGO_NODES.length));
  return <IonPage className="app-page">
    <IonContent fullscreen><main className="page-shell lg lg-play">
      <header className="lg-top"><button type="button" className="lg-icon" aria-label="Salir" onClick={leave}><IonIcon icon={closeOutline} /></button>
        <i className="lg-bar" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={100} aria-valuenow={total ? Math.round(step / total * 100) : 0}><b style={{ width: `${result ? 100 : total ? (step + (verdict ? 1 : 0)) / total * 100 : 0}%` }} /></i>
        {kind !== 'practica' && <span className="lg-hearts" aria-label={t`Vidas: ${hearts}`}>❤️ {hearts}</span>}</header>
      {result ? <section className="lg-result">
        <Pico size={150} mood={result.done ? 'cheer' : 'sad'} />
        <h1>{result.done ? kind === 'saltar' ? '¡Unidad superada!' : kind === 'practica' ? '¡Buen repaso!' : '¡Lección completa!' : result.dead ? 'Te quedaste sin vidas' : 'Todavía no'}</h1>
        {result.done ? <div className="lg-stats"><span><b>+{result.xp}</b><small>XP</small></span><span><b>{Math.round(tally.current.correct / Math.max(1, tally.current.correct + tally.current.mistakes) * 100)} %</b><small>precisión</small></span><span><b>+{result.gems}</b><small>gemas</small></span></div>
          : <p>{kind === 'saltar' ? 'La prueba admite dos errores. Puedes hacer los niveles uno por uno o intentarlo otro día.' : 'Una práctica te devuelve una vida.'}</p>}
        {result.done && kind === 'practica' && <p className="lg-muted">Recuperaste una vida.</p>}
        <button type="button" className="lg-main" onClick={() => goBack('/vitalingo')}>Continuar</button>
        {!result.done && <button type="button" className="lg-quiet" onClick={() => history.replace('/vitalingo/practica')}>Practicar</button>}
      </section> : empty ? <section className="lg-result">
        <Pico size={130} mood={blocked ? 'sad' : 'idle'} />
        <h1>{blocked ? 'Te quedaste sin vidas' : kind === 'practica' ? 'Nada que repasar todavía' : 'No encontramos esta lección'}</h1>
        <p>{blocked ? 'Practica para recuperar una o espera un rato.' : 'Termina una lección y aquí aparecerán sus palabras.'}</p>
        {blocked && <button type="button" className="lg-main" onClick={() => history.replace('/vitalingo/practica')}>Practicar</button>}
        <button type="button" className="lg-quiet" onClick={() => goBack('/vitalingo')}>Volver</button>
      </section> : exercise && current && <section className="lg-exercise" key={current.key}>
        {current.key >= 100 && <small className="lg-muted">Otra vez la que se te fue</small>}
        <Exercise exercise={exercise} course={course} value={value} checked={verdict !== null} onChange={setValue} onSkip={() => advance(true)} />
      </section>}
    </main></IonContent>
    {!result && !empty && exercise && <div className={`lg-foot${verdict ? verdict === 'wrong' ? ' is-wrong' : ' is-right' : ''}`} aria-live="polite">
      {verdict && <div className="lg-verdict"><Pico size={52} mood={verdict === 'wrong' ? 'sad' : 'happy'} /><p><strong>{verdict === 'wrong' ? 'Casi' : verdict === 'accent' ? 'Bien, ojo con los acentos' : verdict === 'typo' ? 'Bien, se coló un dedazo' : '¡Muy bien!'}</strong>
        {verdict !== 'right' && answerOf(exercise) && <span translate="no">{answerOf(exercise)}</span>}</p></div>}
      {verdict ? <button type="button" className="lg-main" onClick={() => advance()}>Continuar</button> : <button type="button" className="lg-main" disabled={!ready(exercise, value)} onClick={check}>Comprobar</button>}
    </div>}
  </IonPage>;
}

