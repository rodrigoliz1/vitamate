import { errorText } from '../services/errorText';
import { useEffect, useState, type FormEvent } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { chevronForward, copyOutline, keyOutline, lockClosed, lockClosedOutline, shieldCheckmarkOutline, warningOutline } from 'ionicons/icons';
import { t, type Chat, type SocialPerson } from '@vitamate/domain';
import { unlock } from '../services/deviceLock';
import { SheetFrame } from '../social/ui';
import { isCode, safetyCode, showCode } from './crypto';
import { chatKeys, enterCode, markSaved, myIdentity, peerState, readySeal, settlePeer, startOver, useSeal } from './keys';

const problem = (reason: unknown) => errorText(reason, 'No se pudo. Inténtalo de nuevo.');

/** Al principio de cada conversación. */
export function SealNote({ onOpen }: { onOpen(): void }) {
  return <button type="button" className="seal-note" onClick={onOpen}><IonIcon icon={lockClosed} /><span>Mensajes, fotos, videos y notas de voz van cifrados de extremo a extremo. Nadie más puede verlos, ni VITAMATE.</span></button>;
}

/** Falta la llave en este dispositivo. */
export function SealGate() {
  const { status } = useSeal();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (status !== 'locked' && status !== 'failed') return null;
  const failed = status === 'failed';
  return <><button type="button" className="seal-card" disabled={busy} onClick={() => { if (!failed) { setOpen(true); return; } setBusy(true); void readySeal(true).catch(() => undefined).finally(() => setBusy(false)); }}><IonIcon icon={failed ? warningOutline : keyOutline} /><span><strong>{failed ? 'No pudimos preparar tu cifrado' : 'Abre tus chats en este dispositivo'}</strong><small>{failed ? 'Toca para intentarlo de nuevo.' : 'Escribe tu código. Lo ves en tu otro dispositivo, en Social, tu perfil, Ajustes, Código de tus chats.'}</small></span>{busy ? <IonSpinner /> : <IonIcon icon={chevronForward} />}</button>
    <IonModal isOpen={open} onDidDismiss={() => setOpen(false)}>{open && <EnterCode onClose={() => setOpen(false)} />}</IonModal></>;
}

function EnterCode({ onClose }: { onClose(): void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState(false);
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); } catch (reason) { setError(problem(reason)); } finally { setBusy(false); } };
  const send = (event: FormEvent) => { event.preventDefault(); void run(async () => { if (await enterCode(code)) onClose(); else setError('Ese código no abre tus chats. Revisa cada letra.'); }); };
  if (fresh) return <SheetFrame title="Empezar con otra llave" onClose={onClose}><p>Podrás escribir de nuevo, pero en este dispositivo ya no se podrán leer los mensajes anteriores. No hay forma de recuperarlos sin tu código, ni siquiera para VITAMATE.</p><p>Tus amistades verán un aviso de que tu llave cambió.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-danger is-wide" disabled={busy} onClick={() => void run(async () => { await startOver(); onClose(); })}>{busy ? <IonSpinner /> : 'Crear una llave nueva'}</button><button type="button" className="pill-button is-wide" onClick={() => setFresh(false)}>Regresar</button></SheetFrame>;
  return <SheetFrame title="Tu código" onClose={onClose}><form onSubmit={send}><p>Son 28 letras y números. Los espacios no importan.</p>
    <label className="field"><span>Código de tus chats</span><textarea className="seal-field" rows={3} maxLength={60} value={code} autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} onChange={(event) => { setCode(event.target.value.toUpperCase()); setError(''); }} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide" disabled={busy || !isCode(code)}>{busy ? <IonSpinner /> : 'Abrir mis chats'}</button>
    <button type="button" className="text-button" onClick={() => setFresh(true)}>No tengo mi código</button></form></SheetFrame>;
}

/** Una sola vez: sin este código, perder el teléfono es perder los chats. */
export function CodeNudge() {
  const { status, saved } = useSeal();
  const [open, setOpen] = useState(false);
  return <>{status === 'ready' && !saved && <button type="button" className="seal-card" onClick={() => setOpen(true)}><IonIcon icon={shieldCheckmarkOutline} /><span><strong>Guarda el código de tus chats</strong><small>Tus chats ya van cifrados de extremo a extremo. Con este código los recuperas si cambias de teléfono.</small></span><IonIcon icon={chevronForward} /></button>}
    <IonModal isOpen={open} onDidDismiss={() => setOpen(false)}>{open && <MyCode onClose={() => setOpen(false)} />}</IonModal></>;
}

export function MyCode({ onClose }: { onClose(): void }) {
  const { status, saved } = useSeal();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const code = myIdentity()?.code;
  const reveal = async () => { if (await unlock('Ver el código de tus chats')) setShown(true); };
  return <SheetFrame title="Código de tus chats" onClose={onClose}>
    <p>Abre tus chats en otro teléfono o en la web. Guárdalo en tu gestor de contraseñas o en papel, y no se lo des a nadie: quien lo tenga y entre a tu cuenta puede leer tus mensajes.</p>
    {!code ? <p className="social-note">{status === 'loading' ? 'Preparando tu cifrado…' : 'Este dispositivo todavía no tiene tu llave. Entra a Mensajes para abrirla.'}</p> : shown ? <><p className="seal-code" translate="no">{showCode(code)}</p>
      <button type="button" className="pill-button is-wide" onClick={() => void navigator.clipboard.writeText(showCode(code)).then(() => setCopied(true), () => undefined)}><IonIcon icon={copyOutline} />{copied ? 'Copiado' : 'Copiar'}</button>
      {!saved && <button type="button" className="pill-button is-primary is-wide" onClick={() => void markSaved().then(onClose)}>Ya lo guardé</button>}</>
      : <button type="button" className="pill-button is-primary is-wide" onClick={() => void reveal()}>Mostrar mi código</button>}
    <p className="social-note">VITAMATE no conoce este código y no puede recuperarlo por ti.</p></SheetFrame>;
}

export function PeerChanged({ people, onCompare }: { people: SocialPerson[]; onCompare?(): void }) {
  return <div className="seal-changed" role="status"><IonIcon icon={warningOutline} /><span><strong translate="no">{people.length === 1 ? t`Cambió la llave de ${people[0].name}` : t`Cambió la llave de ${people.length} personas`}</strong><small>Casi siempre es un teléfono nuevo. Si vas a mandar algo delicado, confirma con esa persona por otro medio.</small></span>
    <span className="seal-actions">{onCompare && <button type="button" onClick={onCompare}>Comparar</button>}<button type="button" onClick={() => people.forEach(({ id }) => settlePeer(id))}>Entendido</button></span></div>;
}

/** Qué protege el cifrado y cómo comprobarlo con la otra persona. */
export function ChatSeal({ chat, id, onClose }: { chat: Chat; id: string; onClose(): void }) {
  const { user, turn } = useSeal();
  const [state, setState] = useState<{ code: string[]; key: string } | 'none' | string | null>(null);
  const group = Boolean(chat.group);
  useEffect(() => {
    if (group || !user) return undefined;
    let live = true;
    void (async () => {
      try {
        await readySeal();
        const [mine, keys] = [myIdentity(), await chatKeys(id, true)];
        const theirs = keys.find((key) => key.user === id);
        const next = mine && theirs ? { code: await safetyCode({ user, id: mine.id, public: mine.public }, theirs), key: theirs.id } : 'none';
        if (live) setState(next);
      } catch (reason) { if (live) setState(problem(reason)); }
    })();
    return () => { live = false; };
  }, [group, id, user]);
  const checked = typeof state === 'object' && state ? peerState(id).checked === state.key : false;
  const { name } = chat.person;
  return <SheetFrame title="Cifrado del chat" onClose={onClose}><div className="seal-sheet" data-turn={turn}><span className="social-empty-icon"><IonIcon icon={lockClosedOutline} /></span>
    <p>Lo que escribes y mandas aquí se cierra en tu teléfono y sólo se abre en los de quienes están en el chat. VITAMATE guarda archivos que no puede leer, y ningún programa revisa su contenido.</p>
    <p className="social-note">Sí conocemos con quién hablas, cuándo, tus reacciones, y las tarjetas de ejercicio, llamadas y solicitudes privadas. El nombre y la foto de un grupo tampoco van cifrados.</p>
    {group ? <p>Para comprobar el cifrado, abre el chat de cada persona y comparen sus números.</p> : state === null ? <IonSpinner aria-label="Cargando" /> : state === 'none' ? <p translate="no">{t`${name} todavía no abre la versión nueva de VITAMATE. En cuanto la abra podrán escribirse.`}</p> : typeof state === 'string' ? <p className="form-error" role="alert">{state}</p>
      : <><h3>Comparen estos números</h3><p>En persona o por videollamada. Si son iguales en los dos teléfonos, nadie se metió en medio.</p><p className="seal-numbers" translate="no">{state.code.map((part, index) => <span key={index}>{part}</span>)}</p>
        <button type="button" className={`pill-button is-wide${checked ? '' : ' is-primary'}`} onClick={() => settlePeer(id, checked ? null : state.key)}>{checked ? 'Quitar la marca' : 'Son iguales'}</button>{checked && <p className="seal-ok"><IonIcon icon={shieldCheckmarkOutline} />Comprobado por ti</p>}</>}
  </div></SheetFrame>;
}
