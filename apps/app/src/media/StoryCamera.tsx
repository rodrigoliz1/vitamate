import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { cameraOutline, cameraReverseOutline, closeOutline, imagesOutline, textOutline, videocamOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { STORY_SECONDS, t } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { useGesture } from './gesture';
import { StageFrame, useStage } from './Stage';

const HOLD_MS = 280;
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
const recordType = () => typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((type) => MediaRecorder.isTypeSupported(type));
/** Hasta dónde acerca cada cámara. Sin zoom propio se amplía la imagen y se guarda ese mismo recorte. */
interface Lens { min: number; max: number; own: boolean }
const DIGITAL: Lens = { min: 1, max: 5, own: false };
const lensOf = (track?: MediaStreamTrack): Lens => {
  const zoom = (track?.getCapabilities?.() as { zoom?: { min: number; max: number } } | undefined)?.zoom;
  return zoom && zoom.max > zoom.min ? { min: zoom.min, max: Math.min(zoom.max, Math.max(10, zoom.min * 10)), own: true } : DIGITAL;
};
export type StartFrom = 'photos' | 'camera' | 'video';

/** Toca para foto, mantén para video. Si no hay cámara en vivo se usa la del sistema. */
export function StoryCamera({ onPhoto, onVideo, onPick, onText, onClose, error }: { onPhoto(photo: HTMLCanvasElement): void; onVideo(file: Blob, flip: boolean, zoom: number): void; onPick(from: StartFrom): void; onText(): void; onClose(): void; error: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const size = useStage(holder);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef(0);
  const [facing, setFacing] = useState<'user' | 'environment'>('environment');
  const [state, setState] = useState<'opening' | 'live' | 'none'>('opening');
  const [recording, setRecording] = useState(false);
  const [silent, setSilent] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [lens, setLens] = useState<Lens>(DIGITAL);
  const live = useRef({ zoom: 1, lens: DIGITAL, busy: false, y: 0, from: 1 });
  const frame = useRef<HTMLDivElement>(null);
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
  useGesture(frame, { onMove: ({ scale, fingers }) => { if (fingers > 1) zoomTo(live.current.zoom * scale); }, onWheel: (factor) => zoomTo(live.current.zoom * factor) }, state === 'live');

  useEffect(() => {
    let active = true;
    const media = navigator.mediaDevices;
    // En computadora se elige un archivo; la cámara en vivo es del teléfono.
    if (!media?.getUserMedia || (!Capacitor.isNativePlatform() && matchMedia('(pointer: fine)').matches)) { setState('none'); return undefined; }
    setState('opening');
    const look = { facingMode: facing, width: { ideal: 1_920 }, height: { ideal: 1_080 }, frameRate: { ideal: 30 } };
    media.getUserMedia({ video: look, audio: { echoCancellation: false, noiseSuppression: false } })
      .catch(() => { if (active) setSilent(true); return media.getUserMedia({ video: look }); })
      .then(async (next) => {
        if (!active || !video.current) return next.getTracks().forEach((track) => track.stop());
        stream.current = next;
        video.current.srcObject = next;
        const found = lensOf(next.getVideoTracks()[0]);
        live.current = { ...live.current, lens: found, zoom: 1 };
        setLens(found);
        setZoom(1);
        await video.current.play().catch(() => undefined);
        return setState('live');
      })
      .catch(() => { if (active) setState('none'); });
    const element = video.current;
    return () => { active = false; stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; if (element) element.srcObject = null; };
  }, [facing]);

  const snap = () => {
    const view = video.current;
    if (!view?.videoWidth) return;
    // Se guarda lo que se veía: el mismo recorte 9:16 y, con la cámara frontal, en espejo.
    const height = Math.min(view.videoHeight, view.videoWidth * 16 / 9) / (live.current.lens.own ? 1 : live.current.zoom);
    const width = height * 9 / 16;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const context = canvas.getContext('2d');
    if (!context) return;
    if (facing === 'user') { context.translate(canvas.width, 0); context.scale(-1, 1); }
    context.drawImage(view, (view.videoWidth - width) / 2, (view.videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
    workoutHaptics.tap();
    onPhoto(canvas);
  };
  const finish = useCallback(() => { window.clearTimeout(timer.current); if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);
  const record = () => {
    const type = recordType();
    if (!stream.current || !type) return;
    const chunks: Blob[] = [];
    const started = performance.now();
    const next = new MediaRecorder(stream.current, { mimeType: type, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 96_000 });
    next.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    next.onstop = () => { setRecording(false); if (performance.now() - started < 600 || !chunks.length) snap(); else onVideo(new Blob(chunks, { type: 'video/mp4' }), facing === 'user', live.current.lens.own ? 1 : live.current.zoom); };
    recorder.current = next;
    next.start();
    workoutHaptics.set();
    setRecording(true);
    timer.current = window.setTimeout(finish, STORY_SECONDS * 1_000 - 300);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { const leave = () => { if (document.hidden) finish(); }; document.addEventListener('visibilitychange', leave); return () => document.removeEventListener('visibilitychange', leave); }, [finish]);
  const canRecord = state === 'live' && Boolean(recordType());
  const down = (event: React.PointerEvent) => { live.current.y = event.clientY; live.current.from = live.current.zoom; event.currentTarget.setPointerCapture(event.pointerId); window.clearTimeout(timer.current); if (canRecord) timer.current = window.setTimeout(record, HOLD_MS); };
  // Mientras se graba, subir el dedo acerca.
  const slide = (event: React.PointerEvent) => { if (recorder.current?.state === 'recording') zoomTo(live.current.from * Math.exp((live.current.y - event.clientY - 20) / 150 * Number(Math.abs(live.current.y - event.clientY) > 20))); };
  const up = (cancelled: boolean) => { if (recorder.current?.state === 'recording') return finish(); window.clearTimeout(timer.current); if (!cancelled) snap(); return undefined; };

  return <div className="studio is-camera"><div className="studio-stage" ref={holder}><StageFrame frameRef={frame} size={size} className="is-dark is-zoomable">
    <video ref={video} className={`camera-live${facing === 'user' ? ' is-mirrored' : ''}${state === 'live' ? ' is-on' : ''}`} style={lens.own || zoom === 1 ? undefined : { scale: String(zoom) }} muted playsInline autoPlay />
    {state === 'opening' && <IonSpinner />}
    {state === 'none' && <div className="camera-start"><h2>Tu historia</h2><p>Dura 24 horas y luego desaparece.</p>
      <button type="button" onClick={() => onPick('photos')}><IonIcon icon={imagesOutline} />Elegir foto o video</button>
      {(Capacitor.isNativePlatform() || matchMedia('(pointer: coarse)').matches) && <><button type="button" onClick={() => onPick('camera')}><IonIcon icon={cameraOutline} />Tomar foto</button><button type="button" onClick={() => onPick('video')}><IonIcon icon={videocamOutline} />Grabar video</button></>}
      <button type="button" onClick={onText}><IonIcon icon={textOutline} />Escribir</button></div>}
    {error && <p className="studio-note" role="alert">{error}</p>}
    {state === 'live' && <div className="camera-zoom" role="group" aria-label="Acercamiento">{[lens.min, 1, 2, 5].filter((step, index, all) => step >= lens.min && step <= lens.max && all.indexOf(step) === index).map((step, index, steps) => { const on = zoom >= step && zoom < (steps[index + 1] ?? Infinity); return <button type="button" key={step} aria-pressed={on} aria-label={t`Acercar ${step} veces`} onClick={() => zoomTo(step)}>{`${on ? Math.round(zoom * 10) / 10 : step}${on ? '×' : ''}`}</button>; })}</div>}
    {state === 'live' && !recording && !error && <p className="camera-hint">{canRecord ? silent ? 'Toca para foto. Mantén para video sin sonido.' : 'Toca para foto. Mantén para video.' : 'Toca para tomar la foto.'}</p>}
  </StageFrame></div>
    <div className="studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>
    {state !== 'none' && <footer className={`camera-bar${recording ? ' is-recording' : ''}`}>
      <button type="button" className="media-round" aria-label="Elegir foto o video" onClick={() => onPick('photos')}><IonIcon icon={imagesOutline} /></button>
      <button type="button" className="media-round" aria-label="Escribir" onClick={onText}><IonIcon icon={textOutline} /></button>
      <button type="button" className="camera-shutter" disabled={state !== 'live'} style={{ '--limit': `${STORY_SECONDS}s` } as CSSProperties} aria-label={t`Tomar foto. Mantén presionado para grabar hasta ${STORY_SECONDS} segundos`} onPointerDown={down} onPointerMove={slide} onPointerUp={() => up(false)} onPointerCancel={() => up(true)} onContextMenu={(event) => event.preventDefault()} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); snap(); } }}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>
      <span />
      <button type="button" className="media-round" aria-label="Cambiar de cámara" onClick={() => { workoutHaptics.tap(); setFacing((current) => current === 'user' ? 'environment' : 'user'); }}><IonIcon icon={cameraReverseOutline} /></button></footer>}
  </div>;
}
