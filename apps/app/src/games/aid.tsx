import { useState } from 'react';
import { blackjackBare, blackjackFriends, blackjackShort, blackjackTotal, t, type BlackjackAsk, type BlackjackMove, type BlackjackScene, type BlackjackState } from '@vitamate/domain';
import { Face, type Player } from './Face';
import { playingCardName } from './PlayingCard';
import { amountText } from './stage';

type Want = BlackjackAsk['want'];
/** Todo lo de pedir y prestar fichas entre amistades en blackjack. */
export function useAid(state: BlackjackState, seat: number, players: Player[], quiet: boolean) {
  const friends = (want: Want) => blackjackFriends(state, seat, want).filter((who) => { const player = players.find((item) => item.seat === who); return player?.person && !player.bot; });
  const mineAsk = (state.asks ?? []).find(({ from }) => from === seat) ?? null;
  const incoming = quiet && !state.over ? (state.asks ?? []).find(({ to }) => to === seat) ?? null : null;
  const bare = quiet && blackjackBare(state, seat);
  const short = quiet && !state.over && state.turn === seat && state.phase === 'play' && !mineAsk ? blackjackShort(state, seat).filter((want) => friends(want).length) : [];
  const owed = (state.loans ?? []).filter(({ to }) => to === seat);
  return { friends, mineAsk, incoming, bare, short, owed };
}
/** Lo que se acaba de decir de fichas, para que toda la mesa lo lea. */
export function aidText(aid: NonNullable<BlackjackScene['aid']>, players: Player[], seat: number): string {
  const name = (who: number) => players.find((player) => player.seat === who)?.name ?? '';
  const [chips, me, mine] = [amountText(aid.amount), aid.from === seat, aid.to === seat];
  if (aid.how === 'repay') return me ? t`Le pagas ${chips} a ${name(aid.to)}` : mine ? t`${name(aid.from)} te paga ${chips}` : t`${name(aid.from)} le paga ${chips} a ${name(aid.to)}`;
  if (aid.how === 'join') return me ? t`Juegas ${chips} con ${name(aid.to)}` : mine ? t`${name(aid.from)} juega ${chips} contigo` : t`${name(aid.from)} juega ${chips} con ${name(aid.to)}`;
  if (aid.how === 'gift') return me ? t`Le regalas ${chips} a ${name(aid.to)}` : mine ? t`${name(aid.from)} te regala ${chips}` : t`${name(aid.from)} le regala ${chips} a ${name(aid.to)}`;
  return me ? t`Le prestas ${chips} a ${name(aid.to)}` : mine ? t`${name(aid.from)} te presta ${chips}` : t`${name(aid.from)} le presta ${chips} a ${name(aid.to)}`;
}
const WANTS: Record<Want, string> = { chips: '¿A quién le pides fichas?', double: '¿A quién le pides para doblar?', split: '¿A quién le pides para dividir?' };
/** Elegir a quién se le pide. */
export function AskWho({ want, friends, players, onAsk, onClose }: { want: Want; friends: number[]; players: Player[]; onAsk(to: number): void; onClose(): void }) {
  return <div className="stage-ask" role="dialog" aria-modal="true" aria-label={WANTS[want]}><div className="aid-card"><h2>{WANTS[want]}</h2><p>{want === 'chips' ? 'Esa persona decide cuántas te da y si son prestadas o regaladas.' : 'Te las puede regalar, o jugarlas contigo en esta apuesta.'}</p>
    <div className="aid-people">{friends.map((who) => { const player = players.find((item) => item.seat === who)!; return <button key={who} type="button" onClick={() => onAsk(who)}><Face player={player} size={40} /><span translate="no">{player.name}</span></button>; })}</div><footer><button type="button" onClick={onClose}>Ahora no</button></footer></div></div>;
}
/** Te piden: tú decides cuánto y cómo. */
export function LendCard({ ask, state, seat, players, locked, onMove }: { ask: BlackjackAsk; state: BlackjackState; seat: number; players: Player[]; locked: boolean; onMove(move: BlackjackMove): void }) {
  const max = state.stacks[seat];
  const [amount, setAmount] = useState(() => Math.max(2, Math.min(max, state.base * 5, Math.floor(max / 2))));
  const name = players.find((player) => player.seat === ask.from)?.name ?? '';
  const lend = (gift: boolean) => onMove({ type: 'lend', to: ask.from, amount: ask.want === 'chips' ? amount : ask.amount, gift });
  const deny = <button type="button" disabled={locked} onClick={() => onMove({ type: 'deny', to: ask.from })}>No esta vez</button>;
  if (ask.want === 'chips') return <div className="stage-ask" role="dialog" aria-modal="true" aria-label={t`${name} te pide fichas`}><div className="aid-card"><h2>{t`${name} se quedó sin fichas y te pide`}</h2><p>Si es préstamo, se te paga solo en cuanto gane una mano. Si es regalo, no se devuelve.</p>
    <div className="aid-amount"><b>{amountText(amount)}</b><input type="range" className="aid-range" min={Math.min(2, max)} max={max} step={Math.max(1, Math.min(state.base, Math.floor(max / 20)))} value={amount} aria-label="Cuántas fichas" onChange={(event) => setAmount(Number(event.target.value))} /></div>
    <footer>{deny}<button type="button" disabled={locked} onClick={() => lend(true)}>Regalar</button><button type="button" className="is-lime" disabled={locked} onClick={() => lend(false)}>Prestar</button></footer></div></div>;
  const verb = ask.want === 'double' ? t`${name} quiere doblar y le faltan ${amountText(ask.amount)}` : t`${name} quiere dividir y le faltan ${amountText(ask.amount)}`;
  return <div className="stage-ask is-low" role="dialog" aria-modal="true" aria-label={verb}><div className="aid-card"><h2>{verb}</h2><p><b>{t`Su mano suma ${blackjackTotal(state.hands[ask.from]?.[state.at]?.cards ?? []).total} y la banca enseña ${playingCardName(state.dealer[0])}.`}</b></p><p>{t`Si las juegas, son tu apuesta: ganas o pierdes tu parte según salga la mano de ${name}.`}</p>
    <footer>{deny}<button type="button" disabled={locked} onClick={() => lend(true)}>Regalar</button><button type="button" className="is-lime" disabled={locked} onClick={() => lend(false)}>Jugarlas juntos</button></footer></div></div>;
}
export type { Want };
