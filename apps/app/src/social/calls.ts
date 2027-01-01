import { errorText } from '../services/errorText';
import { useSyncExternalStore } from 'react';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { callerName, uiLocale, type CallState, type SocialCall, type SocialPerson } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { isNativeIos } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { ring } from './ring';
import { quickVoice } from '../learn/narrator';

/** Llamadas y videollamadas entre dos personas. La voz y el video van directo de un teléfono al otro,
 * cifrados; el servidor sólo ayuda a que se encuentren. */
export type Phase = 'incoming' | 'outgoing' | 'connecting' | 'live' | 'weak' | 'over';
export interface CallView { call: SocialCall; phase: Phase; note: string; local: MediaStream | null; remote: MediaStream | null; mic: boolean; camera: boolean; front: boolean; peer: { camera: boolean; mic: boolean }; since: number | null; small: boolean; busy: boolean; /** La pantalla del iPhone es la que suena: la app no dibuja otra. */ system: boolean }

interface SystemState { token?: string; ringing?: string; answered?: string; declined: string[] }
const Aid = registerPlugin<{
  awake(options: { on: boolean }): Promise<void>;
  ring(options: { id: string; name: string }): Promise<{ shown: boolean }>;
  over(options: { id: string }): Promise<void>;
  hold(options: { on: boolean }): Promise<void>;
  state(): Promise<SystemState>;
  addListener(event: 'change', listener: () => void): Promise<PluginListenerHandle>;
}>('CallAid');
let view: CallView | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const set = (next: CallView | null) => {
  const before = inCall();
  view = next;
  if (inCall() !== before) quickVoice.lend(!before);
  listeners.forEach((listener) => listener()); };
const patch = (changes: Partial<CallView>) => { if (view) set({ ...view, ...changes }); };
/** Mientras se está al aire no entran llamadas: el micrófono ya está ocupado. */
let held = false;
export const holdCalls = (on: boolean): void => { held = on; if (isNativeIos) void Aid.hold({ on }).catch(() => undefined); };
export const inCall = (): boolean => Boolean(view && view.phase !== 'over');
export const keepAwake = (on: boolean): void => { if (isNativeIos) void Aid.awake({ on }).catch(() => undefined); };
export const useCall = (): CallView | null => useSyncExternalStore(subscribe, () => view);

let peer: RTCPeerConnection | null = null;
let channel: RTCDataChannel | null = null;
let after = 0;
let timer = 0;
let checking = false;
let again = false;
let waiting: RTCIceCandidateInit[] = [];
let outbox: unknown[] = [];
let flushing = 0;
let lost = 0;
/** Cada llamada tiene su número: lo que responde tarde de una anterior se ignora. */
let turn = 0;

const OVER_MS = 1_900;
const SOUND = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const look = (front: boolean) => ({ facingMode: front ? 'user' : 'environment', width: { ideal: 1_280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } });
const supported = () => window.isSecureContext && 'mediaDevices' in navigator && 'RTCPeerConnection' in window;
const deniedText = (video: boolean) => isNativeIos ? video ? 'Permite el micrófono y la cámara para VITAMATE en Ajustes.' : 'Permite el micrófono para VITAMATE en Ajustes.' : video ? 'Permite el micrófono y la cámara en tu navegador para llamar.' : 'Permite el micrófono en tu navegador para llamar.';
const ENDINGS: Partial<Record<CallState, string>> = { missed: 'No contestó', declined: 'Rechazó la llamada', cancelled: 'Llamada cancelada', ended: 'Llamada terminada' };

function open(call: SocialCall, phase: Phase): number {
  turn += 1;
  after = 0; waiting = []; outbox = []; lost = 0;
  set({ call, phase, note: '', local: null, remote: null, mic: true, camera: call.video, front: true, peer: { camera: call.video, mic: true }, since: null, small: false, busy: false, system: false });
  return turn;
}
function release(): void {
  window.clearInterval(timer);
  window.clearTimeout(flushing);
  flushing = 0;
  ring.stop();
  channel?.close();
  if (peer) { peer.onicecandidate = null; peer.ontrack = null; peer.onconnectionstatechange = null; peer.close(); }
  peer = null;
  channel = null;
  view?.local?.getTracks().forEach((track) => track.stop());
  if (isNativeIos) { void Aid.awake({ on: false }).catch(() => undefined); if (view) void Aid.over({ id: view.call.id }).catch(() => undefined); }
}
/** Suelta cámara y micrófono de inmediato; el motivo se queda un momento en pantalla. */
function over(note: string): void {
  if (!view || view.phase === 'over') return;
  const mine = turn;
  release();
  patch({ phase: 'over', note, local: null, remote: null, small: false });
  window.setTimeout(() => { if (mine === turn) set(null); }, OVER_MS);
}

async function capture(video: boolean): Promise<MediaStream> {
  try { return await navigator.mediaDevices.getUserMedia({ audio: SOUND, video: video ? look(true) : false }); } catch { throw new Error(deniedText(video)); }
}

// ---------- Recados ----------

function flush(): void {
  flushing = 0;
  const id = view?.call.id;
  const signals = outbox.splice(0, 40);
  if (!id || !signals.length) return;
  const mine = turn;
  networkApi.callSignals(id, signals).catch((reason: { status?: number }) => {
    // Sin red se vuelve a intentar; si la llamada ya no existe, no.
    if (mine !== turn || view?.phase === 'over' || (reason.status && reason.status < 500 && reason.status !== 429)) return;
    outbox = [...signals, ...outbox];
    flushing ||= window.setTimeout(flush, 1_000);
  });
  if (outbox.length) flushing ||= window.setTimeout(flush, 120);
}
function tell(signal: unknown, now = false): void { outbox.push(signal); if (now) { window.clearTimeout(flushing); flush(); } else flushing ||= window.setTimeout(flush, 160); }

async function offer(restart = false): Promise<void> {
  if (!peer) return;
  await peer.setLocalDescription(await peer.createOffer({ iceRestart: restart }));
  if (peer.localDescription) tell({ sdp: { type: 'offer', sdp: peer.localDescription.sdp } }, true);
}
function attach(connection: RTCPeerConnection): void {
  const local = view?.local;
  for (const line of connection.getTransceivers()) {
    const { kind } = line.receiver.track;
    line.direction = 'sendrecv';
    void line.sender.replaceTrack(local?.getTracks().find((track) => track.kind === kind) ?? null).catch(() => undefined);
  }
}
async function hear(data: unknown): Promise<void> {
  const connection = peer;
  if (!connection) return;
  const { sdp, ice } = data as { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit };
  if (sdp) {
    if (sdp.type === 'answer' && connection.signalingState !== 'have-local-offer') return;
    await connection.setRemoteDescription(sdp);
    for (const candidate of waiting.splice(0)) await connection.addIceCandidate(candidate).catch(() => undefined);
    if (sdp.type === 'offer') {
      attach(connection);
      await connection.setLocalDescription(await connection.createAnswer());
      if (connection.localDescription) tell({ sdp: { type: 'answer', sdp: connection.localDescription.sdp } }, true);
    }
  } else if (ice) { if (connection.remoteDescription) await connection.addIceCandidate(ice).catch(() => undefined); else waiting.push(ice); }
}

function listen(next: RTCDataChannel): void {
  channel = next;
  const share = () => { if (view && next.readyState === 'open') next.send(JSON.stringify({ camera: view.camera, mic: view.mic })); };
  next.onopen = share;
  next.onmessage = ({ data }) => { try { const { camera, mic } = JSON.parse(String(data)) as { camera: boolean; mic: boolean }; patch({ peer: { camera: Boolean(camera), mic: Boolean(mic) } }); } catch { /* recado que no entendemos */ } };
}
const share = () => { if (view && channel?.readyState === 'open') channel.send(JSON.stringify({ camera: view.camera, mic: view.mic })); };

async function connect(caller: boolean, mine: number): Promise<void> {
  const iceServers = await networkApi.callServers().catch(() => [{ urls: 'stun:stun.cloudflare.com:3478' }]);
  if (mine !== turn || !view) return;
  const connection = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
  peer = connection;
  const heard: MediaStreamTrack[] = [];
  connection.onicecandidate = ({ candidate }) => { if (candidate?.candidate) { const { candidate: line, sdpMid, sdpMLineIndex, usernameFragment } = candidate.toJSON(); tell({ ice: { candidate: line, sdpMid, sdpMLineIndex, usernameFragment } }); } };
  connection.ontrack = ({ track }) => { heard.push(track); patch({ remote: new MediaStream(heard) }); };
  connection.ondatachannel = ({ channel: next }) => listen(next);
  connection.onconnectionstatechange = () => {
    if (connection !== peer || !view || view.phase === 'over') return;
    const state = connection.connectionState;
    if (state === 'connected') { window.clearTimeout(lost); lost = 0; ring.stop(); if (view.phase !== 'live') { if (!view.since) workoutHaptics.done(); patch({ phase: 'live', since: view.since ?? Date.now() }); } }
    if (state === 'disconnected' || state === 'failed') {
      patch({ phase: view.since ? 'weak' : 'connecting' });
      if (caller && state === 'failed') void offer(true).catch(() => undefined);
      // Se intenta recuperar un rato; después ya no tiene caso seguir esperando.
      lost ||= window.setTimeout(() => { if (connection === peer) void hangUp(view?.since ? 'Se perdió la conexión' : 'No pudimos conectar la llamada'); }, 25_000);
    }
  };
  if (caller) {
    // Las dos líneas existen desde el inicio: prender la cámara a media llamada no vuelve a negociar.
    connection.addTransceiver('audio', { direction: 'sendrecv' });
    connection.addTransceiver('video', { direction: 'sendrecv' });
    attach(connection);
    listen(connection.createDataChannel('estado'));
    await offer();
  }
}

/** Pregunta cómo va la llamada y recoge los recados, uno a la vez y en orden. */
async function check(): Promise<void> {
  const current = view;
  if (!current || current.phase === 'over' || current.phase === 'incoming') return;
  if (checking) { again = true; return; }
  checking = true;
  const mine = turn;
  try {
    const next = await networkApi.checkCall(current.call.id, after);
    if (mine !== turn || !view) return;
    if (next.state === 'active' && view.phase === 'outgoing') { ring.stop(); patch({ phase: 'connecting' }); }
    if (next.state !== 'ringing' && next.state !== 'active') { over(next.mine || next.state === 'ended' ? ENDINGS[next.state] ?? 'Llamada terminada' : 'Llamada terminada'); return; }
    // Sin conexión preparada todavía, los recados se quedan para la siguiente vuelta.
    if (peer) for (const { n, data } of next.signals) { after = Math.max(after, n); await hear(data).catch((reason) => console.warn('call signal', (reason as Error).name)); }
  } catch (reason) {
    if (mine === turn && (reason as { status?: number }).status === 410) over('Llamada terminada');
  } finally { checking = false; if (again) { again = false; void check(); } }
}
function watch(): void {
  window.clearInterval(timer);
  let beat = 0;
  // Mientras se conectan se pregunta seguido; ya en la llamada basta con avisar que sigue abierta.
  timer = window.setInterval(() => { beat += 1; if (view?.phase !== 'live' || beat % 6 === 0) void check(); }, 1_000);
  if (isNativeIos) void Aid.awake({ on: true }).catch(() => undefined);
}

// ---------- Lo que hace la persona ----------

export async function placeCall(person: SocialPerson, video: boolean, say: (text: string) => void): Promise<void> {
  if (view && view.phase !== 'over') { if (view.small) patch({ small: false }); else say('Ya estás en una llamada.'); return; }
  if (held) { say('Estás en vivo. Termina la transmisión para llamar.'); return; }
  if (!supported()) { say('Este navegador no permite llamadas. Usa la app o un navegador actualizado.'); return; }
  const id = crypto.randomUUID();
  workoutHaptics.tap();
  const mine = open({ id, mine: true, video, state: 'ringing', createdAt: new Date().toISOString(), answeredAt: null, person }, 'outgoing');
  try {
    const local = await capture(video);
    if (mine !== turn || view?.phase === 'over') { local.getTracks().forEach((track) => track.stop()); return; }
    patch({ local });
    const call = await networkApi.startCall(person.id, id, video);
    if (mine !== turn || !view || (view as CallView).phase === 'over') { void networkApi.endCall(call.id).catch(() => undefined); return; }
    patch({ call });
    if (call.busy) { over('Está en otra llamada'); return; }
    if (!call.mine) { patch({ phase: 'connecting' }); await networkApi.answerCall(call.id, true); await connect(false, mine); watch(); void check(); return; }
    ring.start('out');
    watch();
    await connect(true, mine);
  } catch (reason) {
    if (mine !== turn) return;
    release();
    set(null);
    void networkApi.endCall(id).catch(() => undefined);
    say(errorText(reason, 'No pudimos llamar. Inténtalo de nuevo.'));
  }
}

/** Revisa si alguien está llamando. Se pregunta al recibir la señal, al abrir la app y al volver a ella. */
export async function lookForCall(): Promise<void> {
  if (view && view.phase !== 'over') {
    if (view.phase !== 'incoming') { void check(); return; }
    const mine = turn;
    const still = await networkApi.ringingCall().catch(() => undefined);
    // Se contestó en otro teléfono o quien llamaba colgó.
    if (still === null && mine === turn && view?.phase === 'incoming') { release(); turn += 1; set(null); }
    return;
  }
  if (held) return;
  const call = await networkApi.ringingCall().catch(() => null);
  if (!call || (view && (view as CallView).phase !== 'over')) return;
  arrive(call);
}
function arrive(call: SocialCall): void {
  const mine = open(call, 'incoming');
  const here = () => { if (mine === turn && view?.phase === 'incoming' && !view.busy) { patch({ system: false }); ring.start('in'); } };
  if (isNativeIos) {
    patch({ system: true });
    // Si iOS no deja mostrarla (por ejemplo, en No Molestar), suena dentro de la app.
    void Aid.ring({ id: call.id, name: callerName(call.person.name, call.video, uiLocale() === 'en-US') }).catch(here);
  } else ring.start('in');
  window.clearInterval(timer);
  timer = window.setInterval(() => void lookForCall(), 3_000);
}

/** Lo que se contestó o rechazó en la pantalla del iPhone. Si la llamada abrió la app, aquí se retoma. */
async function fromSystem(say: (text: string) => void, onToken: (token: string) => void): Promise<void> {
  const { token, answered, declined } = await Aid.state();
  if (token) onToken(token);
  for (const id of declined) {
    if (view?.call.id === id && view.phase === 'incoming') { release(); turn += 1; set(null); }
    void networkApi.answerCall(id, false).catch(() => undefined);
  }
  if (!answered) return;
  if (!(view?.call.id === answered && view.phase === 'incoming')) {
    if (inCall()) return;
    let call: SocialCall | null | undefined;
    // Recién abierta, la red puede tardar un momento.
    for (const wait of [0, 800, 2_000]) { if (wait) await new Promise((resolve) => { window.setTimeout(resolve, wait); }); call = await networkApi.ringingCall().catch(() => undefined); if (call !== undefined) break; }
    if (view?.call.id !== answered || view.phase !== 'incoming') {
      if (inCall()) return;
      if (call?.id !== answered) { say(call === undefined ? 'No tienes conexión para contestar.' : 'La llamada ya terminó.'); return; }
      open(call, 'incoming');
      patch({ system: true });
    }
  }
  await answer((view as CallView).call.video);
}
/** Conecta la app con la pantalla de llamadas del iPhone. Devuelve cómo desconectarla. */
export function listenSystem(say: (text: string) => void, onToken: (token: string) => void): () => void {
  if (!isNativeIos) return () => undefined;
  const look = () => void fromSystem(say, onToken).catch(() => undefined);
  const handle = Aid.addListener('change', look);
  void handle.then(look, () => undefined);
  window.addEventListener('vitamate:native-resume', look);
  return () => { window.removeEventListener('vitamate:native-resume', look); void handle.then((listener) => listener.remove(), () => undefined); };
}

export async function answer(video: boolean): Promise<void> {
  if (!view || view.phase !== 'incoming' || view.busy) return;
  const mine = turn;
  ring.stop();
  window.clearInterval(timer);
  patch({ busy: true, camera: video });
  try {
    if (!supported()) throw new Error('Este navegador no permite llamadas. Usa la app o un navegador actualizado.');
    const local = await capture(video);
    if (mine !== turn) { local.getTracks().forEach((track) => track.stop()); return; }
    patch({ local, phase: 'connecting', busy: false });
    await networkApi.answerCall(view.call.id, true);
    if (mine !== turn) return;
    await connect(false, mine);
    watch();
    void check();
  } catch (reason) {
    if (mine !== turn || !view) return;
    if ((reason as { status?: number }).status !== 410) void networkApi.answerCall(view.call.id, false).catch(() => undefined);
    over(errorText(reason, 'No pudimos contestar.'));
  }
}
export function decline(): void {
  if (!view) return;
  const { id } = view.call;
  release();
  turn += 1;
  set(null);
  void networkApi.answerCall(id, false).catch(() => undefined);
}
export async function hangUp(note = 'Llamada terminada'): Promise<void> {
  if (!view || view.phase === 'over') return;
  const { id } = view.call;
  over(note);
  // Colgar tiene que llegar aunque la red falle un momento.
  for (const wait of [0, 1_200, 3_000]) { await new Promise((resolve) => { window.setTimeout(resolve, wait); }); try { await networkApi.endCall(id); return; } catch { /* otro intento */ } }
}
export function forgetCall(): void { if (view) { const { id } = view.call; release(); turn += 1; set(null); void networkApi.endCall(id).catch(() => undefined); } }

export function toggleMic(): void {
  if (!view) return;
  const mic = !view.mic;
  view.local?.getAudioTracks().forEach((track) => { track.enabled = mic; });
  workoutHaptics.tap();
  patch({ mic });
  share();
}
const videoLine = () => peer?.getTransceivers().find((line) => line.receiver.track.kind === 'video');
async function film(front: boolean): Promise<void> {
  if (!view) return;
  const mine = turn;
  // El iPhone sólo deja abrir una cámara a la vez: primero se suelta la anterior.
  view.local?.getVideoTracks().forEach((track) => track.stop());
  const sound = view.local?.getAudioTracks() ?? [];
  const [track] = (await navigator.mediaDevices.getUserMedia({ video: look(front) })).getVideoTracks();
  if (mine !== turn || !view) { track.stop(); return; }
  await videoLine()?.sender.replaceTrack(track);
  patch({ local: new MediaStream([...sound, track]), camera: true, front });
  share();
}
export async function toggleCamera(say: (text: string) => void): Promise<void> {
  if (!view || view.busy) return;
  workoutHaptics.tap();
  if (view.camera) {
    view.local?.getVideoTracks().forEach((track) => track.stop());
    void videoLine()?.sender.replaceTrack(null).catch(() => undefined);
    patch({ camera: false, local: new MediaStream(view.local?.getAudioTracks() ?? []) });
    share();
    return;
  }
  patch({ busy: true });
  try { await film(view.front); } catch { say(deniedText(true)); } finally { patch({ busy: false }); }
}
export async function flipCamera(): Promise<void> {
  if (!view?.camera || view.busy) return;
  workoutHaptics.tap();
  patch({ busy: true });
  const { front } = view;
  try { await film(!front); } catch { await film(front).catch(() => patch({ camera: false })); } finally { patch({ busy: false }); }
}
export const shrinkCall = (small: boolean): void => patch({ small });
window.addEventListener('pagehide', () => { if (view && !isNativeIos) void networkApi.endCall(view.call.id).catch(() => undefined); });
