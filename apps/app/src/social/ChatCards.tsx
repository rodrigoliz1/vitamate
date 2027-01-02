import { useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { addCircleOutline } from 'ionicons/icons';
import { GAME_NAMES, t, type GameMatch, type GameRef, type MentionRef } from '@vitamate/domain';
import { Coin } from '../components/CoinChip';
import { GameCover } from '../games/art';
import { stableUrl } from './data';

/** La historia donde alguien te mencionó, con la forma de sumarla a la tuya. */
export function MentionCard({ item, mine, onOpen, onShare }: { item: MentionRef; mine: boolean; onOpen(): void; onShare(): void }) {
  const { story } = item;
  return <div className="story-card"><p>{mine ? 'Le mencionaste en tu historia' : 'Te mencionó en su historia'}</p>
    {story ? <button type="button" className={`story-card-view tone-${story.tone}`} aria-label="Ver la historia" onClick={onOpen}>{story.photo ? <img src={stableUrl(story.photo)} alt="" draggable={false} /> : <span translate="no">{story.body}</span>}</button>
      : <small>La historia ya no está disponible.</small>}
    {story?.repostable && !mine && <button type="button" className="card-action" onClick={onShare}><IonIcon icon={addCircleOutline} />Agregar a tu historia</button>}</div>;
}

/** Cómo va la partida, dicho para quien la ve. */
function state(match: GameMatch): string {
  const others = match.seats.filter(({ seat }) => seat !== match.mine);
  const me = match.seats.find(({ seat }) => seat === match.mine);
  if (match.status === 'cancelled') return 'La partida se canceló';
  if (me?.status === 'left' && match.status === 'waiting') return 'No aceptaste';
  if (match.status === 'waiting') return me?.status === 'invited' ? 'Te invitó a jugar' : others.some(({ status }) => status === 'invited') ? 'Falta que acepte' : 'Lista para empezar';
  if (match.status === 'playing') return match.turn === match.mine ? 'Es tu turno' : 'Partida en juego';
  return match.result?.winners.includes(match.mine ?? -1) ? 'Ganaste' : match.result?.winners.length ? t`Ganó ${others.find(({ seat }) => match.result!.winners.includes(seat))?.person?.name ?? 'VITAMATE'}` : 'Empate';
}

/** Invitación a jugar. Sigue a la partida: aceptar, entrar o pedir la revancha. */
export function GameCard({ item, mine, onAnswer, onOpen, onAgain }: { item: GameRef; mine: boolean; onAnswer(accept: boolean): Promise<void>; onOpen(): void; onAgain(): void }) {
  const [busy, setBusy] = useState(false);
  const { match } = item;
  if (!match) return <span className="bubble-quote"><small>Esta partida ya no está disponible.</small></span>;
  const asked = match.status === 'waiting' && match.seats.find(({ seat }) => seat === match.mine)?.status === 'invited';
  const open = match.status === 'playing' || (match.status === 'waiting' && match.seats.find(({ seat }) => seat === match.mine)?.status === 'joined');
  const answer = (accept: boolean) => { if (busy) return; setBusy(true); void onAnswer(accept).finally(() => setBusy(false)); };
  return <div className="game-card"><button type="button" className="game-card-top" aria-label={t`Abrir ${GAME_NAMES[match.game]}`} onClick={onOpen}><GameCover game={match.game} /><span><strong>{GAME_NAMES[match.game]}</strong><small>{mine && asked ? 'Invitaste a jugar' : state(match)}</small></span>{match.stake ? <b><Coin />{match.stake}</b> : null}</button>
    {asked ? <div className="card-choice"><button type="button" disabled={busy} onClick={() => answer(false)}>Ahora no</button><button type="button" className="is-primary" disabled={busy} onClick={() => answer(true)}>{busy ? <IonSpinner /> : match.stake ? t`Poner ${match.stake}` : 'Aceptar'}</button></div>
      : open ? <button type="button" className="card-action" onClick={onOpen}>{match.status === 'playing' ? match.turn === match.mine ? 'Jugar' : 'Ver partida' : 'Entrar a la sala'}</button>
      : <button type="button" className="card-action" onClick={onAgain}>{match.status === 'done' ? 'Revancha' : 'Invitar de nuevo'}</button>}</div>;
}
