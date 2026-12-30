import { useState } from 'react';
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { checkmarkCircle, flame, heart, lockClosed } from 'ionicons/icons';
import { EFFORT_LEVELS, t, uiLocale, type PrivateRef, type PrivateState, type SocialPerson } from '@vitamate/domain';
import { IntimacyForm } from '../care/IntimacyForm';
import { networkApi } from '../services/network';
import type { PrivateLog } from '../state/usePrivate';
import { SheetFrame, useSubmit } from './ui';

/** Lo privado entre dos personas adultas. Se pide, se acepta y se termina cuando cualquiera quiera. */
export function PrivateSpace({ person, state, log, onChanged, onClose }: { person: SocialPerson; state: PrivateState; log: PrivateLog; onChanged(text?: string): Promise<unknown>; onClose(): void }) {
  const [writing, setWriting] = useState(false);
  const { busy, error, submit } = useSubmit();
  const run = (action: () => Promise<unknown>, text?: string) => void submit(async () => { await action(); await onChanged(text); await log.sync(); });
  const on = () => { if (!log.settings.on) log.set({ on: true }); };
  if (writing) return <IntimacyForm log={log} partner={person} onClose={onClose} onSaved={() => { void onChanged(); }} />;
  const { couple, muted } = state;
  return <SheetFrame title="Privado" onClose={onClose}><div className="activity-form private-space">
    <p className="private-note"><IonIcon icon={lockClosed} />{t`Entre ${person.name} y tú. Nadie más lo ve y no se menciona en ningún aviso.`}</p>
    <section><h3><IonIcon icon={heart} />Pareja</h3>
      {couple === 'active' ? <><p>{t`Activo con ${person.name}. Lo que cualquiera comparta llega directo al calendario de los dos: sólo fecha, tiempo e intensidad.`}</p><button type="button" className="pill-button is-wide" disabled={busy} onClick={() => run(() => networkApi.endCouple(person.id), 'Se terminó. No mandamos ningún aviso.')}>Terminar</button></>
        : couple === 'sent' ? <><p>{t`Falta que ${person.name} acepte.`}</p><button type="button" className="pill-button is-wide" disabled={busy} onClick={() => run(() => networkApi.endCouple(person.id), 'Solicitud cancelada.')}>Cancelar solicitud</button></>
        : couple === 'received' ? <><p>{t`${person.name} quiere activarlo contigo. Tú decides.`}</p><div className="card-choice"><button type="button" disabled={busy} onClick={() => run(() => networkApi.answerCouple(person.id, false))}>No, gracias</button><button type="button" className="is-primary" disabled={busy} onClick={() => run(async () => { await networkApi.answerCouple(person.id, true); on(); }, 'Listo, ya está activo.')}>Aceptar</button></div></>
        : <><p>Si las dos personas aceptan, lo que cualquiera comparta se guarda directo en el calendario de ambas. Se puede terminar en cualquier momento.</p><button type="button" className="pill-button is-primary is-wide" disabled={busy || muted} onClick={() => run(async () => { await networkApi.askCouple(person.id); on(); }, 'Solicitud enviada.')}>{busy ? <IonSpinner /> : t`Pedírselo a ${person.name}`}</button></>}</section>
    <section><h3><IonIcon icon={flame} />Registrar relaciones sexuales</h3><p>{couple === 'active' ? 'Se guarda en el calendario de los dos.' : t`Se guarda en tu calendario. En el de ${person.name}, sólo si lo acepta.`}</p><button type="button" className="pill-button is-wide" disabled={busy || muted} onClick={() => setWriting(true)}>Registrar</button></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className={`text-button${muted ? '' : ' is-danger'}`} disabled={busy} onClick={() => run(() => networkApi.mutePrivate(person.id, !muted), muted ? 'Ya puede mandarte solicitudes privadas.' : 'Bloqueado. Ya no recibirás solicitudes privadas de esta persona.')}>{muted ? 'Permitir solicitudes privadas' : 'Bloquear solicitudes privadas de esta persona'}</button>
  </div></SheetFrame>;
}

/** En el chat no se lee de qué se trata hasta tocarlo. */
export function PrivateCard({ item, mine, name, onAnswer, onBlock }: { item: PrivateRef; mine: boolean; name: string; onAnswer?(accept: boolean): Promise<unknown>; onBlock?(): Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const { busy, error, submit } = useSubmit();
  const status = item.status === 'pending' ? mine ? 'Esperando respuesta' : '' : item.status === 'accepted' ? 'Aceptado' : mine ? 'Sin respuesta' : item.status === 'declined' ? 'No lo aceptaste' : 'Ya no está disponible';
  const when = item.at && new Date(item.at).toLocaleString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  return <div className="move-card is-private"><header><i aria-hidden="true"><IonIcon icon={lockClosed} /></i><span><strong>Mensaje privado</strong>{status && <small>{item.status === 'accepted' && <IonIcon icon={checkmarkCircle} />}{status}</small>}</span></header>
    {!open ? <button type="button" className="card-action" onClick={() => setOpen(true)}>Ver</button> : <>
      <p>{item.kind === 'couple' ? mine ? 'Pediste activar lo privado como pareja.' : t`${name} quiere activar lo privado como pareja: lo íntimo que cualquiera comparta se guarda directo en el calendario de ambos.` : item.status !== 'pending' ? 'Registro íntimo compartido.' : t`Relaciones sexuales, ${when ?? ''}. ${item.minutes ?? 0} min, intensidad: ${EFFORT_LEVELS[item.intensity ?? 2].name}.`}</p>
      {!mine && item.status === 'pending' && onAnswer && <><p>{item.kind === 'couple' ? 'Puedes terminarlo cuando quieras.' : '¿Lo guardas en tu calendario?'}</p><div className="card-choice"><button type="button" disabled={busy} onClick={() => void submit(() => onAnswer(false))}>No</button><button type="button" className="is-primary" disabled={busy} onClick={() => void submit(() => onAnswer(true))}>{busy ? <IonSpinner /> : 'Aceptar'}</button></div>{onBlock && <button type="button" className="text-button is-danger" disabled={busy} onClick={() => void submit(onBlock)}>Bloquear estas solicitudes</button>}</>}
      {error && <p className="form-error" role="alert">{error}</p>}</>}</div>;
}

export const PrivateIntro = ({ onStart, onClose }: { onStart(): void; onClose(): void }) => <SheetFrame title="Registro íntimo" onClose={onClose}><div className="activity-form"><p>Las relaciones sexuales también son actividad física y parte de tu salud. Aquí puedes llevar su registro con tiempo, intensidad y anticoncepción.</p><ul className="private-points"><li>Sólo lo ves tú. No sale en Amigos, rachas, trofeos ni widgets.</li><li>VITACOACH no lo ve ni se manda a ninguna inteligencia artificial.</li><li>Puedes protegerlo con Face ID y borrarlo todo desde Ajustes.</li></ul><IonButton expand="block" className="primary-button" onClick={onStart}>Activar</IonButton></div></SheetFrame>;
