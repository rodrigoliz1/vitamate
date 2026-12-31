import { useState, type CSSProperties, type ReactNode } from 'react';
import { IonContent, IonIcon, IonPage } from '@ionic/react';
import { checkmarkCircle, chevronForward, flagOutline, flame, lockClosedOutline, ribbonOutline, settingsOutline, shieldHalfOutline, statsChartOutline, trophyOutline } from 'ionicons/icons';
import { Link, Redirect, useHistory, useParams } from 'react-router-dom';
import { dueConcepts, learnGoalProgress, LEARN_RULES, leagueOf, levelOf, masteryShare, missionsOf, nextLessonOf, recommend, streakOf, t, type AcademyId, type Course, type LearnProfile } from '@vitamate/domain';
import { ACADEMIES, academyOf } from '@vitamate/domain/learn-content';
import { NavBar } from '../social/page';
import { AcademyIcon } from './art';
import { learnActions, useLearn, type LearnState } from './store';
import './vitalearn.css';

export interface LearnProps { userId: string | null }
export const tone = (academy: AcademyId) => ({ '--vl': academyOf(academy).color }) as CSSProperties;
export const STATUS_NOTE: Record<Course['status'], string> = { beta: 'Versión de prueba: redactado con fuentes, sin revisión de una persona especialista.', published: 'Contenido revisado.', draft: 'Borrador.', review: 'En revisión.', specialist_review: 'En revisión especializada.', unpublished: 'No disponible.' };

export function Shell({ title, back = '/vitalearn', actions, calm, children }: { title: string; back?: string; actions?: ReactNode; calm?: boolean; children: ReactNode }) {
  return <IonPage className="app-page"><IonContent fullscreen><main className={`page-shell sub-page vl${calm ? ' is-calm' : ''}`}><NavBar title={title} back={back}>{actions}</NavBar>{children}</main></IonContent></IonPage>;
}

export const Bar = ({ value, label }: { value: number; label: string }) => <span className="vl-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}><i style={{ transform: `scaleX(${Math.min(1, value)})` }} /></span>;

const share = (course: Course, state: LearnState) => {
  const lessons = course.units.flatMap((unit) => unit.lessons);
  return lessons.filter((lesson) => state.progress.lessons.has(lesson.id)).length / lessons.length;
};

const INTERESTS: Array<[AcademyId, string]> = [['nutrition', 'Aprender sobre nutrición'], ['body', 'Entender cómo funciona mi cuerpo'], ['training', 'Entrenar correctamente'], ['sleep', 'Mejorar mi descanso'], ['mind', 'Desarrollar hábitos saludables y bienestar emocional'], ['health', 'Aprender sobre salud preventiva'], ['women', 'Salud femenina']];

function Onboarding({ state }: { state: LearnState }) {
  const history = useHistory();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<LearnProfile>(state.profile);
  const change = (changes: Partial<LearnProfile>) => setDraft((now) => ({ ...now, ...changes }));
  const chip = (on: boolean, label: string, tap: () => void) => <button type="button" key={label} className="vl-choice" aria-pressed={on} onClick={tap}>{label}</button>;
  const finish = (diagnostic: boolean) => {
    const course = state.lib.courses.find((item) => draft.interests.includes(item.academy)) ?? state.lib.courses[0];
    learnActions.profile({ ...draft, onboarded: true, activeCourse: course?.id ?? '' });
    if (diagnostic) history.push('/vitalearn/estudiar/diagnostico/inicio');
  };
  const steps: ReactNode[] = [
    <><h2>¿Qué te gustaría aprender?</h2><p className="vl-muted">Puedes elegir varias.</p>{INTERESTS.map(([id, label]) => chip(draft.interests.includes(id), label, () => change({ interests: draft.interests.includes(id) ? draft.interests.filter((item) => item !== id) : [...draft.interests, id] })))}</>,
    <><h2>¿Cuánto sabes del tema?</h2>{([[1, 'Voy empezando'], [2, 'Sé lo básico'], [3, 'Ya sé bastante']] as const).map(([value, label]) => chip(draft.knowledge === value, label, () => change({ knowledge: value })))}</>,
    <><h2>¿Cuánto tiempo al día?</h2><p className="vl-muted">Es una meta orientativa; la cambias cuando quieras.</p>{[5, 10, 15, 20].map((value) => chip(draft.goal.kind === 'minutes' && draft.goal.value === value, t`${value} minutos`, () => change({ goal: { kind: 'minutes', value } })))}{chip(draft.goal.kind === 'off', 'Sin meta', () => change({ goal: { kind: 'off', value: 0 } }))}</>,
    <><h2>¿Cómo aprendes mejor?</h2>{([['exercises', 'Con ejercicios'], ['reading', 'Con lecturas breves'], ['visual', 'Con ejemplos visuales'], ['mixed', 'Una combinación']] as const).map(([value, label]) => chip(draft.format === value, label, () => change({ format: value })))}</>,
    <><h2>¿Quieres un recordatorio?</h2><p className="vl-muted">Un aviso tranquilo, solo los días que no hayas estudiado.</p>{chip(!draft.reminder, 'No, gracias', () => change({ reminder: '' }))}{['08:00', '13:00', '20:00'].map((value) => chip(draft.reminder === value, t`Sí, a las ${value}`, () => change({ reminder: value })))}</>,
  ];
  return <>
    <Bar value={(step + 1) / (steps.length + 1)} label="Avance" />
    <section className="vl-step">{steps[step] ?? <><h2>¿Hacemos una prueba rápida?</h2><p>Doce preguntas para no hacerte repetir lo que ya sabes. No es un diagnóstico de salud y puedes saltarla.</p><button type="button" className="vl-main" onClick={() => finish(true)}>Hacer la prueba</button><button type="button" className="vl-quiet" onClick={() => finish(false)}>Empezar desde el principio</button></>}</section>
    {step < steps.length && <div className="vl-row">{step > 0 && <button type="button" className="vl-quiet" onClick={() => setStep(step - 1)}>Atrás</button>}<button type="button" className="vl-main" disabled={step === 0 && !draft.interests.length} onClick={() => setStep(step + 1)}>Continuar</button></div>}
  </>;
}

export function LearnHome({ userId }: LearnProps) {
  const state = useLearn(userId);
  const { lib, progress, profile, today } = state;
  // La bienvenida y el inicio comparten la misma pantalla: si cada una trajera la suya, Ionic la dejaría en blanco al pasar de una a otra.
  if (!profile.onboarded) return <Shell title="VITALEARN" back="/social?ver=aprende"><Onboarding state={state} /></Shell>;
  const streak = streakOf(progress.days.keys(), today);
  const goal = learnGoalProgress(profile, progress, today);
  const league = leagueOf(progress.weeks, today);
  const due = dueConcepts(progress, today).length;
  const next = recommend(lib, progress, profile, today);
  const main = next.find((item) => item.kind !== 'review');
  const lesson = main?.kind === 'lesson' ? lib.lessons.get(main.ref) : undefined;
  const exam = main?.kind === 'exam' ? lib.courses.find((course) => course.id === main.ref) : undefined;
  const active = lesson?.course ?? exam;
  return <Shell title="VITALEARN" back="/social?ver=aprende" calm={profile.calm} actions={<Link to="/vitalearn/ajustes" aria-label="Ajustes de VITALEARN" className="vl-icon"><IonIcon icon={settingsOutline} /></Link>}>
    {active && <Link className="vl-hero" style={tone(active.academy)} to={lesson ? `/vitalearn/estudiar/leccion/${lesson.lesson.id}` : `/vitalearn/estudiar/examen-curso/${active.id}`}>
      <small>{state.drafts[lesson?.lesson.id ?? ''] ? 'Sigue donde te quedaste' : progress.lessons.size ? 'Continuar aprendiendo' : 'Empieza aquí'}</small>
      <strong translate="no">{lesson?.lesson.title ?? 'Evaluación final'}</strong>
      <span translate="no">{active.title}</span>
      <Bar value={share(active, state)} label="Progreso del curso" />
    </Link>}
    <Link to="/vitalearn/progreso" className="vl-stats">
      <span><IonIcon icon={flame} className={streak.today ? 'is-lit' : ''} /><b>{streak.current}</b><small>{streak.current === 1 ? 'día de racha' : 'días de racha'}</small></span>
      <span><b>{progress.xp}</b><small>VITA XP</small></span>
      <span><b>{goal ? `${goal.done}/${goal.target}` : '—'}</b><small>{profile.goal.kind === 'lessons' ? 'lecciones hoy' : profile.goal.kind === 'concepts' ? 'conceptos hoy' : 'minutos hoy'}</small></span>
    </Link>
    {goal && <Bar value={goal.fraction} label="Meta de hoy" />}
    {due > 0 && <Link to="/vitalearn/estudiar/repaso/repaso" className="vl-card is-review"><IonIcon icon={shieldHalfOutline} /><span><strong>Repaso inteligente</strong><small>{t`${due} conceptos para repasar hoy`}</small></span><IonIcon icon={chevronForward} /></Link>}
    <section><h2>Academias</h2><div className="vl-academies">{ACADEMIES.map((academy) => {
      const count = lib.courses.filter((course) => course.academy === academy.id).length;
      const level = levelOf(progress.byAcademy[academy.id]);
      return <Link key={academy.id} to={`/vitalearn/academia/${academy.id}`} style={tone(academy.id)} className={count ? '' : 'is-soon'}><i><AcademyIcon id={academy.id} /></i><strong translate="no">{academy.name}</strong><small>{count ? t`${level.name} · ${progress.byAcademy[academy.id]} XP` : 'En preparación'}</small></Link>;
    })}</div></section>
    <section><h2>Misiones de la semana</h2><p className="vl-muted">Opcionales. No pasa nada si no las haces.</p>{missionsOf(progress, today).map((mission) => <div key={mission.id} className="vl-mission"><span>{mission.name}</span><small>{mission.done}/{mission.target}</small><Bar value={mission.done / mission.target} label={mission.name} /></div>)}</section>
    <nav className="vl-links" aria-label="Más de VITALEARN">
      <Link to="/vitalearn/progreso"><IonIcon icon={statsChartOutline} />Progreso y logros</Link>
      <Link to="/vitalearn/liga"><IonIcon icon={trophyOutline} />{t`Liga ${LEARN_RULES.leagues[league.tier]}`}</Link>
    </nav>
    {state.pending > 0 && <p className="vl-muted" role="status">{state.online === 'offline' ? 'Sin conexión: tu avance está guardado aquí y se copiará después.' : 'Guardando en tu cuenta…'}</p>}
  </Shell>;
}

export function AcademyPage({ userId }: LearnProps) {
  const { id } = useParams<{ id: string }>();
  const state = useLearn(userId);
  const academy = ACADEMIES.find((item) => item.id === id);
  if (!academy) return <Redirect to="/vitalearn" />;
  const courses = state.lib.courses.filter((course) => course.academy === academy.id);
  return <Shell title={academy.theme} calm={state.profile.calm}>
    <header className="vl-banner" style={tone(academy.id)}><AcademyIcon id={academy.id} size={40} /><div><h2 translate="no">{academy.name}</h2>{courses.length > 0 && <small>{t`${levelOf(state.progress.byAcademy[academy.id]).name} · ${state.progress.byAcademy[academy.id]} XP`}</small>}</div></header>
    {courses.map((course) => <Link key={course.id} to={`/vitalearn/curso/${course.id}`} className="vl-card" style={tone(course.academy)}><span><strong translate="no">{course.title}</strong><small translate="no">{course.description}</small><Bar value={share(course, state)} label="Progreso del curso" /></span><IonIcon icon={chevronForward} /></Link>)}
    {academy.id === 'women' && <p className="vl-muted">Esta academia no lee nada de VITACYCLE. Sus cursos son solo educativos y esperan revisión especializada.</p>}
    <section><h2>En preparación</h2><ul className="vl-soon">{academy.soon.map((name) => <li key={name}><IonIcon icon={lockClosedOutline} />{name}</li>)}</ul></section>
  </Shell>;
}

export function CoursePage({ userId }: LearnProps) {
  const { id } = useParams<{ id: string }>();
  const state = useLearn(userId);
  const course = state.lib.courses.find((item) => item.id === id);
  if (!course) return <Redirect to="/vitalearn" />;
  const { progress, today } = state;
  const next = nextLessonOf(course, progress);
  const finished = progress.courses.has(course.id);
  const final = progress.exams.get(`course:${course.id}`);
  const minutes = course.units.flatMap((unit) => unit.lessons).reduce((sum, lesson) => sum + lesson.minutes, 0);
  const due = new Set(dueConcepts(progress, today).map((item) => item.concept));
  let number = 0;
  return <Shell title={academyOf(course.academy).theme} back={`/vitalearn/academia/${course.academy}`} calm={state.profile.calm}>
    <header className="vl-banner" style={tone(course.academy)}><AcademyIcon id={course.academy} size={40} /><div><h2 translate="no">{course.title}</h2><small>{t`${course.units.length} unidades · ${minutes} min`}</small></div></header>
    <p translate="no">{course.description}</p>
    <Bar value={share(course, state)} label="Progreso del curso" />
    <p className="vl-note">{STATUS_NOTE[course.status]}{course.language === 'es' && ' Este curso está en español.'}</p>
    <div className="vl-row"><Link className="vl-quiet" to={`/vitalearn/tarjetas/${course.id}`}>Tarjetas</Link><Link className="vl-quiet" to={`/vitalearn/estudiar/practica/${course.id}`}>Práctica libre</Link></div>
    <div className="vl-climb" style={tone(course.academy)}>
      {course.units.map((unit, index) => {
        const exam = progress.exams.get(`unit:${unit.id}`);
        return <section key={unit.id} aria-label={unit.title}>
          <header><small>{t`Tramo ${index + 1}`}</small><h3 translate="no">{unit.title}</h3><p translate="no">{unit.description}</p></header>
          <ol>{unit.lessons.map((lesson, step) => {
            number += 1;
            const done = progress.lessons.has(lesson.id);
            const review = done && lesson.concepts.some((concept) => due.has(concept.id));
            const known = lesson.concepts.reduce((sum, concept) => sum + masteryShare(progress.mastery.get(concept.id)?.box ?? 0), 0) / lesson.concepts.length;
            return <li key={lesson.id} style={{ '--rise': step } as CSSProperties}><Link to={`/vitalearn/estudiar/leccion/${lesson.id}`} className={`${done ? 'is-done' : ''}${lesson.id === next?.id ? ' is-next' : ''}${review ? ' is-review' : ''}`}>
              <i aria-hidden="true">{done ? <IonIcon icon={checkmarkCircle} /> : number}</i>
              <span><strong translate="no">{lesson.title}</strong><small>{done ? review ? 'Toca repasar' : t`Dominio estimado ${Math.round(known * 100)} %` : lesson.id === next?.id ? t`Sigue · ${lesson.minutes} min` : t`${lesson.minutes} min`}</small></span>
            </Link></li>;
          })}</ol>
          <Link className={`vl-gate${exam?.passed ? ' is-done' : ''}`} to={`/vitalearn/estudiar/examen-unidad/${unit.id}`}><IonIcon icon={exam?.passed ? checkmarkCircle : flagOutline} /><span>Evaluación del tramo{exam && <small>{t`Mejor resultado ${Math.round(exam.best * 100)} %`}</small>}</span></Link>
        </section>;
      })}
      <Link className={`vl-summit${finished ? ' is-done' : ''}`} to={finished ? `/vitalearn/certificado/${course.id}` : `/vitalearn/estudiar/examen-curso/${course.id}`}><IonIcon icon={ribbonOutline} /><strong>{finished ? 'Ver mi reconocimiento' : 'Cima: evaluación final'}</strong><small>{final ? t`Mejor resultado ${Math.round(final.best * 100)} %` : t`Se aprueba con ${LEARN_RULES.pass * 100} %`}</small></Link>
    </div>
    <section className="vl-sources"><h2>Fuentes</h2><ul>{course.sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer" translate="no">{source.title}</a></li>)}</ul><p className="vl-muted">{t`Consultadas y redactadas el ${course.reviewedOn}. Versión ${course.version}.`} Texto propio escrito con apoyo de inteligencia artificial. Es educación general, no una consulta.</p></section>
  </Shell>;
}
