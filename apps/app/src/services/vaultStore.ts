/** Dónde se guarda en este dispositivo. `read` lanza un error si no se pudo leer: no es lo mismo que «no hay nada». */
export interface VaultDisk { read(): Promise<string | null>; write(text: string): Promise<void>; clear(): Promise<void> }
export interface VaultRow { kind: string; key: string; at: string; value: unknown }
export interface VaultRemote<R> {
  pull(since: number): Promise<{ epoch: string | null; revision: number; more: boolean; records: R[] }>;
  push(epoch: string | null, records: R[]): Promise<{ epoch: string; revision: number; kept: number }>;
  erase(): Promise<{ epoch: string }>;
  consent?(scope: string, granted: boolean): Promise<unknown>;
}
/** `local`: el servidor no ofrece copia. `offline`: se intentará otra vez. */
export type SyncState = 'idle' | 'syncing' | 'saved' | 'offline' | 'local';
interface Saved<R> { v: 1; epoch: string | null; revision: number; records: R[]; dirty: string[]; erase: boolean; consents: Array<[string, boolean]> }
export interface VaultState<C> { loaded: boolean; unreadable: boolean; records: C; sync: SyncState; pending: number }
/** Lo que distingue a cada módulo: cómo se valida, cómo se acomoda y qué responde su servidor. */
export interface VaultSpec<C> { clean(kind: string, key: string, value: unknown): unknown; collect(records: Iterable<VaultRow>): C; erased: string; unavailable: string }

const idOf = (kind: string, key: string) => `${kind}:${key}`;
const BATCH = 100;
const code = (reason: unknown) => (reason as { code?: string } | null)?.code;

/**
 * Registros privados. Todo se guarda primero en el dispositivo y después se copia a la cuenta;
 * sin conexión funciona igual. Entre dispositivos gana lo más reciente de cada registro.
 */
export class VaultStore<R extends VaultRow, C, S extends string = string> {
  private items = new Map<string, R>();
  private dirty = new Set<string>();
  private epoch: string | null = null;
  private revision = 0;
  private erasing = false;
  private consents: Array<[string, boolean]> = [];
  private listeners = new Set<() => void>();
  private state: VaultState<C>;
  private writing: Promise<void> = Promise.resolve();
  private running: Promise<void> | null = null;
  private closed = false;

  private readonly spec: VaultSpec<C>;
  private readonly disk: VaultDisk;
  private readonly remote: VaultRemote<R>;
  private readonly now: () => number;
  constructor(spec: VaultSpec<C>, disk: VaultDisk, remote: VaultRemote<R>, now: () => number = Date.now) {
    this.spec = spec; this.disk = disk; this.remote = remote; this.now = now;
    this.state = { loaded: false, unreadable: false, records: spec.collect([]), sync: 'idle', pending: 0 };
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getState = () => this.state;
  private publish(change: Partial<VaultState<C>> = {}, records = false) {
    this.state = { ...this.state, ...change, pending: this.dirty.size, ...(records ? { records: this.spec.collect(this.items.values()) } : {}) };
    this.listeners.forEach((listener) => listener());
  }

  async load(): Promise<void> {
    if (this.state.loaded) return;
    let text: string | null;
    // Con el iPhone bloqueado el archivo no se puede leer: se espera, sin tocarlo.
    try { text = await this.disk.read(); } catch { this.publish({ unreadable: true }); return; }
    if (this.state.loaded || this.closed) return;
    if (text) {
      try {
        const saved = JSON.parse(text) as Saved<R>;
        this.epoch = saved.epoch; this.revision = saved.revision; this.erasing = saved.erase; this.consents = saved.consents ?? [];
        for (const record of saved.records) this.items.set(idOf(record.kind, record.key), record);
        this.dirty = new Set(saved.dirty);
      } catch { /* Archivo dañado: se recupera de la cuenta. */ this.items.clear(); this.epoch = null; this.revision = 0; }
    }
    this.publish({ loaded: true, unreadable: false }, true);
  }

  private persist(): Promise<void> {
    const saved: Saved<R> = { v: 1, epoch: this.epoch, revision: this.revision, records: [...this.items.values()], dirty: [...this.dirty], erase: this.erasing, consents: this.consents };
    const text = JSON.stringify(saved);
    this.writing = this.writing.then(() => this.disk.write(text)).catch(() => undefined);
    return this.writing;
  }

  /** `value` nulo borra. Lo que no pasa la validación se ignora. */
  put(changes: Array<{ kind: R['kind']; key: string; value: unknown }>): Promise<void> {
    if (!this.state.loaded) return Promise.resolve();
    for (const { kind, key, value } of changes) {
      const clean = value === null ? null : this.spec.clean(kind, key, value);
      if (value !== null && clean === null) continue;
      const id = idOf(kind, key);
      const before = this.items.get(id);
      if (!before && clean === null) continue;
      // Aunque el reloj retroceda, un cambio posterior siempre es más nuevo que el anterior.
      const at = new Date(Math.max(this.now(), before ? Date.parse(before.at) + 1 : 0)).toISOString();
      this.items.set(id, { kind, key, at, value: clean } as R);
      this.dirty.add(id);
    }
    this.publish({}, true);
    return this.persist();
  }
  consent(scope: S, granted: boolean): void { this.consents.push([scope, granted]); void this.persist(); }

  /** Borra todo aquí de inmediato; en la cuenta, en cuanto haya conexión. */
  async erase(): Promise<void> {
    this.items.clear(); this.dirty.clear(); this.consents = []; this.revision = 0;
    this.erasing = true;
    this.publish({}, true);
    await this.persist();
    await this.sync();
    // Si ya había una sincronización en marcha, ésa no lo borró de la cuenta: falta hacerlo.
    if (this.erasing) await this.sync();
  }
  get erasePending(): boolean { return this.erasing; }

  sync(): Promise<void> {
    if (!this.state.loaded || this.closed) return Promise.resolve();
    this.running ??= this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private async run(): Promise<void> {
    if (this.dirty.size || this.erasing) this.publish({ sync: 'syncing' });
    try {
      if (this.erasing) {
        const { epoch } = await this.remote.erase();
        this.erasing = false; this.epoch = epoch; this.revision = 0;
        await this.persist();
      }
      for (let turn = 0; turn < 30 && !this.closed; turn += 1) {
        await this.pull();
        if (!this.dirty.size) break;
        if (!await this.push()) continue;
      }
      while (this.consents.length && !this.closed) { const [scope, granted] = this.consents[0]; await this.remote.consent?.(scope, granted); this.consents.shift(); await this.persist(); }
      this.publish({ sync: this.dirty.size || this.erasing ? 'offline' : 'saved' });
    } catch (reason) {
      this.publish({ sync: code(reason) === this.spec.unavailable ? 'local' : 'offline' });
    }
  }

  private async pull(): Promise<void> {
    for (let page = 0; page < 60; page += 1) {
      const { epoch, revision, more, records } = await this.remote.pull(this.revision);
      if (this.closed || this.erasing) return;
      if (epoch !== this.epoch) {
        // Se borró desde otro dispositivo: esta copia también se va.
        if (this.epoch !== null) { this.items.clear(); this.dirty.clear(); this.consents = []; }
        const restart = this.revision > 0;
        this.epoch = epoch; this.revision = 0;
        if (restart) { this.publish({}, true); await this.persist(); continue; }
      }
      let changed = false;
      for (const record of records) {
        const id = idOf(record.kind, record.key);
        const mine = this.items.get(id);
        if (mine && this.dirty.has(id) && mine.at >= record.at) continue;
        this.dirty.delete(id);
        if (mine?.at === record.at) continue;
        this.items.set(id, record); changed = true;
      }
      const moved = revision !== this.revision;
      this.revision = revision;
      if (changed) this.publish({}, true);
      if (changed || moved) await this.persist();
      if (!more) return;
    }
  }

  /** Falso si hay que volver a leer antes de seguir. */
  private async push(): Promise<boolean> {
    const batch = [...this.dirty].slice(0, BATCH).map((id) => this.items.get(id)).filter((record): record is R => Boolean(record));
    try {
      const result = await this.remote.push(this.epoch, batch);
      if (this.closed || this.erasing) return false;
      if (this.epoch === null) this.epoch = result.epoch;
      // Si nadie más escribió, ya se conoce hasta aquí; si no, el siguiente pull trae lo que falta.
      if (!result.kept && result.revision === this.revision + batch.length) this.revision = result.revision;
      for (const record of batch) { const id = idOf(record.kind, record.key); if (this.items.get(id)?.at === record.at) this.dirty.delete(id); }
      this.publish(); await this.persist();
      return true;
    } catch (reason) {
      if (code(reason) === this.spec.erased) return false;
      throw reason;
    }
  }

  close(): void { this.closed = true; }
  /** Al cerrar sesión se quita la copia local, siempre que ya esté completa en la cuenta. */
  async forget(): Promise<void> {
    this.close();
    await this.writing;
    if (this.state.loaded && this.state.sync === 'saved' && !this.dirty.size && !this.erasing && !this.consents.length) await this.disk.clear().catch(() => undefined);
  }
}
