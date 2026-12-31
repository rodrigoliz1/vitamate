import { useState } from 'react';
import { useIonRouter } from '@ionic/react';
import { t, type BoardRow, type DailyRow, type GameId } from '@vitamate/domain';
import { gamesApi } from '../services/games';
import { useRemote } from '../social/data';
import { Avatar, Segments } from '../social/ui';
import { clock } from './store';

const Place = ({ index }: { index: number }) => <b className={`board-place${index < 3 ? ` is-${index + 1}` : ''}`}>{index + 1}</b>;
/** Posiciones entre tú y tus amistades. */
/** «1 victoria en 1 partida», con su plural. */
export const record = ({ wins, played }: { wins: number; played: number }) => `${wins === 1 ? '1 victoria' : t`${wins} victorias`} ${played === 1 ? t`en 1 partida` : t`en ${played} partidas`}`;
export function FriendsBoard({ game }: { game: GameId | null }) {
  const [scope, setScope] = useState<'week' | 'all'>('week');
  const router = useIonRouter();
  const { data, error } = useRemote<BoardRow[]>(`games-board-${game ?? 'all'}-${scope}`, () => gamesApi.board(game, scope));
  if (error && !data) return null;
  const top = Math.max(1, ...(data ?? []).map(({ points }) => points));
  return <section className="game-section"><h2>Tabla de posiciones</h2><Segments<'week' | 'all'> label="Periodo" value={scope} onChange={setScope} options={[{ value: 'week', label: 'Últimos 7 días' }, { value: 'all', label: 'Siempre' }]} />
    <ol className="friends-board">{(data ?? []).map((row, index) => <li key={row.person.id} className={row.me ? 'is-me' : ''}><button type="button" onClick={() => router.push(`/social/persona/${row.person.id}`)}><Place index={index} /><Avatar person={row.person} size={40} /><span><strong translate="no">{row.me ? 'Tú' : row.person.name}</strong><i><b style={{ transform: `scaleX(${row.points / top})` }} /></i><small>{record(row)}</small></span><em>{row.points}</em></button></li>)}</ol>
    {data && data.length < 2 && <p className="game-note">Cuando tus amistades jueguen, aquí se compara quién va arriba.</p>}</section>;
}
export function DailyTable({ rows }: { rows: DailyRow[] }) {
  return <ol className="friends-board is-daily">{rows.map((row, index) => <li key={row.person.id} className={row.me ? 'is-me' : ''}><span className="daily-row"><Place index={index} /><Avatar person={row.person} size={32} /><strong translate="no">{row.me ? 'Tú' : row.person.name}</strong><small>{row.hints ? row.hints === 1 ? '1 pista' : t`${row.hints} pistas` : 'Sin pistas'}</small><em>{clock(row.seconds)}</em></span></li>)}</ol>;
}
