import { Link } from 'react-router-dom';
import { t, uiLocale } from '@vitamate/domain';
import { useCoins } from '../services/coins';

/** Una VITACOIN: sólo se gana, no vale dinero. */
export const Coin = () => <svg viewBox="0 0 24 24" className="coin" aria-hidden="true"><circle cx="12" cy="13" r="11" /><circle cx="12" cy="11.500" r="11" /><circle cx="12" cy="11.500" r="8.200" /><path d="M8.500 8.500l3.500 6 3.500-6" /></svg>;
/** Cuántas tienes, y lo que acabas de ganar. */
export function CoinChip() {
  const { home, fresh } = useCoins();
  if (!home) return null;
  const won = fresh.reduce((sum, item) => sum + item.amount, 0);
  return <Link to="/vitacoins" className="coin-chip" aria-label={t`${home.balance} VITACOINS`}><Coin />{home.balance.toLocaleString(uiLocale())}{won > 0 && <em role="status">+{won}</em>}</Link>;
}
