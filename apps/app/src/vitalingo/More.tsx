import { useEffect, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { volumeHigh } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, uiLanguage } from '@vitamate/domain';
import { courseLangs, LINGO_QUESTS, LINGO_RULES, lingoAchievements, lingoDayShift, lingoUnits, lingoWeek } from '@vitamate/domain/lingo';
import { canRecord, say } from './audio';
import { CoursePicker, Counters, nameOf, Shell, unitTitle, type LingoProps } from './Home';
import { lingoActions, lingoApi, useLingo, type BoardRow } from './store';
import './vitalingo.css';

const lang = () => uiLanguage() === 'en' ? 1 : 0;

/** La guía de la unidad: una explicación corta y sus palabras y frases con audio. */
export function LingoGuide({ userId }: LingoProps) {
  const { profile } = useLingo(userId);
  const { unit } = useParams<{ unit: string }>();
  const found = lingoUnits(profile.course).find((item) => item.id === unit);
  const { to } = courseLangs(profile.course);
  if (!found) return <Shell title="Guía"><p>No encontramos esta unidad.</p></Shell>;
  return <Shell title="Guía">
    <h2 translate="no">{found.icon} {unitTitle(found.title)}</h2>
    <p className="lg-note" translate="no">{found.tip}</p>
    {([['Palabras', found.words], ['Frases', found.phrases]] as const).map(([label, items]) => <section key={label}><h3>{label}</h3><ul className="lg-words">{items.map((item) => <li key={item.id}>
      <button type="button" aria-label={t`Escuchar ${item.to[0]}`} onClick={() => say(item.to[0], to)}><IonIcon icon={volumeHigh} /></button>
      <span translate="no"><strong lang={to}>{item.to[0]}</strong><small>{item.from[0]}</small></span></li>)}</ul></section>)}
  </Shell>;
}

export function LingoLeague({ userId }: LingoProps) {
  const state = useLingo(userId);
  const { progress, profile, today } = state;
  const [rows, setRows] = useState<BoardRow[] | 'error' | null>(null);
  useEffect(() => {
    if (!profile.ranked) { setRows(null); return; }
    let live = true;
    void lingoApi.profile(profile).then(() => lingoApi.board(today)).then((found) => { if (live) setRows(found.rows); }).catch(() => { if (live) setRows('error'); });
    return () => { live = false; };
  }, [profile.ranked]);
  const { tier, xp, goal } = progress.league;
  const left = 7 - Math.round((Date.parse(today) - Date.parse(lingoWeek(today))) / 86_400_000);
  return <Shell title="Liga">
    <div className="lg-league"><span aria-hidden="true">🏆</span><h2>{t`Liga ${LINGO_RULES.leagues[tier][lang()]}`}</h2><p>{t`${xp} XP esta semana · quedan ${left} días`}</p>
      {goal !== null && <><i className="lg-bar"><b style={{ width: `${Math.min(100, xp / goal * 100)}%` }} /></i><p className="lg-muted">{t`Llega a ${goal} XP antes del lunes para subir.`}</p></>}</div>
    <label className="lg-switch"><span><strong>Competir con amistades</strong><small>Sólo ven tu nombre de usuario, tu XP y tu liga.</small></span><input type="checkbox" role="switch" checked={profile.ranked} onChange={(event) => lingoActions.profile({ ranked: event.target.checked })} /></label>
    {rows === 'error' && <p className="lg-muted" role="status">La tabla necesita conexión. Inténtalo en un momento.</p>}
    {Array.isArray(rows) && (rows.length > 1 ? <ol className="lg-board">{rows.map((row, index) => <li key={row.username} className={row.me ? 'is-me' : ''}><b>{index + 1}</b><span translate="no">@{row.username}</span><strong>{row.xp} XP</strong></li>)}</ol> : <p className="lg-muted">Todavía no compite ninguna amistad. Invítalas desde Amigos.</p>)}
  </Shell>;
}

export function LingoShop({ userId }: LingoProps) {
  const state = useLingo(userId);
  const { progress, profile } = state;
  const buy = (item: 'hearts' | 'freeze') => lingoActions.record({ course: profile.course, kind: 'buy', item, done: false, correct: 0, mistakes: 0, strong: [], weak: [], seconds: 0 });
  const wait = progress.nextHeartAt ? Math.max(1, Math.round((progress.nextHeartAt - Date.now()) / 60_000)) : 0;
  return <Shell title="Tienda">
    <Counters state={state} />
    <p className="lg-muted">Las gemas se ganan estudiando. No cuestan dinero.</p>
    <div className="lg-card"><span aria-hidden="true">❤️</span><p><strong>Llenar vidas</strong><small>{wait ? t`La siguiente vida llega en ${Math.floor(wait / 60)} h ${wait % 60} min.` : 'Tienes todas tus vidas.'}</small></p><button type="button" disabled={progress.hearts >= LINGO_RULES.hearts || progress.gems < LINGO_RULES.price.hearts} onClick={() => buy('hearts')}>💎 {LINGO_RULES.price.hearts}</button></div>
    <div className="lg-card"><span aria-hidden="true">🧊</span><p><strong>Protector de racha</strong><small>{t`Cubre un día sin estudiar. Tienes ${progress.freezes} de ${LINGO_RULES.maxFreezes}.`}</small></p><button type="button" disabled={progress.freezes >= LINGO_RULES.maxFreezes || progress.gems < LINGO_RULES.price.freeze} onClick={() => buy('freeze')}>💎 {LINGO_RULES.price.freeze}</button></div>
  </Shell>;
}

export function LingoProfilePage({ userId }: LingoProps) {
  const state = useLingo(userId);
  const { progress, profile, today } = state;
  const [problem, setProblem] = useState('');
  const monday = lingoWeek(today);
  const erase = () => { if (window.confirm(t`¿Borrar todo tu avance de VitaLingo? No se puede deshacer.`)) void lingoActions.erase().catch(() => setProblem('No pudimos borrarlo ahora. Revisa tu conexión.')); };
  return <Shell title="Tu avance">
    <div className="lg-stats"><span><b>{progress.streak}</b><small>racha</small></span><span><b>{progress.xp}</b><small>XP</small></span><span><b>{progress.lessons}</b><small>lecciones</small></span></div>
    <div className="lg-week">{Array.from({ length: 7 }, (_, index) => { const day = lingoDayShift(monday, index); return <span key={day} className={progress.days.has(day) ? 'is-on' : progress.frozen.has(day) ? 'is-frozen' : ''}><small>{'LMMJVSD'[index]}</small><i>{progress.days.has(day) ? '🔥' : progress.frozen.has(day) ? '🧊' : ''}</i></span>; })}</div>
    <section><h2>Misiones de hoy</h2>{LINGO_QUESTS.map((quest) => { const value = Math.min(quest.goal, quest.value(progress.today)); return <div key={quest.id} className="lg-quest"><span translate="no">{quest[uiLanguage()]}</span><small>{value}/{quest.goal}</small><i className="lg-bar"><b style={{ width: `${value / quest.goal * 100}%` }} /></i></div>; })}<p className="lg-muted">{t`Cada misión cumplida da ${LINGO_RULES.gems.quest} gemas.`}</p></section>
    <section><h2>Logros</h2><ul className="lg-badges">{lingoAchievements(progress).map((badge) => <li key={badge.id} className={badge.level ? 'is-earned' : ''}><span aria-hidden="true">{badge.icon}</span><p><strong translate="no">{badge[uiLanguage()]}</strong><small>{t`Nivel ${badge.level}`} · <span translate="no">{Math.min(badge.value, badge.goal)}/{badge.goal} {badge.unit[lang()]}</span></small></p></li>)}</ul></section>
    <section><h2>Idioma</h2><p className="lg-muted">{t`Estudias ${nameOf(profile.course).toLowerCase()}. Cada idioma guarda su propio camino.`}</p><CoursePicker value={profile.course} onPick={(course) => lingoActions.profile({ course })} /></section>
    <section><h2>Ajustes</h2>
      <div className="lg-chips">{([10, 20, 30, 50] as const).map((goal) => <button type="button" key={goal} aria-pressed={profile.goal === goal} onClick={() => lingoActions.profile({ goal })}>{t`${goal} XP al día`}</button>)}</div>
      <label className="lg-switch"><span><strong>Recordatorio</strong><small>Déjalo vacío para no recibirlo.</small></span><input type="time" value={profile.reminder} onChange={(event) => lingoActions.profile({ reminder: event.target.value })} /></label>
      <label className="lg-switch"><span><strong>Sonidos</strong><small>Sonidos cortos al responder.</small></span><input type="checkbox" role="switch" checked={profile.sound} onChange={(event) => lingoActions.profile({ sound: event.target.checked })} /></label>
      {canRecord && <label className="lg-switch"><span><strong>Ejercicios de hablar</strong><small>Tu voz se envía a OpenAI para pasarla a texto y no se guarda.</small></span><input type="checkbox" role="switch" checked={profile.speak} onChange={(event) => lingoActions.profile({ speak: event.target.checked })} /></label>}
      <button type="button" className="lg-danger" onClick={erase}>Borrar mi avance</button>
      {problem && <p role="alert">{problem}</p>}
      <p className="lg-note">Versión beta: las lecciones todavía no las revisa una persona nativa de cada idioma. La voz es la de tu teléfono.</p>
    </section>
  </Shell>;
}
