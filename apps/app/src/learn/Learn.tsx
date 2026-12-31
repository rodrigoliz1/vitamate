import { useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { Link } from 'react-router-dom';
import { bookmark, bookOutline, checkmarkCircle, chevronForward, headsetOutline, playSharp } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { localDateKey, t, uiLanguage } from '@vitamate/domain';
import type { LessonState } from '../data/localRepository';
import { findLesson, LESSONS, lessonOfDay, ROUTES, say, SUBJECTS, VIDEOS, type Lesson, type Subject } from './catalog';
import { GamesDoor } from '../games/Door';
import { LearnDoor } from '../vitalearn/Door';
import { LingoDoor } from '../vitalingo/Door';
import './learn.css';

export const openLink = (url: string): void => { if (Capacitor.isNativePlatform()) void Browser.open({ url }).catch(() => undefined); else window.open(url, '_blank', 'noopener,noreferrer'); };
const tone = (subject: Subject) => ({ '--tone': SUBJECTS[subject].tone }) as React.CSSProperties;

function Row({ lesson, state }: { lesson: Lesson; state?: LessonState }) {
  return <Link to={`/aprende/${lesson.id}`} className="lesson-row" style={tone(lesson.subject)}><i aria-hidden="true" /><span><small>{SUBJECTS[lesson.subject].label}</small><strong translate="no">{say(lesson.title)}</strong><em>{state?.done ? 'Leída' : state && state.place > .05 ? t`Vas en ${Math.round(state.place * 100)} %` : t`${lesson.minutes} min`}{lesson.book && <span> · {lesson.book}</span>}</em></span>
    {state?.done ? <IonIcon className="is-done" icon={checkmarkCircle} aria-hidden="true" /> : state?.saved ? <IonIcon icon={bookmark} aria-hidden="true" /> : <IonIcon icon={chevronForward} aria-hidden="true" />}</Link>;
}

/** Lecturas cortas, para leer u oír. */
export function Learn({ lessons }: { lessons: LessonState[] }) {
  const [filter, setFilter] = useState<Subject | 'all' | 'saved'>('all');
  const byId = useMemo(() => new Map(lessons.map((item) => [item.id, item])), [lessons]);
  const today = lessonOfDay(localDateKey(), lessons);
  const open = lessons.find((item) => !item.done && item.place > .05 && item.id !== today.id && findLesson(item.id));
  const read = lessons.filter(({ id, done }) => done && findLesson(id)).length;
  const saved = lessons.filter(({ id, saved: kept }) => kept && findLesson(id));
  const list = filter === 'all' ? LESSONS : filter === 'saved' ? saved.map(({ id }) => findLesson(id)!) : LESSONS.filter(({ subject }) => subject === filter);
  const videos = VIDEOS.filter(({ subject }) => filter === 'all' || subject === filter);
  return <div className="learn">
    <LingoDoor />
    <LearnDoor />
    <Link to={`/aprende/${today.id}`} className="learn-today" style={tone(today.subject)}><small>Lectura de hoy · {SUBJECTS[today.subject].label}</small><strong translate="no">{say(today.title)}</strong><p translate="no">{say(today.hook)}</p><span>{byId.get(today.id)?.done ? <><IonIcon icon={checkmarkCircle} />Ya la leíste</> : <><IonIcon icon={bookOutline} />{t`${today.minutes} min`}<IonIcon icon={headsetOutline} />También en audio</>}</span></Link>
    <GamesDoor />
    {open && <section><h2>Sigue donde te quedaste</h2><Row lesson={findLesson(open.id)!} state={open} /></section>}
    <section><h2>Rutas</h2><div className="learn-routes">{ROUTES.map((route) => {
      const done = route.lessons.filter((id) => byId.get(id)?.done).length;
      const next = route.lessons.find((id) => !byId.get(id)?.done) ?? route.lessons[0];
      return <Link key={route.id} to={`/aprende/${next}`} style={tone(findLesson(route.lessons[0])!.subject)}><strong translate="no">{say(route.title)}</strong><small translate="no">{say(route.hook)}</small><span aria-label={t`${done} de ${route.lessons.length} leídas`}>{route.lessons.map((id) => <i key={id} className={byId.get(id)?.done ? 'is-done' : ''} />)}</span></Link>;
    })}</div></section>
    <section><header className="learn-head"><h2>Elige un tema</h2>{read > 0 && <span>{t`${read} de ${LESSONS.length} leídas`}</span>}</header>
      <div className="learn-filters" role="group" aria-label="Temas">{(['all', ...(saved.length ? ['saved'] : []), ...Object.keys(SUBJECTS)] as Array<Subject | 'all' | 'saved'>).map((id) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{id === 'all' ? 'Todo' : id === 'saved' ? 'Guardadas' : SUBJECTS[id].label}</button>)}</div>
      <div className="lesson-list">{list.map((lesson) => <Row key={lesson.id} lesson={lesson} state={byId.get(lesson.id)} />)}</div></section>
    {videos.length > 0 && <section><h2>Videos que valen la pena</h2><p className="learn-note">Se abren en YouTube, en el canal de quien los hizo.{uiLanguage() === 'es' && ' Están en inglés.'}</p><div className="learn-videos">{videos.map((video) => <button type="button" key={video.id} style={tone(video.subject)} onClick={() => openLink(`https://www.youtube.com/watch?v=${video.id}`)}><i><IonIcon icon={playSharp} /></i><span><strong translate="no">{video.title}</strong><small translate="no">{video.by}</small></span></button>)}</div></section>}
    <p className="learn-note">Las síntesis son nuestras y citan su fuente. No sustituyen al libro ni la consulta con una persona profesional.</p>
  </div>;
}

/** En Hoy: una sola lectura al día. */
export function TodayLesson({ lessons }: { lessons: LessonState[] }) {
  const lesson = lessonOfDay(localDateKey(), lessons);
  const done = lessons.find(({ id }) => id === lesson.id)?.done;
  return <Link to={`/aprende/${lesson.id}`} className="today-lesson" style={tone(lesson.subject)}><IonIcon icon={done ? checkmarkCircle : bookOutline} /><span><small>{done ? 'Lectura de hoy, terminada' : t`Lectura de hoy · ${lesson.minutes} min`}</small><strong translate="no">{say(lesson.title)}</strong></span><IonIcon icon={chevronForward} /></Link>;
}
