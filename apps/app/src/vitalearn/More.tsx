import { useEffect, useState } from 'react';
import { IonIcon, IonToggle } from '@ionic/react';
import { barbellOutline, libraryOutline, peopleOutline, restaurantOutline, ribbonOutline, shieldHalfOutline, sparklesOutline, bodyOutline, flameOutline } from 'ionicons/icons';
import { Link, Redirect, useParams } from 'react-router-dom';
import { achievementsOf, dayShift, dueConcepts, leagueOf, LEARN_RULES, levelOf, streakOf, t, uiLocale, weekOf, type Achievement, type LearnProfile } from '@vitamate/domain';
import { ACADEMIES } from '@vitamate/domain/learn-content';
import { shareBytes, shareFile } from '../services/share';
import { useToast } from '../social/page';
import { drawCertificate, pdfOf } from './certificate';
import { Bar, Shell, tone, type LearnProps } from './Home';
import { learnActions, learnApi, syncLearn, useLearn, type BoardRow } from './store';

const ICONS: Record<Achievement['icon'], string> = { spark: sparklesOutline, unit: libraryOutline, academy: ribbonOutline, streak: flameOutline, body: bodyOutline, food: restaurantOutline, move: barbellOutline, review: shieldHalfOutline, team: peopleOutline };
const readable = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });

export function ProgressPage({ userId }: LearnProps) {
  const { lib, progress, today, profile } = useLearn(userId);
  const streak = streakOf(progress.days.keys(), today);
  const minutes = Math.round([...progress.days.values()].reduce((sum, day) => sum + day.seconds, 0) / 60);
  const answers = progress.attempts.reduce((sum, item) => sum + item.total, 0);
  const correct = progress.attempts.reduce((sum, item) => sum + item.correct, 0);
  const terms = new Map(lib.courses.flatMap((course) => course.units.flatMap((unit) => unit.lessons.flatMap((lesson) => lesson.concepts.map((concept) => [concept.id, concept.term] as const)))));
  const items = [...progress.mastery.values()];
  const weak = items.filter((item) => item.box <= 1 && item.wrong > 0 && terms.has(item.concept)).sort((a, b) => b.wrong - a.wrong).slice(0, 6);
  const weeks = Array.from({ length: 8 }, (_, index) => dayShift(weekOf(today), -7 * (7 - index)));
  const top = Math.max(1, ...weeks.map((week) => progress.weeks.get(week) ?? 0));
  const days = Array.from({ length: 35 }, (_, index) => dayShift(weekOf(today), index - 28));
  const figures: Array<[string | number, string]> = [[minutes, 'minutos'], [progress.lessons.size, 'lecciones'], [progress.units.size, 'unidades'], [progress.courses.size, 'cursos'], [items.filter((item) => item.box >= 4).length, 'conceptos dominados'], [dueConcepts(progress, today).length, 'por repasar'], [answers ? `${Math.round(correct / answers * 100)} %` : '—', 'precisión'], [progress.xp, 'VITA XP']];
  return <Shell title="Tu progreso" calm={profile.calm}>
    <section className="vl-figures">{figures.map(([value, label]) => <span key={label}><b>{value}</b><small>{label}</small></span>)}</section>
    <section><h2>Racha</h2><p>{t`Actual: ${streak.current} · Récord: ${streak.best} · Semanas seguidas: ${streak.weeks} · Comodines: ${streak.freezes}`}</p>
      <div className="vl-calendar" role="img" aria-label={t`Días estudiados en las últimas cinco semanas: ${days.filter((day) => progress.days.has(day)).length}`}>{days.map((day) => <i key={day} title={readable(day)} className={`${progress.days.has(day) ? 'is-on' : ''}${streak.frozen.includes(day) ? ' is-frozen' : ''}${day === today ? ' is-today' : ''}${day > today ? ' is-future' : ''}`}>{Number(day.slice(8))}</i>)}</div>
      <p className="vl-muted">{t`Ganas un comodín cada ${LEARN_RULES.freezeEvery} días estudiados (máximo ${LEARN_RULES.freezeMax}); cubre solo un día perdido. Perder la racha no borra nada de lo aprendido.`}</p></section>
    <section><h2>XP por semana</h2><div className="vl-columns">{weeks.map((week) => <span key={week}><b>{progress.weeks.get(week) ?? 0}</b><i style={{ height: `${(progress.weeks.get(week) ?? 0) / top * 90}px` }} /><small>{readable(week)}</small></span>)}</div></section>
    <section><h2>Niveles por academia</h2>{ACADEMIES.filter((academy) => lib.courses.some((course) => course.academy === academy.id)).map((academy) => { const level = levelOf(progress.byAcademy[academy.id]); return <div key={academy.id} className="vl-mission" style={tone(academy.id)}><span translate="no">{academy.name}</span><small>{level.name}{level.next && ` · ${progress.byAcademy[academy.id]}/${level.next} XP`}</small><Bar value={level.fraction} label={academy.name} /></div>; })}<p className="vl-muted">Los niveles son parte del juego, no una certificación profesional. El dominio es una estimación a partir de tus respuestas.</p></section>
    {weak.length > 0 && <section><h2>Conviene reforzar</h2><ul translate="no">{weak.map((item) => <li key={item.concept}>{terms.get(item.concept)}</li>)}</ul><Link className="vl-main" to="/vitalearn/estudiar/repaso/repaso">Repasar ahora</Link></section>}
    <section><h2>Logros</h2><ul className="vl-badges">{achievementsOf(lib, progress, today).map((item) => <li key={item.id} className={item.earned ? 'is-earned' : ''}><IonIcon icon={ICONS[item.icon]} /><strong>{item.name}</strong><small>{item.earned ? t`Obtenido el ${readable(item.earned)}` : item.detail}</small></li>)}</ul></section>
  </Shell>;
}

export function LeaguePage({ userId }: LearnProps) {
  const { progress, today, profile } = useLearn(userId);
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const league = leagueOf(progress.weeks, today);
  useEffect(() => {
    if (!profile.ranked) { setRows(null); return undefined; }
    let gone = false;
    setFailed(false);
    // Primero sube la preferencia y lo estudiado; si no, la tabla saldría sin uno mismo.
    void syncLearn().then(() => learnApi.board(today)).then((result) => { if (!gone) setRows(result.rows); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [profile.ranked, today, progress.xp]);
  const together = rows?.reduce((sum, row) => sum + row.xp, 0) ?? 0;
  const target = 100 * (rows?.length ?? 1);
  return <Shell title="Liga" calm={profile.calm}>
    <section className="vl-league"><IonIcon icon={ribbonOutline} /><h2>{t`Liga ${LEARN_RULES.leagues[league.tier]}`}</h2><p>{t`${league.xp} XP esta semana`}</p>{league.goal !== null && <><Bar value={league.xp / league.goal} label="Para subir de liga" /><p className="vl-muted">{t`Con ${league.goal} XP antes del lunes subes de liga.`}{league.tier > 0 && <> {t`Con menos de ${LEARN_RULES.demote} XP bajas una.`}</>}</p></>}</section>
    <label className="vl-switch"><span><strong>Compararme con amistades</strong><small>Solo ven tu nombre de usuario, tu XP y tu liga. Nunca datos de salud.</small></span><IonToggle aria-label="Compararme con amistades" checked={profile.ranked} onIonChange={(event) => learnActions.profile({ ranked: event.detail.checked })} /></label>
    {profile.ranked && (failed ? <p className="vl-muted" role="status">La clasificación necesita conexión y un nombre de usuario en Social.</p> : !rows ? <p className="vl-muted" role="status">Cargando…</p> : <>
      <section><h2>Esta semana</h2><ol className="vl-board">{rows.map((row, index) => <li key={row.username} className={row.me ? 'is-me' : ''}><b>{index + 1}</b><span translate="no">@{row.username}</span><small>{LEARN_RULES.leagues[row.tier]}</small><strong>{row.xp} XP</strong></li>)}</ol>{rows.length <= 1 && <p className="vl-muted">Aquí aparecen tus amistades cuando también activen la comparación.</p>}</section>
      {rows.length > 1 && <section><h2>Reto en equipo</h2><p>{t`Entre todas las personas de la lista: ${together} de ${target} XP esta semana.`}</p><Bar value={together / target} label="Reto en equipo" /></section>}
    </>)}
  </Shell>;
}

export function LearnSettingsPage({ userId }: LearnProps) {
  const { profile, lib } = useLearn(userId);
  const [say, toast] = useToast();
  const [confirm, setConfirm] = useState(false);
  const set = (changes: Partial<LearnProfile>) => learnActions.profile(changes);
  const row = (label: string, detail: string, checked: boolean, change: (on: boolean) => void) => <label className="vl-switch"><span><strong>{label}</strong><small>{detail}</small></span><IonToggle aria-label={label} checked={checked} onIonChange={(event) => change(event.detail.checked)} /></label>;
  const goals: Array<[string, LearnProfile['goal']]> = [...[5, 10, 15, 20].map((value): [string, LearnProfile['goal']] => [t`${value} minutos`, { kind: 'minutes', value }]), ['1 lección', { kind: 'lessons', value: 1 }], ['3 lecciones', { kind: 'lessons', value: 3 }], ['5 conceptos repasados', { kind: 'concepts', value: 5 }], ['Sin meta', { kind: 'off', value: 0 }]];
  return <Shell title="Ajustes de VITALEARN">
    <section><h2>Meta diaria</h2><div className="vl-chips">{goals.map(([label, goal]) => <button type="button" key={label} aria-pressed={profile.goal.kind === goal.kind && profile.goal.value === goal.value} onClick={() => set({ goal })}>{label}</button>)}</div></section>
    <section><h2>Curso activo</h2><div className="vl-chips">{lib.courses.map((course) => <button type="button" key={course.id} translate="no" aria-pressed={profile.activeCourse === course.id} onClick={() => set({ activeCourse: course.id })}>{course.title}</button>)}</div></section>
    <section><h2>Recordatorio</h2><label className="vl-switch"><span><strong>Hora del aviso</strong><small>Solo los días que no hayas estudiado. Déjalo vacío para no recibirlo.</small></span><input type="time" value={profile.reminder} onChange={(event) => set({ reminder: event.target.value })} /></label>{profile.reminder && <button type="button" className="vl-quiet" onClick={() => set({ reminder: '' })}>Quitar recordatorio</button>}</section>
    {row('Sonidos', 'Sonidos cortos al responder.', profile.sound, (sound) => set({ sound }))}
    {row('Menos animación', 'Quita movimientos en VITALEARN.', profile.calm, (calm) => set({ calm }))}
    {row('Aparecer en la liga', 'Tus amistades que participen ven tu usuario y tu XP.', profile.ranked, (ranked) => set({ ranked }))}
    <section><h2>Tus datos</h2><button type="button" className="vl-quiet" onClick={() => void shareFile('vitalearn.json', learnActions.export()).catch(() => say('No pudimos exportar.'))}>Exportar mi progreso</button>
      {confirm ? <><p>Se borran lecciones, XP, racha y reconocimientos, en este teléfono y en tu cuenta. No se puede deshacer.</p><button type="button" className="vl-danger" onClick={() => void learnActions.erase().then(() => { setConfirm(false); say('Progreso borrado.'); }, () => say('No pudimos borrar. Revisa tu conexión.'))}>Sí, borrar todo</button><button type="button" className="vl-quiet" onClick={() => setConfirm(false)}>Cancelar</button></> : <button type="button" className="vl-danger" onClick={() => setConfirm(true)}>Borrar mi progreso</button>}</section>
    {toast}
  </Shell>;
}

export function CardsPage({ userId }: LearnProps) {
  const { id } = useParams<{ id: string }>();
  const { lib, profile } = useLearn(userId);
  const course = lib.courses.find((item) => item.id === id);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  if (!course) return <Redirect to="/vitalearn" />;
  const cards = course.units.flatMap((unit) => unit.lessons.flatMap((lesson) => lesson.concepts.map((concept) => ({ ...concept, lesson: lesson.title }))));
  const card = cards[at % cards.length];
  const move = (by: number) => { setOpen(false); setAt((now) => (now + by + cards.length) % cards.length); };
  return <Shell title="Tarjetas" back={`/vitalearn/curso/${course.id}`} calm={profile.calm}>
    <p className="vl-muted">{t`${at + 1} de ${cards.length}`} · <span translate="no">{card.lesson}</span></p>
    <button type="button" className={`vl-flash${open ? ' is-open' : ''}`} style={tone(course.academy)} aria-live="polite" onClick={() => setOpen(!open)}>{open ? <span translate="no">{card.definition}</span> : <><strong translate="no">{card.term}</strong><small>Toca para ver</small></>}</button>
    <div className="vl-row"><button type="button" className="vl-quiet" onClick={() => move(-1)}>Anterior</button><button type="button" className="vl-main" onClick={() => move(1)}>Siguiente</button></div>
  </Shell>;
}

export function CertificatePage({ userId, name }: LearnProps & { name: string }) {
  const { id } = useParams<{ id: string }>();
  const { lib, progress } = useLearn(userId);
  const course = lib.courses.find((item) => item.id === id);
  const day = progress.courses.get(id);
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [error, setError] = useState('');
  const [say, toast] = useToast();
  useEffect(() => {
    if (!course || !day) return undefined;
    let gone = false;
    setError('');
    void syncLearn().then(() => learnApi.certificate(course.id)).then((record) => drawCertificate({ name, course: course.title, day: record.day, score: record.score, code: record.code, minutes: course.units.flatMap((unit) => unit.lessons).reduce((sum, lesson) => sum + lesson.minutes, 0) }))
      .then((canvas) => { if (!gone) setImage(canvas); }, () => { if (!gone) setError('Para emitirlo necesitas conexión y que tu avance ya esté copiado en tu cuenta. Inténtalo en un momento.'); });
    return () => { gone = true; };
  }, [id, day, name]);
  if (!course) return <Redirect to="/vitalearn" />;
  return <Shell title="Reconocimiento" back={`/vitalearn/curso/${course.id}`}>
    {!day ? <p>Se obtiene al terminar todas las lecciones y aprobar la evaluación final.</p> : error ? <p role="status">{error}</p> : !image ? <p role="status">Preparando…</p> : <>
      <img className="vl-certificate" src={image.toDataURL('image/png')} alt={t`Reconocimiento de finalización de ${course.title} para ${name}`} />
      <button type="button" className="vl-main" onClick={() => void shareBytes('vitalearn.pdf', pdfOf(image), 'application/pdf').catch(() => say('No pudimos compartirlo.'))}>Exportar en PDF</button>
      <p className="vl-muted">Es un reconocimiento interno de finalización. No equivale a una acreditación académica, licencia ni certificación oficial.</p>
    </>}
    {toast}
  </Shell>;
}
