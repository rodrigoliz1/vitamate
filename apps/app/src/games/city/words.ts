import { CITY_RULES, cardOf, t, tileAt, translate, type CityEvent, type CityNews, type CityState, type MoneyWhy, type Trade } from '@vitamate/domain';
import { cash, type Citizen } from './board';

/** Todo lo que se puede contar de la partida, en una frase. */
interface Teller { rules: number; people: Citizen[]; /** Quien lee. */ seat: number }
const nameOf = ({ people }: Teller, who: number) => people[who]?.name ?? '';
const place = ({ rules }: Teller, tile?: number) => tile === undefined ? '' : translate(tileAt({ rules }, tile).name);
export function sideText(side: Trade['give'], rules: number): string {
  const parts = [...side.tiles.map((tile) => tileAt({ rules }, tile).name), ...(side.cash ? [cash(side.cash)] : [])];
  return parts.join(', ');
}
function moneyText(who: Teller, { from, to, amount, why, tile }: { from: number | 'pot' | 'bank'; to: number | 'pot' | 'bank'; amount: number; why: MoneyWhy; tile?: number }): string {
  const sum = cash(amount);
  const payer = typeof from === 'number' ? from : -1;
  const taker = typeof to === 'number' ? to : -1;
  const me = who.seat;
  const at = place(who, tile);
  if (why === 'rent') return payer === me ? t`Pagas ${sum} de renta en ${at}` : taker === me ? t`${nameOf(who, payer)} te paga ${sum} de renta` : t`${nameOf(who, payer)} paga ${sum} de renta en ${at}`;
  if (why === 'start') return taker === me ? t`Pasas por Inicio: +${sum}` : t`${nameOf(who, taker)} pasa por Inicio: +${sum}`;
  if (why === 'pot') return taker === me ? t`¡Te llevas el botín de ${sum}!` : t`${nameOf(who, taker)} se lleva el botín de ${sum}`;
  if (why === 'tax') return payer === me ? t`Pagas ${sum} de impuesto. Va al botín` : t`${nameOf(who, payer)} paga ${sum} de impuesto`;
  if (why === 'fine') return payer === me ? t`Pagas ${sum} para salir de la cárcel` : t`${nameOf(who, payer)} paga ${sum} para salir de la cárcel`;
  if (why === 'trade') return payer === me ? t`Entregas ${sum}` : taker === me ? t`Recibes ${sum}` : t`${nameOf(who, payer)} entrega ${sum}`;
  if (payer >= 0) return payer === me ? t`Pagas ${sum}` : t`${nameOf(who, payer)} paga ${sum}`;
  return taker === me ? t`Recibes ${sum}` : t`${nameOf(who, taker)} recibe ${sum}`;
}
/** La frase que se lee en el centro mientras pasa. */
export function newsText(news: CityNews, who: Teller): string {
  const mine = 'seat' in news && news.seat === who.seat;
  const name = 'seat' in news ? nameOf(who, news.seat) : '';
  switch (news.kind) {
    case 'turn': return mine ? 'Es tu turno' : t`Turno de ${name}`;
    case 'money': return moneyText(who, news);
    case 'own': return mine ? t`${place(who, news.tile)} es tuya` : t`${name} se queda con ${place(who, news.tile)}`;
    case 'build': return `${place(who, news.tile)}: ${translate(CITY_RULES[who.rules].build.names[news.level])}`;
    case 'loan': return news.on ? t`${place(who, news.tile)} queda hipotecada` : t`${place(who, news.tile)} quedó pagada`;
    case 'jail': return news.on ? news.how === 'triple' ? mine ? 'Tres dobles seguidos: vas a la cárcel' : t`Tres dobles seguidos: ${name} va a la cárcel` : news.how === 'tile' ? mine ? 'Caíste en la cárcel' : t`${name} cae en la cárcel` : mine ? 'Vas a la cárcel' : t`${name} va a la cárcel` : news.how === 'double' ? mine ? '¡Dobles! Sales de la cárcel' : t`${name} saca dobles y sale de la cárcel` : mine ? 'Saliste de la cárcel' : t`${name} sale de la cárcel`;
    case 'again': return mine ? '¡Dobles! Vuelves a tirar' : t`${name} sacó dobles y vuelve a tirar`;
    case 'stay': return mine ? news.left === 1 ? 'No salieron dobles. Te queda un intento' : t`No salieron dobles. Te quedan ${news.left} intentos` : t`${name} no saca dobles y sigue en la cárcel`;
    case 'auction': return t`Se subasta ${place(who, news.tile)}`;
    case 'unsold': return t`Nadie quiso ${place(who, news.tile)}. Sigue libre`;
    case 'bid': return mine ? t`Ofreces ${cash(news.amount)}` : t`${name} ofrece ${cash(news.amount)}`;
    case 'drop': return mine ? 'Ya no ofreces' : t`${name} ya no ofrece`;
    case 'offer': return news.trade.from === who.seat ? t`Le propones un trato a ${nameOf(who, news.trade.to)}` : news.trade.to === who.seat ? t`${nameOf(who, news.trade.from)} te propone un trato` : t`${nameOf(who, news.trade.from)} le propone un trato a ${nameOf(who, news.trade.to)}`;
    case 'yes': return '¡Trato hecho!';
    case 'no': return 'No hubo trato';
    case 'debt': return mine ? t`Te faltan fondos para pagar ${cash(news.amount)}` : t`${name} junta dinero para pagar ${cash(news.amount)}`;
    case 'out': return news.why === 'broke' ? mine ? 'Te quedaste sin dinero' : t`${name} quedó en bancarrota` : news.why === 'idle' ? mine ? 'Saliste por inactividad' : t`${name} salió por inactividad` : mine ? 'Dejaste la partida' : t`${name} dejó la partida`;
  }
}
/** Un renglón del historial, o nada si no aporta. */
export function eventText(event: CityEvent, who: Teller): string {
  switch (event.type) {
    case 'open': return 'Empieza la partida';
    case 'turn': return '';
    case 'dice': return event.seat === who.seat ? t`Tiras ${event.dice[0]} y ${event.dice[1]}` : t`${nameOf(who, event.seat)} tira ${event.dice[0]} y ${event.dice[1]}`;
    case 'move': { const to = place(who, (event.from + event.steps) % CITY_RULES[who.rules].board.length); return event.seat === who.seat ? t`Llegas a ${to}` : t`${nameOf(who, event.seat)} llega a ${to}`; }
    case 'jump': return '';
    case 'money': return event.why === 'buy' || event.why === 'auction' ? event.from === who.seat ? t`Compras ${place(who, event.tile)} por ${cash(event.amount)}` : t`${nameOf(who, event.from as number)} compra ${place(who, event.tile)} por ${cash(event.amount)}` : event.why === 'broke' || event.why === 'quit' ? '' : moneyText(who, event);
    case 'own': return event.how === 'trade' || event.how === 'take' ? newsText({ kind: 'own', seat: event.seat!, tile: event.tile }, who) : event.how === 'free' ? t`${place(who, event.tile)} queda libre` : '';
    case 'level': return event.up ? newsText({ kind: 'build', seat: event.seat, tile: event.tile, level: event.level }, who) : who.rules === 1 ? t`Se vende una mejora de ${place(who, event.tile)}` : event.level === 4 ? t`Se vende el hotel de ${place(who, event.tile)}` : t`Se vende una casa de ${place(who, event.tile)}`;
    case 'loan': return newsText({ kind: 'loan', seat: event.seat, tile: event.tile, on: event.on }, who);
    case 'card': { const card = cardOf(event.card, who.rules); return card ? `${translate(card.title)}: ${translate(card.text)}` : ''; }
    case 'jail': return newsText({ kind: 'jail', seat: event.seat, on: event.on, how: event.how }, who);
    case 'again': return newsText({ kind: 'again', seat: event.seat }, who);
    case 'stay': return newsText({ kind: 'stay', seat: event.seat, left: event.left }, who);
    case 'auction': return newsText({ kind: 'auction', tile: event.tile }, who);
    case 'unsold': return newsText({ kind: 'unsold', tile: event.tile }, who);
    case 'bid': return newsText({ kind: 'bid', seat: event.seat, amount: event.amount }, who);
    case 'drop': return '';
    case 'offer': return newsText({ kind: 'offer', trade: event.trade }, who);
    case 'answer': return event.yes ? '¡Trato hecho!' : 'No hubo trato';
    case 'debt': return newsText({ kind: 'debt', seat: event.seat, amount: event.amount }, who);
    case 'out': return newsText({ kind: 'out', seat: event.seat, why: event.why }, who);
    case 'end': return 'Termina la partida';
  }
}
/** El historial, de lo más nuevo a lo más viejo, con la ronda en que pasó. */
export function movements(state: CityState, people: Citizen[], seat: number): Array<{ n: number; text: string; seat: number | null }> {
  return (state.trail ?? []).map((event) => ({ n: event.n, text: eventText(event, { rules: state.rules, people, seat }), seat: 'seat' in event ? event.seat : event.type === 'money' && typeof event.from === 'number' ? event.from : event.type === 'money' && typeof event.to === 'number' ? event.to : null })).filter(({ text }) => text).reverse();
}
