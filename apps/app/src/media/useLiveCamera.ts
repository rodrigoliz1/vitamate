import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Capacitor } from '@capacitor/core';
import { workoutHaptics } from '../services/workoutActivity';
import { useGesture } from './gesture';
import { keepLook, steadyVideo, whenStill } from './steady';

const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
const recordType = () => typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((type) => MediaRecorder.isTypeSupported(type));
/** Hasta dónde acerca cada cámara. Sin zoom propio se amplía la imagen y se guarda ese mismo recorte. */
interface Lens { min: number; max: number; own: boolean }
const DIGITAL: Lens = { min: 1, max: 5, own: false };
const lensOf = (track?: MediaStreamTrack): Lens => {
  const zoom = (track?.getCapabilities?.() as { zoom?: { min: number; max: number } } | undefined)?.zoom;
  return zoom && zoom.max > zoom.min ? { min: zoom.min, max: Math.min(zoom.max, Math.max(10, zoom.min * 10)), own: true } : DIGITAL;
};
const hasTorch = (track?: MediaStreamTrack) => Boolean((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch);

/** Cámara en vivo dentro de la app: foto, video, acercamiento y luz. La usan las historias y el chat. */
export function useLiveCamera({ frame, seconds, photoOnly = false, pinch = true, start = 'environment', onPhoto, onVideo, onSwipe }: { /** Pellizcar acerca la cámara. */ pinch?: boolean; /** Deslizar con un dedo: 1 hacia la siguiente, -1 hacia la anterior. */ onSwipe?(step: 1 | -1): void; frame: RefObject<HTMLElement>; seconds: number; /** Sin micrófono, y también con la cámara de una computadora. */ photoOnly?: boolean; start?: 'user' | 'environment'; onPhoto(photo: HTMLCanvasElement): void; onVideo(file: Blob, flip: boolean, zoom: number): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef(0);
  const isRecording = () => recorder.current?.state === 'recording';
  const [facing, setFacing] = useState<'user' | 'environment'>(start);
  const [state, setState] = useState<'opening' | 'live' | 'none'>('opening');
  const [recording, setRecording] = useState(false);
  const [silent, setSilent] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [lens, setLens] = useState<Lens>(DIGITAL);
  const [torch, setTorch] = useState(false);
  const live = useRef({ zoom: 1, lens: DIGITAL, busy: false });
  const push = useCallback(async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || live.current.busy) return;
    live.current.busy = true;
    // La cámara tarda en responder: sólo se le manda el último valor pedido.
    for (let sent = NaN; sent !== live.current.zoom;) { sent = live.current.zoom; await track.applyConstraints({ advanced: [{ zoom: sent } as MediaTrackConstraintSet] }).catch(() => undefined); }
    live.current.busy = false;
  }, []);
  const zoomTo = useCallback((value: number) => {
    const { lens: { min, max, own }, zoom: before } = live.current;
    const next = Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
    if (next === before) return;
    if ((next === min || next === max || (before < 1) !== (next < 1))) workoutHaptics.tap();
    live.current.zoom = next;
    setZoom(next);
    if (own) void push();
  }, [push]);
  const path = useRef({ x: 0, y: 0, one: true });
  useGesture(frame, {
    onStart: (_event, fingers) => { path.current = { x: 0, y: 0, one: fingers === 1 }; },
    onMove: ({ dx, dy, scale, fingers }) => { path.current.x += dx; path.current.y += dy; if (fingers > 1) zoomTo(live.current.zoom * scale); },
    onEnd: () => { const { x, y, one } = path.current; if (onSwipe && one && !isRecording() && Math.abs(x) > 48 && Math.abs(x) > Math.abs(y) * 1.4) onSwipe(x < 0 ? 1 : -1); },
    onWheel: (factor) => zoomTo(live.current.zoom * factor),
  }, state === 'live' && pinch);

  useEffect(() => {
    let active = true;
    const media = navigator.mediaDevices;
    // En computadora se elige un archivo; la cámara en vivo es del teléfono.
    if (!media?.getUserMedia || (!photoOnly && !Capacitor.isNativePlatform() && matchMedia('(pointer: fine)').matches)) { setState('none'); return undefined; }
    setState('opening');
    let settle = () => {};
    const look = { facingMode: facing, width: { ideal: 1_920 }, height: { ideal: 1_080 }, frameRate: { ideal: 30 } };
    const ask = (wanted: MediaStreamConstraints) => active ? media.getUserMedia(wanted) : Promise.reject(new DOMException('', 'AbortError'));
    whenStill(() => frame.current, () => active).then(() => ask({ video: look, audio: photoOnly ? false : { echoCancellation: false, noiseSuppression: false } }))
      .catch(() => { if (active) setSilent(true); return ask({ video: look }); })
      .then(async (next) => {
        if (!active || !video.current) return next.getTracks().forEach((track) => track.stop());
        stream.current = next;
        video.current.srcObject = next;
        const track = next.getVideoTracks()[0];
        const found = lensOf(track);
        live.current = { ...live.current, lens: found, zoom: 1 };
        setLens(found);
        setZoom(1);
        setTorch(hasTorch(track));
        // Se enseña cuando ya hay imagen de su tamaño, no antes.
        settle = steadyVideo(video.current, () => { if (active) setState('live'); });
        await video.current.play().catch(() => undefined);
      })
      .catch(() => { if (active) setState('none'); });
    const element = video.current;
    return () => { active = false; settle(); keepLook(element, facing); stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; if (element) element.srcObject = null; };
  }, [facing, photoOnly, frame]);

  const light = async (on: boolean) => { await stream.current?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => undefined); };
  const snap = async (ratio = 9 / 16, flash = false) => {
    const view = video.current;
    if (!view?.videoWidth) return;
    // La luz tarda un momento en encender y la cámara en acostumbrarse.
    const lit = flash && torch;
    if (lit) { await light(true); await new Promise((resolve) => { window.setTimeout(resolve, 420); }); }
    // Se guarda lo que se veía: el mismo recorte y, con la cámara frontal, en espejo.
    const height = Math.min(view.videoHeight, view.videoWidth / ratio) / (live.current.lens.own ? 1 : live.current.zoom);
    const width = height * ratio;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const context = canvas.getContext('2d');
    if (!context) return;
    if (facing === 'user') { context.translate(canvas.width, 0); context.scale(-1, 1); }
    context.drawImage(view, (view.videoWidth - width) / 2, (view.videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
    if (lit) void light(false);
    workoutHaptics.tap();
    onPhoto(canvas);
  };
  const finish = useCallback(() => { window.clearTimeout(timer.current); if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);
  /** Lo que dura menos de un instante se toma como foto. */
  const record = (ratio?: number) => {
    const type = recordType();
    if (!stream.current || !type) return;
    const chunks: Blob[] = [];
    const started = performance.now();
    const next = new MediaRecorder(stream.current, { mimeType: type, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 96_000 });
    next.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    next.onstop = () => { setRecording(false); if (performance.now() - started < 600 || !chunks.length) void snap(ratio); else onVideo(new Blob(chunks, { type: 'video/mp4' }), facing === 'user', live.current.lens.own ? 1 : live.current.zoom); };
    recorder.current = next;
    next.start();
    workoutHaptics.set();
    setRecording(true);
    timer.current = window.setTimeout(finish, seconds * 1_000 - 300);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { const leave = () => { if (document.hidden) finish(); }; document.addEventListener('visibilitychange', leave); return () => document.removeEventListener('visibilitychange', leave); }, [finish]);
  const turn = () => { workoutHaptics.tap(); setFacing((current) => current === 'user' ? 'environment' : 'user'); };
  return { video, state, facing, silent, recording, torch, lens, zoom, zoomOf: () => live.current.zoom, zoomTo, snap, record, finish, isRecording, turn, canRecord: state === 'live' && Boolean(recordType()) };
}
export type LiveCamera = ReturnType<typeof useLiveCamera>;

const HOLD_MS = 280;
/** Disparador: toca para foto, mantén para video y sube el dedo para acercar. */
export function useShutter(camera: LiveCamera, snap: () => void, ratio?: number) {
  const press = useRef({ y: 0, from: 1, timer: 0 });
  useEffect(() => { const held = press.current; return () => window.clearTimeout(held.timer); }, []);
  return {
    onPointerDown: (event: React.PointerEvent) => { const held = press.current; held.y = event.clientY; held.from = camera.zoomOf(); event.currentTarget.setPointerCapture(event.pointerId); window.clearTimeout(held.timer); if (camera.canRecord) held.timer = window.setTimeout(() => camera.record(ratio), HOLD_MS); },
    onPointerMove: (event: React.PointerEvent) => { const { y, from } = press.current; if (camera.isRecording()) camera.zoomTo(from * Math.exp((y - event.clientY - 20) / 150 * Number(Math.abs(y - event.clientY) > 20))); },
    onPointerUp: () => { if (camera.isRecording()) { camera.finish(); return; } window.clearTimeout(press.current.timer); snap(); },
    onPointerCancel: () => { if (camera.isRecording()) camera.finish(); window.clearTimeout(press.current.timer); },
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); snap(); } },
  };
}
