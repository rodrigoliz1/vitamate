/**
 * La actividad en curso. En el iPhone la lleva RunRecorder.swift, que sigue con la pantalla bloqueada; en la web, esta página,
 * mientras esté abierta. Las dos usan el mismo motor (`LiveRun`) y guardan cada lectura: cerrar la app no la pierde.
 */
import { useSyncExternalStore } from 'react';
import { LiveRun, packLine, packTrack, replay, RUN_SPORTS, unpackTrack, type LiveConfig, type LiveInput, type LiveView, type PackedTrack, type RunSample, type RunTrack } from '@vitamate/domain/run';
import { t, uiLanguage } from '@vitamate/domain';
import { cycleDisk } from '../cycle/disk';
import { keepLocal } from '../services/keep';
import { onPhone, VitaRun, type Fix, type Permission } from './native';

export interface RunConfig extends LiveConfig { outdoor: boolean; foot: boolean; byPace: boolean; name: string; lockScreen: boolean }
/** Lo que se decidió antes de salir y hace falta al guardar. */
export interface RunMeta { title?: string; gear?: string; route?: string; workout?: string; plan?: string; session?: string; event?: string; /** VITA LIVE: su identificador y la llave para mandar la posición. */ live?: { id: string; key: string } }
export interface Running { id: string; at: number; config: RunConfig; meta: RunMeta; view: LiveView; /** Se cerró a la mitad y falta decidir si sigue. */ interrupted: boolean; voice: boolean }
export interface LiveState { ready: boolean; run: Running | null; gps: Fix | null; permission: Permission | null; cue: string }
export type StartProblem = 'location' | 'watch' | 'busy' | 'disk' | 'engine';

let state: LiveState = { ready: false, run: null, gps: null, permission: null, cue: '' };
const listeners = new Set<() => void>();
const emit = (change: Partial<LiveState>) => { state = { ...state, ...change }; listeners.forEach((listener) => listener()); };
const patch = (change: Partial<Running>) => { if (state.run) emit({ run: { ...state.run, ...change } }); };
/** Para saber al abrir la app que hay algo en curso. */
const MARK = 'vitamate.run.live';
const mark = (on: boolean) => { if (on) keepLocal(MARK, '1'); else try { window.localStorage.removeItem(MARK); } catch { /* sin almacenamiento */ } };
let owner = '', hooked = false, clearCue = 0;
const say = (cues: string[]) => { const cue = cues.at(-1); if (!cue) return; emit({ cue }); window.clearTimeout(clearCue); clearCue = window.setTimeout(() => emit({ cue: '' }), 6_000); };

// ---------- iPhone ----------

async function refresh(): Promise<void> {
  const held = await VitaRun.state({ owner });
  if (!held.id) { mark(false); emit({ run: null }); return; }
  mark(true);
  emit({ run: { id: held.id, at: held.at, config: JSON.parse(held.config) as RunConfig, meta: JSON.parse(held.meta) as RunMeta, view: JSON.parse(held.view) as LiveView, interrupted: held.interrupted, voice: held.voice } });
}
async function hook(): Promise<void> {
  if (hooked) return;
  hooked = true;
  await Promise.all([
    VitaRun.addListener('run', ({ view, cues }) => { patch({ view: JSON.parse(view) as LiveView }); say(cues); }),
    VitaRun.addListener('gps', (gps) => emit({ gps })),
    VitaRun.addListener('permission', (permission) => emit({ permission })),
    VitaRun.addListener('ended', () => void refresh()),
    VitaRun.addListener('back', () => void refresh().then(() => window.dispatchEvent(new Event('vitamate:run-back')))),
  ]);
}

// ---------- Web ----------

let engine: LiveRun | null = null, inputs: LiveInput[] = [], head: Omit<Running, 'view' | 'interrupted' | 'voice'> | null = null, voice = true;
let watcher = 0, beat = 0, saving = 0, lock: { release(): Promise<void> } | null = null;
const webDisk = () => cycleDisk(`run-live-${owner}`);
const now = () => Math.max(inputs.at(-1)?.t ?? 0, Math.round((Date.now() - head!.at) / 10) / 100);
const store = () => { window.clearTimeout(saving); saving = 0; void webDisk().write(JSON.stringify({ head, inputs })).catch(() => undefined); };
const speak = (text: string) => { if (!voice || !('speechSynthesis' in window)) return; const line = new SpeechSynthesisUtterance(text); line.lang = uiLanguage() === 'en' ? 'en-US' : 'es-MX'; window.speechSynthesis.speak(line); };
function feed(input: LiveInput): void {
  if (!engine || engine.phase === 'done') return;
  const cues = engine.input(input);
  if (input.k !== 'tick') { inputs.push(input); if (!saving) saving = window.setTimeout(store, input.k === 's' ? 8_000 : 0); }
  for (const { text } of cues) if (text) speak(text);
  patch({ view: engine.view() });
  say(cues.map(({ text }) => text).filter(Boolean));
}
function onFix({ coords, timestamp }: GeolocationPosition): void {
  emit({ gps: { acc: coords.accuracy, lat: coords.latitude, lon: coords.longitude, age: 0 }, permission: { location: 'granted', precise: true, services: true, motion: 'none' } });
  if (!engine || !head || !head.config.outdoor || state.run?.interrupted) return;
  const at = (timestamp - head.at) / 1_000;
  if (at < 0) return;
  const sample: RunSample = { t: Math.round(at * 100) / 100, lat: coords.latitude, lon: coords.longitude, acc: Math.round(coords.accuracy), ...(coords.altitude === null || (coords.altitudeAccuracy ?? 99) > 30 ? {} : { alt: coords.altitude }), ...(coords.speed === null || coords.speed < 0 ? {} : { spd: coords.speed }), ...(coords.heading === null || Number.isNaN(coords.heading) ? {} : { dir: coords.heading }) };
  feed({ k: 's', ...sample });
}
const webWatch = (on: boolean) => {
  if (on && !watcher && 'geolocation' in navigator) watcher = navigator.geolocation.watchPosition(onFix, (error) => { if (error.code === error.PERMISSION_DENIED) emit({ permission: { location: 'denied', precise: true, services: true, motion: 'none' } }); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 });
  if (!on && watcher) { navigator.geolocation.clearWatch(watcher); watcher = 0; }
};
const awake = async () => { if (!document.hidden && beat && !lock) lock = await (navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => null) ?? null; else if (document.hidden) { lock = null; if (head) store(); } };
function webRun(on: boolean): void {
  window.clearInterval(beat); beat = 0;
  document.removeEventListener('visibilitychange', awake);
  if (on) { beat = window.setInterval(() => feed({ k: 'tick', t: now() }), 1_000); document.addEventListener('visibilitychange', awake); void awake(); webWatch(head!.config.outdoor); } else { webWatch(false); void lock?.release().catch(() => undefined); lock = null; }
}

// ---------- Lo que usan las pantallas ----------

/** Recupera lo que esté en curso o haya quedado a medias en esta cuenta. */
export async function openLive(userId: string | null): Promise<void> {
  const next = userId ?? 'local';
  if (next === owner && state.ready) return;
  if (!onPhone && owner && owner !== next && head) { store(); webRun(false); engine = null; head = null; inputs = []; }
  owner = next; emit({ ready: false, run: null });
  if (onPhone) { await hook(); const { busy: _busy, ...permission } = await VitaRun.status(); emit({ permission }); await refresh(); } else {
    const text = await webDisk().read().catch(() => null);
    if (text) try {
      const saved = JSON.parse(text) as { head: typeof head; inputs: LiveInput[] };
      head = saved.head; inputs = saved.inputs; engine = replay(head!.config, inputs); voice = head!.config.voice;
      emit({ run: { ...head!, view: engine.view(), interrupted: engine.phase !== 'done', voice } });
      mark(true);
    } catch { await webDisk().clear().catch(() => undefined); mark(false); } else mark(false);
  }
  emit({ ready: true });
}
export const liveMarked = (): boolean => { try { return window.localStorage.getItem(MARK) === '1'; } catch { return false; } };
/** Busca señal; sólo se llama desde la pantalla de preparación. */
export async function prepare(): Promise<void> { if (onPhone) { const { busy: _busy, ...permission } = await VitaRun.status(); emit({ permission }); await VitaRun.prepare(); } else if (state.permission?.location !== 'denied') webWatch(true); }
export async function cool(): Promise<void> { emit({ gps: null }); if (onPhone) await VitaRun.cool(); else if (!beat) webWatch(false); }
export async function askPermission(what: 'location' | 'motion'): Promise<void> { if (onPhone) { const permission = await VitaRun.ask({ what }); emit({ permission }); } else webWatch(true); }

export async function startRun(config: RunConfig, meta: RunMeta): Promise<StartProblem | null> {
  if (state.run) return 'busy';
  const id = crypto.randomUUID(), at = Date.now();
  if (onPhone) {
    const answer = await VitaRun.start({ id, at, owner, config: JSON.stringify(config), meta: JSON.stringify(meta) });
    if (answer.problem) return answer.problem as StartProblem;
    await refresh();
  } else {
    if (config.outdoor && (!('geolocation' in navigator) || state.permission?.location === 'denied')) return 'location';
    head = { id, at, config, meta }; inputs = []; engine = new LiveRun(config); voice = config.voice;
    emit({ run: { ...head, view: engine.view(), interrupted: false, voice } });
    store(); webRun(true);
  }
  mark(true);
  return null;
}
export async function press(action: 'pause' | 'resume' | 'lap' | 'end'): Promise<void> {
  if (!state.run) return;
  if (onPhone) { const { view } = await VitaRun.press({ action }); patch({ view: JSON.parse(view) as LiveView, ...(action === 'resume' || action === 'end' ? { interrupted: false } : {}) }); return; }
  if (state.run.interrupted) {
    // El tiempo que la página estuvo cerrada cuenta como pausa.
    if (action !== 'resume' && action !== 'end') return;
    const last = inputs.at(-1)?.t ?? 0;
    feed({ k: 'pause', t: last }); patch({ interrupted: false });
    if (action === 'end') { feed({ k: 'end', t: last }); store(); return; }
    webRun(true);
  }
  feed({ k: action, t: now() });
  if (action === 'end') { webRun(false); store(); window.speechSynthesis?.cancel(); }
}
export async function setVoice(on: boolean): Promise<void> { patch({ voice: on }); if (onPhone) await VitaRun.voice({ on }); else { voice = on; if (!on) window.speechSynthesis?.cancel(); } }
/** Lo recorrido hasta ahora, para dibujarlo al abrir el mapa. */
export async function liveTrace(): Promise<string[]> { return onPhone ? JSON.parse((await VitaRun.trace()).lines) as string[] : engine?.trace ?? []; }
export const spotLine = (spots: Array<{ lat: number; lon: number }>): string => packLine(spots);
/** El recorrido completo de una actividad terminada. */
export async function finished(): Promise<{ track: RunTrack; packed: PackedTrack; simulated: boolean }> {
  if (onPhone) { const answer = await VitaRun.track(), packed = JSON.parse(answer.track) as PackedTrack; return { track: unpackTrack(packed), packed, simulated: answer.simulated }; }
  if (!engine) throw new Error(t`No hay actividad por guardar.`);
  const packed = packTrack(engine.track); return { track: unpackTrack(packed), packed, simulated: false };
}
/** Ya quedó guardada, o la persona la descartó. */
export async function clearLive(): Promise<void> {
  const id = state.run?.id;
  if (onPhone) { if (id) await VitaRun.clear({ id }); } else { webRun(false); window.clearTimeout(saving); saving = 0; engine = null; head = null; inputs = []; await webDisk().clear().catch(() => undefined); }
  mark(false); emit({ run: null, cue: '' });
}
export const useLive = (): LiveState => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state);
export const liveState = (): LiveState => state;
export const onLive = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const makeConfig = (config: Omit<RunConfig, 'outdoor' | 'foot' | 'byPace' | 'lang'>): RunConfig => { const sport = RUN_SPORTS[config.sport]; return { ...config, outdoor: sport.gps, foot: sport.foot, byPace: sport.pace, lang: uiLanguage() === 'en' ? 'en' : 'es' }; };
