import { errorText } from '../services/errorText';
import { useSyncExternalStore } from 'react';
import { LIVE_DIRECT_LIMIT, liveQuality, type LiveCard, type LiveComment, type LiveSummary, type ShopCard, type SocialAudience } from '@vitamate/domain';
import { listenLive } from '../services/live';
import { liveApi } from '../services/liveRooms';
import { isNativeIos } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { holdCalls, inCall, keepAwake } from '../social/calls';

/** Una transmisión a la vez, propia o ajena. Vive fuera de las pantallas: sigue al navegar por la app.
 * Directo: un enlace cifrado por cada persona que ve. Red: un solo enlace con el servidor de medios. */
export type LivePhase = 'setup' | 'starting' | 'joining' | 'live' | 'weak' | 'over';
export interface LiveView {
  role: 'host' | 'viewer'; phase: LivePhase; note: string; room: LiveCard | null; stream: MediaStream | null;
  mic: boolean; camera: boolean; front: boolean; busy: boolean; small: boolean; muted: boolean;
  comments: LiveComment[]; /** Corazones de las demás personas, para dibujarlos. */ rain: number; shelf: ShopCard[] | null; summary: LiveSummary | null;
}
interface Peer { link: RTCPeerConnection; waiting: RTCIceCandidateInit[] }

let view: LiveView | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const set = (next: LiveView | null) => { view = next; listeners.forEach((listener) => listener()); };
const patch = (changes: Partial<LiveView>) => { if (view) set({ ...view, ...changes }); };
export const useLiveRoom = (): LiveView | null => useSyncExternalStore(subscribe, () => view);
export const isHosting = (): boolean => Boolean(view && view.role === 'host' && view.phase !== 'over' && view.phase !== 'setup');

let turn = 0;
let timer = 0;
let stopSignal: (() => void) | null = null;
let checking = false;
let again = false;
let seenComment = 0;
let seenSignal = 0;
let servers: RTCIceServer[] = [];
/** Quien transmite tiene uno por persona; quien ve, uno solo con la llave «host». */
const peers = new Map<string, Peer>();
const outbox = new Map<string, unknown[]>();
let flushing = 0;
let hearts = 0;
let mine = 0;
let base: number | null = null;
let retry = 0;
let feed: string | null = null;
let failures = 0;

const SOUND = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const look = (front: boolean) => ({ facingMode: front ? 'user' : 'environment', width: { ideal: 1_280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } });
export const liveSupported = (): boolean => window.isSecureContext && 'mediaDevices' in navigator && 'RTCPeerConnection' in window;
const NO_SUPPORT = 'Este navegador no permite transmisiones. Usa la app o un navegador actualizado.';
const DENIED = isNativeIos ? 'Permite el micrófono y la cámara para VITAMATE en Ajustes.' : 'Permite el micrófono y la cámara en tu navegador para transmitir.';
const status = (reason: unknown) => (reason as { status?: number }).status;
const code = (reason: unknown) => (reason as { code?: string }).code;

const drop = (key: string) => { const peer = peers.get(key); if (!peer) return; peers.delete(key); peer.link.onicecandidate = null; peer.link.ontrack = null; peer.link.onconnectionstatechange = null; peer.link.close(); };
function release(): void {
  window.clearInterval(timer); window.clearTimeout(flushing); window.clearTimeout(retry);
  timer = 0; flushing = 0; retry = 0;
  stopSignal?.(); stopSignal = null;
  [...peers.keys()].forEach(drop);
  outbox.clear();
  if (view?.role === 'host') { view.stream?.getTracks().forEach((track) => track.stop()); holdCalls(false); }
  keepAwake(false);
}
function open(role: LiveView['role'], phase: LivePhase, room: LiveCard | null): number {
  release();
  turn += 1;
  seenComment = 0; seenSignal = 0; hearts = 0; mine = 0; base = null; feed = null; failures = 0; servers = [];
  set({ role, phase, note: '', room, stream: null, mic: true, camera: true, front: true, busy: false, small: false, muted: false, comments: [], rain: 0, shelf: null, summary: null });
  return turn;
}
/** Si se estaba viendo en pequeño, la ventana sólo se cierra: no interrumpe la compra. */
function over(note: string, summary: LiveSummary | null = null): void { if (!view || view.phase === 'over') return; release(); if (view.small && view.role === 'viewer') { turn += 1; set(null); return; } patch({ phase: 'over', note, summary, stream: null, small: false }); }

// ---------- Recados para conectarse ----------

function flush(): void {
  flushing = 0;
  const id = view?.room?.id;
  if (!id) return;
  const now = turn;
  for (const [to, list] of [...outbox]) {
    const batch = list.splice(0, 40);
    if (!list.length) outbox.delete(to);
    liveApi.signal(id, to === 'host' ? null : to, batch).catch((reason: unknown) => {
      if (now !== turn || view?.phase === 'over' || (status(reason) && status(reason)! < 500 && status(reason) !== 429)) return;
      outbox.set(to, [...batch, ...outbox.get(to) ?? []]);
      flushing ||= window.setTimeout(flush, 1_200);
    });
  }
  if (outbox.size) flushing ||= window.setTimeout(flush, 120);
}
function tell(to: string, signal: unknown, now = false): void { outbox.set(to, [...outbox.get(to) ?? [], signal]); if (now) { window.clearTimeout(flushing); flush(); } else flushing ||= window.setTimeout(flush, 160); }

function link(key: string): Peer {
  drop(key);
  const peer: Peer = { link: new RTCPeerConnection({ iceServers: servers, bundlePolicy: 'max-bundle' }), waiting: [] };
  peers.set(key, peer);
  return peer;
}
const trickle = (key: string, peer: Peer) => { peer.link.onicecandidate = ({ candidate }) => { if (candidate?.candidate) { const { candidate: line, sdpMid, sdpMLineIndex, usernameFragment } = candidate.toJSON(); tell(key, { ice: { candidate: line, sdpMid, sdpMLineIndex, usernameFragment } }); } }; };
async function tune(sender: RTCRtpSender, bitrate: number, shrink: number): Promise<void> {
  const settings = sender.getParameters();
  if (!settings.encodings?.length) return;
  settings.encodings[0].maxBitrate = bitrate;
  settings.encodings[0].scaleResolutionDownBy = shrink;
  await sender.setParameters(settings).catch(() => undefined);
}
function share(): void { const { bitrate, shrink } = liveQuality(peers.size); peers.forEach(({ link: item }) => item.getSenders().forEach((sender) => { if (sender.track?.kind === 'video') void tune(sender, bitrate, shrink); })); }

/** Alguien entró: se le abre su enlace. */
async function welcome(person: string): Promise<void> {
  if (!view?.stream || (!peers.has(person) && peers.size >= LIVE_DIRECT_LIMIT + 2)) return;
  const peer = link(person);
  trickle(person, peer);
  peer.link.onconnectionstatechange = () => { if (peers.get(person) !== peer) return; const { connectionState } = peer.link; if (connectionState === 'connected') share(); if (connectionState === 'failed' || connectionState === 'closed') { drop(person); share(); } };
  for (const track of view.stream.getTracks()) peer.link.addTransceiver(track, { direction: 'sendonly', streams: [view.stream] });
  await peer.link.setLocalDescription(await peer.link.createOffer());
  if (peer.link.localDescription) tell(person, { sdp: { type: 'offer', sdp: peer.link.localDescription.sdp } }, true);
}
function receive(peer: Peer): void {
  const heard: MediaStreamTrack[] = [];
  peer.link.ontrack = ({ track }) => { heard.push(track); patch({ stream: new MediaStream(heard) }); };
  peer.link.onconnectionstatechange = () => {
    if (peers.get('host') !== peer || !view || view.phase === 'over') return;
    const { connectionState } = peer.link;
    if (connectionState === 'connected') { failures = 0; window.clearTimeout(retry); retry = 0; patch({ phase: 'live' }); }
    if (connectionState === 'failed') rejoin(400);
    if (connectionState === 'disconnected') { patch({ phase: 'weak' }); rejoin(5_000); }
  };
}
async function hear(from: string, data: unknown): Promise<void> {
  const { join, bye, sdp, ice } = data as { join?: boolean; bye?: boolean; sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit };
  const hosting = view?.role === 'host';
  const key = hosting ? from : 'host';
  if (join) { if (hosting) await welcome(from); return; }
  if (bye) { drop(key); share(); return; }
  if (sdp?.type === 'offer' && !hosting) { const peer = link('host'); trickle('host', peer); receive(peer); }
  const peer = peers.get(key);
  if (!peer) return;
  if (sdp) {
    if (sdp.type === 'answer' && peer.link.signalingState !== 'have-local-offer') return;
    await peer.link.setRemoteDescription(sdp);
    for (const candidate of peer.waiting.splice(0)) await peer.link.addIceCandidate(candidate).catch(() => undefined);
    if (sdp.type === 'offer') { await peer.link.setLocalDescription(await peer.link.createAnswer()); if (peer.link.localDescription) tell('host', { sdp: { type: 'answer', sdp: peer.link.localDescription.sdp } }, true); }
  } else if (ice) { if (peer.link.remoteDescription) await peer.link.addIceCandidate(ice).catch(() => undefined); else peer.waiting.push(ice); }
}

// ---------- Servidor de medios ----------

async function publish(): Promise<void> {
  const id = view?.room?.id;
  const stream = view?.stream;
  if (!id || !stream) return;
  const now = turn;
  const peer = link('network');
  const lines = stream.getTracks().map((track) => peer.link.addTransceiver(track, { direction: 'sendonly', streams: [stream] }));
  const again_ = () => { if (now !== turn || view?.phase === 'over' || peers.get('network') !== peer) return; patch({ phase: 'weak' }); window.clearTimeout(retry); retry = window.setTimeout(() => void publish(), Math.min(12_000, 1_500 * 2 ** failures++)); };
  peer.link.onconnectionstatechange = () => { const { connectionState } = peer.link; if (connectionState === 'connected') { failures = 0; patch({ phase: 'live' }); lines.forEach(({ sender }) => { if (sender.track?.kind === 'video') void tune(sender, 2_500_000, 1); }); } if (connectionState === 'failed') again_(); };
  try {
    await peer.link.setLocalDescription(await peer.link.createOffer());
    const answer = await liveApi.publish(id, peer.link.localDescription?.sdp ?? '', lines.map(({ mid, sender }) => ({ mid: mid ?? '', kind: sender.track?.kind ?? 'video' })));
    if (now === turn && peers.get('network') === peer) await peer.link.setRemoteDescription(answer);
  } catch { again_(); }
}
async function watch(): Promise<void> {
  const id = view?.room?.id;
  if (!id) return;
  const now = turn;
  try {
    const offer = await liveApi.watch(id);
    if (now !== turn || view?.phase === 'over') return;
    const peer = link('host');
    receive(peer);
    await peer.link.setRemoteDescription(offer);
    await peer.link.setLocalDescription(await peer.link.createAnswer());
    await liveApi.answer(id, peer.link.localDescription?.sdp ?? '');
  } catch (reason) { if (now === turn && status(reason) !== 404 && status(reason) !== 410) rejoin(1_800); }
}
/** Vuelve a pedir el video sin sacar a la persona de la transmisión. */
function rejoin(wait: number): void {
  if (retry || !view || view.role !== 'viewer' || view.phase === 'over') return;
  const now = turn;
  retry = window.setTimeout(() => {
    retry = 0;
    if (now !== turn || !view?.room || view.phase === 'over' || peers.get('host')?.link.connectionState === 'connected') return;
    failures += 1;
    if (view.room.route === 'network') { void watch(); return; }
    void liveApi.join(view.room.id).then(({ servers: next }) => { servers = next; }, (reason: unknown) => { if (now === turn && status(reason) === 410) over('La transmisión terminó'); }).finally(() => { if (now === turn) rejoin(Math.min(15_000, 6_000 + failures * 1_500)); });
  }, wait);
}

// ---------- Cómo va ----------

async function check(): Promise<void> {
  const id = view?.room?.id;
  if (!id || !view || view.phase === 'over' || view.phase === 'setup') return;
  if (checking) { again = true; return; }
  checking = true;
  const now = turn;
  if (hearts) { const count = Math.min(40, hearts); hearts -= count; void liveApi.hearts(id, count).catch(() => undefined); }
  try {
    const { comments, gone, signals, ...room } = await liveApi.state(id, seenComment, seenSignal);
    if (now !== turn || !view || (view as LiveView).phase === 'over') return;
    if (!room.on) { if (view.role === 'host') await finish(); else over('La transmisión terminó'); return; }
    seenComment = comments.at(-1)?.n ?? seenComment;
    base ??= room.hearts;
    const others = Math.max(view.rain, room.hearts - base - mine);
    const changed = room.products !== view.room?.products;
    const known = new Set(view.comments.map((comment) => comment.id));
    patch({ room, rain: others, comments: [...view.comments, ...comments.filter((comment) => !known.has(comment.id))].filter((comment) => !gone.includes(comment.id)).slice(-80), ...(changed ? { shelf: null } : {}) });
    if (view.role === 'viewer' && room.route === 'network' && room.feed && room.feed !== feed) { const first = !feed; feed = room.feed; if (!first) drop('host'); void watch(); }
    for (const { n, from, data } of signals) { seenSignal = Math.max(seenSignal, n); await hear(from, data).catch((reason: unknown) => console.warn('live signal', (reason as Error).name)); }
  } catch (reason) {
    if (now === turn && (status(reason) === 404 || status(reason) === 410)) over(view?.role === 'viewer' ? 'Esta transmisión ya no está disponible' : 'La transmisión terminó');
  } finally { checking = false; if (again) { again = false; void check(); } }
}
function beat(): void {
  window.clearInterval(timer);
  let count = 0;
  timer = window.setInterval(() => { count += 1; if (view?.phase !== 'live' || count % 2 === 0) void check(); }, 1_000);
  stopSignal?.();
  stopSignal = listenLive(({ event }) => { if (event === 'live') void check(); });
  keepAwake(true);
  void check();
}

// ---------- Quien transmite ----------

export async function openStudio(say: (text: string) => void): Promise<void> {
  if (view && view.phase !== 'over') { if (view.role === 'host') { patch({ small: false }); return; } await closeLive(); }
  if (inCall()) { say('Termina tu llamada para transmitir.'); return; }
  if (!liveSupported()) { say(NO_SUPPORT); return; }
  const now = open('host', 'setup', null);
  holdCalls(true);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: SOUND, video: look(true) });
    if (now !== turn || !view) { stream.getTracks().forEach((track) => track.stop()); return; }
    patch({ stream });
  } catch { if (now === turn) { release(); set(null); say(DENIED); } }
}
export async function goLive(live: { title: string; audience: SocialAudience; products: string[] }): Promise<void> {
  if (!view?.stream || view.phase !== 'setup') return;
  const now = turn;
  patch({ phase: 'starting' });
  try {
    const [room, found] = await Promise.all([liveApi.start({ id: crypto.randomUUID(), ...live }), liveApi.servers().catch(() => [{ urls: 'stun:stun.cloudflare.com:3478' }])]);
    if (now !== turn || !view) { void liveApi.end(room.id).catch(() => undefined); return; }
    servers = found;
    workoutHaptics.done();
    patch({ room, phase: 'live' });
    beat();
    if (room.route === 'network') void publish();
  } catch (reason) { if (now === turn) patch({ phase: 'setup' }); throw reason; }
}
async function finish(): Promise<void> {
  const id = view?.room?.id;
  if (!id) return;
  const now = turn;
  over('Terminaste tu transmisión');
  // Terminar tiene que llegar aunque la red falle un momento.
  for (const wait of [0, 1_200, 3_000, 8_000]) {
    await new Promise((resolve) => { window.setTimeout(resolve, wait); });
    try { const summary = await liveApi.end(id); if (now === turn) patch({ summary }); return; } catch { /* otro intento */ }
  }
}

// ---------- Quien ve ----------

export async function watchRoom(id: string, room: LiveCard | null, say: (text: string) => void): Promise<void> {
  if (view && view.phase !== 'over') {
    if (view.room?.id === id) { patch({ small: false }); return; }
    if (view.role === 'host') { say('Termina tu transmisión para ver otra.'); return; }
    await closeLive();
  }
  if (inCall()) { say('Termina tu llamada para ver la transmisión.'); return; }
  if (!liveSupported()) { say(NO_SUPPORT); return; }
  const now = open('viewer', 'joining', room);
  try {
    const joined = await liveApi.join(id);
    if (now !== turn) { void liveApi.leave(id).catch(() => undefined); return; }
    servers = joined.servers;
    seenComment = joined.room.from;
    patch({ room: joined.room });
    beat();
    if (joined.room.route === 'direct') rejoin(9_000);
  } catch (reason) {
    if (now !== turn) return;
    if (code(reason) === 'LIVE_OVER' || code(reason) === 'LIVE_NOT_FOUND') { over('La transmisión terminó'); return; }
    release(); set(null);
    say(errorText(reason, 'No pudimos abrir la transmisión.'));
  }
}

// ---------- Lo que se hace durante la transmisión ----------

export async function closeLive(): Promise<void> {
  if (!view) return;
  const { role, phase, room } = view;
  if (role === 'host' && room && phase !== 'over') { await finish(); return; }
  release();
  turn += 1;
  set(null);
  if (role === 'viewer' && room && phase !== 'over') await liveApi.leave(room.id).catch(() => undefined);
}
export function forgetLive(): void { if (!view) return; const { role, room, phase } = view; release(); turn += 1; set(null); if (room && phase !== 'over') void (role === 'host' ? liveApi.end(room.id) : liveApi.leave(room.id)).catch(() => undefined); }
export const shrinkLive = (small: boolean): void => patch({ small });
export const muteLive = (muted: boolean): void => patch({ muted });
export function sendHeart(): void { hearts += 1; mine += 1; }
export async function say(body: string): Promise<void> { if (view?.room) { await liveApi.comment(view.room.id, crypto.randomUUID(), body); void check(); } }
export async function hideComment(id: string): Promise<void> { if (!view?.room) return; await liveApi.hideComment(view.room.id, id); if (view) patch({ comments: view.comments.filter((comment) => comment.id !== id) }); }
export async function removePerson(person: string): Promise<void> { if (!view?.room) return; await liveApi.remove(view.room.id, person); drop(person); share(); if (view) patch({ comments: view.comments.filter((comment) => comment.person.id !== person) }); }
export async function loadShelf(): Promise<void> { const room = view?.room; if (!room) return; const now = turn; const shelf = await liveApi.shelf(room.id); if (now === turn) patch({ shelf }); }
export async function setShelf(products: string[]): Promise<void> { if (!view?.room) return; const now = turn; const shelf = await liveApi.setShelf(view.room.id, products); if (now === turn && view?.room) patch({ shelf, room: { ...view.room, products: shelf.length } }); void check(); }
export async function pinProduct(product: ShopCard | null): Promise<void> { if (!view?.room) return; workoutHaptics.tap(); await liveApi.pin(view.room.id, product?.id ?? null); if (view?.room) patch({ room: { ...view.room, pinned: product } }); }
export function noteOpened(product: string): void { if (view?.room && view.role === 'viewer') void liveApi.opened(view.room.id, product).catch(() => undefined); }

export function toggleLiveMic(): void { if (!view) return; const mic = !view.mic; view.stream?.getAudioTracks().forEach((track) => { track.enabled = mic; }); workoutHaptics.tap(); patch({ mic }); }
export function toggleLiveCamera(): void { if (!view) return; const camera = !view.camera; view.stream?.getVideoTracks().forEach((track) => { track.enabled = camera; }); workoutHaptics.tap(); patch({ camera }); }
async function film(front: boolean): Promise<void> {
  if (!view) return;
  const now = turn;
  // El iPhone sólo deja abrir una cámara a la vez: primero se suelta la anterior.
  view.stream?.getVideoTracks().forEach((track) => track.stop());
  const sound = view.stream?.getAudioTracks() ?? [];
  const [track] = (await navigator.mediaDevices.getUserMedia({ video: look(front) })).getVideoTracks();
  if (now !== turn || !view) { track.stop(); return; }
  track.enabled = view.camera;
  await Promise.all([...peers.values()].flatMap(({ link: item }) => item.getTransceivers().filter(({ sender }) => sender.track?.kind === 'video').map(({ sender }) => sender.replaceTrack(track).catch(() => undefined))));
  patch({ stream: new MediaStream([...sound, track]), front });
}
export async function flipLive(): Promise<void> {
  if (!view || view.busy || view.role !== 'host') return;
  workoutHaptics.tap();
  patch({ busy: true });
  const { front } = view;
  try { await film(!front); } catch { await film(front).catch(() => undefined); } finally { patch({ busy: false }); }
}
// En el navegador, cerrar la pestaña termina la transmisión.
window.addEventListener('pagehide', () => { if (!isNativeIos && view?.room && view.phase !== 'over') void (view.role === 'host' ? liveApi.end(view.room.id) : liveApi.leave(view.room.id)).catch(() => undefined); });
