import { errorText } from '../services/errorText';
import { keepLocal } from '../services/keep';
import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewWillEnter } from '@ionic/react';
import { Link, useParams } from 'react-router-dom';
import { checkmarkCircle, chevronForward, flame, helpCircleOutline, peopleOutline, playSharp } from 'ionicons/icons';
import { BOARD_GAMES, COIN_TABLES_A_DAY, GAME_IDS, GAME_NAMES, PUZZLES, SEATS, STAKES, isTableGame, TRIAL_CHIPS, SKILL_NAMES, dailyLevel, gameLevel, gameTrophies, isBoardGame, localDateKey, rankOf, t, uiLanguage, type BoardGame, type DailyRow, type GameHome, type GameMatch, type GameStats, type Puzzle, type Skill, type SocialPerson } from '@vitamate/domain';
import { gamesApi } from '../services/games';
import { listenLive } from '../services/live';
import type { SocialState } from '../state/useSocial';
import { useRemote, waiting } from '../social/data';
import { LoadError, NavBar, useToast } from '../social/page';
import { Avatar, CountUp, Ring, Segments, SheetFrame } from '../social/ui';
import { DailyTable, FriendsBoard, record } from './Ranking';
import { canSee, syncCoins, useCoins } from '../services/coins';
import { Coin } from '../components/CoinChip';
import { CoinBanner } from './Coins';
import { GameCover } from './art';
import { CityMenu, CreateRoom } from './city/lobby';
import { myToken } from './city/token';
import { openSolo } from './Play';
import { HOOKS, RULES } from './rules';
import { clock, flushResults, readSolo, writeSolo } from './store';
import { GameMedal } from './Trophies';
import { SchoolDoor } from './SchoolBits';
import './games.css';

const useHome = (social: SocialState) => useRemote<GameHome>('games', social.userId ? () => gamesApi.home(localDateKey()) : waiting);

/** Quiénes juegan, sin contarte. */
const rivals = (match: GameMatch) => match.seats.filter((seat) => seat.seat !== match.mine);
export function MatchRow({ match }: { match: GameMatch }) {
  const others = rivals(match);
  const mine = match.seats.find((seat) => seat.seat === match.mine);
  const names = others.map((seat) => seat.person?.name ?? 'VITAMATE').join(', ');
  const [text, hot] = match.status === 'waiting' ? mine?.status === 'invited' ? ['Te invitaron a jugar', true] : ['Esperando a que entren', false]
    : match.status === 'done' ? [match.result?.winners.includes(match.mine ?? -1) ? 'Ganaste' : match.result?.winners.length ? 'Terminó' : 'Empate', false] : match.turn === match.mine ? ['Es tu turno', true] : ['Esperando su jugada', false];
  return <Link to={`/juegos/partida/${match.id}`} className={`match-row${hot ? ' is-hot' : ''}`}><GameCover game={match.game} /><span><strong>{GAME_NAMES[match.game]}</strong><small translate="no">{names}</small><em>{text}</em></span>{match.stake ? <b className="match-stake" aria-label={t`${match.stake} VITACOINS`}><Coin />{match.stake}</b> : null}<i className="match-faces" aria-hidden="true">{others.slice(0, 3).map((seat) => seat.person ? <Avatar key={seat.seat} person={seat.person} size={30} /> : null)}</i><IonIcon icon={chevronForward} aria-hidden="true" /></Link>;
}

export function LevelCard({ stats }: { stats: GameStats }) {
  const now = gameLevel(stats.points);
  const wins = stats.tallies.reduce((sum, tally) => sum + tally.wins, 0);
  return <section className="game-level"><Ring ratio={(stats.points - now.from) / (now.to - now.from)} size={84} stroke={8}><b>{now.level}</b></Ring><div><small>{t`Nivel ${now.level}`}</small><h2>{rankOf(now.level)}</h2><p>{t`Faltan ${now.to - stats.points} puntos para subir`}</p></div>
    <dl><div><dt>Puntos</dt><dd><CountUp value={stats.points} /></dd></div><div><dt>Victorias</dt><dd>{wins}</dd></div><div><dt>Racha diaria</dt><dd><IonIcon icon={flame} aria-hidden="true" />{stats.daily}</dd></div></dl></section>;
}

function DailyDoor({ game, stats, user, onOpen, busy }: { game: Puzzle; stats: GameStats | null; user: string; onOpen(): void; busy: boolean }) {
  const today = localDateKey();
  const done = stats?.today?.find((item) => item.game === game);
  const open = !done && readSolo(user, game, true)?.solo.daily === today;
  return <button type="button" className={`daily-door is-${game}`} disabled={busy} onClick={onOpen}><GameCover game={game} /><span><small>{SKILL_NAMES[dailyLevel(today)]}</small><strong>{GAME_NAMES[game]}</strong><em>{done ? done.outcome === 'win' ? <><IonIcon icon={checkmarkCircle} />{clock(done.seconds)}</> : 'Para mañana' : open ? 'Seguir' : 'Jugar'}</em></span></button>;
}
/** Abre el reto del día, o el resultado si ya se hizo. */
function useDaily(social: SocialState, say: (text: string) => void) {
  const router = useIonRouter();
  const [busy, setBusy] = useState(false);
  const user = social.userId ?? '';
  return { busy, open: async (game: Puzzle) => {
    const today = localDateKey();
    const kept = readSolo(user, game, true);
    if (kept?.solo.daily === today) { router.push(`/juegos/${game}/jugar?reto=1`); return; }
    setBusy(true);
    try { const save = await openSolo(user, { game, level: dailyLevel(today), seats: 1, goal: 0, daily: today, language: uiLanguage() }, 0); writeSolo(user, save); router.push(`/juegos/${game}/jugar?reto=1`); } catch (error) { say(errorText(error, 'No se pudo abrir el reto.')); } finally { setBusy(false); }
  } };
}

/** Portada de los juegos. */
export function GamesPage({ social }: { social: SocialState }) {
  const { data, error, refresh } = useHome(social);
  const [say, toast] = useToast();
  const daily = useDaily(social, say);
  const { tables } = useCoins();
  useIonViewWillEnter(() => { const { userId } = social; if (userId) { void syncCoins(); void refresh(); void flushResults(userId).then((sent) => { if (sent) void refresh(); }); } });
  useEffect(() => listenLive(({ event }) => { if (event === 'game') void refresh(); }), [refresh]);
  const open = (data?.matches ?? []).filter(({ status }) => status === 'waiting' || status === 'playing');
  const recent = (data?.matches ?? []).filter(({ status }) => status === 'done').slice(0, 3);
  const mine = (match: GameMatch) => match.turn === match.mine || match.seats.find((seat) => seat.seat === match.mine)?.status === 'invited';
  const list = data ? gameTrophies(data.stats).filter(({ game }) => !game || canSee(game, tables)) : [];
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher><main className="page-shell game-page">
    <NavBar title="Juegos" back="/social?ver=aprende" />
    {data ? <LevelCard stats={data.stats} /> : error && (navigator.onLine ? <LoadError text={error} onRetry={() => void refresh()} /> : <p className="game-note" role="status">Estás sin conexión. Puedes jugar contra VITAMATE y resolver todos los juegos en solitario; esas partidas no suman puntos. El reto del día y las partidas con amistades necesitan internet.</p>)}
    <CoinBanner />
    {open.length > 0 && <section className="game-section"><h2>Tus partidas</h2><div className="match-list">{[...open].sort((a, b) => Number(mine(b)) - Number(mine(a))).map((match) => <MatchRow key={match.id} match={match} />)}</div></section>}
    <section className="game-section"><h2>Reto del día</h2><p className="game-note">El mismo para todas las personas. Compara tu tiempo.</p><div className="daily-doors">{PUZZLES.map((game) => <DailyDoor key={game} game={game} stats={data?.stats ?? null} user={social.userId ?? ''} busy={daily.busy} onOpen={() => void daily.open(game)} />)}</div></section>
    <section className="game-section"><h2>Elige un juego</h2><div className="game-grid">{GAME_IDS.filter((game) => canSee(game, tables)).map((game) => { const tally = data?.stats.tallies.find((item) => item.game === game); return <Link key={game} to={`/juegos/${game}`} className={`game-tile is-${game}`}><GameCover game={game} /><strong>{GAME_NAMES[game]}</strong><small>{HOOKS[game]}</small>{tally ? <em>{tally.wins === 1 ? '1 victoria' : t`${tally.wins} victorias`}</em> : <em>{isBoardGame(game) ? game === 'blackjack' ? 'De 1 a 5' : game === 'poker' ? 'De 2 a 7' : game === 'city' ? 'De 2 a 4' : SEATS[game].max > 2 ? 'De 2 a 5' : 'Uno contra uno' : 'En solitario'}</em>}</Link>; })}</div></section>
    {data && <FriendsBoard game={null} />}
    {data && <section className="game-section"><h2>Reconocimientos</h2><p className="game-note">{t`${list.filter(({ have, need }) => have >= need).length} de ${list.length} conseguidos`}</p><ul className="medal-grid">{[...list].sort((a, b) => b.have / b.need - a.have / a.need).map((trophy) => <li key={trophy.id}><GameMedal trophy={trophy} /><strong>{trophy.name}</strong><small>{trophy.text}</small>{trophy.have < trophy.need && <em>{`${trophy.have}/${trophy.need}`}</em>}</li>)}</ul></section>}
    {recent.length > 0 && <section className="game-section"><h2>Recientes</h2><div className="match-list">{recent.map((match) => <MatchRow key={match.id} match={match} />)}</div></section>}
  </main></IonContent>{toast}</IonPage>;
}

/** Elegir contra quién se juega. */
function InviteSheet({ game, friends, chosen, onClose, onMade }: { game: BoardGame; friends: SocialPerson[]; /** Quien ya viene elegido. */ chosen?: string; onClose(): void; onMade(id: string): void }) {
  const [people, setPeople] = useState<string[]>(chosen ? [chosen] : []);
  const [bots, setBots] = useState(0);
  const chips = isTableGame(game);
  const { tables } = useCoins();
  const [goal, setGoal] = useState(chips ? 10 : 0);
  const [stake, setStake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [id] = useState(() => crypto.randomUUID());
  const room = SEATS[game].max - 1;
  const spare = room - people.length;
  const toggle = (person: string) => { const next = people.includes(person) ? people.filter((item) => item !== person) : room === 1 ? [person] : people.length < room ? [...people, person] : people; setPeople(next); setBots((now) => Math.min(now, room - next.length)); };
  return <SheetFrame title={room > 1 ? t`Invita hasta ${room} amistades` : 'Elige con quién'} onClose={onClose}>
    {friends.length ? <div className="invite-list">{friends.map((friend) => <button type="button" key={friend.id} aria-pressed={people.includes(friend.id)} disabled={!people.includes(friend.id) && spare <= 0 && room > 1} onClick={() => toggle(friend.id)}><Avatar person={friend} size={44} /><span><strong translate="no">{friend.name}</strong><small translate="no">@{friend.username}</small></span><i /></button>)}</div> : <p className="game-note">Todavía no tienes amistades aquí. Agrégalas desde Social para invitarlas.</p>}
    {tables && <StakePicker game={game} value={stake} people={1 + people.length} onChange={setStake} />}
    {room > 1 && game !== 'blackjack' && people.length > 0 && (chips || !stake) && <><h3>{game === 'poker' ? 'Lugares para VitaBots' : 'Lugares para VITAMATE'}</h3><Segments<string> label="Lugares para VITAMATE" value={String(bots)} onChange={(value) => setBots(Number(value))} options={Array.from({ length: Math.min(game === 'poker' ? 5 : 3, spare) + 1 }, (_, index) => ({ value: String(index), label: index ? String(index) : 'Ninguno' }))} /></>}
    {(game === 'domino' || game === 'cards') && <><h3>¿Hasta dónde?</h3><GoalPicker game={game} value={goal} onChange={setGoal} /></>}
    {chips && <><h3>Manos</h3><HandsPicker value={goal} onChange={setGoal} /></>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={!people.length || busy} onClick={() => { setBusy(true); setError(''); void gamesApi.invite({ id, game, people, bots: stake && !chips ? 0 : bots, level: 2, goal, stake }).then((match) => { if (stake) void syncCoins(true); onMade(match.id); }, (reason: Error) => setError(errorText(reason))).finally(() => setBusy(false)); }}>{busy ? <IonSpinner /> : stake ? t`Invitar y poner ${stake}` : 'Invitar'}</button>
  </SheetFrame>;
}
/** Desde un chat: se elige el juego y la invitación llega ahí mismo. */
export function ChatInvite({ friend, friends, first, onClose, onMade }: { friend: SocialPerson; friends: SocialPerson[]; /** El de la partida anterior, para la revancha. */ first: BoardGame | null; onClose(): void; onMade(id: string): void }) {
  const [game, setGame] = useState<BoardGame | null>(first);
  const { tables } = useCoins();
  const people = [friend, ...friends.filter(({ id }) => id !== friend.id)];
  if (game === 'city') return <CreateRoom friends={people} chosen={friend.id} look={myToken()} goal={12} onClose={onClose} onMade={onMade} />;
  if (game) return <InviteSheet game={game} friends={SEATS[game].max > 2 ? people : [friend]} chosen={friend.id} onClose={onClose} onMade={onMade} />;
  return <SheetFrame title="¿A qué jugamos?" onClose={onClose}><div className="game-grid is-picker">{BOARD_GAMES.filter((item) => canSee(item, tables)).map((item) => <button type="button" key={item} className={`game-tile is-${item}`} onClick={() => setGame(item)}><GameCover game={item} /><strong>{GAME_NAMES[item]}</strong><small>{HOOKS[item]}</small></button>)}</div></SheetFrame>;
}
/** Juego simple, o con VITACOINS de entrada. `people` son quienes ponen: con ellas se arma el bote. */
function StakePicker({ game, value, people = 0, onChange }: { game: BoardGame; value: number; people?: number; onChange(value: number): void }) {
  const { home } = useCoins();
  const [open, setOpen] = useState(value > 0);
  const chips = isTableGame(game);
  const full = (home?.tables ?? 0) >= COIN_TABLES_A_DAY;
  const can = (stake: number) => Boolean(home) && !full && home!.balance >= stake;
  return <><h3>¿Cómo quieres jugar?</h3><Segments<'simple' | 'coins'> label="Cómo quieres jugar" value={open ? 'coins' : 'simple'} onChange={(next) => { setOpen(next === 'coins'); onChange(next === 'coins' && can(STAKES[0]) ? STAKES[0] : 0); }} options={[{ value: 'simple', label: 'Juego simple' }, { value: 'coins', label: 'Apostar VITACOINS' }]} />
    {open ? <><div className="stake-grid" role="group" aria-label="Cuánto pone cada quien">{STAKES.map((stake) => <button key={stake} type="button" aria-pressed={value === stake} disabled={!can(stake)} aria-label={t`${stake} VITACOINS`} onClick={() => onChange(stake)}><Coin />{stake}</button>)}</div>
      {value > 0 && people > 1 && !chips && <p className="stake-pot"><Coin /><span>{t`Bote: ${value * people} VITACOINS`}</span><small>Se lo lleva quien gane. Si empatan, cada quien recupera lo suyo.</small></p>}
      <p className="game-note" style={{ margin: '8px 0 0' }}>{full ? 'Ya abriste diez mesas con VITACOINS hoy. Mañana hay más.' : home ? <>{t`Tienes ${home.balance} VITACOINS. Se ganan cuidándote.`}{people > 0 && <> Cada persona pone lo mismo al aceptar.</>}</> : ''}</p></>
      : <p className="game-note" style={{ margin: '8px 0 0' }}>{chips ? t`${TRIAL_CHIPS.toLocaleString('es-MX')} fichas de prueba para cada quien. No tocas tus VITACOINS.` : 'Por diversión y puntos. No tocas tus VITACOINS.'}</p>}</>;
}
/** Cuántas manos se juegan en las mesas con fichas. */
const HandsPicker = ({ value, onChange }: { value: number; onChange(value: number): void }) => <Segments<string> label="Cuántas manos" value={String(value)} onChange={(next) => onChange(Number(next))} options={[5, 10, 20, 0].map((hands) => ({ value: String(hands), label: hands ? String(hands) : 'Libre' }))} />;
const GoalPicker = ({ game, value, onChange }: { game: BoardGame; value: number; onChange(value: number): void }) => <Segments<string> label="Meta de puntos" value={String(value)} onChange={(next) => onChange(Number(next))} options={[{ value: '0', label: 'Una mano' }, ...(game === 'domino' ? [100, 200] : [200, 500]).map((points) => ({ value: String(points), label: t`A ${points}` }))]} />;

/** Un juego: cómo jugarlo, tus números y quién va arriba. */
export function GamePage({ social }: { social: SocialState }) {
  const { game: raw } = useParams<{ game: string }>();
  const { tables } = useCoins();
  const found = GAME_IDS.find((item) => item === raw) ?? 'chess';
  const game = canSee(found, tables) ? found : 'chess';
  const chips = isTableGame(game);
  const router = useIonRouter();
  const user = social.userId ?? '';
  const { data, refresh } = useHome(social);
  const [level, setLevel] = useState<Skill>(() => { const kept = Number(localStorage.getItem(`vitamate.games.level.${game}`)); return kept === 1 || kept === 3 ? kept : 2; });
  const [against, setAgainst] = useState(game === 'poker' ? 6 : 3);
  const [goal, setGoal] = useState(chips ? 10 : 0);
  const [stake, setStake] = useState(0);
  const [coach, setCoach] = useState(() => localStorage.getItem('vitamate.chess.coach') === '1');
  const [side, setSide] = useState<'0' | '1'>('0');
  const [inviting, setInviting] = useState(false);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(() => readSolo(user, game));
  const [say, toast] = useToast();
  const daily = useDaily(social, say);
  const today = localDateKey();
  const puzzle = isBoardGame(game) ? null : game;
  const board = useRemote<DailyRow[]>(`games-daily-${game}-${today}`, puzzle && social.userId ? () => gamesApi.daily(puzzle, today) : waiting);
  useIonViewDidEnter(() => { setOpen(readSolo(user, game)); if (social.userId) { if (chips) void syncCoins(true); void refresh(); if (puzzle) void board.refresh(); } });
  useEffect(() => { setOpen(readSolo(user, game)); }, [user, game]);
  const tally = data?.stats.tallies.find((item) => item.game === game);
  const matches = (data?.matches ?? []).filter((match) => match.game === game && (match.status === 'waiting' || match.status === 'playing'));
  const start = async () => {
    setBusy(true);
    try { keepLocal(`vitamate.games.level.${game}`, String(level));
      if (chips && stake) { const match = await gamesApi.invite({ id: crypto.randomUUID(), game, people: [], bots: game === 'poker' ? against : 0, level, goal, stake }); void syncCoins(true); void refresh(); router.push(`/juegos/partida/${match.id}`); return; }
      await openSolo(user, { game, level, seats: puzzle || game === 'blackjack' ? 1 : SEATS[game as BoardGame].max > 2 ? against + 1 : 2, goal, daily: null, language: uiLanguage() }, puzzle ? 0 : SEATS[game as BoardGame].max === 2 ? Number(side) : 0, game === 'chess' && coach); router.push(`/juegos/${game}/jugar`); } catch (error) { say(errorText(error, 'No se pudo empezar.')); } finally { setBusy(false); }
  };
  const levels = <Segments<string> label="Dificultad" value={String(level)} onChange={(value) => setLevel(Number(value) as Skill)} options={([1, 2, 3] as const).map((value) => ({ value: String(value), label: SKILL_NAMES[value] }))} />;
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page">
    <NavBar title={GAME_NAMES[game]} back="/juegos"><button type="button" className="nav-icon" aria-label="Cómo se juega" onClick={() => setRules(true)}><IonIcon icon={helpCircleOutline} /></button></NavBar>
    <section className={`game-hero is-${game}`}><GameCover game={game} /><div><h2>{HOOKS[game]}</h2>{tally && <p>{record(tally)}</p>}</div></section>
    {game === 'chess' && <SchoolDoor />}
    {game === 'city' ? <CityMenu user={user} friends={(social.overview?.friends ?? []).filter((friend) => !friend.official)} say={say} matches={matches.length > 0 && <div className="match-list">{matches.map((match) => <MatchRow key={match.id} match={match} />)}</div>} /> : <>
    {open && <button type="button" className="resume-row" onClick={() => router.push(`/juegos/${game}/jugar`)}><IonIcon icon={playSharp} aria-hidden="true" /><span><strong>Sigue tu partida</strong><small>{game === 'blackjack' ? 'Mesa de prueba' : SKILL_NAMES[open.solo.level]}</small></span><IonIcon icon={chevronForward} aria-hidden="true" /></button>}
    {matches.length > 0 && <div className="match-list">{matches.map((match) => <MatchRow key={match.id} match={match} />)}</div>}
    {puzzle && <section className="play-card"><h2>Reto del día</h2><p>{t`Nivel: ${SKILL_NAMES[dailyLevel(today)]}. Vale la mitad más de puntos.`}</p><button type="button" className="pill-button is-primary is-wide" disabled={daily.busy} onClick={() => void daily.open(puzzle)}>{daily.busy ? <IonSpinner /> : data?.stats.today?.some((item) => item.game === game) ? 'Ver mi resultado' : 'Jugar el de hoy'}</button>{board.data && board.data.length > 0 && <DailyTable rows={board.data} />}</section>}
    <section className="play-card"><h2>{puzzle ? 'Juego libre' : game === 'blackjack' ? 'Contra la casa' : game === 'poker' ? 'Contra VitaBots' : 'Contra VITAMATE'}</h2>{game !== 'blackjack' && levels}
      {(game === 'domino' || game === 'cards') && <><h3>Rivales</h3><Segments<string> label="Rivales" value={String(against)} onChange={(value) => setAgainst(Number(value))} options={[1, 2, 3, 4].map((value) => ({ value: String(value), label: String(value) }))} /><h3>¿Hasta dónde?</h3><GoalPicker game={game} value={goal} onChange={setGoal} /></>}
      {chips && <>{game === 'poker' && <><h3>Rivales</h3><Segments<string> label="Rivales" value={String(against)} onChange={(value) => setAgainst(Number(value))} options={[1, 2, 3, 4, 5, 6].map((value) => ({ value: String(value), label: String(value) }))} /></>}<h3>Manos</h3><HandsPicker value={goal} onChange={setGoal} /><StakePicker game={game as BoardGame} value={stake} onChange={setStake} /></>}
      {isBoardGame(game) && SEATS[game].max === 2 && <><h3>¿Quién abre?</h3><Segments<'0' | '1'> label="Quién abre" value={side} onChange={setSide} options={[{ value: '0', label: game === 'chess' ? 'Yo, con blancas' : 'Yo' }, { value: '1', label: 'VITAMATE' }]} /></>}
      {game === 'chess' && <label className="coach-switch"><span><strong>Jugar con maestro</strong><small>Explica tus jugadas y deja regresarlas. Suma como nivel fácil.</small></span><input type="checkbox" role="switch" checked={coach} onChange={(event) => { setCoach(event.target.checked); keepLocal('vitamate.chess.coach', event.target.checked ? '1' : '0'); }} /></label>}
      <button type="button" className={`pill-button is-wide${puzzle ? '' : ' is-primary'}`} disabled={busy} onClick={() => void start()}>{busy ? <IonSpinner /> : open && !stake ? 'Empezar de nuevo' : chips ? 'Sentarme a la mesa' : 'Jugar'}</button></section>
    {isBoardGame(game) && <section className="play-card"><h2>Con amistades</h2><p>{game === 'blackjack' ? 'Hasta cinco en la mesa, todos contra la casa.' : game === 'poker' ? 'De una a seis. Si faltan, los VitaBots ocupan un lugar.' : SEATS[game].max > 2 ? 'De una a cuatro. Si faltan, VITAMATE ocupa un lugar.' : 'Uno contra uno. No hace falta estar conectados al mismo tiempo.'}{tables && !chips && <> Pueden apostar VITACOINS o jugar sin apostar.</>}</p><button type="button" className="pill-button is-wide" onClick={() => setInviting(true)}><IonIcon icon={peopleOutline} />Invitar</button></section>}
    </>}
    {tally && game !== 'city' && <dl className="tally"><div><dt>Victorias</dt><dd>{tally.wins}</dd></div>{puzzle ? <div><dt>Mejor tiempo</dt><dd>{tally.best === null ? '-' : clock(tally.best)}</dd></div> : <div><dt>Empates</dt><dd>{tally.draws}</dd></div>}<div><dt>Mejor racha</dt><dd>{tally.streak}</dd></div><div><dt>Puntos</dt><dd>{tally.points}</dd></div></dl>}
    {data && <FriendsBoard game={game} />}
  </main></IonContent>
    <IonModal isOpen={rules} onDidDismiss={() => setRules(false)}>{rules && <SheetFrame title={t`Cómo se juega ${GAME_NAMES[game]}`} onClose={() => setRules(false)}><ol className="game-rules">{RULES[game].map((rule) => <li key={rule}>{rule}</li>)}</ol></SheetFrame>}</IonModal>
    <IonModal isOpen={inviting} onDidDismiss={() => setInviting(false)}>{inviting && isBoardGame(game) && <InviteSheet game={game} friends={(social.overview?.friends ?? []).filter((friend) => !friend.official)} onClose={() => setInviting(false)} onMade={(id) => { setInviting(false); void refresh(); router.push(`/juegos/partida/${id}`); }} />}</IonModal>
    {toast}</IonPage>;
}
