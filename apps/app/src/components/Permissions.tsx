import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IonIcon } from '@ionic/react';
import { bluetoothOutline, cameraOutline, checkmarkCircle, footstepsOutline, heartOutline, imagesOutline, locationOutline, micOutline, notificationsOutline, recordingOutline } from 'ionicons/icons';
import { pendingPermissions, PERMISSIONS, PERMISSIONS_VERSION, type PermissionId, type PermissionInfo, type PermissionStates } from '../models/permissions';
import { askPermission, canAskPermissions, keepPermissionsSeen, openPhoneSettings, permissionsSeen, permissionStates } from '../services/permissions';
import './permissions.css';

const ICONS: Record<PermissionId, string> = { notifications: notificationsOutline, health: heartOutline, location: locationOutline, motion: footstepsOutline, camera: cameraOutline, microphone: micOutline, photos: imagesOutline, speech: recordingOutline, bluetooth: bluetoothOutline };

interface Asking { onNotifications(): Promise<unknown>; onHealth(): Promise<unknown> }

/** Pide uno. Que digan que no, o que falle, nunca detiene a los demás. */
async function ask(id: PermissionId, { onNotifications, onHealth }: Asking) {
  try {
    if (id === 'notifications') { await onNotifications(); return; }
    await askPermission(id);
    if (id === 'health') await onHealth();
  } catch { /* La función lo explica cuando se use. */ }
}

/** Falta preguntar algo en este teléfono. Se sabe antes de dibujar nada para que no se encime otra ventana. */
export const permissionsWaiting = () => canAskPermissions() && permissionsSeen() < PERMISSIONS_VERSION;

/** Al terminar el recorrido: dice para qué es cada permiso y el iPhone pregunta uno por uno. */
export function PermissionSetup({ ready, onDone, ...asking }: { ready: boolean; onDone(): void } & Asking) {
  const [list, setList] = useState<PermissionInfo[] | null>(null);
  const [states, setStates] = useState<PermissionStates>({});
  const [now, setNow] = useState<PermissionId | null>(null);
  const busy = useRef(false);
  const finish = useRef(() => undefined as void);
  finish.current = () => { keepPermissionsSeen(); onDone(); };
  useEffect(() => {
    if (!ready || list) return;
    void permissionStates().then((found) => { const pending = pendingPermissions(found, permissionsSeen()); setStates(found); if (pending.length) setList(pending); else finish.current(); }).catch(() => onDone());
  }, [ready, list, onDone]);
  if (!ready || !list) return null;
  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    for (const { id } of list) {
      setNow(id);
      await ask(id, asking);
      setStates(await permissionStates().catch(() => states));
    }
    finish.current();
  };
  return createPortal(<div className="permissions" role="dialog" aria-modal="true" aria-labelledby="permissions-title"><div>
    <h1 id="permissions-title">Para que todo funcione</h1>
    <p>Tu iPhone te va a preguntar por cada uno. Tú decides, y puedes cambiarlo cuando quieras en Ajustes.</p>
    <ul>{list.map(({ id, title, why }) => <li key={id} className={now === id ? 'is-now' : undefined}><IonIcon icon={ICONS[id]} aria-hidden="true" /><span><strong>{title}</strong><small>{why}</small></span>{states[id] === 'granted' && <IonIcon className="is-granted" icon={checkmarkCircle} aria-label="Permitido" />}</li>)}</ul>
    <button type="button" className="pill-button is-primary is-wide" disabled={now !== null} onClick={() => void start()}>Continuar</button>
  </div></div>, document.body);
}

const STATE_TEXT = { ask: 'Sin preguntar', granted: 'Permitido', denied: 'Apagado', none: 'No disponible' } as const;

/** En Ajustes: cómo está cada permiso, y cómo cambiarlo. */
export function PermissionSettings(asking: Asking) {
  const [states, setStates] = useState<PermissionStates | null>(null);
  useEffect(() => {
    if (!canAskPermissions()) return undefined;
    const check = () => void permissionStates().then(setStates).catch(() => undefined);
    check();
    window.addEventListener('vitamate:native-resume', check);
    return () => window.removeEventListener('vitamate:native-resume', check);
  }, []);
  if (!states) return null;
  // Lo ya contestado sólo se cambia en la Configuración del iPhone.
  const press = async (id: PermissionId) => { if (states[id] === 'ask') { await ask(id, asking); setStates(await permissionStates()); } else await openPhoneSettings(); };
  return <section><h2>Permisos</h2><div className="settings-group">
    {PERMISSIONS.filter(({ id }) => states[id] !== 'none').map(({ id, title, why }) => <button type="button" className="settings-row settings-row--action permission-row" key={id} onClick={() => void press(id)}><span className="settings-label">{title}<small>{why}</small></span><span className={`permission-state is-${states[id]}`}>{id === 'health' && states[id] === 'granted' ? 'Ya preguntado' : STATE_TEXT[states[id] ?? 'ask']}</span></button>)}
  </div><p className="settings-note">Toca uno para cambiarlo. Los de Salud se eligen en la app Salud, en tu foto, Apps, VITAMATE.</p></section>;
}
