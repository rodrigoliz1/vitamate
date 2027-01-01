import type { ProMine } from '@vitamate/domain/pro';

export interface ProDisk { read(): Promise<string | null>; write(text: string): Promise<void>; clear(): Promise<void> }
/** Lo que puede esperar sin conexión. Cada envío lleva su propio id: repetirlo no lo duplica. */
export type QueuedCall = 'message' | 'answer' | 'propose' | 'appointment';
export interface Queued { call: QueuedCall; body: Record<string, unknown> & { id: string }; at: string }
export interface ProRemote { mine(): Promise<ProMine>; send(call: QueuedCall, body: Record<string, unknown>): Promise<unknown> }
export interface ProState {
  loaded: boolean; mine: ProMine;
  /** Opción elegida por comida, entre las que autorizó el profesional. Vive sólo en este teléfono. */
  choices: Record<string, string>;
  queue: Queued[]; readAt: string | null; syncing: boolean;
  /** Lo que el servidor rechazó y la persona todavía no ha visto. */
  rejected: string;
}
const NOTHING: ProMine = { links: [], plans: [], forms: [], appointments: [], unseen: [] };
export const EMPTY_PRO: ProState = { loaded: false, mine: NOTHING, choices: {}, queue: [], readAt: null, syncing: false, rejected: '' };

/** Sin respuesta, saturado o caído se intenta otra vez; lo que el servidor rechazó no cambia por repetirlo. */
export const canRetry = (reason: unknown): boolean => { const status = (reason as { status?: number } | null)?.status; return !status || status === 401 || status === 429 || status >= 500; };
/** Las elecciones de hace más de dos semanas ya no sirven: el plan muestra esta semana y la siguiente. */
export function pruneChoices(choices: Record<string, string>, today: string): Record<string, string> {
  const limit = Date.parse(`${today}T12:00:00Z`) - 14 * 86_400_000;
  return Object.fromEntries(Object.entries(choices).filter(([slot]) => { const day = /^pro-[^-]+-(\d{4}-\d{2}-\d{2})-/.exec(slot)?.[1]; return day !== undefined && Date.parse(`${day}T12:00:00Z`) >= limit; }));
}

/** Planes, citas y cuestionarios en un archivo protegido del teléfono: se consultan sin internet y se actualizan al volver. */
export class ProStore {
  private state = EMPTY_PRO;
  private readonly listeners = new Set<() => void>();
  private closed = false;
  private running: Promise<void> | null = null;
  private again = false;
  private saving: Promise<unknown> = Promise.resolve();
  private readonly disk: ProDisk;
  private readonly remote: ProRemote;
  private readonly today: () => string;
  constructor(disk: ProDisk, remote: ProRemote, today: () => string) { this.disk = disk; this.remote = remote; this.today = today; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getState = () => this.state;
  private set(change: Partial<ProState>) { if (this.closed) return; this.state = { ...this.state, ...change }; for (const listener of this.listeners) listener(); }
  private save() {
    const { mine, choices, queue, readAt } = this.state;
    this.saving = this.saving.then(() => this.closed ? undefined : this.disk.write(JSON.stringify({ mine, choices, queue, readAt }))).catch(() => undefined);
    return this.saving;
  }
  async load(): Promise<void> {
    if (this.state.loaded) return;
    try {
      const saved = JSON.parse(await this.disk.read() ?? 'null') as Partial<ProState> | null;
      if (this.state.loaded) return;
      this.set({ loaded: true, mine: saved?.mine ?? NOTHING, choices: pruneChoices(saved?.choices ?? {}, this.today()), queue: [...(saved?.queue ?? []), ...this.state.queue], readAt: saved?.readAt ?? null });
    } catch { this.set({ loaded: true }); }
  }
  choose(slot: string, option: string): void { this.set({ choices: { ...this.state.choices, [slot]: option } }); void this.save(); }
  /** Se guarda antes de enviarse: cerrar la app a medias no pierde el mensaje. */
  async send(call: QueuedCall, body: Queued['body']): Promise<void> {
    this.set({ queue: [...this.state.queue.filter((one) => one.call !== call || one.body.id !== body.id), { call, body, at: new Date().toISOString() }] });
    await this.save();
    await this.sync();
  }
  sync(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = this.pass().finally(() => { this.running = null; if (this.again && !this.closed) { this.again = false; void this.sync(); } });
    return this.running;
  }
  private async pass(): Promise<void> {
    this.set({ syncing: true });
    try {
      for (let next = this.state.queue[0]; next && !this.closed; next = this.state.queue[0]) {
        const sent = next;
        try { await this.remote.send(sent.call, sent.body); }
        catch (reason) { if (canRetry(reason)) throw reason; this.set({ rejected: reason instanceof Error ? reason.message : '' }); }
        this.set({ queue: this.state.queue.filter((one) => one !== sent) });
      }
      const mine = await this.remote.mine();
      this.set({ mine, readAt: new Date().toISOString() });
    } catch { /* Sigue lo último guardado; se intenta al volver la conexión. */ }
    this.set({ syncing: false });
    await this.save();
  }
  dismissRejected(): void { this.set({ rejected: '' }); }
  close(): void { this.closed = true; this.listeners.clear(); }
  /** Al cerrar sesión no queda nada en el teléfono. */
  async forget(): Promise<void> { this.close(); await this.saving; await this.disk.clear().catch(() => undefined); }
}
