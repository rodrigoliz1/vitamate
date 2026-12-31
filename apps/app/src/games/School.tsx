import { useEffect, useMemo, useRef, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonSpinner, useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { Link, useParams } from 'react-router-dom';
import { bulbOutline, checkmarkCircle, chevronBack, chevronForward, playBackOutline, playForwardOutline } from 'ionicons/icons';
import { CHESS_COURSES, CHESS_LESSONS, COINS, SKILL_NAMES, chess, chessFrom, chessStages, chessStates, isGood, lessonFor, moveText, readMove, squareName, sumChess, t, uiLanguage, uiLocale, type Both, type ChessGame, type ChessMove, type ChessState, type GradedMove } from '@vitamate/domain';
import { syncCoins } from '../services/coins';
import { useBack } from '../services/useBack';
import type { SocialState } from '../state/useSocial';
import { useRemote } from '../social/data';
import { LoadError, NavBar, Skeleton } from '../social/page';
import { CountUp } from '../social/ui';
import { useHiddenTabs } from '../social/useHiddenTabs';
import { ChessPiece } from './art';
import { KIND_NAMES, chessApi, gradeMove, keptReview, noteText, openingName, review, signOf } from './coach';
import { ChessBoard, type BoardArrow } from './play-boards';
import { sound } from './sound';
import { KindBadge } from './SchoolBits';
import './games.css';

const say = (pair: Both) => pair[uiLanguage() === 'en' ? 1 : 0];
const waiting = () => new Promise<never>(() => undefined);
const OUTCOMES: Record<ChessGame['outcome'], string> = { win: 'Ganaste', draw: 'Empate', loss: 'Perdiste' };
const STAGES = { opening: 'Apertura', middle: 'Medio juego', end: 'Final' } as const;
const rivalOf = (game: ChessGame) => game.rival ?? `VITAMATE${game.level ? ` · ${SKILL_NAMES[game.level as 1 | 2 | 3]}` : ''}`;
const dayOf = (at: string) => new Date(at).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
const useChess = (social: SocialState) => useRemote('chess-school', social.userId ? () => chessApi.mine() : waiting);

/** Qué conviene practicar, según las últimas partidas repasadas. */
function adviceOf(games: ChessGame[], learned: string[]): { text: string; lesson: string } | null {
  const seen = games.flatMap(({ review: sum }) => sum ? [sum] : []).slice(0, 8);
  const next = CHESS_LESSONS.find(({ id }) => !learned.includes(id));
  if (!seen.length) return next ? { text: 'Empieza por aquí. Cada lección toma un par de minutos.', lesson: next.id } : null;
  const total = (key: 'hanging' | 'missedMates' | 'blunder') => seen.reduce((sum, item) => sum + item[key], 0);
  if (total('missedMates') > 0) return { text: t`Mates que se te fueron en tus últimas partidas: ${total('missedMates')}. Practica cómo reconocerlos.`, lesson: 'pasillo' };
  if (total('hanging') >= seen.length) return { text: t`Piezas que dejaste sin defensa en tus últimas partidas: ${total('hanging')}. Antes de mover, mira qué queda solo.`, lesson: 'valor' };
  if (total('blunder') >= seen.length) return { text: 'Tus errores graves vienen de ataques dobles y tácticas cortas. Entrénalas.', lesson: 'horquilla' };
  return next ? { text: 'Vas bien. Sigue con lo que aún no practicas.', lesson: next.id } : { text: 'Terminaste todas las lecciones. Repasa ésta para no perder el ojo.', lesson: 'descubierta' };
}

/** La escuela: cómo vas, tus partidas y las lecciones. */
export function SchoolPage({ social }: { social: SocialState }) {
  const { data, error, refresh } = useChess(social);
  useIonViewWillEnter(() => { if (social.userId) void refresh(); });
  const [all, setAll] = useState(false);
  const learned = data?.lessons ?? [];
  const games = data?.games ?? [];
  const scores = games.flatMap(({ review: sum }) => sum ? [sum.accuracy] : []).slice(0, 12).reverse();
  const advice = data && adviceOf(games, learned);
  const tip = advice && CHESS_LESSONS.find(({ id }) => id === advice.lesson);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page school">
    <NavBar title="Escuela de ajedrez" back="/juegos/chess" />
    {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton /> : <>
      <section className="school-hero"><ChessPiece piece="N" />{scores.length ? <><div><small>Tu precisión</small><strong><CountUp value={Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length)} />%</strong><p>{t`Partidas repasadas: ${scores.length}`}</p></div>{scores.length > 1 && <div className="school-bars" aria-hidden="true">{scores.map((value, index) => <i key={index} style={{ height: `${Math.max(8, value)}%` }} />)}</div>}</> : <div><h2>Mejora con tus propias partidas</h2><p>Juega, repasa y descubre qué hiciste bien y qué cambiar.</p></div>}</section>
      {tip && <Link to={`/ajedrez/leccion/${tip.id}`} className="school-tip"><IonIcon icon={bulbOutline} aria-hidden="true" /><span><small>{advice!.text}</small><strong translate="no">{say(tip.title)}</strong></span><IonIcon icon={chevronForward} aria-hidden="true" /></Link>}
      <section className="game-section"><h2>Tus partidas</h2>{games.length ? <ul className="school-games">{(all ? games : games.slice(0, 4)).map((game) => <li key={game.id}><Link to={`/ajedrez/partida/${game.id}`}><i className={`is-${game.outcome}`} aria-hidden="true" /><span><strong>{OUTCOMES[game.outcome]}</strong><small>{rivalOf(game)} · {dayOf(game.at)}</small></span>{game.review ? <b>{game.review.accuracy}%</b> : <em>Repasar</em>}<IonIcon icon={chevronForward} aria-hidden="true" /></Link></li>)}</ul> : <p className="school-empty">Aquí aparecerán las partidas que termines, contra VITAMATE o con amistades.</p>}{games.length > 4 && !all && <button type="button" className="pill-button is-wide" onClick={() => setAll(true)}>{t`Ver las ${games.length}`}</button>}</section>
      <section className="game-section"><header className="learn-head"><h2>Lecciones</h2><span>{t`${learned.filter((id) => CHESS_LESSONS.some((lesson) => lesson.id === id)).length} de ${CHESS_LESSONS.length}`}</span></header>{CHESS_COURSES.map((course) => <div key={course.id} className="school-course"><h3 translate="no">{say(course.title)}</h3><ul>{CHESS_LESSONS.filter((lesson) => lesson.course === course.id).map((lesson) => <li key={lesson.id}><Link to={`/ajedrez/leccion/${lesson.id}`}><span><strong translate="no">{say(lesson.title)}</strong><small translate="no">{say(lesson.hook)}</small></span>{learned.includes(lesson.id) ? <IonIcon className="is-done" icon={checkmarkCircle} aria-label="Terminada" /> : <IonIcon icon={chevronForward} aria-hidden="true" />}</Link></li>)}</ul></div>)}</section>
    </>}
  </main></IonContent></IonPage>;
}

/** Quién iba mejor en cada momento. Se toca para saltar ahí. */
function Curve({ moves, total, at, onPick }: { moves: GradedMove[]; total: number; at: number; onPick(index: number): void }) {
  const x = (index: number) => index / Math.max(1, total) * 100;
  const line = [`0 50`, ...moves.map(({ chance }, index) => `${x(index + 1)} ${100 - chance}`)];
  return <div className="chess-curve" role="slider" tabIndex={0} aria-label="Momento de la partida" aria-valuemin={0} aria-valuemax={total} aria-valuenow={at} onKeyDown={(event) => { if (event.key === 'ArrowLeft') onPick(Math.max(0, at - 1)); if (event.key === 'ArrowRight') onPick(Math.min(total, at + 1)); }}
    onPointerDown={(event) => { const box = event.currentTarget.getBoundingClientRect(); onPick(Math.round((event.clientX - box.left) / box.width * total)); }}><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="curve-area" d={`M0 100L${line.join('L')}L${x(moves.length)} 100z`} /><path className="curve-mid" d="M0 50H100" /></svg>
    {moves.map(({ kind, chance }, index) => ['blunder', 'mistake', 'brilliant', 'great'].includes(kind) && <i key={index} className={`is-${kind}`} style={{ left: `${x(index + 1)}%`, top: `${100 - chance}%` }} />)}<b style={{ left: `${x(at)}%` }} /></div>;
}

/** Repaso jugada por jugada. */
export function ReviewPage({ social }: { social: SocialState }) {
  useHiddenTabs();
  const { id } = useParams<{ id: string }>();
  const { data, error, refresh } = useChess(social);
  const game = data?.games.find((item) => item.id === id);
  // Recién terminada, puede faltar en la lista que ya se tenía.
  const asked = useRef(false);
  useEffect(() => { if (data && !game && !asked.current) { asked.current = true; void refresh(); } }, [data, game, refresh]);
  return <IonPage className="app-page game-screen is-chess"><IonContent fullscreen><main className="page-shell game-page is-playing school">{game ? <Review key={game.id} game={game} onSaved={() => void refresh()} /> : <><NavBar title="Repaso" back="/ajedrez" />{error ? <LoadError text={error} onRetry={() => void refresh()} /> : data && asked.current ? <section className="empty-state"><h2>No encontramos esa partida</h2><p>Guardamos las últimas que terminaste.</p></section> : <Skeleton />}</>}</main></IonContent></IonPage>;
}
function Review({ game, onSaved }: { game: ChessGame; onSaved(): void }) {
  const states = useMemo(() => chessStates(game.moves), [game.moves]);
  const total = states.length - 1;
  const [moves, setMoves] = useState<GradedMove[]>(() => keptReview(game.id) ?? []);
  const [ready, setReady] = useState(moves.length > 0);
  const [at, setAt] = useState(0);
  const [trying, setTrying] = useState<{ state: ChessState; result: GradedMove | 'busy' | null } | null>(null);
  const saved = useRef(onSaved);
  saved.current = onSaved;
  useEffect(() => {
    const save = (list: GradedMove[]) => { if (!game.review) void chessApi.saveReview(game, list).then(() => saved.current()).catch(() => undefined); };
    const known = keptReview(game.id);
    if (known) { save(known); return undefined; }
    return review(game, setMoves, (list) => { setReady(true); save(list); });
    // una vez por partida
  }, [game.id]);
  const go = (index: number) => { setTrying(null); const next = Math.max(0, Math.min(total, index)); if (next !== at) sound('place'); setAt(next); };
  const now = at > 0 ? moves[at - 1] : undefined;
  const mine = at > 0 && (at - 1) % 2 === game.seat;
  const sum = ready ? sumChess(moves, game.seat) : null;
  const theirs = ready ? sumChess(moves, game.seat ? 0 : 1) : null;
  const key = (index: number) => (index % 2 === game.seat ? ['blunder', 'mistake', 'inaccuracy', 'brilliant', 'great'] : ['blunder', 'mistake']).includes(moves[index]?.kind);
  const nextKey = moves.findIndex((_, index) => index >= at && key(index));
  const opening = openingName(game.moves);
  const improve = now && !isGood(now.kind) && now.best;
  const arrows: BoardArrow[] = improve ? [{ from: now.move.from, to: now.move.to, tone: 'bad' }, { from: now.best!.from, to: now.best!.to, tone: 'good' }] : [];
  const lesson = now && mine && !isGood(now.kind) && (now.note.kind !== 'drifts' || at <= 20) ? CHESS_LESSONS.find(({ id }) => id === lessonFor(now.note.kind)) : undefined;
  const attempt = (move: ChessMove) => {
    const before = states[at - 1];
    const next = chess.play(before, before.white ? 0 : 1, move);
    if (!next || !now) return;
    sound('place');
    if (now.best && moveText(now.best) === moveText(move)) { sound('win'); setTrying({ state: next, result: { ...now, move, kind: 'best' } }); return; }
    setTrying({ state: next, result: 'busy' });
    void gradeMove(before, move, next, 600).then((result) => setTrying((open) => open && { ...open, result }));
  };
  const praise = ready ? moves.filter((item, index) => index % 2 === game.seat && ['brilliant', 'great'].includes(item.kind)).length : 0;
  return <><NavBar back="/ajedrez" title={<h1>{OUTCOMES[game.outcome]}<small>{rivalOf(game)}</small></h1>} />
    <ChessBoard state={trying ? trying.state : states[at]} seat={game.seat} active={trying !== null && trying.result === null} onMove={attempt} arrows={trying ? [] : arrows} badge={!trying && now ? { square: now.move.to, node: <KindBadge kind={now.kind} /> } : undefined} />
    {trying ? <section className="coach-note" aria-live="polite">{trying.result === null ? <p>Regresamos a ese momento. Busca una jugada mejor.</p> : trying.result === 'busy' ? <p><IonSpinner /> Revisando tu idea</p> : isGood(trying.result.kind) ? <p><KindBadge kind="best" /><span><strong>¡Eso es!</strong>{trying.result.kind === 'best' && now?.best && moveText(now.best) === moveText(trying.result.move) ? 'Encontraste la mejor jugada.' : noteText(trying.result, true)}</span></p> : <p><KindBadge kind={trying.result.kind} /><span><strong>Todavía no</strong>{noteText(trying.result, true)}</span></p>}
      <div className="coach-acts">{trying.result && trying.result !== 'busy' && !isGood(trying.result.kind) && <button type="button" className="pill-button is-primary" onClick={() => setTrying({ state: states[at - 1], result: null })}>Otra vez</button>}<button type="button" className="pill-button" onClick={() => setTrying(null)}>Seguir el repaso</button></div></section>
      : <section className="coach-note" aria-live="polite">{now ? <><p><KindBadge kind={now.kind} /><span><strong><b translate="no">{signOf(states[at - 1], now.move)}</b> {KIND_NAMES[now.kind]}</strong>{noteText(now, mine)}{improve && <em>{t`Mejor: ${signOf(states[at - 1], now.best!)}`}{now.idea && `. ${noteText({ note: now.idea }, mine)}`}</em>}</span></p>
        {improve && mine && <div className="coach-acts"><button type="button" className="pill-button" onClick={() => setTrying({ state: states[at - 1], result: null })}>Intentar otra jugada</button>{lesson && <Link className="pill-button" to={`/ajedrez/leccion/${lesson.id}`}>Practicar esto</Link>}</div>}</>
        : at > 0 ? <p><IonSpinner /> Revisando esta jugada</p> : <p><span><strong>{ready ? t`${sum!.accuracy}% de precisión` : t`Repasando: ${moves.length} de ${total}`}</strong>{ready ? praise ? t`Jugadas destacadas: ${praise}. Recorre la partida para verlas.` : 'Recorre la partida para ver qué funcionó y qué cambiar.' : 'Puedes empezar a verla mientras termino.'}</span></p>}</section>}
    <Curve moves={moves} total={total} at={at} onPick={go} />
    <div className="review-steps"><button type="button" aria-label="Ir al inicio" disabled={at === 0} onClick={() => go(0)}><IonIcon icon={playBackOutline} /></button><button type="button" aria-label="Jugada anterior" disabled={at === 0} onClick={() => go(at - 1)}><IonIcon icon={chevronBack} /></button><span>{Math.ceil(at / 2)} / {Math.ceil(total / 2)}</span><button type="button" aria-label="Jugada siguiente" disabled={at === total} onClick={() => go(at + 1)}><IonIcon icon={chevronForward} /></button><button type="button" aria-label="Ir al final" disabled={at === total} onClick={() => go(total)}><IonIcon icon={playForwardOutline} /></button></div>
    {nextKey >= 0 && <button type="button" className="pill-button is-primary is-wide" onClick={() => go(nextKey + 1)}>{at ? 'Siguiente momento clave' : 'Ver el primer momento clave'}</button>}
    {sum && theirs && <section className="review-sum">{opening && <p>{opening}</p>}<table><thead><tr><th scope="col">Jugadas</th><th scope="col">Tú</th><th scope="col" translate="no">{game.rival ?? 'VITAMATE'}</th></tr></thead><tbody>
      <tr><th scope="row">Precisión</th><td>{sum.accuracy}%</td><td>{theirs.accuracy}%</td></tr><tr><th scope="row"><KindBadge kind="brilliant" />Brillantes</th><td>{sum.brilliant}</td><td>{theirs.brilliant}</td></tr><tr><th scope="row"><KindBadge kind="good" />Buenas</th><td>{sum.good}</td><td>{theirs.good}</td></tr><tr><th scope="row"><KindBadge kind="inaccuracy" />Imprecisas</th><td>{sum.inaccuracy}</td><td>{theirs.inaccuracy}</td></tr><tr><th scope="row"><KindBadge kind="mistake" />Errores</th><td>{sum.mistake}</td><td>{theirs.mistake}</td></tr><tr><th scope="row"><KindBadge kind="blunder" />Errores graves</th><td>{sum.blunder}</td><td>{theirs.blunder}</td></tr></tbody></table>
      <ul>{chessStages(moves, states, game.seat).map(({ stage, accuracy }) => <li key={stage}><span>{STAGES[stage]}</span><i><b style={{ transform: `scaleX(${accuracy / 100})` }} /></i><em>{accuracy}%</em></li>)}</ul><small>El análisis se hace en tu teléfono. Es una guía para aprender, no un juez infalible.</small></section>}</>;
}

/** Una lección: mirar, resolver y seguir. */
export function ChessLessonPage({ social }: { social: SocialState }) {
  useHiddenTabs();
  const { id } = useParams<{ id: string }>();
  return <IonPage className="app-page game-screen is-chess"><IonContent fullscreen><main className="page-shell game-page is-playing school"><LessonPlay key={id} id={id} social={social} /></main></IonContent></IonPage>;
}
function LessonPlay({ id, social }: { id: string; social: SocialState }) {
  const lesson = CHESS_LESSONS.find((item) => item.id === id);
  const goBack = useBack();
  const router = useIonRouter();
  const [index, setIndex] = useState(0);
  const step = lesson?.steps[Math.min(index, lesson.steps.length - 1)];
  const [state, setState] = useState<ChessState | null>(() => step ? chessFrom(step.fen) : null);
  const [played, setPlayed] = useState<string[]>([]);
  const [word, setWord] = useState<'wrong' | 'hint' | null>(null);
  const [solved, setSolved] = useState(false);
  const [finished, setFinished] = useState(false);
  const { data } = useChess(social);
  const known = data?.lessons.includes(id) ?? false;
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!lesson || !step || !state) return <><NavBar title="Lección" back="/ajedrez" /><section className="empty-state"><h2>No encontramos esa lección</h2></section></>;
  const seat = chessFrom(step.fen).white || !step.lines ? 0 : 1;
  const own = step.lines ? state.white === (seat === 0) : false;
  const turns = Math.ceil(played.length / 2);
  const load = (next: number) => { window.clearTimeout(timer.current); setIndex(next); setState(chessFrom(lesson.steps[next].fen)); setPlayed([]); setWord(null); setSolved(false); };
  const advance = () => { if (index + 1 < lesson.steps.length) { load(index + 1); return; } sound('win'); setFinished(true); if (social.userId) void chessApi.learned(lesson.id).then(() => syncCoins(true)).catch(() => undefined); };
  const move = (choice: ChessMove) => {
    const text = moveText(choice);
    const next = chess.play(state, seat, choice);
    if (!next) return;
    const line = step.lines!.find((item) => [...played, text].every((part, place) => item[place] === part));
    if (!line && !(step.mate && next.over?.reason === 'mate')) { sound('lose'); setWord('wrong'); return; }
    sound('place'); setWord(null); setState(next);
    const done = [...played, text];
    setPlayed(done);
    if (!line || done.length >= line.length) { setSolved(true); sound('win'); return; }
    timer.current = window.setTimeout(() => { const reply = chess.play(next, 1 - seat, readMove(line[done.length])); if (!reply) return; sound('place'); setState(reply); setPlayed([...done, line[done.length]]); }, 620);
  };
  const note = step.notes && turns > 0 ? step.notes[turns - 1] : null;
  const after = CHESS_LESSONS[CHESS_LESSONS.indexOf(lesson) + 1];
  const clue = word === 'hint' && step.lines ? readMove(step.lines.find((line) => played.every((part, place) => line[place] === part))?.[played.length] ?? step.lines[0][0]) : null;
  const text = finished ? '' : word === 'wrong' ? '' : word === 'hint' && step.hint && !played.length ? say(step.hint) : solved && step.done ? say(step.done) : note ? say(note) : say(step.text);
  return <><NavBar back="/ajedrez" title={<h1><span translate="no">{say(lesson.title)}</span><small>{t`Paso ${index + 1} de ${lesson.steps.length}`}</small></h1>} />
    <div className="lesson-dots" aria-hidden="true">{lesson.steps.map((item, place) => <i key={`${item.fen}${place}`} className={place < index || finished ? 'is-done' : place === index ? 'is-now' : ''} />)}</div>
    <ChessBoard key={index} state={state} seat={seat} active={own && !solved && !finished} onMove={move} lit={step.marks && !step.lines ? step.marks.map((name) => 'abcdefgh'.indexOf(name[0]) + (8 - Number(name[1])) * 8) : undefined} badge={solved ? { square: state.last?.to ?? 0, node: <KindBadge kind="best" /> } : undefined} />
    {finished ? <section className="coach-note is-end" aria-live="polite"><IonIcon icon={checkmarkCircle} aria-hidden="true" /><h2>Lección terminada</h2><p>{known ? 'Ya la dominabas, y ahora más.' : social.userId ? t`Ganaste ${COINS.chess} VITACOINS por aprender algo nuevo.` : 'Un paso más en tu juego.'}</p><div className="coach-acts">{after && <button type="button" className="pill-button is-primary" onClick={() => router.push(`/ajedrez/leccion/${after.id}`, 'forward', 'replace')}>Siguiente lección</button>}<button type="button" className="pill-button" onClick={() => goBack('/ajedrez')}>Terminar</button></div></section>
      : <section className="coach-note" aria-live="polite">{word === 'wrong' ? <p><KindBadge kind="mistake" /><span><strong>Ésa no es</strong>La pieza vuelve a su lugar. Mira otra vez y prueba.</span></p> : <p>{solved && <KindBadge kind="best" />}<span>{solved && <strong>¡Muy bien!</strong>}<span translate="no">{text}</span>{clue && (played.length > 0 || !step.hint) && <em>{t`Mueve la pieza de ${squareName(clue.from)}.`}</em>}</span></p>}
        <div className="coach-acts">{!step.lines || solved ? <button type="button" className="pill-button is-primary is-wide" onClick={advance}>{index + 1 < lesson.steps.length ? 'Siguiente' : 'Terminar lección'}</button> : <button type="button" className="pill-button" onClick={() => setWord(word === 'hint' ? null : 'hint')}><IonIcon icon={bulbOutline} aria-hidden="true" />{word === 'hint' ? 'Ver la explicación' : 'Una pista'}</button>}</div></section>}</>;
}
