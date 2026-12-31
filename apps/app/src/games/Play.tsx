import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonModal, IonPage, useIonRouter, useIonViewWillLeave } from '@ionic/react';
import { useLocation, useParams } from 'react-router-dom';
import { arrowUndoOutline, bulbOutline, closeOutline, phoneLandscapeOutline, ellipsisHorizontal, flagOutline, helpCircleOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { CLAIM_HOURS, GAME_IDS, GAME_NAMES, ASSIST_SECONDS, chess, isGood, type ChessMove, type GradedMove, SKILL_NAMES, captured, endFor, engineOf, isBoardGame, isTableGame, outcomeOf, localDateKey, t, type AnyMove, type AnyState, type BoardGame, type CardsState, type ChessState, type CheckersState, type DominoState, type LineState, type BlackjackState, type PokerClosed, type PokerState, type TableState, type GameEnd, type GameId, type GameMatch, type GameSolo, type GameStats, type StarsState } from '@vitamate/domain';
import { useBack } from '../services/useBack';
import { gamesApi } from '../services/games';
import { isLive, listenLive } from '../services/live';
import type { SocialState } from '../state/useSocial';
import { Avatar, SheetFrame } from '../social/ui';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { useRemote } from '../social/data';
import { useHiddenTabs } from '../social/useHiddenTabs';
import { canTurn, turnGame } from '../services/gameScreen';
import { useGameLock } from './useGameLock';
import { ChessPiece, GameCover } from './art';
import { ChessBoard, CheckersBoard, LineBoard, StarsBoard } from './play-boards';
import { BOT_NAMES } from './BotFace';
import { think } from './bots';
import { KIND_NAMES, gradeMove, noteText, signOf, studyMove } from './coach';
import { KindBadge } from './SchoolBits';
import { CrosswordBoard, SudokuBoard } from './puzzles';
import { ResultSheet } from './Result';
import { RULES } from './rules';
import { closeSound, setSound, sound, soundOn } from './sound';
import { canRetry, clock, dropSolo, readSolo, sendResult, writeSolo, type SoloSave } from './store';
import { BlackjackTable, PokerTable } from './casino';
import { Coin } from '../components/CoinChip';
import { syncCoins } from '../services/coins';
import { CardsTable, DominoTable, Face, RoundEnd, type Player } from './tables';
import './games.css';
import './mesa.css';

function Rules({ game, open, onClose }: { game: GameId; open: boolean; onClose(): void }) {
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && <SheetFrame title={t`Cómo se juega ${GAME_NAMES[game]}`} onClose={onClose}><ol className="game-rules">{RULES[game].map((rule) => <li key={rule}>{rule}</li>)}</ol></SheetFrame>}</IonModal>;
}
/** Botones de arriba: sonido, reglas y rendirse. */
/** Mesas que se juegan igual de bien de pie o acostado. */
const TURNS: readonly GameId[] = ['cards', 'blackjack', 'poker'];
/** Durante la partida la barra no tiene «Volver»: se sale sólo con este botón. */
function GameBar({ title, onExit, children }: { title: React.ReactNode; onExit(): void; children: React.ReactNode }) {
  return <header className="nav-bar game-bar"><button type="button" className="game-exit" onClick={onExit}><IonIcon icon={closeOutline} aria-hidden="true" />Salir</button><div className="nav-title">{title}</div><div className="nav-actions">{children}</div></header>;
}
function ExitAlert({ open, message, onStay, onExit }: { open: boolean; message: string; onStay(): void; onExit(): void }) {
  return <IonAlert isOpen={open} header="¿Salir del juego?" message={message} buttons={[{ text: 'Seguir jugando', role: 'cancel' }, { text: 'Salir', handler: onExit }]} onDidDismiss={onStay} />;
}
function Tools({ game, onQuit, quit }: { game: GameId; onQuit?: () => void; quit: string }) {
  const [rules, setRules] = useState(false);
  const [on, setOn] = useState(soundOn);
  const [open, setOpen] = useState(false);
  return <>{canTurn && TURNS.includes(game) && <button type="button" className="nav-icon" aria-label="Girar la pantalla" onClick={turnGame}><IonIcon icon={phoneLandscapeOutline} /></button>}<button type="button" className="nav-icon" aria-label="Opciones del juego" aria-expanded={open} onClick={() => setOpen(!open)}><IonIcon icon={ellipsisHorizontal} /></button>
    {open && <div className="game-menu" role="menu" onClick={() => setOpen(false)}><button type="button" role="menuitem" onClick={() => setRules(true)}><IonIcon icon={helpCircleOutline} />Cómo se juega</button><button type="button" role="menuitem" onClick={() => { setSound(!on); setOn(!on); }}><IonIcon icon={on ? volumeHighOutline : volumeMuteOutline} />{on ? 'Quitar sonido' : 'Poner sonido'}</button>{onQuit && <button type="button" role="menuitem" className="is-danger" onClick={onQuit}><IonIcon icon={flagOutline} />{quit}</button>}</div>}
    <Rules game={game} open={rules} onClose={() => setRules(false)} /></>;
}

/** Sonido de lo que acaba de pasar en la mesa. */
function heard(game: BoardGame, before: AnyState, after: AnyState): void {
  if (isTableGame(game)) { const { last, round } = after as TableState; const chips = last && ['bet', 'raise', 'call', 'double', 'split', 'insure'].includes(last.type); sound(chips ? 'chip' : last?.type === 'check' ? 'place' : 'card'); if (round !== (before as TableState).round) window.setTimeout(() => sound('card'), 180); return; }
  if (engineOf(game).end(after)) return;
  if (game === 'chess') sound((after as ChessState).board.replace(/\./g, '').length < (before as ChessState).board.replace(/\./g, '').length ? 'take' : 'place');
  else if (game === 'checkers') sound((after as CheckersState).last?.took.length ? 'take' : 'place');
  else if (game === 'stars') sound('slide');
  else if (game === 'line') sound('place');
  else if (game === 'domino') sound((after as DominoState).last?.type === 'tile' ? 'place' : 'card');
  else sound((after as CardsState).last?.hit !== undefined ? 'take' : 'card');
}

interface TableView { game: BoardGame; state: AnyState; seat: number; active: boolean; players: Player[]; onMove(move: AnyMove): void; /** Hay una jugada en camino. */ locked?: boolean; coins?: boolean; closing?: Closing; onSkip?(): void }
function Table({ game, state, seat, active, players, onMove, locked = false, coins = false, closing = null, onSkip = () => undefined }: TableView) {
  if (game === 'blackjack') return <BlackjackTable state={state as BlackjackState} seat={seat} locked={locked} players={players} coins={coins} onMove={onMove} />;
  if (game === 'poker') return <PokerTable state={state as PokerState} seat={seat} locked={locked} players={players} coins={coins} closing={closing as PokerClosed | null} onMove={onMove} onSkip={onSkip} />;
  if (game === 'domino') return <DominoTable state={state as DominoState} seat={seat} active={active} players={players} onMove={onMove} />;
  if (game === 'cards') return <CardsTable state={state as CardsState} seat={seat} active={active} players={players} onMove={onMove} />;
  const turn = engineOf(game).turn(state);
  const out = game === 'chess' ? captured(state as ChessState) : null;
  const strip = (who: number) => { const player = players.find((item) => item.seat === who)!; return <div className={`duel-seat${turn === who ? ' is-turn' : ''}`}><Face player={player} size={40} /><span><strong translate="no">{who === seat ? 'Tú' : player.name}</strong><small>{turn === who ? who === seat ? 'Tu turno' : player.bot ? 'Pensando' : 'Su turno' : ' '}</small></span>
    {out && <i className="duel-taken" aria-hidden="true">{(who === 0 ? out.black : out.white).map((piece, index) => <ChessPiece key={index} piece={piece} />)}</i>}{!player.bot && who !== seat && <em className={player.here ? 'is-here' : ''}>{player.here ? 'En la mesa' : ''}</em>}</div>; };
  return <div className="duel">{strip(1 - seat)}{game === 'chess' ? <ChessBoard state={state as ChessState} seat={seat} active={active} onMove={onMove} /> : game === 'checkers' ? <CheckersBoard state={state as CheckersState} seat={seat} active={active} onMove={onMove} /> : game === 'line' ? <LineBoard state={state as LineState} seat={seat} active={active} onMove={onMove} /> : <StarsBoard state={state as StarsState} seat={seat} active={active} onMove={onMove} />}{strip(seat)}</div>;
}
type RoundClose = { winner: number; points: number };
type Closing = RoundClose | PokerClosed | null;
/** Juegos que caben en la pantalla sin deslizar. */
const FITTED: readonly GameId[] = ['domino', 'cards', 'blackjack', 'poker'];
/** Cuánto se queda a la vista el final antes de abrir el resultado. */
const endWait = (game: BoardGame, state: AnyState | null | undefined): number => game === 'line' ? 1_900 : game === 'poker' ? (state as PokerState | null)?.closed?.shown ? 5_200 : 2_600 : game === 'blackjack' ? 1_600 + ((state as BlackjackState | null)?.closed?.dealer.length ?? 0) * 420 : 900;
/** Entre mano y mano se enseña el cierre un momento. */
function useClosing(game: BoardGame, state: AnyState | null): [closing: Closing, skip: () => void] {
  const closed = state && ['domino', 'cards', 'poker'].includes(game) ? (state as DominoState | CardsState | PokerState).closed : null;
  const round = state && 'round' in state ? state.round : 0;
  const [seen, setSeen] = useState(round);
  const wait = game !== 'poker' ? 4_200 : (closed as PokerClosed | null)?.shown ? 6_800 : 3_000;
  useEffect(() => { if (!closed || seen === round) return undefined; sound('turn'); const timer = window.setTimeout(() => setSeen(round), wait); return () => window.clearTimeout(timer); }, [closed, round, seen, wait]);
  useEffect(() => { if (!closed && seen !== round) setSeen(round); }, [closed, round, seen]);
  const skip = useCallback(() => setSeen(round), [round]);
  return [closed && seen !== round && state && !engineOf(game).end(state) ? closed : null, skip];
}

const LATER = 'Sin conexión. Tus puntos se suman cuando vuelva la señal.';
interface Finished { solo: GameSolo | null; outcome: 'win' | 'draw' | 'loss'; reason: string; text: string; points: number | null }

/** Contra VITAMATE, o un pasatiempo. */
export function SoloPage({ social }: { social: SocialState }) {
  useHiddenTabs();
  const { game: raw } = useParams<{ game: string }>();
  const daily = useLocation().search.includes('reto=1');
  const goBack = useBack();
  const game = GAME_IDS.find((item) => item === raw) ?? null;
  const user = social.userId ?? '';
  const [save, setSave] = useState<SoloSave | null>(() => game ? readSolo(user, game, daily) : null);
  const home = useRemote('games', () => gamesApi.home(localDateKey()));
  useIonViewWillLeave(closeSound);
  if (!game || !save) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page"><NavBar title={game ? GAME_NAMES[game] : 'Juegos'} back="/juegos" /><section className="empty-state"><h2>No hay una partida abierta</h2><p>Empieza una nueva cuando quieras.</p><button type="button" className="pill-button is-primary" onClick={() => goBack(game ? `/juegos/${game}` : '/juegos')}>Ir al juego</button></section></main></IonContent></IonPage>;
  const back = () => goBack(`/juegos/${game}`);
  const props = { user, save, before: home.data?.stats ?? null, onAgain: setSave, onBack: back, onCounted: () => void home.refresh() };
  return isBoardGame(game) ? <BotGame key={save.solo.id} {...props} game={game} me={social.overview?.me ?? null} /> : <PuzzleGame key={save.solo.id} {...props} />;
}

interface SessionProps { user: string; save: SoloSave; before: GameStats | null; onAgain(save: SoloSave): void; onBack(): void; onCounted(): void }
/** Pide otra partida igual. Sin conexión se juega de todos modos, sin contar para la tabla. */
export async function openSolo(user: string, draft: Parameters<typeof gamesApi.start>[0], seat: number, coach = false): Promise<SoloSave> {
  let solo: GameSolo;
  let local = false;
  try { solo = await gamesApi.start(draft); } catch (error) {
    const { status = 0, code } = error as { status?: number; code?: string };
    if (draft.daily || (status && ![502, 503, 504].includes(status) && code !== 'USERNAME_REQUIRED')) throw error;
    local = true;
    solo = { ...draft, id: crypto.randomUUID(), seed: Math.floor(Math.random() * 2 ** 31), startedAt: new Date().toISOString(), elapsed: 0, outcome: null, seconds: null, points: 0, hints: 0 };
  }
  const save: SoloSave = { solo, seat, moves: [], puzzle: null, since: Date.now() - solo.elapsed * 1_000, local, ...(coach ? { coach } : {}) };
  writeSolo(user, save);
  return save;
}

/** El maestro al lado: explica tu última jugada, da pistas y deja regresarla. */
function Tutor({ state, seat, moves, over, onBack }: { state: ChessState; seat: number; moves: Array<[number, AnyMove]>; over: boolean; onBack(): void }) {
  const [graded, setGraded] = useState<{ at: number; result: GradedMove; sign: string } | null>(null);
  const [hint, setHint] = useState<{ at: number; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mineTurn = !over && (state.white ? 0 : 1) === seat;
  // El número de jugada propia más reciente.
  const last = moves.length - (moves.length && moves[moves.length - 1][0] !== seat ? 1 : 0);
  useEffect(() => {
    if (!last || moves[last - 1][0] !== seat || graded?.at === last) return undefined;
    let gone = false;
    let before = chess.start(2, 0);
    for (const [who, move] of moves.slice(0, last - 1)) before = chess.play(before, who, move as ChessMove) ?? before;
    const move = moves[last - 1][1] as ChessMove;
    const next = chess.play(before, seat, move);
    if (next) void gradeMove(before, move, next).then((result) => { if (!gone) setGraded({ at: last, result, sign: signOf(before, move) }); });
    return () => { gone = true; };
    // sólo cuando hay una jugada nueva
  }, [last, seat]);
  const now = graded?.at === last && last > 0 ? graded : null;
  const clue = hint?.at === state.count ? hint.text : '';
  return <section className="coach-note" aria-live="polite">{clue ? <p><IonIcon icon={bulbOutline} aria-hidden="true" /><span>{clue}</span></p> : now ? <p><KindBadge kind={now.result.kind} /><span><strong><b translate="no">{now.sign}</b> {KIND_NAMES[now.result.kind]}</strong>{noteText(now.result, true)}</span></p> : <p><span>{last ? 'Revisando tu jugada' : 'Juega y te voy explicando cada jugada.'}</span></p>}
    {!over && <div className="coach-acts"><button type="button" className="pill-button" disabled={!mineTurn || busy} onClick={() => { setBusy(true); void studyMove(state).then(async ({ best }) => { const next = best && chess.play(state, seat, best); if (!best || !next) return; const why = await gradeMove(state, best, next, 250); setHint({ at: state.count, text: `${t`Mira ${signOf(state, best)}.`} ${noteText(why, true)}` }); }).finally(() => setBusy(false)); }}><IonIcon icon={bulbOutline} aria-hidden="true" />Una pista</button><button type="button" className={`pill-button${now && !isGood(now.result.kind) ? ' is-primary' : ''}`} disabled={!mineTurn || last < 1} onClick={onBack}><IonIcon icon={arrowUndoOutline} aria-hidden="true" />Regresar jugada</button></div>}</section>;
}

function BotGame({ game, me, user, save, before, onAgain, onBack, onCounted }: SessionProps & { game: BoardGame; me: Parameters<typeof Avatar>[0]['person'] | null }) {
  const engine = engineOf(game);
  const { solo, seat } = save;
  const router = useIonRouter();
  const moves = useRef(save.moves.slice());
  const [state, setState] = useState<AnyState>(() => { let now = engine.start(solo.seats, solo.seed, solo.goal); for (const [who, move] of save.moves) now = engine.play(now, who, move) ?? now; return now; });
  const live = useRef(state);
  /** Ya terminó para ti, aunque los bots pudieran seguir. */
  const done = useRef(false);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [quitting, setQuitting] = useState(false);
  const [toast, say] = useSay();
  const [closing, skip] = useClosing(game, state);
  const lock = useGameLock(!finished, TURNS.includes(game), FITTED.includes(game));
  const leave = () => { lock.free(); onBack(); };
  // En las mesas con fichas no se dibuja nada que no se vería sentado ahí: ni la carta tapada de la casa ni las de los bots.
  const seen = useMemo(() => isTableGame(game) ? engine.view(state, seat) : state, [engine, game, state, seat]);
  const players: Player[] = Array.from({ length: solo.seats }, (_, index) => ({ seat: index, name: index === seat ? 'Tú' : BOT_NAMES[(index - seat + solo.seats) % solo.seats - 1] ?? BOT_NAMES[0], person: index === seat && me ? { ...me, username: '' } : null, bot: index !== seat, here: true }));
  const finish = useCallback(async (end: GameEnd | null) => {
    const outcome = end ? outcomeOf(end, seat) : 'loss';
    sound(outcome === 'loss' ? 'lose' : 'win');
    dropSolo(user, game);
    const shown: Finished = { solo: null, outcome, reason: end?.reason ?? 'resigned', text: end && outcome === 'loss' && solo.seats > 2 && !isTableGame(game) ? players.find((player) => player.seat === end.winners[0])?.name ?? '' : '', points: save.local ? 0 : null };
    setFinished(shown);
    if (save.local) return;
    try { const done = await sendResult(user, { id: solo.id, seat, moves: moves.current, resigned: !end, helped: Boolean(save.coach) }); setFinished({ ...shown, solo: done, points: done.points }); onCounted(); } catch (error) { setFinished({ ...shown, points: 0 }); say(canRetry(error) ? LATER : error instanceof Error ? error.message : 'No se pudo guardar el resultado.'); }
    // los jugadores no cambian durante la partida
  }, [seat, user, game, save.local, save.coach, solo.id, solo.seats, onCounted, say]);
  const play = useCallback((who: number, move: AnyMove) => {
    if (done.current) return;
    const next = engine.play(live.current, who, move);
    if (!next) return;
    heard(game, live.current, next);
    live.current = next;
    moves.current.push([who, move]);
    writeSolo(user, { ...save, moves: moves.current });
    setState(next);
    const end = isTableGame(game) ? endFor(game, next, seat) : engine.end(next);
    if (end) { done.current = true; window.setTimeout(() => void finish(end), move && 'type' in move && move.type === 'leave' ? 0 : endWait(game, next)); }
  }, [engine, game, save, seat, user, finish]);
  /** Regresa tu última jugada y la respuesta. */
  const undo = () => {
    const mine = moves.current.map(([who]) => who).lastIndexOf(seat);
    if (mine < 0 || done.current) return;
    moves.current = moves.current.slice(0, mine);
    let now = engine.start(solo.seats, solo.seed, solo.goal);
    for (const [who, move] of moves.current) now = engine.play(now, who, move) ?? now;
    live.current = now;
    writeSolo(user, { ...save, moves: moves.current });
    setState(now);
  };
  const turn = engine.turn(state);
  useEffect(() => {
    if (turn < 0 || turn === seat || closing || finished || done.current) return undefined;
    let gone = false;
    const wait = game === 'cards' || game === 'poker' ? 1_050 : game === 'domino' ? 850 : 380;
    const started = Date.now();
    void think(game, state, solo.level).then(([who, move]) => { window.setTimeout(() => { if (!gone && live.current === state) play(who, move); }, Math.max(0, wait - (Date.now() - started))); });
    return () => { gone = true; };
  }, [state, turn, seat, closing, finished, game, solo.level, play]);
  return <IonPage className={`app-page game-screen is-${game}`}><IonContent fullscreen scrollY={!FITTED.includes(game)}><main className="page-shell game-page is-playing">
    <GameBar onExit={finished ? leave : lock.ask} title={<h1>{GAME_NAMES[game]}<small>{game === 'blackjack' ? 'Mesa de prueba' : SKILL_NAMES[solo.level]}{save.coach ? ' · Con maestro' : ''}{save.local ? ' · Sin conexión, no cuenta' : ''}</small></h1>}><Tools game={game} quit={isTableGame(game) ? 'Levantarme de la mesa' : 'Rendirme'} onQuit={finished ? undefined : () => setQuitting(true)} /></GameBar>
    <Table game={game} state={seen} seat={seat} active={turn === seat && !finished && !closing} players={players} closing={closing} onSkip={skip} onMove={(move) => play(seat, move)} />
    {save.coach && game === 'chess' && <Tutor state={state as ChessState} seat={seat} moves={moves.current} over={Boolean(finished) || turn < 0} onBack={undo} />}
    {closing && game !== 'poker' && <RoundEnd closed={closing as RoundClose} scores={(state as DominoState).scores} goal={solo.goal} players={players} seat={seat} />}
  </main></IonContent>
    <ExitAlert open={lock.asking} message="Tu partida se guarda como va y la puedes continuar cuando quieras." onStay={lock.stay} onExit={leave} />
    <IonAlert isOpen={quitting} header={isTableGame(game) ? '¿Levantarte de la mesa?' : '¿Rendirte?'} message={isTableGame(game) ? 'Se cuenta cómo vas ahora. Lo que ya apostaste en esta mano se pierde.' : 'La partida cuenta como perdida.'} buttons={[{ text: 'Seguir jugando', role: 'cancel' }, { text: isTableGame(game) ? 'Levantarme' : 'Rendirme', role: 'destructive', handler: () => { if (isTableGame(game)) play(seat, { type: 'leave' }); else void finish(null); } }]} onDidDismiss={() => setQuitting(false)} />
    {finished && <ResultSheet game={game} {...finished} level={solo.level} before={before} onClose={onBack} onAgain={async () => onAgain(await openSolo(user, { game, level: solo.level, seats: solo.seats, goal: solo.goal, daily: null, language: solo.language }, DUELS.includes(game) ? 1 - seat : seat, save.coach))} onReview={game === 'chess' && !save.local && finished.points !== null && moves.current.length >= 6 ? () => { onBack(); router.push(`/ajedrez/partida/${solo.id}`); } : undefined} />}
    {toast}</IonPage>;
}
/** Aviso breve con la firma que usan las demás pantallas, al revés. */
function useSay(): [React.ReactNode, (text: string) => void] { const [say, toast] = useToast(); return [toast, say]; }

function PuzzleGame({ user, save, before, onAgain, onBack, onCounted }: SessionProps) {
  const { solo } = save;
  const [now, setNow] = useState(Date.now());
  const [finished, setFinished] = useState<Finished | null>(() => solo.outcome ? { solo, outcome: solo.outcome, reason: '', text: '', points: solo.points } : null);
  const [quitting, setQuitting] = useState(false);
  const [toast, say] = useSay();
  const puzzle = useRef(save.puzzle);
  useEffect(() => { if (finished) return undefined; const timer = window.setInterval(() => setNow(Date.now()), 1_000); return () => window.clearInterval(timer); }, [finished]);
  const lock = useGameLock(!finished, false);
  const leave = () => { lock.free(); onBack(); };
  const seconds = finished?.solo?.seconds ?? Math.max(0, Math.floor((now - save.since) / 1_000));
  const finish = async (answer: string | null, hints: number) => {
    const outcome = answer ? 'win' : 'loss';
    sound(answer ? 'win' : 'lose');
    const local: Finished = { solo: { ...solo, seconds, hints }, outcome, reason: '', text: '', points: save.local ? 0 : null };
    setFinished(local);
    if (save.local) { dropSolo(user, solo.game); return; }
    try { const done = await sendResult(user, { id: solo.id, answer, hints }); setFinished({ ...local, solo: done, points: done.points }); if (solo.daily) writeSolo(user, { ...save, solo: done, puzzle: puzzle.current }); else dropSolo(user, solo.game); onCounted(); } catch (error) { setFinished({ ...local, points: 0 }); if (!canRetry(error)) dropSolo(user, solo.game, Boolean(solo.daily)); say(canRetry(error) ? LATER : error instanceof Error ? error.message : 'No se pudo guardar el resultado.'); }
  };
  const Board = solo.game === 'sudoku' ? SudokuBoard : CrosswordBoard;
  return <IonPage className={`app-page game-screen is-${solo.game}`}><IonContent fullscreen><main className="page-shell game-page is-playing">
    <GameBar onExit={finished ? leave : lock.ask} title={<h1>{GAME_NAMES[solo.game]}<small>{solo.daily ? 'Reto del día' : SKILL_NAMES[solo.level]}{save.local ? ' · Sin conexión, no cuenta' : ''}</small></h1>}><span className="game-clock" role="timer">{clock(seconds)}</span><Tools game={solo.game} quit="Dejarlo así" onQuit={finished ? undefined : () => setQuitting(true)} /></GameBar>
    <Board solo={solo} saved={save.puzzle} locked={Boolean(finished)} onSave={(next) => { puzzle.current = next; writeSolo(user, { ...save, puzzle: next }); }} onSolved={(answer, hints) => { window.setTimeout(() => void finish(answer, hints), 500); }} />
  </main></IonContent>
    <ExitAlert open={lock.asking} message="Lo que llevas se guarda, pero el reloj sigue corriendo." onStay={lock.stay} onExit={leave} />
    <IonAlert isOpen={quitting} header="¿Dejarlo así?" message={solo.daily ? 'El reto de hoy ya no se podrá terminar.' : 'Este juego se cierra sin sumar puntos.'} buttons={[{ text: 'Seguir', role: 'cancel' }, { text: 'Dejarlo', role: 'destructive', handler: () => { void finish(null, puzzle.current?.hints ?? 0); } }]} onDidDismiss={() => setQuitting(false)} />
    {finished && <ResultSheet game={solo.game} {...finished} level={solo.level} seconds={finished.solo?.seconds ?? undefined} daily={solo.daily ?? undefined} before={before} onClose={onBack} onAgain={solo.daily ? undefined : async () => onAgain(await openSolo(user, { game: solo.game, level: solo.level, seats: 1, goal: 0, daily: null, language: solo.language }, 0))} />}
    {toast}</IonPage>;
}

const DUELS: readonly BoardGame[] = ['chess', 'checkers', 'stars', 'line'];
/** Una partida con amistades. El servidor lleva el juego; aquí se dibuja y se manda cada jugada. */
export function MatchPage({ social }: { social: SocialState }) {
  useHiddenTabs();
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const goBack = useBack();
  const [match, setMatch] = useState<GameMatch | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const [result, setResult] = useState(false);
  const [toast, say] = useSay();
  const home = useRemote('games', () => gamesApi.home(localDateKey()));
  const shown = useRef<GameMatch | null>(null);
  const holding = useRef(false);
  const accept = useCallback((next: GameMatch) => {
    const before = shown.current;
    // Una respuesta vieja que llega tarde no regresa la partida.
    if (before && (next.version < before.version || (holding.current && next.version <= before.version))) return;
    if (before?.state && next.state && next.version > before.version && !holding.current) heard(next.game, before.state, next.state);
    if (before && before.status === 'playing' && next.status === 'playing' && before.turn !== next.turn && next.turn === next.mine) sound('turn');
    holding.current = false;
    shown.current = next;
    setMatch(next);
    setError('');
  }, []);
  const load = useCallback(async () => { try { accept(await gamesApi.match(id)); } catch (reason) { if (!shown.current) setError(reason instanceof Error ? reason.message : 'No pudimos cargar la partida.'); } }, [accept, id]);
  const { status, turn, mine } = match ?? {};
  const live = status === 'waiting' || status === 'playing';
  const quick = status === 'playing' && (turn !== mine || match?.game === 'cards');
  const ready = Boolean(social.userId);
  useEffect(() => {
    if (!ready) return undefined;
    let timer = 0;
    let stopped = false;
    // Con señal en vivo basta preguntar de vez en cuando; si un bot tiene el turno, alguien tiene que preguntar para que juegue.
    const bot = shown.current?.seats.find((seat) => seat.seat === turn)?.bot;
    const every = !match ? 0 : !live ? 0 : bot ? 1_150 : quick ? isLive() ? 4_000 : 1_600 : 6_000;
    const next = () => { timer = window.setTimeout(() => { if (document.hidden) { next(); return; } void load().finally(() => { if (!stopped) next(); }); }, every); };
    if (!match) void load(); else if (every) next();
    const stop = listenLive(({ event, actor }) => { if (event === 'game' && actor === id) void load(); });
    const wake = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', wake);
    return () => { stopped = true; window.clearTimeout(timer); stop(); document.removeEventListener('visibilitychange', wake); };
    // el ritmo depende de cómo va la partida, no de cada respuesta
  }, [ready, live, quick, turn, Boolean(match), load, id]);
  useIonViewWillLeave(closeSound);
  const { refresh } = home;
  const ended = useRef(false);
  useEffect(() => { if (status !== 'done' || ended.current || !match) return undefined; ended.current = true; const outcome = match.result && match.mine !== null ? outcomeOf(match.result, match.mine) : 'loss'; const timer = window.setTimeout(() => { sound(outcome === 'loss' ? 'lose' : 'win'); setResult(true); void refresh(); if (match.stake) void syncCoins(true); }, endWait(match.game, match.state)); return () => window.clearTimeout(timer); }, [status, match, refresh]);
  const [closing, skip] = useClosing(match?.game ?? 'chess', match?.state ?? null);
  const playing = status === 'playing' && Boolean(match?.state);
  const lock = useGameLock(playing, Boolean(match?.state) && TURNS.includes(match!.game), Boolean(match) && FITTED.includes(match!.game));
  const send = async (action: () => Promise<GameMatch>) => { if (sending) return; setSending(true); try { accept(await action()); } catch (reason) { holding.current = false; say(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); shown.current = null; await load(); } finally { setSending(false); } };
  const move = (chosen: AnyMove) => {
    if (!match?.state || match.mine === null) return;
    // En los tableros abiertos la jugada se ve de inmediato y el servidor la confirma después.
    if (DUELS.includes(match.game)) { const next = engineOf(match.game).play(match.state, match.mine, chosen); if (!next) return; heard(match.game, match.state, next); holding.current = true; const seen = { ...match, state: next, turn: engineOf(match.game).turn(next) }; shown.current = seen; setMatch(seen); }
    void send(() => gamesApi.move(id, chosen));
  };
  const players = useMemo<Player[]>(() => (match?.seats ?? []).map((seat) => ({ seat: seat.seat, name: seat.bot && !seat.person ? BOT_NAMES[seat.seat % BOT_NAMES.length] : seat.person?.name ?? BOT_NAMES[0], person: seat.person, bot: Boolean(seat.bot), here: seat.here })), [match?.seats]);
  if (!match) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page"><NavBar title="Partida" back="/juegos" />{error ? <LoadError text={error} onRetry={() => void load()} /> : <Skeleton tall />}</main></IonContent></IonPage>;
  const { game } = match;
  const me = match.seats.find((seat) => seat.seat === match.mine);
  const turnSeat = match.seats.find((seat) => seat.seat === match.turn);
  const waited = (Date.now() - Date.parse(match.turnAt)) / 1_000;
  const late = status === 'playing' && turnSeat && !turnSeat.bot && turnSeat.seat !== match.mine && (match.seats.length === 2 && !isTableGame(game) ? waited > CLAIM_HOURS * 3_600 : waited > ASSIST_SECONDS && turnSeat.idle > ASSIST_SECONDS);
  const host = match.seats[0]?.person;
  const title = <h1>{GAME_NAMES[game]}<small>{match.stake ? t`Entrada: ${match.stake} VITACOINS` : isTableGame(game) ? 'Mesa de prueba' : 'Con amistades'}{match.goal && !isTableGame(game) ? t` · a ${match.goal} puntos` : ''}</small></h1>;
  const tools = <Tools game={game} quit={status === 'waiting' ? 'Cancelar la invitación' : isTableGame(game) ? 'Levantarme de la mesa' : 'Dejar la partida'} onQuit={live && me?.status !== 'invited' ? () => setQuitting(true) : undefined} />;
  return <IonPage className={`app-page game-screen is-${game}`}><IonContent fullscreen scrollY={!match.state || !FITTED.includes(game)}><main className="page-shell game-page is-playing">
    {playing ? <GameBar onExit={lock.ask} title={title}>{tools}</GameBar> : <NavBar back="/juegos" title={title}>{tools}</NavBar>}
    {status === 'waiting' ? <section className="match-lobby"><GameCover game={game} />{match.stake ? <p className="result-coins"><Coin />{t`Entrada: ${match.stake} VITACOINS`}</p> : null}<h2>{me?.status === 'invited' ? t`${host?.name ?? ''} te invitó a jugar` : 'Esperando a que entren'}</h2>
      <ul>{match.seats.map((seat) => <li key={seat.seat}><Face player={players[match.seats.indexOf(seat)]} size={44} /><span><strong translate="no">{seat.seat === match.mine ? 'Tú' : players[match.seats.indexOf(seat)].name}</strong><small>{seat.bot ? 'Juega VITAMATE' : seat.status === 'joined' ? 'En la mesa' : seat.status === 'left' ? 'No puede' : 'Invitación enviada'}</small></span><i className={`is-${seat.status}`} /></li>)}</ul>
      {me?.status === 'invited' ? <div className="lobby-actions"><button type="button" className="pill-button" disabled={sending} onClick={() => { void gamesApi.answer(id, false).then(() => { void refresh(); goBack('/juegos'); }, (reason: Error) => say(reason.message)); }}>Ahora no</button><button type="button" className="pill-button is-primary" disabled={sending} onClick={() => void send(() => gamesApi.answer(id, true)).then(() => { if (match.stake) void syncCoins(true); })}>Jugar</button></div>
        : match.hosting && match.seats.filter((seat) => seat.status === 'joined').length >= 2 ? <button type="button" className="pill-button is-primary" disabled={sending} onClick={() => void send(() => gamesApi.begin(id))}>Empezar sin esperar</button> : <p>Empieza sola cuando todas las personas contesten. Puedes salir: te avisamos.</p>}</section>
      : status === 'cancelled' || !match.state ? <section className="empty-state"><h2>Esta partida se canceló</h2><p>Puedes empezar otra cuando quieras.</p><button type="button" className="pill-button is-primary" onClick={() => goBack(`/juegos/${game}`)}>Jugar otra</button></section>
      : <><Table game={game} state={match.state} seat={match.mine ?? 0} active={status === 'playing' && match.turn === match.mine && !sending && !closing} players={players} locked={sending || status !== 'playing'} coins={Boolean(match.stake)} closing={closing} onSkip={skip} onMove={move} />
        {late && <button type="button" className="match-late" disabled={sending} onClick={() => void send(() => gamesApi.nudge(id))}>{match.seats.length === 2 && !isTableGame(game) ? t`${turnSeat.person?.name ?? ''} dejó de jugar. Dar la partida por ganada` : isTableGame(game) ? t`${turnSeat.person?.name ?? ''} no responde. Seguir sin esperar` : t`${turnSeat.person?.name ?? ''} no responde. Que VITAMATE juegue su turno`}</button>}
        {closing && game !== 'poker' && <RoundEnd closed={closing as RoundClose} scores={(match.state as DominoState).scores} goal={match.goal} players={players} seat={match.mine ?? 0} />}</>}
  </main></IonContent>
    <ExitAlert open={lock.asking} message={isTableGame(game) ? 'La mesa sigue abierta y tu lugar se guarda, pero si tardas en contestar puede seguir sin ti.' : 'La partida sigue abierta. Te avisamos cuando te toque.'} onStay={lock.stay} onExit={() => { lock.free(); goBack('/juegos'); }} />
    <IonAlert isOpen={quitting} header={status === 'waiting' ? '¿Cancelar la invitación?' : isTableGame(game) ? '¿Levantarte de la mesa?' : '¿Dejar la partida?'} message={status === 'waiting' ? '' : isTableGame(game) ? 'Te llevas tus fichas. Lo que ya apostaste en esta mano se queda en la mesa.' : match.seats.length > 2 ? 'Cuenta como derrota y VITAMATE toma tu lugar.' : 'Cuenta como derrota.'} buttons={[{ text: 'Seguir', role: 'cancel' }, { text: 'Dejarla', role: 'destructive', handler: () => { void gamesApi.leave(id).then(() => { lock.free(); void refresh(); if (match.stake) void syncCoins(true); goBack('/juegos'); }, (reason: Error) => say(reason.message)); } }]} onDidDismiss={() => setQuitting(false)} />
    {result && match.result && match.mine !== null && <ResultSheet game={game} outcome={outcomeOf(match.result, match.mine)} reason={match.result.reason} coins={match.stake ? { left: Math.floor((match.state as TableState | null)?.stacks[match.mine] ?? 0), stake: match.stake } : undefined} text={match.result.winners.includes(match.mine) || isTableGame(game) ? '' : players.find((player) => player.seat === match.result!.winners[0])?.name ?? ''} points={me?.points ?? 0} before={home.data?.stats ?? null} scores={match.result.scores?.some(Boolean) ? { list: match.result.scores, players } : undefined} onClose={() => goBack('/juegos')} onReview={match.game === 'chess' && ((match.state as ChessState | null)?.log?.length ?? 0) >= 6 ? () => router.push(`/ajedrez/partida/${match.id}`) : undefined} onAgain={async () => {
      const people = match.seats.flatMap((seat) => seat.person && seat.seat !== match.mine ? [seat.person.id] : []);
      const next = await gamesApi.invite({ id: crypto.randomUUID(), game, people, bots: match.seats.filter((seat) => !seat.person).length, level: match.seats.find((seat) => seat.bot && !seat.person)?.bot ?? 2, goal: match.goal, stake: match.stake });
      if (match.stake) void syncCoins(true);
      router.push(`/juegos/partida/${next.id}`, 'forward', 'replace');
    }} />}
    {toast}</IonPage>;
}
