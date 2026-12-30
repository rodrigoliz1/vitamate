import { useEffect, useMemo, useRef, useState } from 'react';
import { IonContent, IonIcon, IonPage, useIonViewWillLeave } from '@ionic/react';
import { bookmark, bookmarkOutline, checkmarkCircle, closeCircle, headsetOutline, openOutline, pause, play, playSkipBack, playSkipForward } from 'ionicons/icons';
import { Link, Redirect, useParams } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import type { LessonState } from '../data/localRepository';
import { workoutHaptics } from '../services/workoutActivity';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { findLesson, nextLesson, say, SUBJECTS } from './catalog';
import { openLink } from './Learn';
import { canNarrate, narrator, useNarrator } from './narrator';
import { loadLesson, type LessonText } from './parse';
import './learn.css';

const SPEEDS = [1, 1.25, 1.5, .8];

export function LessonPage({ lessons, onSave }: { lessons: LessonState[]; onSave(id: string, changes: Partial<Omit<LessonState, 'id'>>): void }) {
  const { id } = useParams<{ id: string }>();
  return findLesson(id) ? <Reader key={id} id={id} lessons={lessons} onSave={onSave} /> : <Redirect to="/social?ver=aprende" />;
}

function Reader({ id, lessons, onSave }: { id: string; lessons: LessonState[]; onSave(id: string, changes: Partial<Omit<LessonState, 'id'>>): void }) {
  const lesson = findLesson(id)!;
  const state = lessons.find((item) => item.id === id);
  const content = useRef<HTMLIonContentElement>(null);
  const article = useRef<HTMLElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const place = useRef(state?.place ?? 0);
  const start = useRef(state?.done ? 0 : state?.place ?? 0);
  const [text, setText] = useState<LessonText | null>(null);
  const [failed, setFailed] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  const [note, setNote] = useState(state?.note ?? '');
  const [speed, setSpeed] = useState(1);
  const [toastSay, toast] = useToast();
  const audio = useNarrator();
  const listening = audio.state === 'playing' || audio.state === 'paused';
  const title = say(lesson.title);
  const load = () => { setFailed(false); void loadLesson(id).then(setText, () => setFailed(true)); };
  useEffect(load, [id]);
  // Al volver, sigue donde iba.
  useEffect(() => {
    if (!text || start.current < .05) return undefined;
    const timer = window.setTimeout(() => void content.current?.getScrollElement().then((box) => { const body = article.current; if (body) box.scrollTop = body.offsetTop + body.offsetHeight * start.current - box.clientHeight; }), 60);
    return () => window.clearTimeout(timer);
  }, [text]);
  const parts = useMemo(() => text ? [title, ...text.blocks.flatMap((block) => block.kind === 'list' ? [block.items.join('. ')] : [block.text])] : [], [text, title]);
  const keep = (changes: Partial<Omit<LessonState, 'id'>> = {}) => onSave(id, { at: new Date().toISOString(), place: place.current, ...changes });
  const leave = useRef(keep);
  leave.current = keep;
  const noteRef = useRef(note);
  noteRef.current = note;
  useIonViewWillLeave(() => { narrator.stop(); const written = noteRef.current.trim(); if (place.current > .05 || written || state) leave.current({ note: written || undefined }); });
  const scroll = () => void content.current?.getScrollElement().then((box) => {
    const body = article.current;
    if (!body) return;
    const now = Math.min(1, Math.max(0, (box.scrollTop + box.clientHeight - body.offsetTop) / body.offsetHeight));
    if (bar.current) bar.current.style.transform = `scaleX(${now})`;
    place.current = Math.max(place.current, now);
  });
  // Lo que se oye se queda a la vista.
  useEffect(() => {
    if (audio.state === 'playing') article.current?.querySelector(`[data-part="${audio.index}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (audio.state === 'ended') place.current = 1;
  }, [audio.state, audio.index]);
  const finish = () => { place.current = 1; keep({ done: state?.done ?? new Date().toISOString(), note: note.trim() || undefined }); workoutHaptics.done(); };
  const next = nextLesson(id, lessons);
  let part = 0;
  return <IonPage className="app-page"><IonContent fullscreen ref={content} scrollEvents onIonScroll={scroll}><main className="page-shell sub-page lesson-page" style={{ '--tone': SUBJECTS[lesson.subject].tone } as React.CSSProperties}>
    <NavBar title={<span className="lesson-place">{SUBJECTS[lesson.subject].label}</span>} back="/social?ver=aprende"><button type="button" aria-label={state?.saved ? 'Quitar de guardadas' : 'Guardar'} aria-pressed={Boolean(state?.saved)} onClick={() => { keep({ saved: !state?.saved }); workoutHaptics.tap(); toastSay(state?.saved ? 'Ya no está en guardadas.' : 'Guardada.'); }}><IonIcon icon={state?.saved ? bookmark : bookmarkOutline} /></button></NavBar>
    <div className="lesson-progress" aria-hidden="true"><span ref={bar} /></div>
    {!text ? failed ? <LoadError text="Revisa tu conexión e inténtalo de nuevo." onRetry={load} /> : <Skeleton tall /> : <>
      <article ref={article} className={`lesson-text${listening ? ' is-listening' : ''}`} translate="no">
        <h1 data-part={part} className={listening && audio.index === part ? 'is-now' : ''}>{title}</h1>
        <p className="lesson-by">{t`${lesson.minutes} min`}{lesson.book && <> · {t`Síntesis propia de ${translate(lesson.book)}`}</>}</p>
        {canNarrate && !listening && <button type="button" className="lesson-listen" onClick={() => void narrator.play(parts, 0, title, speed).catch(() => toastSay(t`No pudimos reproducir el audio.`))}><IonIcon icon={headsetOutline} />{t`Escuchar`}</button>}
        {text.blocks.map((block, index) => {
          part += 1;
          const props = { 'data-part': part, className: listening && audio.index === part ? 'is-now' : '' };
          return block.kind === 'list' ? <ul key={index} {...props}>{block.items.map((item) => <li key={item}>{item}</li>)}</ul> : block.kind === 'title' ? <h2 key={index} {...props}>{block.text}</h2> : block.kind === 'idea' ? <blockquote key={index} {...props}>{block.text}</blockquote> : <p key={index} {...props}>{block.text}</p>;
        })}
      </article>
      <section className="lesson-quiz"><h2 translate="no">{text.question}</h2>{text.answers.map((item, index) => <button type="button" key={item.text} translate="no" disabled={answer !== null} className={answer === null ? '' : item.right ? 'is-right' : answer === index ? 'is-wrong' : 'is-off'} onClick={() => { setAnswer(index); if (item.right) workoutHaptics.done(); else workoutHaptics.tap(); }}>{item.text}{answer !== null && (item.right || answer === index) && <IonIcon icon={item.right ? checkmarkCircle : closeCircle} />}</button>)}
        {answer !== null && <p role="status">{text.answers[answer].right ? 'Correcto.' : 'Casi. La respuesta correcta quedó marcada.'}</p>}</section>
      <section className="lesson-practice"><h2>Ponlo en práctica</h2><p translate="no">{text.practice}</p></section>
      <label className="lesson-note"><strong>Tu nota</strong><textarea value={note} maxLength={600} rows={3} placeholder="Lo que te quieres llevar. Sólo tú la ves." onChange={(event) => setNote(event.target.value)} onBlur={() => { if (note.trim() !== (state?.note ?? '')) keep({ note: note.trim() || undefined }); }} /></label>
      <button type="button" className={`pill-button lesson-finish${state?.done ? '' : ' is-primary'}`} disabled={Boolean(state?.done)} onClick={finish}>{state?.done ? <><IonIcon icon={checkmarkCircle} />Leída</> : 'Terminé'}</button>
      <section className="lesson-sources"><h2>Fuentes</h2><ul>{lesson.sources.map((source) => <li key={source.text}>{source.url ? <button type="button" onClick={() => openLink(source.url!)}><span>{source.text}</span><IonIcon icon={openOutline} /></button> : <span>{source.text}</span>}</li>)}</ul>
        <p>Texto escrito por VITAMATE con apoyo de inteligencia artificial a partir de estas fuentes. {lesson.book && 'Si te interesó, vale la pena leer la obra completa. '}Es información general y no sustituye asesoría profesional.</p></section>
      {state?.done && next && <Link to={`/aprende/${next.id}`} replace className="lesson-next"><small>Sigue</small><strong translate="no">{say(next.title)}</strong><span translate="no">{say(next.hook)}</span></Link>}
    </>}
  </main></IonContent>
    {listening && <div className="lesson-player" role="group" aria-label="Audio"><button type="button" aria-label="Velocidad" onClick={() => { const value = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(value); narrator.speed(value); }}><b translate="no">{speed}×</b></button><button type="button" aria-label="Párrafo anterior" onClick={() => narrator.seek(audio.index - 1)}><IonIcon icon={playSkipBack} /></button><button type="button" className="is-main" aria-label={audio.state === 'playing' ? 'Pausar' : 'Reproducir'} onClick={() => audio.state === 'playing' ? narrator.pause() : narrator.resume()}><IonIcon icon={audio.state === 'playing' ? pause : play} /></button><button type="button" aria-label="Párrafo siguiente" onClick={() => narrator.seek(audio.index + 1)}><IonIcon icon={playSkipForward} /></button><button type="button" aria-label="Detener" onClick={() => narrator.stop()}><IonIcon icon={closeCircle} /></button></div>}
    {toast}</IonPage>;
}
