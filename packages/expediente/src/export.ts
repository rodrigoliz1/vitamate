import type { BackupBase, CaseFile, CasePlanFile, CaseRow, DietPlan, ProApi, SealedPart, TrainingPlan } from '../../domain/src/pro/index.js';
import { casePdf } from './document.js';
import { unzip, zip, type ZipFile } from './zip.js';

type Api = Pick<ProApi, 'cases' | 'caseOf' | 'casePlan' | 'shared' | 'backup' | 'file' | 'restore' | 'upload'>;
export type Step = (done: number, total: number, what: string) => void;
export interface Ready { name: string; bytes: Uint8Array; type: string; /** Lo que no se pudo incluir; se enseña, nunca se calla. */ missing: string[] }
export const BACKUP_NAME = 'respaldo.vitamate';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Con muchos expedientes el servidor pide pausas. Se espera y se sigue, en vez de fallar a la mitad. */
async function patient<T>(ask: () => Promise<T>): Promise<T> {
  for (let turn = 0; ; turn += 1) {
    try { return await ask(); }
    catch (reason) { const { code, status } = reason as { code?: string; status?: number }; if (turn >= 15 || !(code === 'RATE_LIMITED' || status === 429 || (turn < 3 && (code === 'OFFLINE' || (status ?? 0) >= 502)))) throw reason; await wait(code === 'RATE_LIMITED' || status === 429 ? 6000 : 1500); }
  }
}
const safe = (text: string) => text.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^\.+/, '').trim().slice(0, 80) || 'Sin nombre';
const slug = (text: string) => safe(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'persona';
const today = () => { const at = new Date(); return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`; };

async function open(api: Api, row: Pick<CaseRow, 'id'>, every: boolean) {
  const { files, ...sealed } = await patient(() => api.caseOf({ id: row.id })), file = JSON.parse(sealed.text) as CaseFile, parts: SealedPart[] = [sealed], plans = new Map<string, DietPlan | TrainingPlan>();
  for (const plan of file.plans) for (const version of [...(every ? plan.versions : plan.versions.slice(0, 1)).map((one) => one.version), ...(every && plan.draft ? [0] : [])]) {
    const part = await patient(() => api.casePlan({ id: row.id, plan: plan.id, version })); parts.push({ text: part.text, seal: part.seal }); plans.set(`${plan.id}:${version}`, (JSON.parse(part.text) as CasePlanFile).value);
  }
  // Lo que la persona comparte hoy sólo existe mientras la relación sigue.
  const shared = files || file.state !== 'active' ? null : await patient(() => api.shared({ id: row.id })).catch(() => null);
  return { file, parts, files, pdf: await casePdf(file, { plans, shared, restored: Boolean(files) }) };
}
/** Un solo expediente, listo para guardar. */
export async function exportCase(api: Api, row: Pick<CaseRow, 'id' | 'name'>): Promise<Ready> { const { pdf, file } = await open(api, row, false); return { name: `expediente-${slug(file.name ?? row.name ?? '')}-${today()}.pdf`, bytes: pdf, type: 'application/pdf', missing: [] }; }

/**
 * Varios expedientes en un ZIP: un PDF por persona y sus documentos. Con `backup`, además el respaldo que
 * VITAMATE sabe restaurar, con todas las versiones de los planes y las plantillas.
 */
export async function exportCases(api: Api, rows: ReadonlyArray<Pick<CaseRow, 'id' | 'name'>>, { backup, step = () => undefined, read = (url) => fetch(url) }: { backup: boolean; step?: Step; read?: (url: string) => Promise<Response> }): Promise<Ready> {
  const files: ZipFile[] = [], missing: string[] = [], parts: SealedPart[] = [], where: Record<string, string> = {}, used = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    step(index, rows.length, row.name ?? 'Sin nombre');
    const { file, parts: own, files: kept, pdf } = await open(api, row, backup), base = safe(file.name ?? row.name ?? 'Sin nombre'), times = (used.get(base.toLowerCase()) ?? 0) + 1, name = times > 1 ? `${base} (${times})` : base;
    used.set(base.toLowerCase(), times); parts.push(...own); files.push({ name: `Expedientes/${name}.pdf`, bytes: pdf });
    for (const one of file.records.filter(({ kind }) => kind === 'document')) {
      const document = (one.value as { file: { path: string; name: string } }).file, path = kept ? kept[document.path] : document.path, extension = document.path.split('.').pop()!;
      try {
        if (!path) throw new Error('sin archivo');
        const { url } = await patient(() => api.file({ path })), answer = await read(url); if (!answer.ok) throw new Error('sin archivo');
        const target = `Documentos/${name}/${one.day} ${safe(document.name.replace(/\.[a-z0-9]{2,5}$/i, ''))} ${one.id.slice(0, 4)}.${extension}`;
        files.push({ name: target, bytes: new Uint8Array(await answer.arrayBuffer()) }); where[document.path] = target;
      } catch { missing.push(`${name}: ${document.name}`); }
    }
  }
  if (backup) {
    step(rows.length, rows.length, 'Plantillas y respaldo');
    const base = await patient(() => api.backup({})); parts.unshift({ text: base.text, seal: base.seal });
    for (const template of (JSON.parse(base.text) as BackupBase).templates) { const part = await patient(() => api.backup({ template })); parts.push({ text: part.text, seal: part.seal }); }
    files.push({ name: BACKUP_NAME, bytes: new TextEncoder().encode(JSON.stringify({ format: 'vitamate-pro', version: 1, createdAt: new Date().toISOString(), files: where, parts })) });
  }
  files.unshift({ name: 'LEEME.txt', bytes: new TextEncoder().encode([
    'VITAMATE PRO', '', `Exportado el ${new Date().toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" })}`, `Expedientes: ${rows.length}.`, '',
    'Expedientes: un PDF por persona.', 'Documentos: los archivos que adjuntaste a cada expediente.', ...(backup ? [`${BACKUP_NAME}: sirve para restaurar todo en VITAMATE PRO. Entra al portal con tu cuenta profesional verificada, abre Configuración y elige «Restaurar un respaldo» con este mismo ZIP.`] : []), '',
    'Aquí hay información de salud de otras personas y no está protegida con contraseña. Guárdala en un lugar seguro: tú respondes por su resguardo.', 'Los mensajes de la conversación no se incluyen.', ...(missing.length ? ['', 'No se pudieron incluir estos archivos:', ...missing] : []), '',
  ].join('\r\n')) });
  return { name: `${backup ? 'respaldo-vitamate-pro' : 'expedientes'}-${today()}.zip`, bytes: zip(files), type: 'application/zip', missing };
}

const BAD = 'Este archivo no es un respaldo de VITAMATE o está dañado.';
export interface Backup { createdAt: string; base: BackupBase | null; cases: number; templates: number; parts: SealedPart[]; files: Map<string, Uint8Array> }
/** Acepta el ZIP completo o sólo `respaldo.vitamate` (sin los documentos adjuntos). */
export async function readBackup(bytes: Uint8Array): Promise<Backup> {
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b, found = zipped ? await unzip(bytes, (name) => name.endsWith(BACKUP_NAME) || name.includes('Documentos/')) : [{ name: BACKUP_NAME, bytes }], main = found.find(({ name }) => name.endsWith(BACKUP_NAME));
  if (!main) throw new Error(BAD);
  let value: { format?: string; version?: number; createdAt: string; files: Record<string, string>; parts: SealedPart[] };
  try { value = JSON.parse(new TextDecoder().decode(main.bytes)); } catch { throw new Error(BAD); }
  if (value.format !== 'vitamate-pro' || !Array.isArray(value.parts)) throw new Error(BAD);
  if (value.version !== 1) throw new Error('Este respaldo es de una versión más nueva. Recarga la página e inténtalo de nuevo.');
  // Si alguien volvió a comprimir la carpeta, las rutas traen otra carpeta delante.
  const files = new Map(Object.entries(value.files ?? {}).flatMap(([path, name]) => { const one = found.find((file) => file.name === name || file.name.normalize('NFC').endsWith(`/${name}`) || file.name.normalize('NFC') === name); return one ? [[path, one.bytes] as const] : []; }));
  const types = value.parts.map((part) => { try { return (JSON.parse(part.text) as { type: string }).type; } catch { throw new Error(BAD); } }), at = types.indexOf('base');
  return { createdAt: value.createdAt, base: at < 0 ? null : JSON.parse(value.parts[at].text) as BackupBase, cases: types.filter((type) => type === 'case').length, templates: types.filter((type) => type === 'template').length, parts: value.parts, files };
}
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
const base64 = (bytes: Uint8Array) => { let text = ''; for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000)); return btoa(text); };
/** Se puede repetir: lo que ya está no se duplica. */
export async function restoreBackup(api: Api, backup: Backup, step: Step = () => undefined): Promise<{ cases: number; templates: number; kept: number; missing: number }> {
  const done = { cases: 0, templates: 0, kept: 0, missing: 0 }, alive = new Set((await api.cases()).cases.filter(({ state }) => state !== 'restored').map(({ id }) => id));
  for (const [index, part] of backup.parts.entries()) {
    const value = JSON.parse(part.text) as CaseFile | CasePlanFile | { type: 'base' | 'template' }, files: Record<string, string> = {};
    step(index, backup.parts.length, value.type === 'case' ? value.name ?? 'Sin nombre' : '');
    if (value.type === 'base') continue;
    if (value.type === 'case') {
      // Ese expediente sigue vivo en la cuenta: no hay nada que restaurar.
      if (alive.has(value.id)) { done.kept += 1; continue; }
      for (const one of value.records.filter(({ kind }) => kind === 'document')) {
        const { path } = (one.value as { file: { path: string } }).file, bytes = backup.files.get(path), type = MIME[path.split('.').pop() ?? ''];
        if (!bytes || !type) { done.missing += 1; continue; }
        files[path] = (await patient(() => api.upload({ folder: 'archive', type, data: base64(bytes) }))).path;
      }
    } else if (value.type === 'plan' && alive.has(value.case)) continue;
    const { skipped } = await patient(() => api.restore({ text: part.text, seal: part.seal, files }));
    if (value.type === 'case') { if (skipped) done.kept += 1; else done.cases += 1; } else if (value.type === 'template' && !skipped) done.templates += 1;
  }
  return done;
}
