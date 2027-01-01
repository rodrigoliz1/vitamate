import { useEffect, useMemo, useRef, useState } from 'react';
import { IonContent, IonIcon, IonModal, IonPage, IonSpinner } from '@ionic/react';
import { checkmarkCircle, closeCircle, closeOutline, sparklesOutline } from 'ionicons/icons';
import { Redirect, useHistory, useLocation, useParams } from 'react-router-dom';
import { examOf, grade, learnOrder, LEARN_RULES, progressOf, reviewSet, SIMULATIONS, solution, t, type Answer, type Block, type Exercise, type LearnEvent, type Lesson } from '@vitamate/domain';
import { useBack } from '../services/useBack';
import { FigureMap, REGION_NAMES } from './art';
import { feedback, tuneFeedback } from './feedback';
import { learnActions, learnApi, syncLearn, useLearn, type Draft, type LearnState } from './store';
import { Bar, type LearnProps } from './Home';
import './vitalearn.css';

/** Arma parejas o una secuencia tocando fichas: funciona igual con VoiceOver que con el dedo. */
function Slots({ labels, chips, order, value, checked, onChange }: { labels: string[]; chips: string[]; order: number[]; value: number[]; checked: boolean; onChange(value: number[]): void }) {
  const open = labels.findIndex((_, index) => (value[index] ?? -1) < 0);
  return <div className={labels.every((label) => label.length < 4) ? 'vl-slots is-order' : 'vl-slots'}>
    <ol>{labels.map((label, index) => <li key={label}><span translate="no">{label}</span><button type="button" translate="no" disabled={checked || (value[index] ?? -1) < 0} className={checked ? value[index] === index ? 'is-right' : 'is-wrong' : index === open ? 'is-open' : ''} onClick={() => onChange(labels.map((_, at) => at === index ? -1 : value[at] ?? -1))}>{(value[index] ?? -1) >= 0 ? chips[value[index]] : '…'}</button></li>)}</ol>
    <div className="vl-chips">{order.filter((chip) => !value.includes(chip)).map((chip) => <button type="button" key={chip} translate="no" disabled={checked || open < 0} onClick={() => onChange(labels.map((_, at) => at === open ? chip : value[at] ?? -1))}>{chips[chip]}</button>)}</div>
  </div>;
}

export function ExerciseView({ exercise, value, checked, onChange }: { exercise: Exercise; value: Answer | undefined; checked: boolean; onChange(value: Answer): void }) {
  const list = Array.isArray(value) ? value : [];
  const mark = (on: boolean, right: boolean) => checked ? right ? 'is-right' : on ? 'is-wrong' : 'is-off' : '';
  const options = (labels: string[], right: number) => <div className="vl-options">{labels.map((label, index) => <button type="button" key={label} translate="no" disabled={checked} aria-pressed={value === index} className={mark(value === index, index === right)} onClick={() => onChange(index)}>{label}{checked && (index === right || value === index) && <IonIcon icon={index === right ? checkmarkCircle : closeCircle} aria-label={index === right ? 'Correcta' : 'Incorrecta'} />}</button>)}</div>;
  switch (exercise.type) {
    case 'choice': case 'case': case 'fix': return <>{exercise.context && <p className="vl-context" translate="no">{exercise.context}</p>}<h2 translate="no">{exercise.prompt}</h2>{options(exercise.options, exercise.answer)}</>;
    case 'fill': { const [before, after = ''] = exercise.prompt.split('___'); return <><p className="vl-muted">Completa el espacio.</p><h2 translate="no">{before}<u>{typeof value === 'number' ? exercise.options[value] : '      '}</u>{after}</h2>{options(exercise.options, exercise.answer)}</>; }
    case 'chart': { const top = Math.max(...exercise.data.map((row) => row.value), 1); return <><h2 translate="no">{exercise.prompt}</h2><figure className="vl-chart"><figcaption translate="no">{exercise.unit}</figcaption>{exercise.data.map((row) => <div key={row.label}><span translate="no">{row.label}</span><i style={{ width: `${row.value / top * 100}%` }} /><b>{row.value}</b></div>)}</figure>{options(exercise.options, exercise.answer)}</>; }
    case 'truefalse': return <><p className="vl-muted">¿Verdadero o falso?</p><h2 translate="no">{exercise.prompt}</h2><div className="vl-options">{[true, false].map((option) => <button type="button" key={String(option)} disabled={checked} aria-pressed={value === option} className={mark(value === option, option === exercise.answer)} onClick={() => onChange(option)}>{option ? 'Verdadero' : 'Falso'}</button>)}</div></>;
    case 'match': return <><h2 translate="no">{exercise.prompt}</h2><Slots labels={exercise.pairs.map(([a]) => a)} chips={exercise.pairs.map(([, b]) => b)} order={learnOrder(exercise.id, exercise.pairs.length)} value={list} checked={checked} onChange={onChange} /></>;
    case 'order': return <><h2 translate="no">{exercise.prompt}</h2><Slots labels={exercise.steps.map((_, index) => `${index + 1}.`)} chips={exercise.steps} order={learnOrder(exercise.id, exercise.steps.length)} value={list} checked={checked} onChange={onChange} /></>;
    case 'classify': return <><h2 translate="no">{exercise.prompt}</h2><div className="vl-sort">{learnOrder(exercise.id, exercise.items.length).map((index) => <fieldset key={index} className={checked ? list[index] === exercise.items[index].category ? 'is-right' : 'is-wrong' : ''}><legend translate="no">{exercise.items[index].text}</legend>{exercise.categories.map((category, at) => <button type="button" key={category} translate="no" disabled={checked} aria-pressed={list[index] === at} onClick={() => onChange(exercise.items.map((_, item) => item === index ? at : list[item] ?? -1))}>{category}</button>)}</fieldset>)}</div></>;
    case 'hotspot': return <><h2 translate="no">{exercise.prompt}</h2><FigureMap figure={exercise.figure} chosen={typeof value === 'string' ? value : null} answer={checked ? exercise.answer : null} onPick={onChange} /></>;
    case 'short': return <><h2 translate="no">{exercise.prompt}</h2><p className="vl-muted">{t`Respuesta breve. Se busca que menciones al menos ${exercise.min} ideas clave.`}</p><textarea className="vl-text" rows={3} maxLength={500} disabled={checked} value={typeof value === 'string' ? value : ''} aria-label="Tu respuesta" onChange={(event) => onChange(event.target.value)} /></>;
    case 'sim': {
      const model = SIMULATIONS[exercise.sim];
      const values = list.length ? list : model.inputs.map((input) => input.start);
      return <><h2 translate="no">{exercise.prompt}</h2><div className="vl-sim">{model.inputs.map((input, index) => <label key={input.label}><span>{input.label}<b>{values[index]} {input.unit}</b></span><input type="range" min={input.min} max={input.max} step={input.step} value={values[index]} disabled={checked} onChange={(event) => onChange(values.map((old, at) => at === index ? Number(event.target.value) : old))} /></label>)}<output aria-live="polite"><small>{model.label}</small><strong>{model.run(values)} {model.unit}</strong></output><p className="vl-muted">Modelo simplificado para entender la relación. No mide tu cuerpo.</p></div></>;
    }
  }
}

const answered = (exercise: Exercise, value: Answer | undefined): boolean => {
  if (exercise.type === 'sim') return true;
  if (value === undefined) return false;
  if (exercise.type === 'match' || exercise.type === 'order' || exercise.type === 'classify') { const size = exercise.type === 'match' ? exercise.pairs.length : exercise.type === 'order' ? exercise.steps.length : exercise.items.length; return Array.isArray(value) && value.length === size && value.every((item) => item >= 0); }
  return typeof value !== 'string' || value.trim().length > 1;
};
const startOf = (exercise: Exercise): Answer | undefined => exercise.type === 'sim' ? SIMULATIONS[exercise.sim].inputs.map((input) => input.start) : undefined;

const MODES = [['simpler', 'Más fácil'], ['example', 'Ejemplos'], ['analogy', 'Analogía'], ['quiz', 'Guíame con preguntas'], ['summary', 'Resumen']] as const;
function Tutor({ lesson, open, premium, onPremium, onClose }: { lesson: Lesson; open: boolean; premium: boolean; onPremium(): void; onClose(): void }) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const ask = async (mode: string, text = '') => {
    if (!premium) { onClose(); onPremium(); return; }
    setBusy(true); setReply('');
    try { setReply((await learnApi.tutor(lesson.id, mode, text)).reply); }
    catch (error) { setReply(navigator.onLine ? (error as Error).message : 'El tutor necesita conexión. La lección sigue disponible.'); }
    setBusy(false);
  };
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && <IonContent><div className="vl vl-tutor">
    <header><h2>Tutor VITACOACH</h2><button type="button" className="vl-icon" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>
    <p className="vl-muted">{t`Sobre «${lesson.title}». Solo recibe esta lección y tu pregunta, nunca tus datos de salud. Puede equivocarse.`}</p>
    <div className="vl-chips">{MODES.map(([mode, label]) => <button type="button" key={mode} disabled={busy} onClick={() => void ask(mode)}>{label}</button>)}</div>
    <textarea className="vl-text" rows={3} maxLength={500} value={question} placeholder="Escribe tu duda" aria-label="Escribe tu duda" onChange={(event) => setQuestion(event.target.value)} />
    <button type="button" className="vl-main" disabled={busy || question.trim().length < 3} onClick={() => void ask('ask', question.trim())}>Preguntar</button>
    {busy && <IonSpinner />}
    {reply && <p className="vl-reply" translate="no" role="status">{reply}</p>}
    {!premium && <p className="vl-muted">El tutor es parte de VITACOACH Premium. Las lecciones y el repaso no lo necesitan.</p>}
  </div></IonContent>}</IonModal>;
}

export interface PlayProps extends LearnProps { premium: boolean; onPremium(): void }
type Kind = 'leccion' | 'repaso' | 'examen-unidad' | 'examen-curso' | 'diagnostico' | 'practica';
const KINDS: Kind[] = ['leccion', 'repaso', 'examen-unidad', 'examen-curso', 'diagnostico', 'practica'];

export function PlayPage(props: PlayProps) {
  const { kind, id } = useParams<{ kind: Kind; id: string }>();
  const location = useLocation();
  // La llave sólo cambia estando en esta pantalla. Si cambiara al salir, Ionic montaría una hoja nueva en el sitio de la anterior y quedaría en blanco.
  const [entry, setEntry] = useState(location.key);
  if (location.pathname === `/vitalearn/estudiar/${kind}/${id}` && location.key !== entry) setEntry(location.key);
  return KINDS.includes(kind) ? <Session key={`${kind}:${id}:${entry}`} {...props} kind={kind} id={id} /> : <Redirect to="/vitalearn" />;
}

/** Lo que ha de resolverse se decide al entrar y no cambia aunque el progreso cambie. */
function setUp(state: LearnState, kind: Kind, id: string): { title: string; lesson?: Lesson; exercises: Exercise[]; back: string } {
  const { lib, progress, today } = state;
  if (kind === 'leccion') { const found = lib.lessons.get(id); return { title: found?.lesson.title ?? '', lesson: found?.lesson, exercises: found?.lesson.exercises ?? [], back: `/vitalearn/curso/${found?.course.id ?? ''}` }; }
  if (kind === 'repaso') return { title: 'Repaso inteligente', exercises: reviewSet(lib, progress, today), back: '/vitalearn' };
  if (kind === 'diagnostico') return { title: 'Prueba rápida', exercises: examOf(lib, 'diagnostic', 'inicio'), back: '/vitalearn' };
  if (kind === 'practica') {
    const all = lib.courses.find((course) => course.id === id)?.units.flatMap((unit) => unit.lessons.flatMap((lesson) => lesson.exercises)) ?? [];
    // Primero lo que menos domina; dentro de eso, un orden distinto en cada visita.
    const turn = learnOrder(`${id}:${progress.attempts.length}`, all.length).map((index) => all[index]);
    return { title: 'Práctica libre', exercises: turn.sort((a, b) => (progress.mastery.get(a.concept)?.box ?? 9) - (progress.mastery.get(b.concept)?.box ?? 9)).slice(0, LEARN_RULES.review), back: `/vitalearn/curso/${id}` };
  }
  const scope = kind === 'examen-unidad' ? 'unit' as const : 'course' as const;
  const course = lib.courses.find((item) => scope === 'course' ? item.id === id : item.units.some((unit) => unit.id === id));
  return { title: scope === 'course' ? 'Evaluación final' : 'Evaluación del tramo', exercises: examOf(lib, scope, id), back: `/vitalearn/curso/${course?.id ?? ''}` };
}

/** Los párrafos se presentan en pantallas cortas: una por subtítulo. */
function pages(blocks: Block[], together: boolean): Block[][] {
  if (together) return [blocks];
  return blocks.reduce<Block[][]>((list, block) => { if (block.kind === 'title' || !list.length) list.push([]); list[list.length - 1].push(block); return list; }, []);
}
const BlockView = ({ block }: { block: Block }) => block.kind === 'list' ? <ul>{block.items.map((item) => <li key={item}>{item}</li>)}</ul> : block.kind === 'title' ? <h2>{block.text}</h2> : block.kind === 'idea' ? <blockquote>{block.text}</blockquote> : block.kind === 'example' ? <p className="vl-example">{block.text}</p> : <p>{block.text}</p>;

interface Result { xp: number; score: number; correct: number; total: number; passed: boolean; missed: Exercise[]; learned: string[] }

function Session({ userId, premium, onPremium, kind, id }: PlayProps & { kind: Kind; id: string }) {
  const state = useLearn(userId);
  const history = useHistory();
  const goBack = useBack();
  const [plan] = useState(() => setUp(state, kind, id));
  const draft = kind === 'leccion' ? state.drafts[id] : undefined;
  const reading = useMemo(() => plan.lesson ? pages(plan.lesson.blocks, state.profile.format === 'reading') : [], [plan]);
  const [extra, setExtra] = useState<Exercise[]>([]);
  const exercises = useMemo(() => [...plan.exercises, ...extra], [plan, extra]);
  const [page, setPage] = useState(draft ? reading.length : 0);
  const [step, setStep] = useState(Math.min(draft?.step ?? 0, Math.max(0, plan.exercises.length - 1)));
  const [given, setGiven] = useState<Draft['answers']>(draft?.answers ?? []);
  const [value, setValue] = useState<Answer | undefined>(() => plan.exercises[step] ? startOf(plan.exercises[step]) : undefined);
  const [checked, setChecked] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [tutor, setTutor] = useState(false);
  const [practice, setPractice] = useState<'idle' | 'busy' | 'none'>('idle');
  const started = useRef(Date.now() - (draft?.seconds ?? 0) * 1_000);
  const content = useRef<HTMLIonContentElement>(null);
  useEffect(() => { void content.current?.scrollToTop(); }, [page, step, result]);
  useEffect(() => { void tuneFeedback(); }, []);
  const exam = kind === 'examen-unidad' || kind === 'examen-curso' || kind === 'diagnostico';
  const exercise = exercises[step];
  const generated = Boolean(exercise?.id.startsWith('ia-'));
  const inIntro = page < reading.length;
  const seconds = () => Math.min(3_600, Math.round((Date.now() - started.current) / 1_000));

  const finish = (answers: Draft['answers']) => {
    const right = answers.filter((item) => { const found = exercises.find((other) => other.id === item.x); return found && grade(found, item.r); }).length;
    const missed = answers.flatMap((item) => { const found = exercises.find((other) => other.id === item.x); return found && !grade(found, item.r) ? [found] : []; });
    let xp = 0;
    const official = answers.filter((item) => !item.x.startsWith('ia-'));
    if (official.length) {
      const before = state.progress.xp;
      const event = learnActions.record({ type: exam ? 'exam' : kind === 'leccion' ? 'lesson' : kind === 'repaso' ? 'review' : 'practice', ...(exam ? { scope: kind === 'examen-curso' ? 'course' : kind === 'examen-unidad' ? 'unit' : 'diagnostic' } : {}), ref: kind === 'diagnostico' ? 'inicio' : id, seconds: seconds(), answers: official } as Omit<LearnEvent, 'id' | 'at' | 'day'>);
      xp = progressOf(state.lib, [...state.events, event]).xp - before;
    }
    const total = exam ? exercises.length : answers.length;
    setResult({ xp, correct: right, total, score: total ? right / total : 0, passed: total ? right / total >= LEARN_RULES.pass : false, missed, learned: plan.lesson?.concepts.map((concept) => concept.term) ?? [] });
    feedback('done', state.profile.sound);
  };
  const advance = (answers: Draft['answers']) => {
    if (step + 1 >= exercises.length) { finish(answers); return; }
    setStep(step + 1); setChecked(false); setValue(startOf(exercises[step + 1]));
    if (kind === 'leccion') learnActions.draft(id, { step: step + 1, answers, seconds: seconds() });
  };
  const check = () => {
    const answer = value ?? (exercise.type === 'sim' ? startOf(exercise)! : '');
    const answers = [...given.filter((item) => item.x !== exercise.id), { x: exercise.id, r: answer }];
    setGiven(answers);
    if (exam) { advance(answers); return; }
    setValue(answer); setChecked(true);
    feedback(grade(exercise, answer) ? 'right' : 'wrong', state.profile.sound);
  };
  const more = async () => {
    if (!plan.lesson) return;
    if (!premium) { onPremium(); return; }
    setPractice('busy');
    try {
      const found = (await learnApi.practice(plan.lesson.id)).exercises;
      if (!found.length) { setPractice('none'); return; }
      setExtra(found); setGiven([]); setStep(plan.exercises.length); setValue(undefined); setChecked(false); setResult(null); setPractice('idle');
    } catch { setPractice('none'); }
  };
  if (!exercises.length) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell vl"><section className="vl-step"><h2>{kind === 'repaso' ? 'No hay nada que repasar todavía' : 'No encontramos este contenido'}</h2><p>{kind === 'repaso' ? 'Termina una lección y sus conceptos aparecerán aquí cuando convenga verlos de nuevo.' : 'Puede que haya cambiado.'}</p><button type="button" className="vl-main" onClick={() => goBack('/vitalearn')}>Volver</button></section></main></IonContent></IonPage>;

  const right = checked && grade(exercise, value);
  const done = result ? 1 : (page + step + (checked ? 1 : 0)) / (reading.length + exercises.length);
  const nextLesson = plan.lesson ? state.lib.courses.flatMap((course) => course.units.flatMap((unit) => unit.lessons)).find((lesson) => !state.progress.lessons.has(lesson.id) && lesson.id !== id && state.lib.lessons.get(lesson.id)?.course.id === state.lib.lessons.get(id)?.course.id) : undefined;
  return <IonPage className="app-page">
    <IonContent fullscreen ref={content}><main className={`page-shell vl vl-play${state.profile.calm ? ' is-calm' : ''}`}>
      <header className="vl-top"><button type="button" className="vl-icon" aria-label="Salir y guardar" onClick={() => goBack(plan.back)}><IonIcon icon={closeOutline} /></button><Bar value={done} label="Avance" />{plan.lesson && <button type="button" className="vl-icon" aria-label="Tutor VITACOACH" onClick={() => setTutor(true)}><IonIcon icon={sparklesOutline} /></button>}</header>
      {result ? <section className="vl-result">
        <h1>{exam ? kind === 'diagnostico' ? 'Listo' : result.passed ? '¡Aprobada!' : 'Todavía no' : kind === 'leccion' ? '¡Lección completa!' : 'Bien hecho'}</h1>
        <div className="vl-stats"><span><b>+{result.xp}</b><small>VITA XP</small></span><span><b>{Math.round(result.score * 100)} %</b><small>precisión</small></span><span><b>{result.correct}/{result.total}</b><small>correctas</small></span></div>
        {exam && !result.passed && kind !== 'diagnostico' && <p>{t`Se aprueba con ${LEARN_RULES.pass * 100} %. Puedes repetirla cuando quieras; nada se bloquea.`}</p>}
        {kind === 'diagnostico' && <p>Lo que ya sabías queda marcado para repasarlo más adelante.</p>}
        {result.learned.length > 0 && <><h2>Aprendiste</h2><ul translate="no">{result.learned.map((term) => <li key={term}>{term}</li>)}</ul></>}
        {result.missed.length > 0 && <><h2>Para repasar</h2>{result.missed.map((item) => <details key={item.id}><summary translate="no">{item.prompt}</summary>{solution(item) && <p><strong translate="no">{solution(item)}</strong></p>}{item.type === 'hotspot' && <p><strong>{REGION_NAMES[item.answer]}</strong></p>}<p translate="no">{item.explanation}</p></details>)}</>}
        {nextLesson && <button type="button" className="vl-main" onClick={() => history.replace(`/vitalearn/estudiar/leccion/${nextLesson.id}`)}>{t`Siguiente: ${nextLesson.title}`}</button>}
        <button type="button" className={nextLesson ? 'vl-quiet' : 'vl-main'} onClick={() => { void syncLearn(); goBack(plan.back); }}>Terminar</button>
        {kind === 'leccion' && <button type="button" className="vl-quiet" disabled={practice === 'busy'} onClick={() => void more()}>{practice === 'busy' ? 'Preparando…' : 'Más práctica'}</button>}
        {practice === 'none' && <p className="vl-muted" role="status">No pudimos preparar práctica válida ahora.</p>}
      </section> : inIntro ? <section className="vl-intro" translate="no">
        <small>{plan.title}</small>{page === 0 && plan.lesson && <p className="vl-goal">{plan.lesson.objective}</p>}
        {reading[page].map((block, index) => <BlockView key={index} block={block} />)}
      </section> : <section className="vl-exercise" key={exercise.id}>
        <small>{t`Ejercicio ${step + 1} de ${exercises.length}`}{generated && ' · práctica extra, puede tener errores'}</small>
        <ExerciseView exercise={exercise} value={value} checked={checked} onChange={setValue} />
      </section>}
    </main></IonContent>
    {!result && <footer className={`vl-foot${checked ? right ? ' is-right' : ' is-wrong' : ''}`}>
      {checked && <div role="status" aria-live="polite"><strong><IonIcon icon={right ? checkmarkCircle : closeCircle} />{right ? '¡Correcto!' : 'Casi'}</strong>{!right && solution(exercise) && <p translate="no"><b>{solution(exercise)}</b></p>}{!right && exercise.type === 'hotspot' && <p><b>{REGION_NAMES[exercise.answer]}</b></p>}<p translate="no">{exercise.explanation}</p>
        {plan.lesson && <details><summary>Explicación ampliada</summary>{plan.lesson.concepts.filter((concept) => concept.id === exercise.concept).map((concept) => <p key={concept.id} translate="no"><b>{concept.term}.</b> {concept.definition}</p>)}<button type="button" onClick={() => setTutor(true)}>Preguntar al tutor</button></details>}</div>}
      {inIntro ? <div className="vl-row">{page > 0 && <button type="button" className="vl-quiet" onClick={() => setPage(page - 1)}>Atrás</button>}<button type="button" className="vl-main" onClick={() => setPage(state.profile.format === 'exercises' ? reading.length : page + 1)}>Continuar</button></div>
        : <button type="button" className="vl-main" disabled={!checked && !answered(exercise, value)} onClick={() => checked ? advance(given) : check()}>{checked ? 'Continuar' : exam ? 'Siguiente' : 'Comprobar'}</button>}
    </footer>}
    {plan.lesson && <Tutor lesson={plan.lesson} open={tutor} premium={premium} onPremium={onPremium} onClose={() => setTutor(false)} />}
  </IonPage>;
}
