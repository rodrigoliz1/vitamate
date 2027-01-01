import { errorText } from '../services/errorText';
import { useEffect, useState } from 'react';
import { IonSpinner } from '@ionic/react';
import { GAME_NAMES, gameLevel, gameTrophies, isTableGame, localDateKey, rankOf, t, type DailyRow, type GameId, type GameOutcome, type GameStats, type Puzzle, type Skill } from '@vitamate/domain';
import { Confetti } from '../components/Celebration';
import { gamesApi } from '../services/games';
import { CountUp } from '../social/ui';
import { DailyTable } from './Ranking';
import { Coin } from '../components/CoinChip';
import { GameMedal } from './Trophies';
import { cash } from './city/board';
import { CITY_REASONS, REASONS } from './rules';
import { clock } from './store';
import { Face, type Player } from './tables';

interface Props { game: GameId; outcome: GameOutcome; reason: string; /** Quién ganó, si no fuiste tú. */ text: string; points: number | null; level?: Skill; seconds?: number; daily?: string; before: GameStats | null; scores?: { list: number[]; players: Player[] }; /** VITACOINS con que se levantó y con cuántas entró. */ coins?: { left: number; stake: number }; onClose(): void; onAgain?: () => Promise<void>; /** Ajedrez: ver qué salió bien y qué no. */ onReview?: () => void }
export function ResultSheet({ game, outcome, reason, text, points, seconds, daily, before, scores, coins, onClose, onAgain, onReview }: Props) {
  const [start] = useState(before);
  const [after, setAfter] = useState<GameStats | null>(null);
  const [rows, setRows] = useState<DailyRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (points === null) return;
    void gamesApi.home(localDateKey()).then(({ stats }) => setAfter(stats)).catch(() => undefined);
    if (daily) void gamesApi.daily(game as Puzzle, daily).then(setRows).catch(() => undefined);
  }, [points, daily, game]);
  const puzzle = game === 'sudoku' || game === 'crossword';
  const now = after ? gameLevel(after.points) : null;
  const known = new Set(start ? gameTrophies(start).filter(({ have, need }) => have >= need).map(({ id }) => id) : []);
  const fresh = after && start ? gameTrophies(after).filter(({ id, have, need }) => have >= need && !known.has(id)) : [];
  const title = outcome === 'win' ? puzzle ? '¡Resuelto!' : '¡Ganaste!' : outcome === 'draw' ? 'Empate' : puzzle ? 'Para la próxima' : text ? t`Ganó ${text}` : 'Esta vez no';
  return <div className={`game-result is-${outcome}`} role="dialog" aria-modal="true" aria-label={title}>{outcome === 'win' && <Confetti burst={game} />}<div className="result-card">
    {game === 'city' && outcome === 'win' && <img className="result-trophy-art" src="/media/vitacity/trophy.webp" alt="" />}<small>{GAME_NAMES[game]}</small><h2>{title}</h2><p>{puzzle ? seconds !== undefined ? t`Tiempo: ${clock(seconds)}` : '' : (game === 'city' ? CITY_REASONS : REASONS)[reason] ?? ''}</p>
    {scores && <ul className="result-scores">{[...scores.players].sort((a, b) => scores.list[b.seat] - scores.list[a.seat]).map((player) => <li key={player.seat}><Face player={player} size={30} /><span translate="no">{player.name}</span><b>{game === 'city' ? cash(scores.list[player.seat]) : scores.list[player.seat]}</b></li>)}</ul>}
    {coins && <p className="result-coins"><Coin />{coins.left ? t`Te llevas ${coins.left} VITACOINS (${coins.left >= coins.stake ? '+' : '−'}${Math.abs(coins.left - coins.stake)})` : isTableGame(game) ? 'Te quedaste sin fichas en esta mesa' : t`Perdiste las ${coins.stake} VITACOINS que apostaste`}</p>}
    <div className="result-points">{points === null ? <IonSpinner /> : <strong>+<CountUp value={points} /></strong>}<span>puntos</span></div>
    {now && <div className="result-level"><span>{t`Nivel ${now.level}`} · {rankOf(now.level)}</span><i><b style={{ transform: `scaleX(${(after!.points - now.from) / (now.to - now.from)})` }} /></i><small>{t`Faltan ${now.to - after!.points} para el nivel ${now.level + 1}`}</small></div>}
    {fresh.map((trophy) => <div key={trophy.id} className="result-trophy"><GameMedal trophy={trophy} size={56} /><span><small>Nuevo reconocimiento</small><strong>{trophy.name}</strong><em>{trophy.text}</em></span></div>)}
    {rows && rows.length > 0 && <DailyTable rows={rows} />}
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer>{onReview && <button type="button" className="pill-button is-primary" onClick={onReview}>Repasar la partida</button>}{onAgain && <button type="button" className={`pill-button${onReview ? '' : ' is-primary'}`} disabled={busy || points === null} onClick={() => { setBusy(true); setError(''); void onAgain().catch((reason: Error) => setError(errorText(reason))).finally(() => setBusy(false)); }}>{busy ? <IonSpinner /> : outcome === 'win' || isTableGame(game) ? 'Otra' : puzzle ? 'Otro' : 'Revancha'}</button>}<button type="button" className="pill-button" onClick={onClose}>Terminar</button></footer>
  </div></div>;
}
