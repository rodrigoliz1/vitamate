import { useRef, useState } from 'react';
import { exportCase, exportCases, readBackup, restoreBackup, type Backup, type Ready, type Step } from '@vitamate/expediente';
import type { CaseRow, PatientRow } from '@vitamate/domain/pro';
import { api, auth, deleteAccount } from './api';
import { Button, Field, KIND, Loading, Modal, Pill, longDay, useAction, useLoad, useSay } from './ui';

function save({ name, bytes, type }: Ready) { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type })); link.download = name; link.click(); window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000); }
type Target = Pick<CaseRow, 'id' | 'name'>;
interface Going { done: number; total: number; what: string }
/** Arma los PDF aquí mismo, en el navegador: ningún expediente pasa por otro servicio. */
export function useExport() {
  const say = useSay(), [going, setGoing] = useState<Going | null>(null), stop = useRef(false);
  const step: Step = (done, total, what) => { if (stop.current) throw new Error('Exportación cancelada.'); setGoing({ done, total, what }); };
  const run = async (work: () => Promise<Ready>): Promise<boolean> => {
    if (going) return false; stop.current = false; setGoing({ done: 0, total: 1, what: '' });
    try { const ready = await work(); if (stop.current) return false; save(ready); say(ready.missing.length ? `Descargado. No se pudieron incluir ${ready.missing.length} archivos: están anotados en LEEME.txt.` : 'Descargado. Guárdalo en un lugar seguro.'); return true; }
    catch (reason) { say((reason as Error).message); return false; } finally { setGoing(null); }
  };
  return {
    busy: Boolean(going), one: (row: Target) => run(() => exportCase(api, row)), many: (rows: readonly Target[], backup = false) => run(() => exportCases(api, rows, { backup, step })),
    progress: going && <Modal title="Preparando la descarga" onClose={() => { stop.current = true; }}><progress max={going.total || 1} value={going.done} aria-label="Avance" /><p aria-live="polite">{going.total > 1 ? `${Math.min(going.done + 1, going.total)} de ${going.total}. ` : ''}{going.what}</p><p className="muted">No cierres esta ventana. Con muchos expedientes puede tardar unos minutos.</p><footer><Button onClick={() => { stop.current = true; }}>Cancelar</Button></footer></Modal>,
  };
}

/** Borrar pide dos confirmaciones: entender qué se pierde y escribir la palabra. */
export function Borrar({ rows, onClose, onDone }: { rows: readonly CaseRow[]; onClose(): void; onDone(): Promise<void> | void }) {
  const [step, setStep] = useState(1), [word, setWord] = useState(''), [saved, setSaved] = useState(false), { busy, run } = useAction(), out = useExport(), many = rows.length > 1, name = many ? `${rows.length} expedientes` : `el expediente de ${rows[0].name ?? 'esta persona'}`, active = rows.filter(({ state }) => state === 'active').length;
  if (step === 1) return <><Modal title={`¿Borrar ${name}?`} onClose={onClose}><p>Se borran para siempre el historial, las mediciones, las notas, los documentos, los planes y los cuestionarios con sus respuestas. Nadie podrá recuperarlos, tampoco VITAMATE.</p>{active > 0 && <p className="alert">{many ? `${active} siguen en tu lista: su relación contigo termina ahora y sus planes dejan de aplicarse.` : 'La relación termina ahora y sus planes dejan de aplicarse. Le avisaremos.'}</p>}<p>Cuánto tiempo conservarlos lo decides tú, según las reglas de tu profesión. Si no tienes copia, expórtala antes.</p><footer><Button tone={saved ? 'plain' : 'main'} busy={out.busy} onClick={() => void (many ? out.many(rows) : out.one(rows[0])).then(setSaved)}>{saved ? 'Exportar otra vez' : 'Exportar primero'}</Button><Button tone="danger" onClick={() => setStep(2)}>{saved ? 'Continuar' : 'Borrar sin exportar'}</Button></footer></Modal>{out.progress}</>;
  return <Modal title="Confirma por segunda vez" onClose={onClose}><p>Vas a borrar {name}. No se puede deshacer.</p><Field label="Escribe BORRAR"><input autoFocus autoComplete="off" value={word} onChange={({ target }) => setWord(target.value.toUpperCase())} /></Field><footer><Button onClick={onClose}>Conservar</Button><Button tone="danger" busy={busy} disabled={word.trim() !== 'BORRAR'} onClick={() => void run(async () => { for (let at = 0; at < rows.length; at += 200) await api.eraseCases({ ids: rows.slice(at, at + 200).map(({ id }) => id), word: 'BORRAR' }); await onDone(); onClose(); }, many ? 'Expedientes borrados.' : 'Expediente borrado.')}>Borrar para siempre</Button></footer></Modal>;
}

/** Relaciones terminadas y lo restaurado de un respaldo. */
export function Anteriores({ people }: { people: readonly PatientRow[] }) {
  const { data, error, reload } = useLoad(() => api.cases(), []), [chosen, setChosen] = useState<Set<string>>(new Set()), [erasing, setErasing] = useState<CaseRow[] | null>(null), [moving, setMoving] = useState<CaseRow | null>(null), out = useExport();
  if (!data) return <Loading error={error} retry={reload} />;
  const rows = data.cases.filter(({ state }) => state !== 'active'), picked = rows.filter(({ id }) => chosen.has(id)), toggle = (id: string) => setChosen((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  if (!rows.length) return <div className="empty"><h2>Nada por aquí todavía</h2><p>Cuando termina una relación, el expediente que hiciste se queda aquí hasta que decidas borrarlo. También llega aquí lo que restaures de un respaldo.</p></div>;
  return <><p className="muted">Ya no ves los datos que la persona compartía, sólo lo que tú escribiste y lo que te contestó. Tú decides cuánto tiempo conservarlo.</p>
    {picked.length > 0 && <div className="tools"><Button busy={out.busy} onClick={() => void out.many(picked)}>Exportar {picked.length} en PDF</Button><Button tone="danger" onClick={() => setErasing(picked)}>Borrar {picked.length}</Button></div>}
    <ul className="rows">{rows.map((one) => <li key={one.id} className="row-actions"><input type="checkbox" aria-label={`Elegir a ${one.name ?? 'sin nombre'}`} checked={chosen.has(one.id)} onChange={() => toggle(one.id)} /><div><strong>{one.name ?? 'Sin nombre'} {one.state === 'restored' && <Pill>Restaurado</Pill>}</strong><span>{[one.kinds.map((kind) => KIND[kind]).join(' y '), one.since && `desde el ${longDay(one.since)}`, one.endedAt && `hasta el ${longDay(one.endedAt)}`, `${one.records} ${one.records === 1 ? 'registro' : 'registros'}`].filter(Boolean).join(' · ')}</span></div><Button busy={out.busy} onClick={() => void out.one(one)}>PDF</Button>{one.state === 'restored' && <Button onClick={() => setMoving(one)}>Pasar a…</Button>}<Button tone="danger" onClick={() => setErasing([one])}>Borrar</Button></li>)}</ul>
    {erasing && <Borrar rows={erasing} onClose={() => setErasing(null)} onDone={async () => { setChosen(new Set()); await reload(); }} />}{moving && <Pasar from={moving} people={people.filter(({ state }) => state === 'active')} onClose={() => setMoving(null)} />}{out.progress}</>;
}
function Pasar({ from, people, onClose }: { from: CaseRow; people: readonly PatientRow[]; onClose(): void }) {
  const same = people.find(({ name }) => name && name === from.name), [to, setTo] = useState(same?.id ?? ''), { busy, run } = useAction(), say = useSay(), chosen = people.find(({ id }) => id === to);
  const go = () => run(async () => {
    const { added, left } = await api.adopt({ id: from.id, link: to }); let plans = 0;
    const file = JSON.parse((await api.caseOf({ id: from.id })).text) as { plans: Array<{ id: string; version: number }> };
    for (const plan of file.plans) if (plan.version) plans += (await api.adopt({ id: from.id, link: to, plan: plan.id, version: plan.version })).added;
    say(added + plans ? `Listo: ${added} registros y ${plans} planes en borrador.${left ? ` ${left} no se pasaron: su área no está autorizada o falta su archivo.` : ''}` : left ? 'No se pudo pasar nada: revisa que esa relación incluya la misma área.' : 'Ya estaba todo ahí.'); onClose();
  });
  return <Modal title={`Pasar lo de ${from.name ?? 'sin nombre'}`} onClose={onClose}>{people.length ? <><p>Copia los registros a la relación que hoy tienes con la misma persona. Los planes llegan como borrador y la copia restaurada se queda aquí.</p><Field label="A quién"><select value={to} onChange={({ target }) => setTo(target.value)}><option value="">Elige</option>{people.map((one) => <option key={one.id} value={one.id}>{one.name ?? 'Sin nombre'}</option>)}</select></Field>{chosen && chosen.name !== from.name && <p className="alert">El nombre no es el mismo. Confirma que se trata de la misma persona: mezclar expedientes no se puede deshacer.</p>}<footer><Button tone="main" busy={busy} disabled={!to} onClick={() => void go()}>Pasar registros</Button></footer></> : <p>Primero invita a la persona y espera a que acepte. Después podrás pasar aquí su expediente.</p>}</Modal>;
}

/** En Configuración: la copia de seguridad, su regreso y la salida. */
export function Respaldo() {
  const { data } = useLoad(() => api.cases(), []), out = useExport(), [restoring, setRestoring] = useState(false), total = data?.cases.length ?? 0;
  return <section><h2>Expedientes y respaldo</h2><p>Descarga un ZIP con un PDF por persona, sus documentos y un respaldo que puedes restaurar en VITAMATE, incluso en una cuenta nueva.</p><p className="muted">Haz copias seguido. Si una persona borra su cuenta de VITAMATE, su expediente también se borra de aquí. Conservarlo, cuidarlo o borrarlo es responsabilidad tuya como profesional.</p><div className="tools"><Button tone="main" busy={out.busy} disabled={!data} onClick={() => void out.many(data!.cases, true)}>{total ? `Respaldar todo (${total})` : 'Respaldar todo'}</Button><Button onClick={() => setRestoring(true)}>Restaurar un respaldo</Button></div>{restoring && <Restaurar onClose={() => setRestoring(false)} />}{out.progress}</section>;
}
const pick = async (file: File): Promise<Backup> => readBackup(new Uint8Array(await file.arrayBuffer()));
export function PickBackup({ label, onRead }: { label: string; onRead(backup: Backup): void }) {
  const { busy, run } = useAction();
  return <label className="btn btn--plain upload" aria-busy={busy}>{busy ? 'Leyendo…' : label}<input type="file" disabled={busy} accept=".zip,.vitamate,application/zip" onChange={({ target }) => { const file = target.files?.[0]; target.value = ''; if (file) void run(async () => onRead(await pick(file))); }} /></label>;
}
function Restaurar({ onClose }: { onClose(): void }) {
  const [backup, setBackup] = useState<Backup | null>(null), [going, setGoing] = useState<Going | null>(null), [done, setDone] = useState(''), { busy, run } = useAction();
  const go = () => run(async () => { try { const result = await restoreBackup(api, backup!, (at, total, what) => setGoing({ done: at, total, what })); setDone([`${result.cases} ${result.cases === 1 ? 'expediente restaurado' : 'expedientes restaurados'} y ${result.templates} ${result.templates === 1 ? 'plantilla' : 'plantillas'}.`, result.kept ? `${result.kept} ya estaban en tu cuenta y no se tocaron.` : '', result.missing ? `${result.missing} documentos no venían en el archivo. Si tienes el ZIP completo, restáuralo para agregarlos.` : ''].filter(Boolean).join(' ')); } finally { setGoing(null); } });
  return <Modal title="Restaurar un respaldo" onClose={() => { if (!busy) onClose(); }}>{done ? <><p>{done}</p><p className="muted">Lo restaurado está en la lista de pacientes, en «Anteriores». Para seguir atendiendo a alguien, invítale de nuevo y usa «Pasar a…».</p><footer><Button tone="main" onClick={onClose}>Listo</Button></footer></>
    : going ? <><progress max={going.total || 1} value={going.done} aria-label="Avance" /><p aria-live="polite">{going.what || 'Restaurando…'}</p><p className="muted">No cierres esta ventana. Si se interrumpe, puedes repetirlo: nada se duplica.</p></>
      : backup ? <><dl className="facts"><div><dt>Creado</dt><dd>{longDay(backup.createdAt)}</dd></div><div><dt>Profesional</dt><dd>{backup.base?.card.name ?? 'Sin nombre'}</dd></div><div><dt>Expedientes</dt><dd>{backup.cases}</dd></div><div><dt>Plantillas</dt><dd>{backup.templates}</dd></div><div><dt>Documentos</dt><dd>{backup.files.size}</dd></div></dl><p className="muted">Las relaciones no se reactivan: cada persona tiene que volver a aceptar tu invitación. Lo que ya está en tu cuenta no se duplica.</p><footer><PickBackup label="Elegir otro" onRead={setBackup} /><Button tone="main" busy={busy} onClick={() => void go()}>Restaurar</Button></footer></>
        : <><p>Elige el ZIP que descargaste de VITAMATE PRO. También sirve sólo el archivo respaldo.vitamate, pero sin los documentos adjuntos.</p><footer><PickBackup label="Elegir archivo" onRead={setBackup} /></footer></>}</Modal>;
}

export function BorrarCuenta({ professional }: { professional: boolean }) {
  const [open, setOpen] = useState(false);
  return <section><h2>Borrar mi cuenta</h2><p>Borra tu cuenta de VITAMATE completa: la parte profesional y también tus datos en la app.</p><div><Button tone="danger" onClick={() => setOpen(true)}>Borrar mi cuenta</Button></div>{open && <Salida professional={professional} onClose={() => setOpen(false)} />}</section>;
}
function Salida({ professional, onClose }: { professional: boolean; onClose(): void }) {
  const { data, error, reload } = useLoad(async () => professional ? api.cases() : { cases: [] }, []), [step, setStep] = useState(1), [saved, setSaved] = useState(false), [word, setWord] = useState(''), { busy, run } = useAction(), out = useExport(), total = data?.cases.length ?? 0;
  if (!data) return <Modal title="Borrar mi cuenta" onClose={onClose}><Loading error={error} retry={reload} /></Modal>;
  if (step === 1 && total) return <><Modal title="¿Quieres llevarte tus expedientes?" onClose={onClose}><p>Llevas {total} {total === 1 ? 'expediente' : 'expedientes'}. Al borrar tu cuenta se borran todos.</p><p>Te damos un ZIP con un PDF por persona, sus documentos y un respaldo de VITAMATE. Con él puedes restaurarlos después en una cuenta nueva.</p>{saved && <p className="alert">Descarga lista. Ábrela y comprueba que está completa antes de seguir.</p>}<footer><Button tone={saved ? 'plain' : 'main'} busy={out.busy} onClick={() => void out.many(data.cases, true).then((ok) => { if (ok) setSaved(true); })}>{saved ? 'Descargar otra vez' : 'Exportar todo'}</Button><Button tone="danger" onClick={() => setStep(2)}>{saved ? 'Continuar' : 'Continuar sin exportar'}</Button></footer></Modal>{out.progress}</>;
  return <Modal title="Borrar todo para siempre" onClose={onClose}><p>Se borran tu cuenta de VITAMATE, tus comidas, entrenamientos, mensajes y fotos{total ? `, y ${total === 1 ? 'el expediente que llevas' : `los ${total} expedientes que llevas`}` : ''}. {total > 0 && !saved && <strong>No los has exportado. </strong>}No se puede deshacer.</p><p className="muted">Si pagas Premium por App Store, cancélalo antes en tu iPhone: Apple lo cobra por separado.</p><Field label="Escribe ELIMINAR"><input autoFocus autoComplete="off" value={word} onChange={({ target }) => setWord(target.value.toUpperCase())} /></Field><footer><Button onClick={onClose}>Conservar mi cuenta</Button><Button tone="danger" busy={busy} disabled={word.trim() !== 'ELIMINAR'} onClick={() => void run(async () => { await deleteAccount(); await auth.signOut({ scope: 'local' }); }, 'Tu cuenta se borró.')}>Borrar todo</Button></footer></Modal>;
}
