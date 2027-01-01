import { cycleDisk } from '../cycle/disk';
import { fileRemote, type FileKind, type FileParent } from './remote';

interface Waiting { kind: FileKind; key: string; parent: FileParent }
interface Saved { have: string[]; up: Waiting[]; drop: Array<[FileKind, string]> }
const nameOf = (kind: FileKind, key: string) => `run-${kind}-${key}`;
const code = (reason: unknown) => (reason as { status?: number } | null)?.status ?? 0;

/** Recorridos y fotos: cada uno en su archivo del teléfono, con una fila de lo que falta copiar a la cuenta. */
export class FileBox {
  private saved: Saved | null = null;
  private running: Promise<void> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private readonly list;
  private readonly cloud: boolean;
  constructor(user: string) { this.list = cycleDisk(`run-list-${user}`); this.cloud = user !== 'local'; }

  private async open(): Promise<Saved> {
    if (this.saved) return this.saved;
    const text = await this.list.read();
    this.saved ??= text ? JSON.parse(text) as Saved : { have: [], up: [], drop: [] };
    return this.saved;
  }
  private keep(): Promise<void> { const text = JSON.stringify(this.saved); this.writing = this.writing.catch(() => undefined).then(() => this.list.write(text)); return this.writing; }

  async write(kind: FileKind, key: string, parent: FileParent, value: unknown): Promise<void> {
    await cycleDisk(nameOf(kind, key)).write(JSON.stringify(value));
    const saved = await this.open(), name = nameOf(kind, key);
    saved.have = [...new Set([...saved.have, name])];
    if (this.cloud) saved.up = [...saved.up.filter((item) => item.key !== key), { kind, key, parent }];
    await this.keep();
  }
  /** Lo que no está aquí se trae de la cuenta y se queda. */
  async read(kind: FileKind, key: string): Promise<unknown> {
    const disk = cycleDisk(nameOf(kind, key)), text = await disk.read();
    if (text) return JSON.parse(text) as unknown;
    if (!this.cloud) return null;
    const value = await fileRemote.get(kind, key);
    if (value !== null) { await disk.write(JSON.stringify(value)); const saved = await this.open(); saved.have = [...new Set([...saved.have, nameOf(kind, key)])]; await this.keep(); }
    return value;
  }
  async drop(items: ReadonlyArray<readonly [FileKind, string]>): Promise<void> {
    if (!items.length) return;
    const saved = await this.open(), names = new Set(items.map(([kind, key]) => nameOf(kind, key)));
    saved.have = saved.have.filter((name) => !names.has(name)); saved.up = saved.up.filter(({ kind, key }) => !names.has(nameOf(kind, key)));
    if (this.cloud) saved.drop.push(...items.map(([kind, key]) => [kind, key] as [FileKind, string]));
    await this.keep();
    await Promise.all([...names].map((name) => cycleDisk(name).clear().catch(() => undefined)));
  }
  async idle(): Promise<boolean> { const saved = await this.open().catch(() => null); return Boolean(saved && !saved.up.length && !saved.drop.length); }
  async clear(): Promise<void> {
    const saved = await this.open().catch(() => null);
    await Promise.all((saved?.have ?? []).map((name) => cycleDisk(name).clear().catch(() => undefined)));
    this.saved = { have: [], up: [], drop: [] };
    await this.list.clear().catch(() => undefined);
  }

  /** `alive`: la actividad o el equipo del archivo sigue existiendo. Sin conexión, lo que falte espera. */
  sync(alive: (kind: FileParent['kind'], key: string) => boolean): Promise<void> {
    this.running ??= this.run(alive).catch(() => undefined).finally(() => { this.running = null; });
    return this.running;
  }
  private async run(alive: (kind: FileParent['kind'], key: string) => boolean): Promise<void> {
    const saved = await this.open();
    for (const item of [...saved.up]) {
      const done = () => { saved.up = saved.up.filter((other) => other !== item); return this.keep(); };
      if (!alive(item.parent.kind, item.parent.key)) { await done(); continue; }
      const text = await cycleDisk(nameOf(item.kind, item.key)).read();
      // Un archivo que el servidor rechaza no detiene a los demás ni se intenta para siempre: sigue en el teléfono.
      if (text) try { await fileRemote.put(item.kind, item.key, item.parent, JSON.parse(text)); } catch (reason) { if (code(reason) !== 400 && code(reason) !== 413 && code(reason) !== 409) throw reason; }
      await done();
    }
    for (const item of [...saved.drop]) { await fileRemote.drop(item[0], item[1]); saved.drop = saved.drop.filter((other) => other !== item); await this.keep(); }
  }
}
