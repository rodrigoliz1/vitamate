/** El cuaderno de estudio: lo que se ve al instante, lo guardado en el teléfono y la copia en la cuenta. */
import { lingoApply, lingoCatchUp, lingoCore, lingoFreeze, lingoOrder, lingoThaw, lingoView, LINGO_LEDGER, type LingoCore, type LingoEvent, type LingoPlace, type LingoPoint, type LingoProfile, type LingoProgress } from '@vitamate/domain/lingo';
import { memoryDisk, type LingoDisk } from './disk';

export interface LingoRemote {
  pull(since: number): Promise<{ events: LingoEvent[]; cursor: number; more: boolean; profile: LingoProfile | null }>;
  push(events: LingoEvent[]): Promise<{ accepted: string[]; rejected: string[] }>;
  profile(profile: LingoProfile): Promise<unknown>;
  erase(): Promise<unknown>;
}
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Old { events: LingoEvent[]; pending: string[]; cursor: number; profile: LingoProfile; profilePending: boolean }
/** Lo que se lee al instante al abrir, mientras despierta el historial. */
interface Face { profile: LingoProfile; point: LingoPoint }
export const oldKey = (user: string) => `vitamate.lingo.v1.${user}`;
export const faceKey = (user: string) => `vitamate.lingo.v2.${user}`;
const older = (a: LingoPlace | null, b: LingoPlace): LingoPlace => a && lingoOrder(a, b) <= 0 ? a : { at: b.at, id: b.id };
const compute = (events: Iterable<LingoEvent>): LingoCore => { const core = lingoCore(); for (const event of [...events].sort(lingoOrder)) lingoApply(core, event); return core; };
const print = (core: LingoCore) => JSON.stringify(lingoFreeze(core));

export class LingoBook {
  user = '';
  profile: LingoProfile;
  version = 0;
  private core = lingoCore();
  private points: LingoPoint[] = [];
  private profilePending = false;
  /** Ya se ven en pantalla, pero el teléfono todavía no termina de guardarlos. */
  private queue: LingoEvent[] = [];
  /** El suceso más antiguo que aún no está en el resumen guardado. */
  private dirty: LingoPlace | null = null;
  private turn = 0;
  private chain: Promise<unknown> = Promise.resolve();
  private settling: ReturnType<typeof setTimeout> | null = null;
  private saving: ReturnType<typeof setTimeout> | null = null;
  private running: { turn: number; done: Promise<void> } | null = null;
  private again = false;
  private moved = false;
  private listeners = new Set<() => void>();

  constructor(private disk: LingoDisk, private remote: LingoRemote, private shelf: Shelf, private fresh: () => LingoProfile, private wait = 500) { this.profile = fresh(); }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  view(today: string, now?: number): LingoProgress { return lingoView(this.core, today, now); }
  private emit(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
    this.saving ??= setTimeout(() => this.flush(), this.wait);
  }
  /** Guarda la portada ya: al salir de la app no hay un después. */
  flush(): void {
    if (!this.saving) return;
    clearTimeout(this.saving); this.saving = null;
    const save = () => this.shelf.setItem(faceKey(this.user), JSON.stringify({ profile: this.profile, point: lingoFreeze(this.core) } satisfies Face));
    try { save(); } catch {
      // Sin espacio: la copia anterior ya se trasladó y es lo que más ocupa.
      if (!this.moved) return;
      try { this.shelf.removeItem(oldKey(this.user)); save(); } catch { /* Se abrirá desde el historial. */ }
    }
  }
  private old(user: string): Old | null {
    try { const saved = JSON.parse(this.shelf.getItem(oldKey(user)) ?? 'null') as Partial<Old> | null; return saved ? { events: saved.events ?? [], pending: saved.pending ?? [], cursor: saved.cursor ?? 0, profile: { ...this.fresh(), ...saved.profile }, profilePending: saved.profilePending ?? false } : null; } catch { return null; }
  }
  /** Una tarea a la vez sobre el teléfono, en el orden en que se pidieron. */
  private run<T>(task: () => Promise<T>): Promise<T> { const next = this.chain.then(task, task); this.chain = next.catch(() => undefined); return next; }
  /** Espera a que no quede nada por guardar. */
  async idle(): Promise<void> { if (this.settling) { clearTimeout(this.settling); this.settling = null; void this.run(() => this.settle(this.turn)); } let last; do { last = this.chain; await last.catch(() => undefined); } while (last !== this.chain); }

  open(next: string): void {
    if (next === this.user) return;
    this.flush();
    const mine = this.turn += 1, before = this.queue, owner = this.user;
    if (before.length) void this.run(() => this.disk.add(owner, before, true));
    this.user = next; this.points = []; this.queue = []; this.dirty = null; this.profilePending = false; this.moved = false; this.profile = this.fresh(); this.core = lingoCore();
    try {
      const face = JSON.parse(this.shelf.getItem(faceKey(next)) ?? 'null') as Face | null;
      if (face?.point?.v === LINGO_LEDGER) { this.core = lingoThaw(face.point); this.profile = { ...this.fresh(), ...face.profile }; }
      else { const old = this.old(next); if (old) { this.core = compute(new Map(old.events.map((event) => [event.id, event])).values()); this.profile = old.profile; } if (face) this.profile = { ...this.fresh(), ...face.profile }; }
    } catch { this.core = lingoCore(); }
    void this.run(() => this.load(mine)).catch(() => undefined);
    this.emit();
  }
  private async load(mine: number): Promise<void> {
    if (mine !== this.turn) return;
    const user = this.user;
    let meta;
    try { meta = await this.disk.meta(user); } catch { this.disk = memoryDisk(); meta = await this.disk.meta(user); }
    if (!meta.moved) { await this.move(user); meta = await this.disk.meta(user); }
    if (mine !== this.turn) return;
    this.points = meta.points; this.moved = meta.moved ?? false;
    if (meta.profile && meta.profile.updatedAt > this.profile.updatedAt) this.profile = { ...this.fresh(), ...meta.profile };
    this.profilePending ||= meta.profilePending ?? false;
    await this.settle(mine, true);
  }
  /** Traslado desde localStorage: copiar, comprobar que el avance es idéntico y sólo entonces darlo por hecho. Se puede repetir. */
  private async move(user: string): Promise<void> {
    const old = this.old(user);
    if (!old) { await this.disk.change(user, { moved: true }); return; }
    const events = new Map(old.events.map((event) => [event.id, event])), pending = new Set(old.pending), before = await this.disk.meta(user);
    await this.disk.add(user, [...events.values()].filter(({ id }) => pending.has(id)), true);
    await this.disk.add(user, [...events.values()].filter(({ id }) => !pending.has(id)), false, { cursor: Math.max(before.cursor, old.cursor), ...(before.profile && before.profile.updatedAt > old.profile.updatedAt ? {} : { profile: old.profile, profilePending: old.profilePending || before.profilePending }) });
    const source = { read: (after: LingoPlace | null, limit: number) => this.disk.read(user, after, limit), total: () => this.disk.total(user) };
    const { core, points } = await lingoCatchUp([], null, source);
    for (let after: LingoPlace | null = null; ;) { const page = await source.read(after, 1_000); for (const event of page) if (!events.has(event.id)) events.set(event.id, event); if (page.length < 1_000) break; after = page[page.length - 1]!; }
    if (print(core) !== print(compute(events.values()))) throw new Error('El traslado no coincide; se repite la próxima vez.');
    // La copia anterior se queda una versión más, por si hay que volver atrás.
    await this.disk.change(user, { moved: true, points });
  }
  /** Pone al día el resumen con lo que hay guardado y lo enseña si cambió. */
  private async settle(mine: number, always = false): Promise<void> {
    if (mine !== this.turn || (!this.dirty && !always)) return;
    const user = this.user, oldest = this.dirty;
    this.dirty = null;
    try {
      const { core, points } = await lingoCatchUp(this.points, oldest, { read: (after, limit) => this.disk.read(user, after, limit), total: () => this.disk.total(user) });
      if (mine !== this.turn) return;
      this.points = points;
      await this.disk.change(user, { points });
      if (mine !== this.turn) return;
      for (const event of [...this.queue].sort(lingoOrder)) lingoApply(core, event);
      const changed = print(core) !== print(this.core);
      this.core = core;
      if (changed || always) this.emit();
    } catch (error) { if (oldest && mine === this.turn) this.dirty = older(this.dirty, oldest); throw error; }
  }
  private async keep(mine: number): Promise<void> {
    if (mine !== this.turn || !this.queue.length) return;
    const batch = [...this.queue];
    await this.disk.add(this.user, batch, true);
    if (mine !== this.turn) return;
    this.queue = this.queue.filter((event) => !batch.includes(event));
    for (const event of batch) this.dirty = older(this.dirty, event);
    this.settling ??= setTimeout(() => { this.settling = null; void this.run(() => this.settle(this.turn)).catch(() => undefined); }, this.wait);
  }

  record(event: LingoEvent): void {
    lingoApply(this.core, event); this.queue.push(event);
    const mine = this.turn;
    void this.run(() => this.keep(mine)).catch(() => undefined);
    this.emit(); void this.sync();
  }
  change(changes: Partial<LingoProfile>, now = new Date().toISOString()): void {
    this.profile = { ...this.profile, ...changes, updatedAt: now }; this.profilePending = true;
    const { user, profile } = this;
    void this.run(() => this.disk.change(user, { profile, profilePending: true })).catch(() => undefined);
    this.emit(); void this.sync();
  }
  sync(): Promise<void> {
    if (!this.user || this.user === 'local') return Promise.resolve();
    const { turn } = this;
    if (this.running?.turn === turn) { this.again = true; return this.running.done; }
    const mine = { turn, done: Promise.resolve() };
    this.running = mine;
    mine.done = (async () => {
      // Lo que se registró mientras se mandaba lo anterior sale en otra vuelta.
      try { do { this.again = false; await this.exchange(turn); } while (this.again && turn === this.turn); } catch { /* Sin conexión: se reintenta al volver. */ }
      if (this.running === mine) this.running = null;
    })();
    return mine.done;
  }
  private async exchange(mine: number): Promise<void> {
    const user = this.user, gone = () => mine !== this.turn;
    await this.run(() => this.keep(mine)).catch(() => undefined);
    for (;;) {
      const waiting = await this.run(() => this.disk.waiting(user, 50));
      // Lo que el teléfono no pudo guardar se manda igual: la cuenta lo conserva.
      const batch = waiting.length ? waiting : this.queue.slice(0, 50);
      if (gone() || !batch.length) break;
      const { accepted, rejected } = await this.remote.push(batch);
      if (gone()) return;
      const done = [...accepted, ...rejected];
      if (!done.length || !waiting.length) break;
      await this.run(() => this.disk.sent(user, done));
    }
    if (this.profilePending && !gone()) {
      const { profile } = this;
      await this.remote.profile(profile);
      if (gone()) return;
      if (profile === this.profile) { this.profilePending = false; await this.run(() => this.disk.change(user, { profilePending: false })); }
    }
    let cursor = (await this.run(() => this.disk.meta(user))).cursor;
    for (let more = true; more;) {
      const page = await this.remote.pull(cursor);
      if (gone()) return;
      const newer = page.profile && page.profile.updatedAt > this.profile.updatedAt ? { ...this.fresh(), ...page.profile } : null;
      ({ cursor, more } = page);
      await this.run(async () => {
        if (gone()) return;
        const before = await this.disk.total(user);
        await this.disk.add(user, page.events, false, { cursor, ...(newer ? { profile: newer } : {}) });
        if (!gone() && await this.disk.total(user) !== before) for (const event of page.events) this.dirty = older(this.dirty, event);
      });
      if (gone()) return;
      if (newer) { this.profile = newer; this.emit(); }
    }
    await this.run(() => this.settle(mine));
  }
  async erase(): Promise<void> {
    const { user } = this;
    if (user !== 'local') await this.remote.erase();
    if (user !== this.user) return;
    this.turn += 1; this.points = []; this.queue = []; this.dirty = null; this.core = lingoCore(); this.profile = this.fresh(); this.profilePending = false;
    await this.run(async () => { await this.disk.clear(user); this.shelf.removeItem(oldKey(user)); this.shelf.removeItem(faceKey(user)); await this.disk.change(user, { moved: true }); });
    this.emit();
  }
}
