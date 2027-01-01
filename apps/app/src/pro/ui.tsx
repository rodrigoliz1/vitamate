import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { checkmarkCircle, documentOutline, schoolOutline, sendOutline, warningOutline } from 'ionicons/icons';
import { dateText, localDateKey, t, translate } from '@vitamate/domain';
import type { ProCard, ProHours, ProMessage, ProScope, ProKind } from '@vitamate/domain/pro';
import { scopesFor } from '@vitamate/domain/pro';
import { newId } from '../care/actions';
import { errorText } from '../services/errorText';
import { openLink } from '../services/openLink';
import { proApi } from './api';
import { KIND_LABEL } from './Managed';
import type { Queued } from './store';
import './pro.css';

/** Carga al entrar y se vuelve a pedir; lo anterior se queda a la vista si algo falla. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState('');
  const latest = useRef(load); latest.current = load;
  const turn = useRef(0);
  const reload = useCallback(async () => { const mine = ++turn.current; try { const next = await latest.current(); if (mine === turn.current) { setData(next); setError(''); } } catch (reason) { if (mine === turn.current) setError(errorText(reason, 'No se pudo cargar. Revisa tu conexión.')); } }, []);
  useEffect(() => { setData(null); void reload(); }, deps);
  return { data, error, reload };
}
export const whenText = (at: string) => dateText(new Date(at), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const Switch = ({ on, label, onChange }: { on: boolean; label: string; onChange(on: boolean): void }) => <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>;

/** Quién es: nombre, especialidad y sólo las credenciales que VITAMATE revisó. */
export function ProIdentity({ pro, kinds, children }: { pro: ProCard; kinds?: readonly ProKind[]; children?: ReactNode }) {
  const areas = kinds ?? pro.kinds, health = areas.includes('nutrition') && pro.licensed;
  return <section className="pro-id"><Photo path={pro.card.photo} name={pro.card.name} /><div><h2 translate="no">{pro.card.name}</h2><p>{areas.map((kind) => translate(KIND_LABEL[kind])).join(' · ')}{pro.card.city ? <span translate="no">{` · ${pro.card.city}`}</span> : null}</p>
    {pro.verified && <p className="pro-verified"><IonIcon icon={checkmarkCircle} /> {health ? 'Cédula profesional verificada' : 'Certificación deportiva verificada'}</p>}</div>
    {pro.credentials.length > 0 && <ul>{pro.credentials.map((one, index) => <li key={index}><IonIcon icon={schoolOutline} /><span><strong translate="no">{one.title}</strong><small translate="no">{[one.institution, one.number, one.year].filter(Boolean).join(' · ')}</small></span></li>)}</ul>}
    {areas.includes('training') && !pro.licensed && pro.verified && <small className="pro-note">Su certificación es deportiva. No sustituye la atención de un profesional de la salud.</small>}{children}</section>;
}
function Photo({ path, name }: { path?: string; name: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => { let here = true; if (path) void proApi.file({ path }).then(({ url: next }) => { if (here) setUrl(next); }, () => undefined); return () => { here = false; }; }, [path]);
  return <span className="pro-photo" aria-hidden="true" translate="no">{url ? <img src={url} alt="" onError={() => setUrl('')} /> : name.slice(0, 1).toUpperCase()}</span>;
}

/** Cada categoría por separado. Nada de esto condiciona el plan ni se usa para otra cosa. */
export function ScopeList({ kinds, value, onChange }: { kinds: readonly ProKind[]; value: readonly ProScope[]; onChange(next: ProScope[]): void }) {
  return <div className="settings-group">{scopesFor(kinds).map((scope) => <div className="settings-row" key={scope.id}><span className="settings-label">{scope.label}<small>{scope.detail}</small></span><Switch on={value.includes(scope.id)} label={scope.label} onChange={(on) => onChange(on ? [...value, scope.id] : value.filter((id) => id !== scope.id))} /></div>)}</div>;
}

const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const hoursText = (hours: ProHours): string => hours.days.length === 0 ? '' : t`${hours.days.map((day) => translate(DAYS[day])).join(', ')}, de ${hours.from} a ${hours.to}`;

/** La misma conversación vista por cualquiera de los dos lados. Lo que no ha salido se muestra como pendiente. */
export function Talk({ id, side = 'patient', queue, onSend, start, plan }: { id: string; side?: 'patient' | 'pro'; queue: readonly Queued[]; onSend(body: { id: string; link: string; kind: ProMessage['kind']; text: string; plan?: string | null }): Promise<void>; start?: string; plan?: string }) {
  const { data, error, reload } = useLoad(() => proApi.messages({ id }), [id]);
  const [older, setOlder] = useState<ProMessage[]>([]), [text, setText] = useState(start ?? ''), [kind, setKind] = useState<'text' | 'request' | 'help'>(start ? 'request' : 'text'), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const end = useRef<HTMLDivElement>(null), picker = useRef<HTMLInputElement>(null);
  const waiting = queue.filter((one) => one.call === 'message' && one.body.link === id);
  useEffect(() => { const timer = window.setInterval(() => { if (!document.hidden) void reload(); }, 15_000); return () => window.clearInterval(timer); }, [reload]);
  const known = new Set(data?.messages.map((one) => one.id)), all = [...older.filter((one) => !known.has(one.id)), ...(data?.messages ?? [])], last = all.at(-1)?.id;
  useEffect(() => { if (!start) end.current?.scrollIntoView({ block: 'nearest' }); }, [last, waiting.length, start]);
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true); setProblem('');
    try { await onSend({ id: newId(), link: id, kind, text: text.trim(), ...(kind === 'request' && plan ? { plan } : {}) }); setText(''); setKind('text'); await reload(); } catch (reason) { setProblem(errorText(reason, 'No se pudo enviar.')); } finally { setBusy(false); }
  };
  const close = async (message: string, accept: boolean) => { setBusy(true); setProblem(''); try { await proApi.closeRequest({ id: message, accept }); await reload(); } catch (reason) { setProblem(errorText(reason, 'No se pudo enviar.')); } finally { setBusy(false); } };
  const attach = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setProblem('');
    try { const { type, data: bytes } = await fileBytes(file), { path } = await proApi.upload({ folder: 'link', link: id, type, data: bytes }); await proApi.message({ id: newId(), link: id, kind: 'file', text: '', file: { path, name: file.name.slice(0, 120), type } }); await reload(); } catch (reason) { setProblem(errorText(reason, 'No se pudo enviar el archivo.')); } finally { setBusy(false); if (picker.current) picker.current.value = ''; }
  };
  return <section className="pro-talk"><p className="pro-note"><IonIcon icon={warningOutline} /> {side === 'pro' ? 'Tu paciente sabe que este chat no es para emergencias.' : 'Este chat no es para emergencias. Si es urgente, llama al 911 o acude a un servicio médico.'}</p>
    {side === 'patient' && data?.hours && <p className="pro-note">{t`Horario de atención: ${hoursText(data.hours)}`}</p>}
    {error && !data && <p className="pro-note">{error}</p>}
    {all.length >= 50 && <button type="button" className="text-button" onClick={() => void proApi.messages({ id, before: all[0].createdAt }).then((past) => setOlder([...past.messages, ...all]), () => undefined)}>Ver anteriores</button>}
    <div className="pro-bubbles">{all.map((one) => <article key={one.id} className={one.mine ? 'is-mine' : ''}>{one.kind !== 'text' && one.kind !== 'file' && <em>{one.kind === 'request' ? 'Solicitud de cambio' : 'Solicitud de ayuda'}{one.state && one.state !== 'open' ? one.state === 'accepted' ? ' · atendida' : ' · no procede' : ''}</em>}{one.text && <p translate="no">{one.text}</p>}{one.file && <button type="button" onClick={() => void proApi.file({ path: one.file!.path }).then(({ url }) => openLink(url), (reason: unknown) => setProblem(errorText(reason, 'No se pudo abrir el archivo.')))}><IonIcon icon={documentOutline} /> <span translate="no">{one.file.name}</span></button>}{side === 'pro' && !one.mine && one.state === 'open' && <div className="pro-chips"><button type="button" disabled={busy} onClick={() => void close(one.id, true)}>{one.kind === 'help' ? 'Atendido' : 'Lo haré'}</button>{one.kind === 'request' && <button type="button" disabled={busy} onClick={() => void close(one.id, false)}>No procede</button>}</div>}<small>{whenText(one.createdAt)}{one.mine && one.read ? ' · leído' : ''}</small></article>)}
      {waiting.map((one) => <article key={one.body.id} className="is-mine is-waiting"><p translate="no">{String(one.body.text)}</p><small>Se envía al volver la conexión</small></article>)}<div ref={end} /></div>
    {data?.ended ? <p className="pro-note">La relación terminó. Ya no se pueden enviar mensajes.</p> : <form onSubmit={(event) => { event.preventDefault(); void send(); }}>
      {side === 'patient' && <div className="pro-chips" role="group" aria-label="Tipo de mensaje">{([['text', 'Mensaje'], ['request', 'Pedir un cambio'], ['help', 'Pedir ayuda']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>)}</div>}
      <div className="pro-write"><button type="button" aria-label="Adjuntar foto o PDF" disabled={busy} onClick={() => picker.current?.click()}><IonIcon icon={documentOutline} /></button><textarea rows={2} maxLength={4000} aria-label="Mensaje" placeholder="Escribe un mensaje" value={text} onChange={({ target }) => setText(target.value)} /><button type="submit" className="is-send" aria-label="Enviar" disabled={busy || !text.trim()}><IonIcon icon={sendOutline} /></button></div>
      <input ref={picker} type="file" hidden accept="image/*,application/pdf" onChange={({ target }) => void attach(target.files?.[0])} />{problem && <p className="form-error" role="alert">{problem}</p>}</form>}</section>;
}
/** Las fotos se reducen y pierden su ubicación antes de salir del teléfono; los PDF van tal cual. */
async function fileBytes(file: File): Promise<{ type: string; data: string }> {
  const encode = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.onerror = () => reject(new Error('No se pudo leer el archivo.')); reader.readAsDataURL(blob); });
  if (file.type === 'application/pdf') { if (file.size > 3_000_000) throw new Error('El PDF debe pesar menos de 3 MB.'); return { type: file.type, data: await encode(file) }; }
  const image = await createImageBitmap(file).catch(() => { throw new Error('Usa una imagen o un PDF.'); }), scale = Math.min(1, 1800 / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale); canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('No se pudo leer el archivo.');
  return { type: 'image/jpeg', data: await encode(blob) };
}
export const dayAfter = (days: number, from = localDateKey()) => new Date(Date.parse(`${from}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
