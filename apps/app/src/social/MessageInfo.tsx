import { IonIcon } from '@ionic/react';
import { checkmarkDone } from 'ionicons/icons';
import { dateText, localDateKey, t, translate, uiLocale, type ChatMessage, type GroupMember, type MessageState } from '@vitamate/domain';
import { Avatar, Name, SheetFrame } from './ui';

function stamp(iso: string): string {
  const at = new Date(iso), day = localDateKey(at);
  const time = at.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const name = day === localDateKey() ? translate('Hoy') : day === localDateKey(new Date(Date.now() - 86_400_000)) ? translate('Ayer') : dateText(at, { day: 'numeric', month: 'short' });
  return `${name}, ${time}`;
}

/** Cuándo se envió, llegó y se leyó un mensaje propio. En un grupo, persona por persona. */
export function MessageInfo({ message, state, members, onClose }: { message: ChatMessage; state: MessageState; members?: GroupMember[]; onClose(): void }) {
  const people = message.receipt?.people ?? [];
  const known = (id: string) => members?.find((member) => member.id === id);
  const line = (label: string, reached: boolean, at: string | null | undefined, read = false) => <div className="settings-row info-row"><span><IonIcon className={`ticks${read ? ' is-read' : ''}`} icon={checkmarkDone} aria-hidden="true" />{label}</span><time>{at ? stamp(at) : reached ? 'Sin hora registrada' : 'Todavía no'}</time></div>;
  const group = (title: string, list: typeof people, at: (one: (typeof people)[number]) => string | null) => list.some(({ id }) => known(id)) && <><h3>{title}</h3><div className="settings-group">{list.map((one) => { const member = known(one.id); const time = at(one); return member && <div className="settings-row social-row" key={one.id}><Avatar person={member} /><Name person={member} /><time className="info-time">{time ? stamp(time) : ''}</time></div>; })}</div></>;
  const pending = Math.max(0, (message.receipt?.total ?? 0) - people.length);
  return <SheetFrame title="Información del mensaje" onClose={onClose}>
    <p className="social-note">{`${translate('Enviado')}: ${stamp(message.createdAt)}`}</p>
    {members ? <>
      {group('Leído por', people.filter(({ readAt }) => readAt), ({ readAt }) => readAt)}
      {group('Entregado a', people.filter(({ readAt }) => !readAt), ({ deliveredAt }) => deliveredAt)}
      {pending > 0 && <p className="social-note">{pending === 1 ? 'Falta que le llegue a 1 persona.' : t`Falta que les llegue a ${pending} personas.`}</p>}
    </> : <div className="settings-group">
      {line('Leído', state === 'seen', people[0]?.readAt, true)}
      {line('Entregado', state !== 'sent', people[0]?.deliveredAt)}
    </div>}
  </SheetFrame>;
}
