import { useEffect, useMemo, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronForward, volumeHigh } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, uiLanguage } from '@vitamate/domain';
import { courseLangs, LINGO_LANGS, LINGO_QUESTS, LINGO_RULES, lingoDayShift, lingoReading, lingoTokens, lingoUnits, lingoVerbList, lingoWeek, type LingoMeaning } from '@vitamate/domain/lingo';
import { AwardGrid } from './Awards';
import { canListen, say } from './audio';
import { useVoices } from './useVoices';
import { Link } from 'react-router-dom';
import { Counters, langName, Shell, unitTitle, type LingoProps } from './Home';
import { lingoActions, lingoApi, useLingo, type BoardRow } from './store';
import { Conjugation, useGlossary, VerbChips } from './Words';
import './vitalingo.css';

const lang = () => uiLanguage() === 'en' ? 1 : 0;

/** La guía de la unidad: una explicación corta y sus palabras y frases con audio. */
export function LingoGuide({ userId }: LingoProps) {
  const { profile } = useLingo(userId);
  const { unit } = useParams<{ unit: string }>();
  const found = lingoUnits(profile.course).find((item) => item.id === unit);
  const { to } = courseLangs(profile.course);
  useVoices(to, found ? [...found.words, ...found.phrases].map((item) => item.to[0]) : []);
  const glossary = useGlossary(profile.course);
  if (!found) return <Shell title="Guía"><p>No encontramos esta unidad.</p></Shell>;
  return <Shell title="Guía">
    <h2 translate="no">{found.icon} {unitTitle(found.title)}</h2>
    <p className="lg-note" translate="no">{found.tip[lang()]}</p>
    <VerbChips text={found.id} tokens={[...found.words, ...found.phrases].flatMap((item) => item.cut?.to ?? lingoTokens(item.to[0]))} course={profile.course} glossary={glossary} />
    {([['Palabras', found.words], ['Frases', found.phrases]] as const).map(([label, items]) => <section key={label}><h3>{label}</h3><ul className="lg-words">{items.map((item) => <li key={item.id}>
      <button type="button" aria-label={t`Escuchar ${item.to[0]}`} onClick={() => say(item.to[0], to)}><IonIcon icon={volumeHigh} /></button>
      <span translate="no"><strong lang={to}>{item.to[0]}</strong>{lingoReading(to, item.to[0]) && <small className="lg-reading">{lingoReading(to, item.to[0])}</small>}<small>{item.from[0]}</small></span></li>)}</ul></section>)}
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

export function LingoShop({ userId, premium, onPremium }: LingoProps) {
  const state = useLingo(userId);
  const { progress, profile } = state;
  const buy = (item: 'hearts' | 'freeze' | 'boost') => lingoActions.record({ course: profile.course, kind: 'buy', item, done: false, correct: 0, mistakes: 0, strong: [], weak: [], seconds: 0 });
  const wait = progress.nextHeartAt ? Math.max(1, Math.round((progress.nextHeartAt - Date.now()) / 60_000)) : 0;
  return <Shell title="Tienda">
    <Counters state={state} premium={premium} />
    <p className="lg-muted">Las gemas se ganan estudiando. No cuestan dinero.</p>
    {premium ? <div className="lg-card is-premium"><span aria-hidden="true">❤️</span><p><strong>Vidas infinitas</strong><small>Incluidas en tu Premium. Equivócate sin miedo.</small></p><b aria-hidden="true">∞</b></div> : <div className="lg-card"><span aria-hidden="true">❤️</span><p><strong>Llenar vidas</strong><small>{wait ? t`La siguiente vida llega en ${Math.floor(wait / 60)} h ${wait % 60} min.` : 'Tienes todas tus vidas.'}</small></p><button type="button" disabled={progress.hearts >= LINGO_RULES.hearts || progress.gems < LINGO_RULES.price.hearts} onClick={() => buy('hearts')}>💎 {LINGO_RULES.price.hearts}</button></div>}
    {!premium && onPremium && <div className="lg-card is-premium"><span aria-hidden="true">∞</span><p><strong>Vidas infinitas</strong><small>Vienen con VITAMATE Premium.</small></p><button type="button" onClick={onPremium}>Ver Premium</button></div>}
    <div className="lg-card"><span aria-hidden="true">⚡</span><p><strong>Doble XP</strong><small>{progress.boostUntil > Date.now() ? t`Activo: quedan ${Math.ceil((progress.boostUntil - Date.now()) / 60_000)} min.` : t`Todo lo que ganes vale doble por ${LINGO_RULES.boostMinutes} minutos.`}</small></p><button type="button" disabled={progress.boostUntil > Date.now() || progress.gems < LINGO_RULES.price.boost} onClick={() => buy('boost')}>💎 {LINGO_RULES.price.boost}</button></div>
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
    <AwardGrid progress={progress} />
    <section><h2>Idioma</h2><p className="lg-muted">{t`Estudias ${langName(courseLangs(profile.course).to)}. Cada idioma guarda su propio camino.`}</p><Link className="lg-quiet" to="/vitalingo/idiomas">Cambiar de idioma</Link><Link className="lg-quiet" to="/vitalingo/ubicacion">Hacer el examen de ubicación</Link></section>
    <section><h2>Ajustes</h2>
      <div className="lg-chips">{([10, 20, 30, 50] as const).map((goal) => <button type="button" key={goal} aria-pressed={profile.goal === goal} onClick={() => lingoActions.profile({ goal })}>{t`${goal} XP al día`}</button>)}</div>
      <label className="lg-switch"><span><strong>Recordatorio</strong><small>Déjalo vacío para no recibirlo.</small></span><input type="time" value={profile.reminder} onChange={(event) => lingoActions.profile({ reminder: event.target.value })} /></label>
      <label className="lg-switch"><span><strong>Sonidos</strong><small>Sonidos cortos al responder.</small></span><input type="checkbox" role="switch" checked={profile.sound} onChange={(event) => lingoActions.profile({ sound: event.target.checked })} /></label>
      {canListen && <label className="lg-switch"><span><strong>Ejercicios de hablar</strong><small>Tu teléfono escucha mientras hablas y marca cada palabra. VITAMATE no recibe ni guarda tu voz.</small></span><input type="checkbox" role="switch" checked={profile.speak} onChange={(event) => lingoActions.profile({ speak: event.target.checked })} /></label>}
      <button type="button" className="lg-danger" onClick={erase}>Borrar mi avance</button>
      {problem && <p role="alert">{problem}</p>}
      <p className="lg-note">Versión beta: las lecciones todavía no las revisa una persona nativa de cada idioma. La voz es la de tu teléfono.</p>
    </section>
  </Shell>;
}

/** Todo lo que se ha estudiado y qué tan firme está. */
export function LingoWords({ userId }: LingoProps) {
  const { progress, profile } = useLingo(userId);
  const { to } = courseLangs(profile.course);
  const [query, setQuery] = useState('');
  const known = progress.courses.get(profile.course)?.words;
  const all = lingoUnits(profile.course).flatMap((unit) => unit.words);
  const mine = all.filter((item) => known?.has(item.id));
  const found = mine.filter((item) => `${item.to[0]} ${item.from[0]}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => known!.get(a.id)!.level - known!.get(b.id)!.level);
  useVoices(to, found.slice(0, 60).map((item) => item.to[0]));
  return <Shell title="Mis palabras">
    <div className="lg-stats"><span><b>{mine.length}</b><small>estudiadas</small></span><span><b>{mine.filter((item) => known!.get(item.id)!.level >= 3).length}</b><small>dominadas</small></span><span><b>{all.length}</b><small>en el curso</small></span></div>
    <input className="lg-search" type="search" value={query} placeholder="Buscar palabra" aria-label="Buscar palabra" onChange={(event) => setQuery(event.target.value)} />
    {!mine.length && <p className="lg-muted">Termina una lección y aquí aparecerán sus palabras.</p>}
    <ul className="lg-words">{found.map((item) => <li key={item.id}>
      <button type="button" aria-label={t`Escuchar ${item.to[0]}`} onClick={() => say(item.to[0], to)}><IonIcon icon={volumeHigh} /></button>
      <span translate="no"><strong lang={to}>{item.icon} {item.to[0]}</strong>{lingoReading(to, item.to[0]) && <small className="lg-reading">{lingoReading(to, item.to[0])}</small>}<small>{item.from[0]}</small></span>
      <i className="lg-strength" role="img" aria-label={t`Firmeza ${known!.get(item.id)!.level} de 5`}>{[1, 2, 3, 4, 5].map((mark) => <b key={mark} className={known!.get(item.id)!.level >= mark ? 'is-on' : ''} />)}</i>
    </li>)}</ul>
  </Shell>;
}

/** Todos los verbos del curso, con su conjugación. */
export function LingoVerbs({ userId }: LingoProps) {
  const { profile } = useLingo(userId);
  const { to } = courseLangs(profile.course), glossary = useGlossary(profile.course);
  const [query, setQuery] = useState('');
  const [verb, setVerb] = useState<LingoMeaning | null>(null);
  const all = useMemo(() => glossary ? lingoVerbList(profile.course, glossary, uiLanguage()) : null, [glossary, profile.course]);
  const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), wanted = plain(query.trim());
  // También se encuentra por una de sus formas: «fui» lleva a «ir».
  const found = all?.filter((item) => !wanted || plain(`${item.verb!.verb} ${item.word} ${item.meaning}`).includes(wanted) || item.verb!.tenses.some(({ rows }) => rows.some(([, form]) => plain(form) === wanted))) ?? [];
  return <Shell title="Verbos">
    <h2 translate="no">{LINGO_LANGS[to].flag} {LINGO_LANGS[to][uiLanguage()]}</h2>
    {all?.length === 0 ? <p className="lg-note">{to === 'zh' ? 'En chino los verbos no se conjugan: la misma palabra sirve para todas las personas y tiempos.' : 'Este idioma todavía no tiene tablas de conjugación.'}</p> : <>
      <input className="lg-search" type="search" value={query} placeholder="Buscar verbo" aria-label="Buscar verbo" onChange={(event) => setQuery(event.target.value)} />
      {all && !found.length && <p className="lg-muted">No encontramos ese verbo en tu curso.</p>}
      <ul className="lg-words">{found.map((item) => <li key={item.verb!.tenses[0].rows[0][1]}><button type="button" className="lg-verb" onClick={() => setVerb(item)}>
        <span translate="no"><strong lang={to}>{item.verb!.verb}</strong><small>{item.word === item.verb!.verb ? item.meaning : `${item.word}: ${item.meaning}`}</small></span><IonIcon icon={chevronForward} /></button></li>)}</ul></>}
    {verb && <Conjugation meaning={verb} course={profile.course} onClose={() => setVerb(null)} />}
  </Shell>;
}
