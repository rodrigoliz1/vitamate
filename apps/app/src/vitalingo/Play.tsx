import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { IonContent, IonIcon, IonPage, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { closeOutline, mic, stop, volumeHigh } from 'ionicons/icons';
import { useHistory, useParams } from 'react-router-dom';
import { t, uiLanguage, weekdayLetter } from '@vitamate/domain';
import { courseLangs, gradeLingo, jumpExercises, legendExercises, LINGO_LEVELS, LINGO_NODES, LINGO_QUESTS, LINGO_RULES, lessonExercises, lingoDayShift, lingoDue, lingoMistakes, lingoNewAwards, lingoProgress, lingoReading, lingoUnits, lingoWeek, PLACEMENT_LEVELS, PLACEMENT_PASS, PLACEMENT_SIZE, placementExercises, reviewExercises, type LingoCourseId, type LingoExercise, type LingoLang, type LingoVerdict } from '@vitamate/domain/lingo';
import { Celebration, type CelebrationItem } from '../components/Celebration';
import { Flame } from '../components/Medal';
import { useBack } from '../services/useBack';
import { CountUp } from '../social/ui';
import { feedback } from '../vitalearn/feedback';
import { awardItem } from './Awards';
import { canRecord, canSay, hush, record, say } from './audio';
import { langName, markPlaced, nameOf, type LingoProps } from './Home';
import { Pico } from './Pico';
import { lingoActions, lingoApi, useLingo } from './store';
import './vitalingo.css';

type Answer = number | string | number[];
export type PlayKind = 'leccion' | 'saltar' | 'practica' | 'errores' | 'legendario' | 'ubicacion';

const Speaker = ({ text, lang }: { text: string; lang: ReturnType<typeof courseLangs>['to'] }) => canSay ? <span className="lg-speakers">
  <button type="button" aria-label="Escuchar" onClick={() => say(text, lang)}><IonIcon icon={volumeHigh} /></button>
  <button type="button" aria-label="Escuchar despacio" onClick={() => say(text, lang, true)}><span aria-hidden="true">🐢</span></button>
</span> : null;

/** La lectura en letras latinas, debajo de lo escrito en otro alfabeto. */
const Reading = ({ lang, text }: { lang: LingoLang; text: string }) => { const sound = lingoReading(lang, text); return sound ? <small className="lg-reading" translate="no">{sound}</small> : null; };

function Speak({ course, value, checked, onChange, onSkip }: { course: LingoCourseId; value: Answer | undefined; checked: boolean; onChange(value: Answer): void; onSkip(): void }) {
  const [state, setState] = useState<'idle' | 'opening' | 'recording' | 'listening'>('idle');
  const [problem, setProblem] = useState('');
  const session = useRef<{ stop(): void } | null>(null);
  // Lo que se oiga después de saltar o de comprobar ya no cuenta.
  const open = useRef(true);
  const busy = useRef(false);
  open.current = !checked;
  useEffect(() => () => { open.current = false; session.current?.stop(); }, []);
  useEffect(() => { if (checked) session.current?.stop(); }, [checked]);
  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    setProblem(''); setState('opening');
    try {
      const current = await record();
      session.current = current;
      if (!open.current) current.stop(); else setState('recording');
      const audio = await current.audio;
      session.current = null;
      if (open.current) {
        setState('listening');
        const { text } = await lingoApi.speak(audio, course);
        if (open.current) onChange(text || '…');
      }
    } catch { if (open.current) setProblem('No pudimos escucharte. Revisa el micrófono o salta este ejercicio.'); }
    session.current = null; busy.current = false; setState('idle');
  };
  return <div className="lg-mic">
    <button type="button" className={state === 'recording' ? 'is-on' : ''} disabled={checked || state === 'listening' || state === 'opening'} onClick={() => state === 'recording' ? session.current?.stop() : void start()}><IonIcon icon={state === 'recording' ? stop : mic} />{state === 'recording' ? 'Toca para terminar' : state === 'listening' ? 'Escuchando…' : 'Toca y dilo'}</button>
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
    case 'picture': return <><h2>{t`¿Cómo se dice «${exercise.prompt}»?`}</h2><div className="lg-pictures">{exercise.options.map((option, index) => <button type="button" key={option} className={mark(index, exercise.answer)} aria-pressed={value === index} disabled={checked} onClick={() => { onChange(index); say(option, to); }}><span aria-hidden="true">{exercise.icons?.[index]}</span><strong translate="no" lang={to}>{option}</strong><Reading lang={to} text={option} /></button>)}</div></>;
    case 'meaning': return <><h2>¿Qué significa?</h2><p className="lg-prompt"><Speaker text={exercise.prompt} lang={to} /><strong translate="no" lang={to}>{exercise.prompt}</strong><Reading lang={to} text={exercise.prompt} /></p><div className="lg-options">{exercise.options.map((option, index) => <button type="button" key={option} translate="no" lang={from} className={mark(index, exercise.answer)} aria-pressed={value === index} disabled={checked} onClick={() => onChange(index)}>{option}<Reading lang={from} text={option} /></button>)}</div></>;
    case 'blank': return <><h2>Completa la frase</h2><p className="lg-muted" translate="no">{exercise.hint}</p><p className="lg-prompt" translate="no" lang={to}><strong>{typeof value === 'number' ? exercise.prompt.replace('_____', exercise.options[value]) : exercise.prompt}</strong></p><div className="lg-options">{exercise.options.map((option, index) => <button type="button" key={option} translate="no" lang={to} className={mark(index, exercise.answer)} aria-pressed={value === index} disabled={checked} onClick={() => onChange(index)}>{option}<Reading lang={to} text={option} /></button>)}</div></>;
    case 'match': {
      const pair = (right: number) => {
        if (left < 0) return;
        // Una pareja correcta se queda; una equivocada sólo parpadea y se vuelve a intentar.
        if (exercise.right[right] !== exercise.right[left]) { setMiss(right); window.setTimeout(() => setMiss(-1), 500); setLeft(-1); return; }
        const next = exercise.left.map((_, index) => index === left ? right : list[index] ?? -1);
        say(exercise.right[right], to); setLeft(-1); onChange(next);
      };
      return <><h2>Une las parejas</h2><div className="lg-match"><div>{exercise.left.map((text, index) => <button type="button" key={text} translate="no" lang={from} aria-pressed={left === index} disabled={(list[index] ?? -1) >= 0} onClick={() => setLeft(index)}>{text}<Reading lang={from} text={text} /></button>)}</div>
        <div>{order.map((index) => <button type="button" key={index} translate="no" lang={to} className={miss === index ? 'is-wrong' : ''} disabled={list.includes(index)} onClick={() => pair(index)}>{exercise.right[index]}<Reading lang={to} text={exercise.right[index]} /></button>)}</div></div></>;
    }
    case 'bank': case 'listen': {
      const written = exercise.toTarget ? to : from;
      return <><h2>{exercise.type === 'listen' ? 'Escucha y arma la frase' : 'Traduce esta frase'}</h2>
        <p className="lg-prompt">{exercise.say && <Speaker text={exercise.say} lang={to} />}{exercise.type === 'bank' && <><strong translate="no" lang={exercise.toTarget ? from : to}>{exercise.prompt}</strong><Reading lang={exercise.toTarget ? from : to} text={exercise.prompt} /></>}</p>
        <div className="lg-line" translate="no" lang={written} aria-label="Tu frase">{list.map((chip, position) => <button type="button" key={chip} disabled={checked} onClick={() => onChange(list.filter((_, at) => at !== position))}>{exercise.chips[chip]}<Reading lang={written} text={exercise.chips[chip]} /></button>)}</div>
        <div className="lg-chips" translate="no" lang={written}>{exercise.chips.map((word, index) => <button type="button" key={`${word}-${index}`} disabled={checked || list.includes(index)} onClick={() => { onChange([...list, index]); if (exercise.toTarget) say(word, to); }}>{word}<Reading lang={written} text={word} /></button>)}</div></>;
    }
    case 'write': case 'dictation': {
      const written = exercise.toTarget ? to : from;
      return <><h2>{exercise.type === 'dictation' ? 'Escribe lo que oyes' : 'Escribe la traducción'}</h2>
        <p className="lg-prompt">{exercise.say && <Speaker text={exercise.say} lang={to} />}{exercise.type === 'write' && <><strong translate="no" lang={exercise.toTarget ? from : to}>{exercise.prompt}</strong><Reading lang={exercise.toTarget ? from : to} text={exercise.prompt} /></>}</p>
        <textarea className="lg-text" rows={3} maxLength={200} lang={written} autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={checked} aria-label="Tu respuesta" placeholder={lingoReading(written, exercise.accept[0]) ? t`Escribe en ${langName(written)} o en letras latinas` : t`Escribe en ${langName(written)}`} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)} enterKeyHint="done" onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></>;
    }
    case 'speak': return <><h2>Di esta frase</h2><p className="lg-prompt"><Speaker text={exercise.say} lang={to} /><strong translate="no" lang={to}>{exercise.prompt}</strong><Reading lang={to} text={exercise.prompt} /></p><Speak course={course} value={value} checked={checked} onChange={onChange} onSkip={onSkip} /></>;
  }
}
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

const Confetti = () => <div className="lg-confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ '--x': `${(index * 37) % 100}%`, '--d': `${(index % 7) * 90}ms`, '--c': ['#9ccc28', '#0d8f83', '#f4b73f', '#e0567a', '#6a4bd1'][index % 5] } as CSSProperties} />)}</div>;

interface Result { done: boolean; dead: boolean; xp: number; gems: number; accuracy: number; combo: number; level?: string; /** Días de racha, sólo en la primera sesión del día. */ streak: number; quests: string[]; awards: CelebrationItem[] }
interface Cheer { title: string; text: string; run: number }

/** Chispas que suben por los lados cuando la racha está encendida. */
const Embers = ({ heat }: { heat: number }) => <div className="lg-embers" aria-hidden="true">{Array.from({ length: heat > 2 ? 18 : 10 }, (_, index) => <i key={index} style={{ '--x': `${index % 2 ? 100 - (index * 7) % 15 : (index * 7) % 15}%`, '--d': `${(index * 370) % 2_600}ms`, '--s': `${4 + index % 4 * 2}px` } as CSSProperties} />)}</div>;

export function LingoPlay({ userId, kind, premium = false, onPremium }: LingoProps & { kind: PlayKind }) {
  const state = useLingo(userId);
  const history = useHistory();
  const goBack = useBack();
  const { unit = '', node = '0' } = useParams<{ unit?: string; node?: string }>();
  const course = state.profile.course;
  // Sólo las lecciones cuestan vidas: el repaso las devuelve y los exámenes tienen su propio límite. Con Premium no se acaban.
  const lesson = kind === 'leccion';
  const costs = lesson && !premium;
  const review = kind === 'practica' || kind === 'errores';
  const [attempt, setAttempt] = useState(() => Math.floor(Math.random() * 1_000_000));
  const build = (): LingoExercise[] => {
    if (kind === 'leccion') return lessonExercises(course, unit, Number(node), attempt, { speak: state.profile.speak && canRecord, audio: canSay });
    if (kind === 'saltar') return jumpExercises(course, unit, attempt);
    if (kind === 'legendario') return legendExercises(course, unit, attempt);
    if (kind === 'ubicacion') return placementExercises(course, 0, attempt, { audio: canSay });
    return reviewExercises(course, kind === 'errores' ? lingoMistakes(course, state.progress).slice(0, 12) : lingoDue(course, state.progress, state.today), attempt, { audio: canSay });
  };
  const [queue, setQueue] = useState<Array<{ key: number; exercise: LingoExercise }> | null>(null);
  const [step, setStep] = useState(0);
  const [value, setValue] = useState<Answer>();
  const [verdict, setVerdict] = useState<LingoVerdict | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [combo, setCombo] = useState(0);
  const [cheer, setCheer] = useState<Cheer | null>(null);
  const [scene, setScene] = useState<'result' | 'streak' | 'awards'>('result');
  const [why, setWhy] = useState<'busy' | { acceptable: boolean; explanation: string; example: string } | 'failed' | null>(null);
  const [paid, setPaid] = useState(false);
  const fresh = () => ({ correct: 0, mistakes: 0, run: 0, best: 0, level: 0, inLevel: 0, missed: 0, half: false, cheered: 0, strong: new Set<string>(), weak: new Set<string>(), from: Date.now(), before: state.progress });
  const tally = useRef(fresh());
  useEffect(() => {
    setQueue(build().map((exercise, key) => ({ key, exercise }))); setStep(0); setValue(undefined); setVerdict(null); setResult(null); setCombo(0); setWhy(null); setCheer(null); setScene('result');
    setPaid(kind !== 'legendario' && kind !== 'ubicacion');
    tally.current = fresh();
    return hush;
  }, [course, unit, node, kind, attempt]);
  const current = queue?.[step];
  // Ionic guarda la pantalla: al volver a entrar se empieza una lección nueva.
  const finished = useRef(false);
  finished.current = Boolean(result);
  useIonViewWillEnter(() => { if (finished.current) setAttempt((now) => now + 1); });
  // El intento dorado se paga al empezarlo: salir a medias también cuenta.
  const leaving = useRef(() => {});
  leaving.current = () => {
    if (kind !== 'legendario' || !paid || finished.current) return;
    finished.current = true;
    lingoActions.record({ course, kind: 'legend', unit, done: false, correct: tally.current.correct, mistakes: Math.min(40, tally.current.mistakes), strong: [], weak: [...tally.current.weak].slice(0, 30), seconds: Math.min(3_600, Math.round((Date.now() - tally.current.from) / 1_000)) });
    setPaid(false); setAttempt((now) => now + 1);
  };
  useIonViewWillLeave(() => leaving.current());
  const exercise = current?.exercise;
  useEffect(() => { if (paid && !cheer && exercise && (exercise.type === 'listen' || exercise.type === 'dictation' || exercise.type === 'meaning') && exercise.say) say(exercise.say, courseLangs(course).to); }, [current?.key, paid, Boolean(cheer)]);
  // El ánimo de Pico se quita solo; tocarlo también sigue.
  useEffect(() => { if (!cheer) return undefined; feedback('cheer', state.profile.sound, cheer.run); const timer = window.setTimeout(() => setCheer(null), 2_700); return () => window.clearTimeout(timer); }, [cheer]);
  // El fallo que se está mirando ya se ve descontado; se guarda al continuar.
  const pending = costs && verdict === 'wrong' && exercise?.type !== 'speak' ? 1 : 0;
  const hearts = Math.max(0, state.progress.hearts - pending);
  const total = queue?.length ?? 0;
  const unitFound = lingoUnits(course).find((item) => item.id === unit);

  const finish = (done: boolean, level?: number) => {
    const { correct, mistakes, best, strong, weak, from, before } = tally.current;
    const units = lingoUnits(course);
    // En la ubicación se abren todas las unidades de los niveles aprobados.
    const reached = level === undefined ? '' : [...units].reverse().find((item) => LINGO_LEVELS.findIndex(({ id }) => id === item.level) < level)?.id ?? '';
    const passed = done && (kind !== 'saltar' || mistakes <= LINGO_RULES.jumpMistakes) && (kind !== 'legendario' || mistakes <= LINGO_RULES.legendMistakes);
    if (kind === 'ubicacion') markPlaced(state.profile.placed, course);
    let events = state.events;
    if (kind !== 'ubicacion' || reached) {
      const event = lingoActions.record({
        course, kind: kind === 'leccion' ? 'lesson' : kind === 'saltar' || kind === 'ubicacion' ? 'jump' : kind === 'legendario' ? 'legend' : 'practice',
        ...(kind === 'ubicacion' ? { unit: reached, through: true } : review ? {} : { unit, ...(kind === 'leccion' ? { node: Number(node), charged: true, combo: Math.min(60, best) } : {}) }),
        done: kind === 'ubicacion' || done, correct: Math.min(60, correct), mistakes: Math.min(40, mistakes), strong: [...strong].filter((id) => !weak.has(id)).slice(0, 30), weak: [...weak].slice(0, 30), seconds: Math.min(3_600, Math.round((Date.now() - from) / 1_000)),
      });
      events = [...events, event];
    }
    // Se muestra lo que de verdad sumó, con los errores incluidos.
    const after = lingoProgress(events, state.today);
    setResult({ done: passed || kind === 'ubicacion', dead: costs && !done, xp: after.xp - before.xp, gems: after.gems - before.gems, accuracy: Math.round(correct / Math.max(1, correct + mistakes) * 100), combo: best, level: level === undefined ? undefined : LINGO_LEVELS[level]?.id,
      streak: !before.days.has(state.today) && after.days.has(state.today) ? after.streak : 0,
      quests: LINGO_QUESTS.filter((quest) => quest.value(before.today) < quest.goal && quest.value(after.today) >= quest.goal).map((quest) => quest[uiLanguage()]),
      awards: lingoNewAwards(before, after).map(awardItem) });
    if (passed || kind === 'ubicacion') feedback('done', state.profile.sound);
  };
  const leave = () => kind === 'ubicacion' ? history.replace('/vitalingo') : goBack('/vitalingo');
  // Resultado, racha del día y medallas: cada festejo tiene su momento.
  const next = () => {
    if (scene === 'result' && result?.streak) { setScene('streak'); feedback('streak', state.profile.sound); }
    else if (scene !== 'awards' && result?.awards.length) setScene('awards');
    else leave();
  };
  const pick = (answer: Answer) => { feedback('tap', state.profile.sound && (exercise?.type === 'meaning' || exercise?.type === 'blank')); setValue(answer); };
  const check = () => {
    if (!exercise || value === undefined) return;
    const answer = (exercise.type === 'bank' || exercise.type === 'listen') && Array.isArray(value) ? value.map((chip) => exercise.chips[chip]).join(' ') : value;
    const grade = gradeLingo(exercise, answer);
    setVerdict(grade);
    // El reconocimiento de voz puede fallar: hablar nunca cuesta una vida.
    if (grade === 'wrong' && exercise.type === 'speak') { feedback('wrong', state.profile.sound); return; }
    if (grade !== 'wrong') { tally.current.run += 1; tally.current.best = Math.max(tally.current.best, tally.current.run); setCombo(tally.current.run); }
    else { tally.current.run = 0; setCombo(0); }
    feedback(grade === 'wrong' ? 'wrong' : 'right', state.profile.sound, tally.current.run);
  };
  const advance = (skip = false) => {
    hush();
    const counted = !skip && verdict !== null && !(verdict === 'wrong' && exercise?.type === 'speak');
    // En el examen, «no lo sé» y los errores restan posibilidades de aprobar el nivel.
    if (kind === 'ubicacion' && (skip || verdict === 'wrong')) { tally.current.missed += 1; if (skip) tally.current.mistakes += 1; }
    if (kind === 'ubicacion' && tally.current.missed > PLACEMENT_SIZE - PLACEMENT_PASS) { finish(true, tally.current.level); return; }
    const wrong = counted && verdict === 'wrong';
    if (counted && exercise) {
      const ids = exercise.type === 'match' ? exercise.items : [exercise.item];
      if (wrong) { tally.current.mistakes += 1; ids.forEach((id) => tally.current.weak.add(id)); }
      else { tally.current.correct += 1; tally.current.inLevel += 1; ids.forEach((id) => tally.current.strong.add(id)); }
      // Cada error se guarda al momento: salir de la lección no devuelve la vida.
      if (wrong && costs) lingoActions.record({ course, kind: 'miss', unit, node: Number(node), done: false, correct: 0, mistakes: 1, strong: [], weak: ids, seconds: 0 });
    }
    setWhy(null);
    if (kind === 'saltar' && tally.current.mistakes > LINGO_RULES.jumpMistakes) { finish(false); return; }
    if (kind === 'legendario' && tally.current.mistakes > LINGO_RULES.legendMistakes) { finish(false); return; }
    if (wrong && costs && state.progress.hearts - 1 <= 0) { finish(false); return; }
    const retry = wrong && (lesson || review) && current && current.key < 100;
    let grown = retry ? [...queue!, { key: current!.key + 100, exercise: current!.exercise }] : queue!;
    if (step + 1 >= grown.length && kind === 'ubicacion') {
      // Cada nivel aprobado abre el siguiente; al primero que se resista, ahí se queda.
      const passed = tally.current.inLevel >= PLACEMENT_PASS;
      const level = tally.current.level + (passed ? 1 : 0);
      const more = passed && level < PLACEMENT_LEVELS ? placementExercises(course, level, attempt, { audio: canSay }) : [];
      if (!more.length) { finish(true, level); return; }
      tally.current.level = level; tally.current.inLevel = 0; tally.current.missed = 0;
      grown = [...grown, ...more.map((item, index) => ({ key: level * 1_000 + index, exercise: item }))];
    }
    if (grown !== queue) setQueue(grown);
    if (step + 1 >= grown.length) { finish(true); return; }
    setStep(step + 1); setValue(undefined); setVerdict(null);
    // Pico se asoma en cada cinco seguidas y, si todo va bien, a mitad de camino. Nunca dos veces juntas.
    const { run, mistakes } = tally.current;
    const done = step + 1, streak = counted && !wrong && run > 0 && run % 5 === 0;
    const half = !streak && !tally.current.half && grown.length >= 8 && done >= grown.length / 2 && done - tally.current.cheered >= 3;
    if (half) tally.current.half = true;
    if (streak || half) tally.current.cheered = done;
    if (streak) setCheer({ run, title: t`¡${run} seguidas!`, text: run >= 15 ? 'No hay quien te pare.' : run >= 10 ? '¡Estás en llamas!' : 'Esto se está poniendo caliente.' });
    else if (half && done < grown.length - 2 && !wrong && !skip && mistakes <= 1 && kind !== 'ubicacion') setCheer({ run: 0, title: '¡Wuuu, vas increíble!', text: mistakes ? 'Ya llevas la mitad.' : 'Ya llevas la mitad y ni un solo error.' });
  };
  const explain = async () => {
    if (!exercise || !('type' in exercise) || exercise.type === 'match' || exercise.type === 'speak') return;
    const answer = (exercise.type === 'bank' || exercise.type === 'listen') && Array.isArray(value) ? value.map((chip) => exercise.chips[chip]).join(' ') : typeof value === 'number' && 'options' in exercise ? exercise.options[value] : String(value ?? '');
    const prompt = exercise.type === 'listen' || exercise.type === 'dictation' ? `Write what you hear: ${exercise.say}` : exercise.type === 'blank' ? `Fill the gap: ${exercise.prompt} (${exercise.hint})` : `Translate or choose the meaning of: ${exercise.prompt}`;
    setWhy('busy');
    try {
      const found = (await lingoApi.ai<{ acceptable: boolean; explanation: string; example: string }>({ task: 'explain', course, level: unitFound?.level ?? 'A1', prompt: prompt.slice(0, 400), answer: answer.slice(0, 400) || '-', expected: answerOf(exercise).slice(0, 400) })).result;
      setWhy(found);
      // Si la respuesta también valía, cuenta como buena y no cuesta nada.
      if (found.acceptable && (exercise.type === 'write' || exercise.type === 'bank' || exercise.type === 'listen')) { setVerdict('right'); feedback('right', state.profile.sound); }
    } catch { setWhy('failed'); }
  };

  const blocked = costs && state.progress.hearts <= 0 && !verdict && !result;
  const empty = queue?.length === 0 || (kind === 'leccion' && (!unitFound || Number(node) >= LINGO_NODES.length));
  const wait = state.progress.nextHeartAt ? Math.max(1, Math.round((state.progress.nextHeartAt - Date.now()) / 60_000)) : 0;
  const refill = () => lingoActions.record({ course, kind: 'buy', item: 'hearts', done: false, correct: 0, mistakes: 0, strong: [], weak: [], seconds: 0 });
  const unlock = () => setPaid(true);
  const heat = result ? 0 : combo >= 10 ? 3 : combo >= 5 ? 2 : combo >= 3 ? 1 : 0;
  const monday = lingoWeek(state.today);
  return <IonPage className={`app-page lg-heat-${heat}`}>
    <IonContent fullscreen><main className="page-shell lg lg-play">
      <header className="lg-top"><button type="button" className="lg-icon" aria-label="Salir" onClick={leave}><IonIcon icon={closeOutline} /></button>
        <i className="lg-bar" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={100} aria-valuenow={total ? Math.round(step / total * 100) : 0}><b style={{ width: `${result ? 100 : total ? (step + (verdict ? 1 : 0)) / total * 100 : 0}%` }} /></i>
        {/* El hueco siempre está: la racha cambia de número sin mover nada. */}
        {!result && <span className={`lg-combo${combo ? '' : ' is-off'}`} role="status" aria-label={combo ? t`¡${combo} seguidas!` : undefined}><b key={combo} aria-hidden="true">🔥 {combo}</b></span>}
        {lesson && <span className={`lg-hearts${verdict === 'wrong' && costs ? ' is-hit' : ''}`} aria-label={premium ? 'Vidas infinitas' : t`Vidas: ${hearts}`}>❤️ {premium ? '∞' : hearts}</span>}
        {(kind === 'saltar' || kind === 'legendario') && <span className="lg-hearts">🛡️ {Math.max(0, 3 - tally.current.mistakes - (verdict === 'wrong' ? 1 : 0))}</span>}</header>
      {result && scene !== 'result' ? <section className="lg-result lg-streak">
        <Flame lit size={170} />
        <h1><CountUp value={result.streak} /></h1>
        <p><strong>{result.streak === 1 ? '¡Empieza tu racha!' : 'días seguidos'}</strong></p>
        <div className="lg-week">{Array.from({ length: 7 }, (_, index) => { const day = lingoDayShift(monday, index), on = state.progress.days.has(day); return <span key={day} className={`${on ? 'is-on' : ''}${day === state.today ? ' is-today' : ''}`}><small>{weekdayLetter((index + 1) % 7)}</small><i>{on ? '🔥' : ''}</i></span>; })}</div>
        <p className="lg-muted">{result.streak === 1 ? 'Vuelve mañana y la hacemos crecer.' : 'Unos minutos mañana y sigue creciendo.'}</p>
        <button type="button" className="lg-main" onClick={next}>Continuar</button>
      </section> : result ? <section className="lg-result">
        {result.done && <Confetti />}
        <Pico size={160} mood={result.done ? 'cheer' : 'sad'} fire={result.done && result.combo >= LINGO_RULES.combo[1]} />
        <h1>{result.done ? kind === 'ubicacion' ? t`Tu nivel: ${result.level ?? 'A1'}` : kind === 'saltar' ? '¡Unidad superada!' : kind === 'legendario' ? '¡Unidad dorada!' : review ? '¡Buen repaso!' : '¡Lección completa!' : result.dead ? 'Te quedaste sin vidas' : 'Todavía no'}</h1>
        {result.done ? <div className="lg-stats is-won"><span><i aria-hidden="true">⚡</i><b>+<CountUp value={result.xp} /></b><small>XP</small></span><span><i aria-hidden="true">🎯</i><b><CountUp value={result.accuracy} suffix=" %" /></b><small>{result.accuracy === 100 ? '¡perfecta!' : 'precisión'}</small></span><span><i aria-hidden="true">💎</i><b>+<CountUp value={Math.max(0, result.gems)} /></b><small>gemas</small></span></div>
          : <p>{kind === 'saltar' || kind === 'legendario' ? 'El examen admite dos errores. Puedes intentarlo otra vez cuando quieras.' : 'Una práctica te devuelve una vida.'}</p>}
        {kind === 'ubicacion' && <p className="lg-muted">{result.level === 'A1' ? 'Empiezas desde el principio, con buenas bases.' : 'Ya abrimos las unidades de los niveles que dominas.'}</p>}
        {result.quests.map((quest) => <p key={quest} className="lg-quest-won"><span aria-hidden="true">✅</span><span><strong>Misión cumplida</strong> <span translate="no">{quest}</span></span><b>+{LINGO_RULES.gems.quest} 💎</b></p>)}
        {result.done && result.combo >= LINGO_RULES.combo[1] && costs && <p className="lg-muted">{t`${result.combo} seguidas: recuperaste una vida.`}</p>}
        {result.done && review && !premium && <p className="lg-muted">Recuperaste una vida.</p>}
        <button type="button" className="lg-main" onClick={next}>Continuar</button>
        {!result.done && kind === 'leccion' && <button type="button" className="lg-quiet" onClick={() => history.replace('/vitalingo/practica')}>Practicar</button>}
      </section> : blocked ? <section className="lg-result">
        <Pico size={130} mood="sad" />
        <h1>Te quedaste sin vidas</h1>
        <p>{t`La siguiente vida llega en ${Math.floor(wait / 60)} h ${wait % 60} min.`}</p>
        <button type="button" className="lg-main" onClick={() => history.replace('/vitalingo/practica')}>Practicar para ganar una</button>
        <button type="button" className="lg-quiet" disabled={state.progress.gems < LINGO_RULES.price.hearts} onClick={refill}>{t`Llenar vidas: 💎 ${LINGO_RULES.price.hearts}`}</button>
        {onPremium && <button type="button" className="lg-quiet" onClick={onPremium}>Vidas infinitas con Premium</button>}
        <button type="button" className="lg-link" onClick={() => goBack('/vitalingo')}>Volver</button>
      </section> : empty ? <section className="lg-result">
        <Pico size={130} mood="idle" />
        <h1>{kind === 'errores' ? 'Sin errores pendientes' : review ? 'Nada que repasar todavía' : 'No encontramos esta lección'}</h1>
        <p>Termina una lección y aquí aparecerán sus palabras.</p>
        <button type="button" className="lg-quiet" onClick={() => goBack('/vitalingo')}>Volver</button>
      </section> : !paid && kind === 'ubicacion' ? <section className="lg-result">
        <Pico size={140} mood="happy" />
        <h1 translate="no">{nameOf(course)}</h1>
        <p>{t`Examen de ubicación: hasta ${PLACEMENT_LEVELS * PLACEMENT_SIZE} preguntas. Sube de nivel mientras aciertes ${PLACEMENT_PASS} de cada ${PLACEMENT_SIZE}. No cuesta vidas.`}</p>
        <button type="button" className="lg-main" onClick={unlock}>Empezar examen</button>
        <button type="button" className="lg-quiet" onClick={() => { markPlaced(state.profile.placed, course); history.replace('/vitalingo'); }}>Nunca lo he estudiado: empezar de cero</button>
      </section> : !paid ? <section className="lg-result">
        <Pico size={140} mood="happy" />
        <h1>Nivel dorado</h1>
        <p>Diez ejercicios de memoria, sin fichas ni opciones. Sólo se permiten dos errores.</p>
        <button type="button" className="lg-main" disabled={state.progress.gems < LINGO_RULES.price.legend} onClick={unlock}>{t`Intentar: 💎 ${LINGO_RULES.price.legend}`}</button>
        <button type="button" className="lg-quiet" onClick={() => goBack('/vitalingo')}>Volver</button>
      </section> : exercise && current && <section className="lg-exercise" key={current.key}>
        {current.key >= 100 && current.key < 1_000 && <small className="lg-muted">Otra vez la que se te fue</small>}
        {kind === 'ubicacion' && <small className="lg-muted">{t`Probando el nivel ${LINGO_LEVELS[tally.current.level].id}`}</small>}
        <Exercise key={current?.key} exercise={exercise} course={course} value={value} checked={verdict !== null} onChange={pick} onSkip={() => advance(true)} />
      </section>}
    </main></IonContent>
    {heat > 1 && <Embers heat={heat} />}
    {cheer && <button type="button" className={`lg-cheer${cheer.run ? ' is-fire' : ''}`} onClick={() => setCheer(null)}><Pico size={210} mood="cheer" fire={cheer.run >= 5} /><span role="status"><strong>{cheer.title}</strong><span>{cheer.text}</span></span><small>Toca para seguir</small></button>}
    {result && scene === 'awards' && <Celebration items={result.awards} sound={state.profile.sound} onDone={leave} />}
    {!result && !empty && !blocked && paid && exercise && <div className={`lg-foot${verdict ? verdict === 'wrong' ? ' is-wrong' : ' is-right' : ''}`} aria-live="polite">
      {verdict && <div className="lg-verdict"><Pico size={56} mood={verdict === 'wrong' ? 'sad' : heat > 1 ? 'cheer' : 'happy'} fire={heat > 1} /><p><strong>{verdict === 'wrong' ? 'Casi' : verdict === 'accent' ? 'Bien, ojo con los acentos' : verdict === 'typo' ? 'Bien, se coló un dedazo' : heat > 2 ? '¡Imparable!' : heat > 1 ? '¡Qué racha!' : '¡Muy bien!'}</strong>
        {verdict !== 'right' && answerOf(exercise) && <span translate="no">{answerOf(exercise)}</span>}{verdict !== 'right' && <Reading lang={exercise.type === 'meaning' || ((exercise.type === 'bank' || exercise.type === 'write') && !exercise.toTarget) ? courseLangs(course).from : courseLangs(course).to} text={answerOf(exercise)} />}</p></div>}
      {verdict && why && <p className="lg-why" role="status">{why === 'busy' ? 'Pico lo está revisando…' : why === 'failed' ? 'Pico no puede responder ahora. Inténtalo en un momento.' : <><strong>{why.acceptable ? 'Tienes razón, tu respuesta también vale.' : ''}</strong> <span translate="no">{why.explanation} {why.example}</span></>}</p>}
      {verdict && verdict !== 'right' && !why && kind !== 'ubicacion' && exercise.type !== 'match' && exercise.type !== 'speak' && <button type="button" className="lg-link" onClick={() => void explain()}>Explícame por qué</button>}
      {!verdict && kind === 'ubicacion' && <button type="button" className="lg-link" onClick={() => advance(true)}>No lo sé</button>}
      {verdict ? <button type="button" className="lg-main" onClick={() => advance()}>Continuar</button> : <button type="button" className="lg-main" disabled={!ready(exercise, value)} onClick={check}>Comprobar</button>}
    </div>}
  </IonPage>;
}

