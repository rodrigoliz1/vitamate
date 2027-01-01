import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { api, prepareFile } from './api';
import { qrPath } from './qr';

export const newId = () => crypto.randomUUID();
export const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const plusDays = (key: string, days: number) => { const date = new Date(`${key}T12:00:00`); date.setDate(date.getDate() + days); return dayKey(date); };
export const longDay = (key: string) => new Date(key.length === 10 ? `${key}T12:00:00` : key).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
export const when = (iso: string) => new Date(iso).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const KIND = { nutrition: 'Nutrición', training: 'Entrenamiento' } as const;
export const PLAN_STATE = { draft: 'Borrador', offered: 'Por aceptar', active: 'Activo', paused: 'En pausa', ended: 'Terminado' } as const;

const Say = createContext<(text: string) => void>(() => undefined);
export const useSay = () => useContext(Say);
export function Messages({ children }: { children: ReactNode }) {
  const [text, setText] = useState(''), timer = useRef(0);
  const say = useCallback((value: string) => { setText(value); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setText(''), 4500); }, []);
  return <Say.Provider value={say}>{children}<div className="toast" role="status" data-open={Boolean(text)}>{text}</div></Say.Provider>;
}
/** Carga, vuelve a cargar y guarda el error para mostrarlo en su lugar. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string }>({ data: null, error: '' }), turn = useRef(0);
  const reload = useCallback(async () => { const mine = ++turn.current; try { const data = await load(); if (mine === turn.current) setState({ data, error: '' }); } catch (error) { if (mine === turn.current) setState((old) => ({ ...old, error: (error as Error).message })); } }, deps);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload, set: (data: T) => setState({ data, error: '' }) };
}
export function Loading({ error, retry }: { error: string; retry(): void }) { return error ? <div className="empty"><h2>No pudimos cargar esto</h2><p>{error}</p><Button onClick={retry}>Reintentar</Button></div> : <div className="empty" aria-busy="true"><span className="spin" /><p>Cargando…</p></div>; }

export function Button({ tone = 'plain', busy, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'main' | 'plain' | 'quiet' | 'danger'; busy?: boolean }) { return <button type="button" {...rest} className={`btn btn--${tone} ${rest.className ?? ''}`} disabled={rest.disabled || busy} aria-busy={busy}>{children}</button>; }
/** Corre la acción una vez a la vez y enseña el error si falla. */
export function useAction() {
  const say = useSay(), [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, done = '') => { if (busy) return false; setBusy(true); try { await action(); if (done) say(done); return true; } catch (error) { say((error as Error).message); return false; } finally { setBusy(false); } };
  return { busy, run };
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
export function NumberInput({ value, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value: number | null; onValue(value: number | null): void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => { setText((current) => (Number(current.replace(',', '.')) === value && current !== '' ? current : value === null ? '' : String(value))); }, [value]);
  return <input inputMode="decimal" {...rest} value={text} onChange={({ target }) => { const next = target.value.replace(',', '.'); if (!/^\d*\.?\d*$/.test(next)) return; setText(target.value); onValue(next === '' || next === '.' ? null : Number(next)); }} />;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; if (dialog && !dialog.open) dialog.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className={wide ? 'modal modal--wide' : 'modal'} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }} onMouseDown={(event) => { if (event.target === ref.current) onClose(); }}><div><header><h2>{title}</h2><Button tone="quiet" aria-label="Cerrar" onClick={onClose}>✕</Button></header>{children}</div></dialog>;
}
export const Pill = ({ tone = 'plain', children }: { tone?: 'plain' | 'good' | 'warn' | 'bad'; children: ReactNode }) => <span className={`pill pill--${tone}`}>{children}</span>;
export function Tabs<T extends string>({ value, items, onChange }: { value: T; items: ReadonlyArray<readonly [T, string, number?]>; onChange(value: T): void }) { return <div className="tabs" role="tablist">{items.map(([id, label, count]) => <button type="button" role="tab" key={id} aria-selected={id === value} onClick={() => onChange(id)}>{label}{count ? <b>{count}</b> : null}</button>)}</div>; }

/** Una sola serie, con su último valor escrito. El eje no empieza en cero a propósito: interesa el cambio. */
export function Line({ points, unit, label }: { points: Array<{ day: string; value: number }>; unit: string; label: string }) {
  if (points.length < 2) return <p className="muted">Hacen falta al menos dos registros para ver la tendencia.</p>;
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day)), times = sorted.map(({ day }) => Date.parse(day)), values = sorted.map(({ value }) => value), low = Math.min(...values), high = Math.max(...values), pad = (high - low || 1) * 0.15;
  const x = (time: number) => 8 + (time - times[0]) / (times[times.length - 1] - times[0] || 1) * 544, y = (value: number) => 130 - (value - low + pad) / (high - low + pad * 2) * 120, last = sorted[sorted.length - 1];
  return <figure className="line"><svg viewBox="0 0 560 140" role="img" aria-label={`${label}: de ${values[0]} a ${last.value} ${unit}`}><path d={sorted.map(({ value }, index) => `${index ? 'L' : 'M'}${x(times[index]).toFixed(1)} ${y(value).toFixed(1)}`).join('')} />{sorted.map(({ day, value }, index) => <circle key={`${day}${index}`} cx={x(times[index])} cy={y(value)} r="4"><title>{`${longDay(day)}: ${value} ${unit}`}</title></circle>)}</svg><figcaption><span>{longDay(sorted[0].day)} · {values[0]} {unit}</span><strong>{longDay(last.day)} · {last.value} {unit}</strong></figcaption></figure>;
}
export function download(name: string, text: string, type = 'text/csv') { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([type === 'text/csv' ? `\uFEFF${text}` : text], { type: `${type};charset=utf-8` })); link.download = name; link.click(); window.setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
/** Una celda que empieza con =, +, - o @ se abre como fórmula en Excel; se neutraliza, salvo que sea un número. */
export const csv = (rows: Array<Array<string | number | null | undefined>>) => rows.map((row) => row.map((cell) => { const text = String(cell ?? ''); return `"${(/^[=+\-@\t]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text).replace(/"/g, '""')}"`; }).join(',')).join('\r\n');

export function Upload({ folder, link, label, onDone }: { folder: 'credential' | 'photo' | 'link'; link?: string; label: string; onDone(file: { path: string; name: string; type: string }): void }) {
  const { busy, run } = useAction();
  return <label className="btn btn--plain upload" aria-busy={busy}>{busy ? 'Subiendo…' : label}<input type="file" disabled={busy} accept={folder === 'photo' ? 'image/*' : 'image/*,application/pdf'} onChange={({ target }) => { const file = target.files?.[0]; target.value = ''; if (file) void run(async () => { const ready = await prepareFile(file); const { path } = await api.upload({ folder, link, ...ready }); onDone({ path, name: file.name.slice(0, 120), type: ready.type }); }); }} /></label>;
}
export function FileLink({ path, children }: { path: string; children: ReactNode }) {
  const { busy, run } = useAction();
  // La ventana se abre antes de esperar: si no, el navegador la bloquea.
  return <button type="button" className="link" disabled={busy} onClick={() => { const tab = window.open('', '_blank'); void run(async () => { const { url } = await api.file({ path }); if (tab) { tab.opener = null; tab.location.href = url; } }).then((done) => { if (!done) tab?.close(); }); }}>{children}</button>;
}
export function Photo({ path, name }: { path?: string; name: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => { let active = true; setUrl(''); if (path) void api.file({ path }).then((file) => { if (active) setUrl(file.url); }).catch(() => undefined); return () => { active = false; }; }, [path]);
  return <span className="photo" aria-hidden="true">{url ? <img src={url} alt="" /> : name.trim().charAt(0).toUpperCase() || '·'}</span>;
}
export function Qr({ text, label = 'Código QR del enlace' }: { text: string; label?: string }) { const { size, path } = qrPath(text); return <svg className="qr" viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect x="-3" y="-3" width={size + 6} height={size + 6} fill="#fff" /><path d={path} fill="#101214" /></svg>; }
