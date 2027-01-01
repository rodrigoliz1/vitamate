import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonModal, IonPage, useIonRouter, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useLocation, useParams } from 'react-router-dom';
import { arrowUndoOutline, bulbOutline, closeOutline, ellipsisHorizontal, flagOutline, helpCircleOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { CITY_VERSION, soloStart, ABSENT_SECONDS, CITY_MODES, CLAIM_HOURS, IDLE_LIMIT, cityBeat, idleTimes, isTimed, turnSeconds, GAME_IDS, GAME_NAMES, ASSIST_SECONDS, chess, isGood, type ChessMove, type GradedMove, SKILL_NAMES, captured, endFor, engineOf, isBoardGame, isTableGame, outcomeOf, potShares, worthOf, localDateKey, t, type AnyMove, type AnyState, type BoardGame, type CardsState, type CityRounds, type CityState, type ChessState, type CheckersState, type DominoState, type LineState, type BlackjackState, type PokerState, type TableState, type GameEnd, type GameId, type GameMatch, type GameSolo, type GameStats, type StarsState } from '@vitamate/domain';
import { useBack } from '../services/useBack';
import { gamesApi } from '../services/games';
import { isLive, listenLive } from '../services/live';
import type { SocialState } from '../state/useSocial';
import { Avatar, SheetFrame } from '../social/ui';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { useRemote } from '../social/data';
import { useHiddenTabs } from '../social/useHiddenTabs';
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
import { BlackjackTable } from './blackjack';
import { PokerTable } from './poker';
import { CardsTable } from './vitacards';
import { citizens } from './city/board';
import { CityTable } from './city/table';
import { CityRoom } from './city/lobby';
import { myToken } from './city/token';
import { StageAsk, StageScreen, type Clock, type Frame } from './stage';
import { Coin } from '../components/CoinChip';
import { syncCoins, useCoins } from '../services/coins';
import { DominoTable, Face, RoundEnd, type Player } from './tables';
import './games.css';
import './mesa.css';

function Rules({ game, open, onClose }: { game: GameId; open: boolean; onClose(): void }) {
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && <SheetFrame title={t`Cómo se juega ${GAME_NAMES[game]}`} onClose={onClose}><ol className="game-rules">{RULES[game].map((rule) => <li key={rule}>{rule}</li>)}</ol></SheetFrame>}</IonModal>;
}
/** Mesas que se juegan con la pantalla acostada y cuentan paso por paso lo que va pasando. */
const STAGED: readonly GameId[] = ['cards', 'blackjack', 'poker', 'city'];
/** Durante la partida la barra no tiene «Volver»: se sale sólo con este botón. */
function GameBar({ title, onExit, children }: { title: React.ReactNode; onExit(): void; children: React.ReactNode }) {
  return <header className="nav-bar game-bar"><button type="button" className="game-exit" onClick={onExit}><IonIcon icon={closeOutline} aria-hidden="true" />Salir</button><div className="nav-title">{title}</div><div className="nav-actions">{children}</div></header>;
}
function ExitAlert({ open, message, onStay, onExit }: { open: boolean; message: string; onStay(): void; onExit(): void }) {
  return <IonAlert isOpen={open} header="¿Salir del juego?" message={message} buttons={[{ text: 'Seguir jugando', role: 'cancel' }, { text: 'Salir', handler: onExit }]} onDidDismiss={onStay} />;
}
/** Botones de arriba: sonido, reglas y rendirse. */
function Tools({ game, onQuit, quit }: { game: GameId; onQuit?: () => void; quit: string }) {
  const [rules, setRules] = useState(false);
  const [on, setOn] = useState(soundOn);
  const [open, setOpen] = useState(false);
  return <><button type="button" className="nav-icon" aria-label="Opciones del juego" aria-expanded={open} onClick={() => setOpen(!open)}><IonIcon icon={ellipsisHorizontal} /></button>
    {open && <div className="game-menu" role="menu" onClick={() => setOpen(false)}><button type="button" role="menuitem" onClick={() => setRules(true)}><IonIcon icon={helpCircleOutline} />Cómo se juega</button><button type="button" role="menuitem" onClick={() => { setSound(!on); setOn(!on); }}><IonIcon icon={on ? volumeHighOutline : volumeMuteOutline} />{on ? 'Quitar sonido' : 'Poner sonido'}</button>{onQuit && <button type="button" role="menuitem" className="is-danger" onClick={onQuit}><IonIcon icon={flagOutline} />{quit}</button>}</div>}
    <Rules game={game} open={rules} onClose={() => setRules(false)} /></>;
}

/** Sonido de lo que acaba de pasar en la mesa. */
function heard(game: BoardGame, before: AnyState, after: AnyState): void {
  // Las mesas de cartas ponen su propio sonido a cada paso.
  if (STAGED.includes(game) || engineOf(game).end(after)) return;
  if (game === 'chess') sound((after as ChessState).board.replace(/\./g, '').length < (before as ChessState).board.replace(/\./g, '').length ? 'take' : 'place');
  else if (game === 'checkers') sound((after as CheckersState).last?.took.length ? 'take' : 'place');
  else if (game === 'stars') sound('slide');
  else if (game === 'line') sound('place');
  else sound((after as DominoState).last?.type === 'tile' ? 'place' : 'card');
}

interface TableView { game: BoardGame; state: AnyState; seat: number; active: boolean; players: Player[]; clock?: Clock | null; onMove(move: AnyMove): void }
interface StageView { game: BoardGame; state: AnyState; seat: number; players: Player[]; locked: boolean; coins: boolean; frame: Frame; clock?: Clock | null; onMove(move: AnyMove): void; onCalm(count: number): void }
/** Póker, blackjack y VitaCards, sobre su mesa. */
function StageTable({ game, state, ...props }: StageView) {
  return game === 'blackjack' ? <BlackjackTable state={state as BlackjackState} {...props} /> : game === 'poker' ? <PokerTable state={state as PokerState} {...props} /> : game === 'city' ? <CityTable state={state as CityState} {...props} /> : <CardsTable state={state as CardsState} {...props} />;
}
function Table({ game, state, seat, active, players, clock, onMove }: TableView) {
  if (game === 'domino') return <DominoTable state={state as DominoState} seat={seat} active={active} players={players} clock={clock} onMove={onMove} />;
  const turn = engineOf(game).turn(state);
  const out = game === 'chess' ? captured(state as ChessState) : null;
  const strip = (who: number) => { const player = players.find((item) => item.seat === who)!; return <div className={`duel-seat${turn === who ? ' is-turn' : ''}`}><Face player={player} size={40} /><span><strong translate="no">{who === seat ? 'Tú' : player.name}</strong><small>{turn === who ? who === seat ? 'Tu turno' : player.bot ? 'Pensando' : 'Su turno' : ' '}</small></span>
    {out && <i className="duel-taken" aria-hidden="true">{(who === 0 ? out.black : out.white).map((piece, index) => <ChessPiece key={index} piece={piece} />)}</i>}{!player.bot && who !== seat && <em className={player.here ? 'is-here' : ''}>{player.here ? 'En la mesa' : ''}</em>}</div>; };
  return <div className="duel">{strip(1 - seat)}{game === 'chess' ? <ChessBoard state={state as ChessState} seat={seat} active={active} onMove={onMove} /> : game === 'checkers' ? <CheckersBoard state={state as CheckersState} seat={seat} active={active} onMove={onMove} /> : game === 'line' ? <LineBoard state={state as LineState} seat={seat} active={active} onMove={onMove} /> : <StarsBoard state={state as StarsState} seat={seat} active={active} onMove={onMove} />}{strip(seat)}</div>;
}
type RoundClose = { winner: number; points: number };
/** Juegos que caben en la pantalla sin deslizar. */
const FITTED: readonly GameId[] = ['domino', 'cards', 'blackjack', 'poker', 'city'];
const countOf = (state: AnyState): number => 'count' in state ? state.count : 0;
/** Cuánto se queda a la vista el final antes de abrir el resultado. */
const endWait = (game: BoardGame): number => game === 'line' ? 1_900 : 900;
/** En dominó, entre mano y mano se enseña el cierre un momento. */
function useClosing(game: BoardGame, state: AnyState | null): RoundClose | null {
  const closed = state && game === 'domino' ? (state as DominoState).closed : null;
  const round = state && 'round' in state ? state.round : 0;
  const [seen, setSeen] = useState(round);
  useEffect(() => { if (!closed || seen === round) return undefined; sound('turn'); const timer = window.setTimeout(() => setSeen(round), 4_200); return () => window.clearTimeout(timer); }, [closed, round, seen]);
  useEffect(() => { if (!closed && seen !== round) setSeen(round); }, [closed, round, seen]);
  return closed && seen !== round && state && !engineOf(game).end(state) ? closed : null;
}

const endSound = (game: GameId, lost: boolean) => game === 'city' ? lost ? 'cityLose' : 'cityWin' : lost ? 'lose' : 'win';
/** En VITACITY los bots tienen nombre y cara propios. */
const seated = (game: GameId, players: Player[], seat: number): Player[] => game === 'city' ? citizens(players, seat) : players;
const LATER = 'Sin conexión. Tus puntos se suman cuando vuelva la señal.';
/** A quien quebró se le dice que fue él, no que «alguien» quebró. */
const reasonFor = (end: { reason: string; scores?: number[] }, seat: number) => end.reason === 'bankrupt' && end.scores?.[seat] === 0 ? 'broke' : end.reason;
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
  // La pantalla puede seguir viva desde antes: al volver se abre la partida que esté guardada ahora.
  useIonViewWillEnter(() => { const stored = game ? readSolo(user, game, daily) : null; if (stored) setSave((current) => current?.solo.id === stored.solo.id ? current : stored); }, [user, game, daily]);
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
  // Con mala señal no se espera: a los seis segundos se juega sin conexión.
  const late = new Promise<never>((_, reject) => { if (!draft.daily) window.setTimeout(() => reject(new Error('Sin respuesta.')), 6_000); });
  try { solo = await Promise.race([gamesApi.start(draft), late]); } catch (error) {
    const { status = 0, code } = error as { status?: number; code?: string };
    if (draft.daily || (status && ![502, 503, 504].includes(status) && code !== 'USERNAME_REQUIRED')) throw error;
    local = true;
    solo = { ...draft, id: crypto.randomUUID(), seed: Math.floor(Math.random() * 2 ** 31), startedAt: new Date().toISOString(), elapsed: 0, outcome: null, seconds: null, points: 0, hints: 0 };
  }
  const save: SoloSave = { solo, seat, moves: [], puzzle: null, rules: CITY_VERSION, since: Date.now() - solo.elapsed * 1_000, local, ...(coach ? { coach } : {}) };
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
  const [state, setState] = useState<AnyState>(() => { let now = soloStart(solo, save.rules ?? 1); for (const [who, move] of save.moves) now = engine.play(now, who, move) ?? now; return now; });
  const live = useRef(state);
  /** Ya terminó para ti, aunque los bots pudieran seguir. */
  const done = useRef(false);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [over, setOver] = useState<GameEnd | null>(null);
  const [quitting, setQuitting] = useState(false);
  const staged = STAGED.includes(game);
  const [toast, say] = useSay(staged);
  const closing = useClosing(game, state);
  /** Hasta qué jugada ya se contó en la mesa: antes de eso nadie más juega. */
  const [calm, setCalm] = useState(-1);
  const step = countOf(state);
  const lock = useGameLock(!finished, staged, FITTED.includes(game));
  const leave = () => { lock.free(); onBack(); };
  // En las mesas con fichas no se dibuja nada que no se vería sentado ahí: ni la carta tapada de la casa ni las de los bots.
  const seen = useMemo(() => isTableGame(game) ? engine.view(state, seat) : state, [engine, game, state, seat]);
  const players: Player[] = Array.from({ length: solo.seats }, (_, index) => ({ seat: index, name: index === seat ? 'Tú' : BOT_NAMES[(index - seat + solo.seats) % solo.seats - 1] ?? BOT_NAMES[0], person: index === seat && me ? { ...me, username: '' } : null, bot: index !== seat, here: true, look: game === 'city' && index === seat ? myToken() : null }));
  const finish = useCallback(async (end: GameEnd | null) => {
    const outcome = end ? outcomeOf(end, seat) : 'loss';
    sound(endSound(game, outcome === 'loss'));
    dropSolo(user, game);
    const shown: Finished = { solo: null, outcome, reason: end ? reasonFor(end, seat) : 'resigned', text: end && outcome === 'loss' && solo.seats > 2 && !isTableGame(game) ? seated(game, players, seat).find((player) => player.seat === end.winners[0])?.name ?? '' : '', points: save.local ? 0 : null };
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
    const end = isTableGame(game) || game === 'city' ? endFor(game, next, seat) : engine.end(next);
    if (!end) return;
    done.current = true;
    if (move && 'type' in move && move.type === 'leave') void finish(end); else if (staged) setOver(end); else window.setTimeout(() => void finish(end), endWait(game));
  }, [engine, game, save, seat, user, finish, staged]);
  // En las mesas, el resultado se abre cuando ya se vio cómo terminó.
  useEffect(() => { if (!over || calm !== step) return undefined; const timer = window.setTimeout(() => { setOver(null); void finish(over); }, 700); return () => window.clearTimeout(timer); }, [over, calm, step, finish]);
  /** Regresa tu última jugada y la respuesta. */
  const undo = () => {
    const mine = moves.current.map(([who]) => who).lastIndexOf(seat);
    if (mine < 0 || done.current) return;
    moves.current = moves.current.slice(0, mine);
    let now = soloStart(solo, save.rules ?? 1);
    for (const [who, move] of moves.current) now = engine.play(now, who, move) ?? now;
    live.current = now;
    writeSolo(user, { ...save, moves: moves.current });
    setState(now);
  };
  const turn = engine.turn(state);
  useEffect(() => {
    if (turn < 0 || turn === seat || closing || finished || done.current || (staged && calm !== step)) return undefined;
    let gone = false;
    // Cada quien se toma su tiempo; si ya no vas en la mano, se apuran.
    const wait = game === 'poker' ? (state as PokerState).folded[seat] ? 260 : 650 + Math.random() * 900 : game === 'cards' ? 700 + Math.random() * 500 : game === 'city' ? (state as CityState).phase === 'manage' ? 320 : 700 + Math.random() * 800 : game === 'domino' ? 850 : 380;
    const started = Date.now();
    void think(game, state, solo.level).then(([who, move]) => { window.setTimeout(() => { if (!gone && live.current === state) play(who, move); }, Math.max(0, wait - (Date.now() - started))); });
    return () => { gone = true; };
  }, [state, turn, seat, closing, finished, game, solo.level, play, staged, calm, step]);
  const result = finished && <ResultSheet game={game} {...finished} scores={game === 'city' ? { list: (state as CityState).cash.map((_, who) => (state as CityState).out[who] ? 0 : worthOf(state as CityState, who)), players: seated(game, players, seat) } : undefined} level={solo.level} before={before} onClose={onBack} onAgain={async () => onAgain(await openSolo(user, { game, level: solo.level, seats: solo.seats, goal: solo.goal, daily: null, language: solo.language }, DUELS.includes(game) ? 1 - seat : seat, save.coach))} onReview={game === 'chess' && !save.local && finished.points !== null && moves.current.length >= 6 ? () => { onBack(); router.push(`/ajedrez/partida/${solo.id}`); } : undefined} />;
  const quit = () => { if (isTableGame(game)) play(seat, { type: 'leave' }); else void finish(null); };
  if (staged) return <IonPage className="app-page stage-page"><StageScreen game={game}>
    <StageTable game={game} state={seen} seat={seat} players={players} locked={Boolean(finished) || done.current} coins={false} frame={{ onExit: finished ? leave : lock.ask, onQuit: finished ? undefined : () => setQuitting(true), quit: isTableGame(game) ? 'Levantarme de la mesa' : 'Rendirme', about: `${game === 'blackjack' ? 'Mesa de prueba' : SKILL_NAMES[solo.level]}${save.local ? ' · Sin conexión, no cuenta' : ''}` }} onMove={(move) => play(seat, move)} onCalm={setCalm} />
    <StageAsk open={lock.asking} title="¿Salir del juego?" text="Tu partida se guarda como va y la puedes continuar cuando quieras." no="Seguir jugando" yes="Salir" onNo={lock.stay} onYes={leave} />
    <StageAsk open={quitting} danger title={isTableGame(game) ? '¿Levantarte de la mesa?' : '¿Rendirte?'} text={isTableGame(game) ? 'Se cuenta cómo vas ahora. Lo que ya apostaste en esta mano se pierde.' : 'La partida cuenta como perdida.'} no="Seguir jugando" yes={isTableGame(game) ? 'Levantarme' : 'Rendirme'} onNo={() => setQuitting(false)} onYes={quit} />
    {result}{toast}</StageScreen></IonPage>;
  return <IonPage className={`app-page game-screen is-${game}`}><IonContent fullscreen scrollY={!FITTED.includes(game)}><main className="page-shell game-page is-playing">
    <GameBar onExit={finished ? leave : lock.ask} title={<h1>{GAME_NAMES[game]}<small>{SKILL_NAMES[solo.level]}{save.coach ? ' · Con maestro' : ''}{save.local ? ' · Sin conexión, no cuenta' : ''}</small></h1>}><Tools game={game} quit="Rendirme" onQuit={finished ? undefined : () => setQuitting(true)} /></GameBar>
    <Table game={game} state={seen} seat={seat} active={turn === seat && !finished && !closing} players={players} onMove={(move) => play(seat, move)} />
    {save.coach && game === 'chess' && <Tutor state={state as ChessState} seat={seat} moves={moves.current} over={Boolean(finished) || turn < 0} onBack={undo} />}
    {closing && <RoundEnd closed={closing} scores={(state as DominoState).scores} goal={solo.goal} players={players} seat={seat} />}
  </main></IonContent>
    <ExitAlert open={lock.asking} message="Tu partida se guarda como va y la puedes continuar cuando quieras." onStay={lock.stay} onExit={leave} />
    <IonAlert isOpen={quitting} header="¿Rendirte?" message="La partida cuenta como perdida." buttons={[{ text: 'Seguir jugando', role: 'cancel' }, { text: 'Rendirme', role: 'destructive', handler: quit }]} onDidDismiss={() => setQuitting(false)} />
    {result}
    {toast}</IonPage>;
}
/** Aviso breve con la firma que usan las demás pantallas, al revés. */
function useSay(staged = false): [React.ReactNode, (text: string) => void] {
  const [say, toast] = useToast();
  const [text, setText] = useState('');
  useEffect(() => { if (!text) return undefined; const timer = window.setTimeout(() => setText(''), 2_800); return () => window.clearTimeout(timer); }, [text]);
  return staged ? [text && <p key="toast" className="stage-toast" role="status">{text}</p>, setText] : [toast, say];
}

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

/** Segundos que se espera a quien dejó la mesa. */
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
  const staged = Boolean(match?.state) && STAGED.includes(match!.game);
  const [toast, say] = useSay(staged);
  const { tables } = useCoins();
  const [calm, setCalm] = useState(-1);
  const quiet = !staged || calm === countOf(match!.state!);
  const home = useRemote('games', () => gamesApi.home(localDateKey()));
  const shown = useRef<GameMatch | null>(null);
  const holding = useRef(false);
  const accept = useCallback((next: GameMatch) => {
    const before = shown.current;
    // Una respuesta vieja que llega tarde no regresa la partida.
    if (before && (next.version < before.version || (holding.current && next.version <= before.version))) return;
    if (before?.state && next.state && next.version > before.version && !holding.current) heard(next.game, before.state, next.state);
    if (before && before.status === 'playing' && next.status === 'playing' && before.turn !== next.turn && next.turn === next.mine && !STAGED.includes(next.game)) sound('turn');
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
    const every = !match ? 0 : !live ? 0 : bot ? quiet ? 1_150 : 2_600 : quick ? isLive() ? 4_000 : 1_600 : 6_000;
    const next = () => { timer = window.setTimeout(() => { if (document.hidden) { next(); return; } void load().finally(() => { if (!stopped) next(); }); }, every); };
    if (!match) void load(); else if (every) next();
    const stop = listenLive(({ event, actor }) => { if (event === 'game' && actor === id) void load(); });
    const wake = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', wake);
    return () => { stopped = true; window.clearTimeout(timer); stop(); document.removeEventListener('visibilitychange', wake); };
    // el ritmo depende de cómo va la partida, no de cada respuesta
  }, [ready, live, quick, turn, Boolean(match), load, id, quiet]);
  useIonViewWillLeave(closeSound);
  // Si se jugó en automático por ti, lo sabes antes de que sea tarde.
  const strikes = match?.state && status === 'playing' && typeof mine === 'number' ? idleTimes(match.state, mine) : 0;
  useEffect(() => { if (strikes > 0 && strikes < IDLE_LIMIT) say(t`Se acabó tu tiempo y se jugó en automático. Van ${strikes} de ${IDLE_LIMIT}; a la tercera sales.`); }, [strikes, say]);
  const { refresh } = home;
  const ended = useRef(false);
  useEffect(() => { if (status !== 'done' || ended.current || !match || !quiet) return undefined; const outcome = match.result && match.mine !== null ? outcomeOf(match.result, match.mine) : 'loss'; const timer = window.setTimeout(() => { ended.current = true; sound(endSound(match.game, outcome === 'loss')); setResult(true); void refresh(); if (match.stake) void syncCoins(true); }, endWait(match.game)); return () => window.clearTimeout(timer); }, [status, match, refresh, quiet]);
  const closing = useClosing(match?.game ?? 'chess', match?.state ?? null);
  const playing = status === 'playing' && Boolean(match?.state);
  const lock = useGameLock(playing, staged, Boolean(match) && FITTED.includes(match!.game));
  const send = async (action: () => Promise<GameMatch>) => { if (sending) return; setSending(true); try { accept(await action()); } catch (reason) { holding.current = false; say(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); shown.current = null; await load(); } finally { setSending(false); } };
  const move = (chosen: AnyMove) => {
    if (!match?.state || match.mine === null) return;
    // En los tableros abiertos la jugada se ve de inmediato y el servidor la confirma después.
    if (DUELS.includes(match.game)) { const next = engineOf(match.game).play(match.state, match.mine, chosen); if (!next) return; heard(match.game, match.state, next); holding.current = true; const seen = { ...match, state: next, turn: engineOf(match.game).turn(next) }; shown.current = seen; setMatch(seen); }
    void send(() => gamesApi.move(id, chosen));
  };
  const turnSeat = match?.seats.find((seat) => seat.seat === match.turn);
  // Cada juego en vivo tiene su propio tiempo por turno. A quien ya no está se le espera menos.
  const people = (match?.seats ?? []).filter((seat) => seat.person && seat.status === 'joined').length;
  const timed = playing && isTimed(match!.game) && people > 1 && Boolean(turnSeat) && !turnSeat!.bot;
  const absent = (turnSeat?.idle ?? 0) >= ASSIST_SECONDS;
  const allowed = useMemo(() => timed && match?.state ? Math.min(turnSeconds(match.game, match.state), absent ? ABSENT_SECONDS + (match.game === 'city' ? cityBeat(match.state as CityState) / 1_000 : 0) : Infinity) : 0, [timed, match?.game, match?.state, absent]);
  const until = Date.parse(match?.turnAt ?? '') + allowed * 1_000;
  const limit = useMemo(() => timed ? { until, of: allowed } : null, [timed, until, allowed]);
  useEffect(() => {
    if (!timed || !match || match.mine === null) return undefined;
    let timer = 0;
    let stopped = false;
    // Se acabó el tiempo: cada quien lo intenta un poco después que el anterior, empezando por quien no jugó, y se insiste hasta que la partida siga.
    const order = (match.mine - match.turn + match.seats.length) % match.seats.length;
    const ask = (wait: number) => { timer = window.setTimeout(() => { void gamesApi.nudge(id).then(accept, () => load()).finally(() => { if (!stopped) ask(2_500); }); }, wait); };
    ask(Math.max(0, until - Date.now()) + 500 + order * 800);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [timed, match?.turnAt, match?.turn, match?.mine, match?.version, until, id, accept, load]);
  const players = useMemo<Player[]>(() => (match?.seats ?? []).map((seat) => ({ seat: seat.seat, name: seat.bot && !seat.person ? BOT_NAMES[seat.seat % BOT_NAMES.length] : seat.person?.name ?? BOT_NAMES[0], person: seat.person, bot: Boolean(seat.bot), here: seat.here, look: seat.look })), [match?.seats]);
  if (!match) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page"><NavBar title="Partida" back="/juegos" />{error ? <LoadError text={error} onRetry={() => void load()} /> : <Skeleton tall />}</main></IonContent></IonPage>;
  const { game } = match;
  const me = match.seats.find((seat) => seat.seat === match.mine);
  const waited = (Date.now() - Date.parse(match.turnAt)) / 1_000;
  const late = status === 'playing' && turnSeat && !turnSeat.bot && turnSeat.seat !== match.mine && (match.seats.length === 2 && !isTableGame(game) ? waited > CLAIM_HOURS * 3_600 : false) && !isTimed(game);
  const host = match.seats[0]?.person;
  const { stake = 0 } = match;
  const pot = stake * match.seats.filter((seat) => seat.person && (status !== 'waiting' || seat.status !== 'left')).length;
  const betting = stake > 0 && !isTableGame(game);
  const title = <h1>{GAME_NAMES[game]}<small>{betting ? t`Bote: ${pot} VITACOINS` : match.stake ? t`Entrada: ${match.stake} VITACOINS` : isTableGame(game) ? 'Mesa de prueba' : 'Con amistades'}{match.goal && !isTableGame(game) ? game === 'city' ? ` · ${CITY_MODES[match.goal as CityRounds] ?? ''}` : t` · a ${match.goal} puntos` : ''}</small></h1>;
  const tools = <Tools game={game} quit={status === 'waiting' ? game === 'city' ? 'Salir de la sala' : 'Cancelar la invitación' : isTableGame(game) ? 'Levantarme de la mesa' : 'Dejar la partida'} onQuit={live && me?.status !== 'invited' ? () => setQuitting(true) : undefined} />;
  const sheet = result && match.result && match.mine !== null && <ResultSheet game={game} outcome={outcomeOf(match.result, match.mine)} reason={reasonFor(match.result, match.mine)} coins={match.stake ? { left: isTableGame(game) ? Math.floor((match.state as TableState | null)?.stacks[match.mine] ?? 0) : potShares(match.stake, match.seats, match.result)[match.mine] ?? 0, stake: match.stake } : undefined} text={match.result.winners.includes(match.mine) || isTableGame(game) ? '' : seated(game, players, match.mine).find((player) => player.seat === match.result!.winners[0])?.name ?? ''} points={me?.points ?? 0} before={home.data?.stats ?? null} scores={match.result.scores?.some(Boolean) ? { list: match.result.scores, players: seated(game, players, match.mine) } : undefined} onClose={() => goBack('/juegos')} onReview={match.game === 'chess' && ((match.state as ChessState | null)?.log?.length ?? 0) >= 6 ? () => router.push(`/ajedrez/partida/${match.id}`) : undefined} onAgain={async () => {
      const people = match.seats.flatMap((seat) => seat.person && seat.seat !== match.mine ? [seat.person.id] : []);
      const next = game === 'city' ? await gamesApi.room({ id: crypto.randomUUID(), goal: match.goal, people, bots: match.seats.flatMap((seat) => seat.bot && !seat.person ? [seat.bot] : []), look: myToken() }) : await gamesApi.invite({ id: crypto.randomUUID(), game, people, bots: match.seats.filter((seat) => !seat.person).length, level: match.seats.find((seat) => seat.bot && !seat.person)?.bot ?? 2, goal: match.goal, stake: match.stake });
      if (match.stake) void syncCoins(true);
      router.push(`/juegos/partida/${next.id}`, 'forward', 'replace');
    }} />;
  if (status === 'playing' && me?.status === 'left') { const idle = match.state && (idleTimes(match.state, me.seat) >= IDLE_LIMIT || (game === 'city' && (match.state as CityState).out[me.seat] === 'idle')); return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page"><NavBar title={GAME_NAMES[game]} back="/juegos" /><section className="empty-state"><h2>{idle ? 'Saliste por inactividad' : 'Ya no estás en esta partida'}</h2><p>{idle ? 'Tu turno se jugó en automático tres veces seguidas. La partida sigue con los demás.' : 'La partida sigue con los demás.'}</p><button type="button" className="pill-button is-primary" onClick={() => goBack(`/juegos/${game}`)}>Jugar otra</button></section></main></IonContent></IonPage>; }
  const leave = () => { void gamesApi.leave(id).then(() => { lock.free(); void refresh(); if (match.stake) void syncCoins(true); goBack('/juegos'); }, (reason: Error) => say(reason.message)); };
  const exit = () => { lock.free(); goBack('/juegos'); };
  const stay = isTimed(game) ? 'La partida sigue. Si no regresas a tiempo se juega en automático por ti, y a la tercera vez sales en definitiva.' : 'La partida sigue abierta. Te avisamos cuando te toque.';
  const [ask, loses] = status === 'waiting' ? game === 'city' ? ['¿Salir de la sala?', match.hosting ? 'La sala se cierra para todas las personas.' : ''] : ['¿Cancelar la invitación?', ''] : isTableGame(game) ? ['¿Levantarte de la mesa?', 'Te llevas tus fichas. Lo que ya apostaste en esta mano se queda en la mesa.'] : ['¿Dejar la partida?', match.stake ? 'Cuenta como derrota y pierdes las VITACOINS que apostaste.' : game === 'city' ? 'Cuenta como derrota, tus ciudades quedan libres y ya no podrás regresar.' : match.seats.length > 2 ? 'Cuenta como derrota y VITAMATE toma tu lugar.' : 'Cuenta como derrota.'];
  if (staged && match.state && (status === 'playing' || status === 'done')) return <IonPage className="app-page stage-page"><StageScreen game={game}>
    <StageTable game={game} state={match.state} seat={match.mine ?? 0} players={players} locked={sending || status !== 'playing'} coins={Boolean(match.stake)} clock={limit} frame={{ onExit: status === 'playing' ? lock.ask : exit, onQuit: status === 'playing' ? () => setQuitting(true) : undefined, quit: isTableGame(game) ? 'Levantarme de la mesa' : 'Dejar la partida', about: match.stake ? isTableGame(game) ? t`Entrada: ${match.stake} VITACOINS` : t`Bote: ${pot} VITACOINS` : isTableGame(game) ? 'Mesa de prueba' : 'Con amistades' }} onMove={move} onCalm={setCalm} />
    <StageAsk open={lock.asking} title="¿Salir del juego?" text={stay} no="Seguir jugando" yes="Salir" onNo={lock.stay} onYes={exit} />
    <StageAsk open={quitting} danger title={ask} text={loses} no="Seguir" yes={isTableGame(game) ? 'Levantarme' : 'Dejarla'} onNo={() => setQuitting(false)} onYes={leave} />
    {sheet}{toast}</StageScreen></IonPage>;
  return <IonPage className={`app-page game-screen is-${game}`}><IonContent fullscreen scrollY={!match.state || !FITTED.includes(game)}><main className="page-shell game-page is-playing">
    {playing ? <GameBar onExit={lock.ask} title={title}>{tools}</GameBar> : <NavBar back="/juegos" title={title}>{tools}</NavBar>}
    {status === 'waiting' && game === 'city' ? <CityRoom match={match} players={players} friends={(social.overview?.friends ?? []).filter((friend) => !friend.official)} busy={sending} say={say} onChange={(change) => void send(() => gamesApi.change(id, change))} onStart={() => void send(() => gamesApi.begin(id))} onAnswer={(accept) => { if (accept) void send(() => gamesApi.answer(id, true)); else void gamesApi.answer(id, false).then(() => { void refresh(); goBack('/juegos'); }, (reason: Error) => say(reason.message)); }} />
      : status === 'waiting' ? <section className="match-lobby"><GameCover game={game} />{match.stake ? <p className="result-coins"><Coin />{t`Entrada: ${match.stake} VITACOINS`}</p> : null}{betting && <p className="game-note">{t`Quien gane se lleva el bote: ${pot} VITACOINS. Si empatan, cada quien recupera lo suyo.`}</p>}{stake > 0 && !tables && me?.status === 'invited' && <p className="game-note">No tienes activadas las apuestas con VITACOINS. Puedes pedir un juego simple.</p>}<h2>{me?.status === 'invited' ? t`${host?.name ?? ''} te invitó a jugar` : 'Esperando a que entren'}</h2>
      <ul>{match.seats.map((seat) => <li key={seat.seat}><Face player={players[match.seats.indexOf(seat)]} size={44} /><span><strong translate="no">{seat.seat === match.mine ? 'Tú' : players[match.seats.indexOf(seat)].name}</strong><small>{seat.bot ? 'Juega VITAMATE' : seat.status === 'joined' ? 'En la mesa' : seat.status === 'left' ? 'No puede' : 'Invitación enviada'}</small></span><i className={`is-${seat.status}`} /></li>)}</ul>
      {me?.status === 'invited' ? <div className="lobby-actions"><button type="button" className="pill-button" disabled={sending} onClick={() => { void gamesApi.answer(id, false).then(() => { void refresh(); goBack('/juegos'); }, (reason: Error) => say(reason.message)); }}>Ahora no</button><button type="button" className="pill-button is-primary" disabled={sending || (stake > 0 && !tables)} onClick={() => void send(() => gamesApi.answer(id, true)).then(() => { if (match.stake) void syncCoins(true); })}>{stake ? t`Poner ${stake} y jugar` : 'Jugar'}</button></div>
        : match.hosting && match.seats.filter((seat) => seat.status === 'joined').length >= 2 ? <button type="button" className="pill-button is-primary" disabled={sending} onClick={() => void send(() => gamesApi.begin(id))}>Empezar sin esperar</button> : <p>Empieza sola cuando todas las personas contesten. Puedes salir: te avisamos.</p>}</section>
      : status === 'cancelled' || !match.state ? <section className="empty-state"><h2>Esta partida se canceló</h2><p>Puedes empezar otra cuando quieras.</p><button type="button" className="pill-button is-primary" onClick={() => goBack(`/juegos/${game}`)}>Jugar otra</button></section>
      : <><Table game={game} state={match.state} seat={match.mine ?? 0} active={status === 'playing' && match.turn === match.mine && !sending && !closing} players={players} clock={limit} onMove={move} />
        {late && <button type="button" className="match-late" disabled={sending} onClick={() => void send(() => gamesApi.nudge(id))}>{match.seats.length === 2 ? t`${turnSeat.person?.name ?? ''} dejó de jugar. Dar la partida por ganada` : t`${turnSeat.person?.name ?? ''} no responde. Que VITAMATE juegue su turno`}</button>}
        {closing && <RoundEnd closed={closing} scores={(match.state as DominoState).scores} goal={match.goal} players={players} seat={match.mine ?? 0} />}</>}
  </main></IonContent>
    <ExitAlert open={lock.asking} message={stay} onStay={lock.stay} onExit={exit} />
    <IonAlert isOpen={quitting} header={ask} message={loses} buttons={[{ text: 'Seguir', role: 'cancel' }, { text: 'Dejarla', role: 'destructive', handler: leave }]} onDidDismiss={() => setQuitting(false)} />
    {sheet}
    {toast}</IonPage>;
}
