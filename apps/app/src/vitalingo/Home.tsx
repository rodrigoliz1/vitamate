import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IonContent, IonIcon, IonPage, useIonRouter, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { albums, barbell, bookOutline, chatbubbles, checkmark, chevronDown, library, lockClosed, mic, ribbon, star, storefront, trophy, chatbubbleEllipses, bandage, gitBranch } from 'ionicons/icons';
import { Link, useHistory } from 'react-router-dom';
import { t, uiLanguage } from '@vitamate/domain';
import { courseLangs, LINGO_LANG_IDS, LINGO_LANGS, LINGO_LEVELS, lingoMistakes, LINGO_NODES, LINGO_QUESTS, LINGO_RULES, lingoDue, lingoNext, lingoUnits, type LingoCourseId, type LingoLang, type LingoProfile } from '@vitamate/domain/lingo';
import { NavBar } from '../social/page';
import { Pico } from './Pico';
import { slideTo } from './slide';
import { useVoices } from './useVoices';
import { lingoActions, useLingo, type LingoState } from './store';
import './vitalingo.css';

export interface LingoProps { userId: string | null; /** Con Premium las vidas no se acaban. */ premium?: boolean; onPremium?(): void }
export const nameOf = (course: LingoCourseId) => LINGO_LANGS[courseLangs(course).to][uiLanguage()];
export const flagOf = (course: LingoCourseId) => LINGO_LANGS[courseLangs(course).to].flag;
export const unitTitle = (title: [string, string]) => title[uiLanguage() === 'en' ? 1 : 0];

export function Shell({ title, back = '/vitalingo', actions, children }: { title: string; back?: string; actions?: ReactNode; children: ReactNode }) {
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page lg"><NavBar title={title} back={back}>{actions}</NavBar>{children}</main></IonContent></IonPage>;
}

/** Racha, gemas y vidas, siempre a la vista. */
export function Counters({ state, premium }: { state: LingoState; premium?: boolean }) {
  const { progress, profile, today } = state;
  return <div className="lg-counters">
    <Link to="/vitalingo/idiomas" aria-label={t`Idioma: ${nameOf(profile.course)}`}><span translate="no">{flagOf(profile.course)}</span></Link>
    <Link to="/vitalingo/perfil" className={progress.days.has(today) ? 'is-lit' : ''} aria-label={t`Racha: ${progress.streak}`}><span aria-hidden="true">🔥</span>{progress.streak}</Link>
    <Link to="/vitalingo/tienda" aria-label={t`Gemas: ${progress.gems}`}><span aria-hidden="true">💎</span>{progress.gems}</Link>
    <Link to="/vitalingo/tienda" aria-label={premium ? 'Vidas infinitas' : t`Vidas: ${progress.hearts}`}><span aria-hidden="true">❤️</span>{premium ? '∞' : progress.hearts}</Link>
  </div>;
}

/** Nombre de un idioma en el idioma de la app, como va dentro de una frase. */
export const langName = (lang: LingoLang) => uiLanguage() === 'en' ? LINGO_LANGS[lang].en : LINGO_LANGS[lang].es.toLowerCase();
/** Un curso ya tiene nivel cuando se hizo (o se saltó) su examen, o ya se avanzó en él. */
export const isPlaced = (state: LingoState, course: LingoCourseId) => Boolean(state.profile.placed?.includes(course) || state.progress.courses.get(course)?.done.size);
export const markPlaced = (placed: LingoCourseId[] | undefined, course: LingoCourseId) => lingoActions.profile({ placed: [...new Set([...(placed ?? []), course])] });

/** «Yo hablo» y «quiero aprender»: cualquier pareja de idiomas. */
export function CoursePicker({ value, onPick }: { value: LingoCourseId; onPick(course: LingoCourseId): void }) {
  const [from, setFrom] = useState(courseLangs(value).from);
  useEffect(() => setFrom(courseLangs(value).from), [value]);
  return <div className="lg-course">
    <h3>Yo hablo</h3>
    <div className="lg-from" role="group" aria-label="Yo hablo">{LINGO_LANG_IDS.map((lang) => <button type="button" key={lang} aria-pressed={from === lang} onClick={() => setFrom(lang)}><span aria-hidden="true">{LINGO_LANGS[lang].flag}</span><span translate="no" lang={lang}>{LINGO_LANGS[lang].native}</span></button>)}</div>
    <h3>Quiero aprender</h3>
    <div className="lg-picker">{LINGO_LANG_IDS.filter((lang) => lang !== from).map((to) => <button type="button" key={to} aria-pressed={value === `${from}-${to}`} onClick={() => onPick(`${from}-${to}`)}>
      <span translate="no">{LINGO_LANGS[to].flag}</span><strong translate="no">{LINGO_LANGS[to][uiLanguage()]}</strong><small translate="no">{uiLanguage() === 'en' ? 'from' : 'desde'} {langName(from)}</small></button>)}</div>
  </div>;
}

/** Cambiar de curso. Uno nuevo empieza por su examen de ubicación. */
export function LingoLanguages({ userId }: LingoProps) {
  const state = useLingo(userId);
  const history = useHistory();
  const { profile, progress } = state;
  const pick = (course: LingoCourseId) => {
    lingoActions.profile({ course });
    history.push(isPlaced(state, course) ? '/vitalingo' : '/vitalingo/ubicacion');
  };
  const mine = [...new Set([profile.course, ...(profile.placed ?? []), ...[...progress.courses].filter(([, course]) => course.done.size).map(([id]) => id)])];
  return <Shell title="Idiomas">
    <section><h2>Tus cursos</h2><div className="lg-mine-courses">{mine.map((course) => <button type="button" key={course} aria-pressed={profile.course === course} onClick={() => pick(course)}>
      <span translate="no" aria-hidden="true">{flagOf(course)}</span><p><strong translate="no">{nameOf(course)}</strong><small translate="no">{uiLanguage() === 'en' ? 'from' : 'desde'} {langName(courseLangs(course).from)}</small></p></button>)}</div></section>
    <section><h2>Empezar otro</h2><p className="lg-muted">Cada curso nuevo empieza con un examen para ponerte en tu nivel.</p><CoursePicker value={profile.course} onPick={pick} /></section>
    <p className="lg-note">Versión beta: las lecciones todavía no las revisa una persona nativa de cada idioma. La voz es la de tu teléfono.</p>
  </Shell>;
}

function Onboarding({ state }: { state: LingoState }) {
  const history = useHistory();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<LingoProfile>(state.profile);
  const change = (changes: Partial<LingoProfile>) => setDraft((now) => ({ ...now, ...changes }));
  const choice = (on: boolean, label: string, tap: () => void) => <button type="button" key={label} className="lg-choice" aria-pressed={on} onClick={tap}>{label}</button>;
  const finish = (test: boolean) => {
    lingoActions.profile({ ...draft, onboarded: true, ...(test ? {} : { placed: [...new Set([...(draft.placed ?? []), draft.course])] }) });
    if (test) history.push('/vitalingo/ubicacion');
  };
  const steps: ReactNode[] = [
    <><h2>¿Qué idioma quieres aprender?</h2><CoursePicker value={draft.course} onPick={(course) => change({ course })} /><p className="lg-muted" translate="no">{flagOf(draft.course)} {nameOf(draft.course)} · {uiLanguage() === 'en' ? 'from' : 'desde'} {langName(courseLangs(draft.course).from)}</p></>,
    <><h2>¿Para qué lo quieres?</h2>{['Viajar', 'Trabajo o estudios', 'Hablar con gente', 'Entrenar la mente', 'Por gusto'].map((reason) => choice(draft.reason === reason, reason, () => change({ reason })))}</>,
    <><h2>Tu meta diaria</h2>{([[10, 'Tranquila'], [20, 'Normal'], [30, 'Seria'], [50, 'Intensa']] as const).map(([goal, label]) => choice(draft.goal === goal, t`${label}: ${goal} XP al día`, () => change({ goal })))}</>,
    <><h2>¿Quieres un recordatorio?</h2>{choice(!draft.reminder, 'No, gracias', () => change({ reminder: '' }))}{['08:00', '13:00', '20:00'].map((value) => choice(draft.reminder === value, t`Sí, a las ${value}`, () => change({ reminder: value })))}</>,
    <><h2>¿Desde dónde empiezas?</h2><p className="lg-muted">El examen sube de nivel mientras aciertes y abre las unidades que ya dominas.</p><button type="button" className="lg-main" onClick={() => finish(true)}>Hacer mi examen de ubicación</button><button type="button" className="lg-quiet" onClick={() => finish(false)}>Nunca lo he estudiado: empezar de cero</button></>,
  ];
  return <>
    <div className="lg-hello"><Pico mood={step ? 'idle' : 'happy'} size={110} /><p>{step === 0 ? '¡Hola! Soy Pico. Vamos a aprender un idioma poquito a poco.' : 'Muy bien. Una pregunta más.'}</p></div>
    <section className="lg-step">{steps[step]}</section>
    <div className="lg-row">{step > 0 && <button type="button" className="lg-quiet" onClick={() => setStep(step - 1)}>Atrás</button>}{step < steps.length - 1 && <button type="button" className="lg-main" onClick={() => setStep(step + 1)}>Continuar</button>}</div>
  </>;
}

const ICONS = [star, star, chatbubbleEllipses, mic, trophy];
const BEND = [0, 46, 68, 46, 0, -46, -68, -46];

export function LingoHome({ userId, premium }: LingoProps) {
  const state = useLingo(userId);
  const { progress, profile, today } = state;
  const [open, setOpen] = useState('');
  const current = useRef<HTMLButtonElement>(null);
  const units = lingoUnits(profile.course);
  const done = progress.courses.get(profile.course)?.done;
  const next = lingoNext(profile.course, progress);
  const due = lingoDue(profile.course, progress, today).length;
  const wrong = lingoMistakes(profile.course, progress).length;
  const legend = progress.courses.get(profile.course)?.legend;
  const at = units.find((unit) => unit.id === next?.unit)?.level ?? 'C2';
  // Sólo se dibuja el nivel en curso; los demás se abren al tocarlos.
  const [shown, setShown] = useState<string | null>(null);
  const level = shown ?? at;
  // Las frases de la siguiente lección se preparan desde aquí, sin abrir el audio.
  const coming = units.find((unit) => unit.id === next?.unit);
  useVoices(courseLangs(profile.course).to, coming ? [...coming.words, ...coming.phrases].map((item) => item.to[0]) : [], [], false);
  const router = useIonRouter();
  // Al entrar se ve primero el inicio y el camino baja solo hasta la siguiente lección. Al volver de una, sigue desde donde estabas.
  const stop = useRef<() => void>(() => undefined);
  // Sin lecciones y sin examen, lo siguiente está arriba: elegir por dónde empezar.
  const fresh = !progress.courses.get(profile.course)?.lessons && !isPlaced(state, profile.course);
  const guide = useCallback((fromTop: boolean) => { stop.current(); setShown(null); if (!fresh) stop.current = slideTo(() => current.current, fromTop); }, [fresh]);
  useIonViewDidEnter(() => guide(!/^\/vitalingo\/./.test(router.routeInfo?.lastPathname ?? '')));
  useIonViewWillLeave(() => stop.current());
  const ready = useRef(`${profile.onboarded}:${profile.course}`);
  useEffect(() => { const now = `${profile.onboarded}:${profile.course}`; if (ready.current !== now) { ready.current = now; guide(true); } }, [profile.onboarded, profile.course, guide]);
  // La bienvenida y el inicio comparten la misma pantalla: si cada una trajera la suya, Ionic la dejaría en blanco al pasar de una a otra.
  if (!profile.onboarded) return <Shell title="VitaLingo" back="/hoy"><Onboarding state={state} /></Shell>;
  let position = 0;
  return <Shell title="VitaLingo" back="/hoy">
    <Counters state={state} premium={premium} />
    {!isPlaced(state, profile.course) && <section className="lg-note"><strong translate="no">{flagOf(profile.course)} {nameOf(profile.course)}</strong><p>¿Ya sabes algo? Haz el examen y empieza en tu nivel.</p><Link className="lg-main" to="/vitalingo/ubicacion">Hacer mi examen de ubicación</Link><button type="button" className="lg-link" onClick={() => markPlaced(profile.placed, profile.course)}>Empiezo de cero</button></section>}
    <div className={`lg-goal${progress.today.xp >= profile.goal ? ' is-done' : ''}`}><span>{progress.today.xp >= profile.goal ? t`¡Meta de hoy cumplida! ${progress.today.xp} XP` : t`Meta de hoy: ${progress.today.xp} de ${profile.goal} XP`}</span><i><b style={{ width: `${Math.min(100, progress.today.xp / profile.goal * 100)}%` }} /></i></div>
    <Link to="/vitalingo/perfil" className="lg-missions" aria-label="Misiones de hoy">{LINGO_QUESTS.map((quest, index) => { const value = Math.min(quest.goal, quest.value(progress.today)); return <span key={quest.id} className={value >= quest.goal ? 'is-done' : ''}><i aria-hidden="true">{value >= quest.goal ? '✅' : ['⚡', '📘', '🎯'][index]}</i><small translate="no">{quest[uiLanguage()]}</small><b>{value}/{quest.goal}</b></span>; })}</Link>
    <nav className="lg-tabs" aria-label="Secciones de VitaLingo">
      <Link to="/vitalingo/practica"><IonIcon icon={barbell} />Practicar{due > 0 && <b>{due}</b>}</Link>
      <Link to="/vitalingo/conversar"><IonIcon icon={chatbubbles} />Conversar</Link>
      <Link to="/vitalingo/historias"><IonIcon icon={albums} />Historias</Link>
      <Link to="/vitalingo/palabras"><IonIcon icon={library} />Palabras</Link>
      <Link to="/vitalingo/verbos"><IonIcon icon={gitBranch} />Verbos</Link>
      <Link to="/vitalingo/errores"><IonIcon icon={bandage} />Errores{wrong > 0 && <b>{wrong}</b>}</Link>
      <Link to="/vitalingo/liga"><IonIcon icon={trophy} />Liga</Link>
      <Link to="/vitalingo/tienda"><IonIcon icon={storefront} />Tienda</Link>
      <Link to="/vitalingo/perfil"><IonIcon icon={ribbon} />Logros</Link>
    </nav>
    {LINGO_LEVELS.map((stage) => {
      const list = units.filter((unit) => unit.level === stage.id);
      const complete = list.filter((unit) => LINGO_NODES.every((_, node) => done?.has(`${unit.id}:${node}`))).length;
      const expanded = level === stage.id;
      return <section key={stage.id} className="lg-stage">
        <button type="button" className={`lg-stage-head${expanded ? ' is-open' : ''}`} aria-expanded={expanded} onClick={() => setShown(expanded ? '' : stage.id)}>
          <b translate="no">{stage.id}</b><span><strong translate="no">{stage[uiLanguage()]}</strong><small>{t`${complete} de ${list.length} unidades`}</small><i><u style={{ width: `${complete / list.length * 100}%` }} /></i></span><IonIcon icon={chevronDown} /></button>
        {expanded && list.map((unit) => {
          const index = units.indexOf(unit);
          const whole = LINGO_NODES.every((_, node) => done?.has(`${unit.id}:${node}`));
          return <section key={unit.id} className={`lg-unit tone-${index % 4}`}>
            <header><span><small>{t`Unidad ${index + 1}`}</small><strong translate="no">{unit.icon} {unitTitle(unit.title)}</strong></span><Link to={`/vitalingo/guia/${unit.id}`} aria-label="Guía de la unidad"><IonIcon icon={bookOutline} /></Link></header>
            <ol>{LINGO_NODES.map((step, node) => {
              const key = `${unit.id}:${node}`;
              const finished = Boolean(done?.has(key));
              const now = next?.unit === unit.id && next.node === node;
              const bend = BEND[position++ % BEND.length];
              return <li key={key} style={{ transform: `translateX(${bend}px)` }}>
                {now && <span className="lg-here">Empieza</span>}
                <button type="button" ref={now ? current : undefined} className={finished ? 'is-done' : now ? 'is-now' : 'is-locked'} aria-expanded={open === key} aria-label={`${step[uiLanguage()]}${finished ? ', ' + t`terminada` : now ? '' : ', ' + t`bloqueada`}`} onClick={() => setOpen(open === key ? '' : key)}><IonIcon icon={finished ? checkmark : now ? ICONS[node] : lockClosed} /></button>
                {open === key && <div className="lg-pop" style={{ marginLeft: -bend }}>
                  <strong translate="no">{step[uiLanguage()]}</strong>
                  {finished || now ? <Link className="lg-main" to={`/vitalingo/leccion/${unit.id}/${node}`}>{progress.hearts === 0 && !premium ? 'Sin vidas: ver opciones' : finished ? t`Repetir: +${LINGO_RULES.xp.again} XP` : t`Empezar: +${LINGO_RULES.xp.lesson} XP`}</Link>
                    : <><p>Termina el nivel anterior para abrir este.</p>{node === 0 && <Link className="lg-quiet" to={`/vitalingo/saltar/${unit.id}`}>¿Ya te la sabes? Salta la unidad</Link>}</>}
                </div>}
              </li>;
            })}
              {whole && <li><button type="button" className={`lg-gold${legend?.has(unit.id) ? ' is-won' : ''}`} aria-label="Nivel dorado" aria-expanded={open === `${unit.id}:gold`} onClick={() => setOpen(open === `${unit.id}:gold` ? '' : `${unit.id}:gold`)}>👑</button>
                {open === `${unit.id}:gold` && <div className="lg-pop"><strong>Nivel dorado</strong>{legend?.has(unit.id) ? <p>Ya la tienes en dorado.</p> : <Link className="lg-main" to={`/vitalingo/dorado/${unit.id}`}>{t`Intentar: 💎 ${LINGO_RULES.price.legend}`}</Link>}</div>}</li>}
            </ol>
          </section>;
        })}
      </section>;
    })}
    <div className="lg-hello"><Pico size={80} mood={!next || progress.today.xp >= profile.goal ? 'cheer' : progress.days.has(today) ? 'happy' : 'idle'} /><p>{next ? 'Cada nivel te acerca a hablarlo de verdad. Conversa conmigo para soltarte.' : '¡Terminaste todo el recorrido!'}</p></div>
  </Shell>;
}
