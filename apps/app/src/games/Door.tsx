import { Link } from 'react-router-dom';
import { BOARD_GAMES, GAME_NAMES, PUZZLES, type GameId } from '@vitamate/domain';
import { canSee, useCoins } from '../services/coins';
import { GameCover } from './art';
import './games.css';

/** En Aprende: la puerta a los juegos. */
export function GamesDoor() {
  const { tables } = useCoins();
  return <section className="games-door"><header className="learn-head"><h2>Juegos</h2><Link to="/juegos">Ver todo</Link></header><div className="door-row">{[...BOARD_GAMES, ...PUZZLES].filter((game) => canSee(game, tables)).map((game: GameId) => <Link key={game} to={`/juegos/${game}`} className={`game-tile is-${game}`}><GameCover game={game} /><strong>{GAME_NAMES[game]}</strong></Link>)}</div></section>;
}
