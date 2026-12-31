import { IonContent, IonIcon, IonPage, useIonViewWillEnter } from '@ionic/react';
import { checkmarkCircle, chevronForward } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { COINS, COIN_MEALS, COIN_NAMES, COIN_WAYS, localDateKey, t, uiLocale, weekStartOf, type CoinEntry, type CoinReason } from '@vitamate/domain';
import { syncCoins, useCoins } from '../services/coins';
import { Coin } from '../components/CoinChip';
import { NavBar, Skeleton } from '../social/page';
import { CountUp } from '../social/ui';
import './games.css';

export function CoinBanner() {
  const { home } = useCoins();
  if (!home) return null;
  return <Link to="/vitacoins" className="coin-banner"><Coin /><span><strong>VITACOINS</strong><small>Se ganan cuidándote</small></span><b><CountUp value={home.balance} /></b><IonIcon icon={chevronForward} aria-hidden="true" /></Link>;
}

/** Si eso ya se ganó hoy, o esta semana, según lo que toque. */
function doneOf(reason: CoinReason, entries: CoinEntry[]): string | true | null {
  const today = localDateKey();
  const of = (test: (ref: string) => boolean) => entries.filter((entry) => entry.reason === reason && test(entry.ref)).length;
  if (reason === 'meal') { const count = of((ref) => ref.startsWith(today)); return count >= COIN_MEALS ? true : count ? t`${count} de ${COIN_MEALS}` : null; }
  if (reason === 'puzzle') { const count = of((ref) => ref.startsWith(today)); return count >= 2 ? true : count ? t`${count} de ${2}` : null; }
  if (reason === 'weight' || reason === 'week') return of((ref) => ref === weekStartOf(today)) ? true : null;
  return reason === 'chess' ? null : of((ref) => ref === today) ? true : null;
}
const dayText = (at: string) => { const day = localDateKey(new Date(at)); return day === localDateKey() ? 'Hoy' : new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(new Date(at)); };

export function CoinsPage() {
  const { home, tables } = useCoins();
  useIonViewWillEnter(() => { void syncCoins(true); });
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell game-page"><NavBar title="VITACOINS" back="/juegos" />
    {!home ? <Skeleton tall /> : <>
      <section className="coin-hero"><Coin /><strong><CountUp value={home.balance} /></strong><p>{tables ? 'Las ganas cuidándote y las juegas en las mesas o contra tus amistades.' : 'Las ganas cuidándote. Son tu marcador de constancia.'}</p></section>
      <section className="game-section"><h2>Cómo se ganan</h2><ul className="coin-list">{COIN_WAYS.map(({ reason, name, text }) => { const done = doneOf(reason, home.entries); return <li key={reason}><span><strong>{name}</strong><small>{typeof done === 'string' ? done : text}</small></span>{done === true ? <IonIcon icon={checkmarkCircle} className="is-done" aria-label="Ya lo ganaste" /> : <b className="is-up">+{COINS[reason]}</b>}</li>; })}</ul></section>
      {home.entries.length > 0 && <section className="game-section"><h2>Movimientos</h2><ul className="coin-list">{home.entries.slice(0, 40).map((entry) => <li key={entry.id}><span><strong>{COIN_NAMES[entry.reason]}</strong><small>{dayText(entry.at)}</small></span><b className={entry.amount > 0 ? 'is-up' : ''}>{entry.amount > 0 ? '+' : '−'}{Math.abs(entry.amount)}</b></li>)}</ul></section>}
      <p className="game-note" style={{ marginTop: 20 }}>Las VITACOINS no se compran, no se cambian por dinero y no se pueden pasar a otra persona.</p></>}
  </main></IonContent></IonPage>;
}
