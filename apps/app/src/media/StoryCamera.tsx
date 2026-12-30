import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { cameraOutline, cameraReverseOutline, closeOutline, imagesOutline, textOutline, videocamOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { STORY_SECONDS, t } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { StageFrame, useStage } from './Stage';

const HOLD_MS = 280;
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
const recordType = () => typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((type) => MediaRecorder.isTypeSupported(type));
export type StartFrom = 'photos' | 'camera' | 'video';

/** Toca para foto, mantén para video. Si no hay cámara en vivo se usa la del sistema. */
export function StoryCamera({ onPhoto, onVideo, onPick, onText, onClose, error }: { onPhoto(photo: HTMLCanvasElement): void; onVideo(file: Blob, flip: boolean): void; onPick(from: StartFrom): void; onText(): void; onClose(): void; error: string }) {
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
        await video.current.play().catch(() => undefined);
        return setState('live');
      })
      .catch(() => { if (active) setState('none'); });
    const element = video.current;
    return () => { active = false; stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; if (element) element.srcObject = null; };
  }, [facing]);

  const snap = () => {
    const live = video.current;
    if (!live?.videoWidth) return;
    // Se guarda lo que se veía: el mismo recorte 9:16 y, con la cámara frontal, en espejo.
    const height = Math.min(live.videoHeight, live.videoWidth * 16 / 9);
    const width = height * 9 / 16;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const context = canvas.getContext('2d');
    if (!context) return;
    if (facing === 'user') { context.translate(canvas.width, 0); context.scale(-1, 1); }
    context.drawImage(live, (live.videoWidth - width) / 2, (live.videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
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
    next.onstop = () => { setRecording(false); if (performance.now() - started < 600 || !chunks.length) snap(); else onVideo(new Blob(chunks, { type: 'video/mp4' }), facing === 'user'); };
    recorder.current = next;
    next.start();
    workoutHaptics.set();
    setRecording(true);
    timer.current = window.setTimeout(finish, STORY_SECONDS * 1_000 - 300);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { const leave = () => { if (document.hidden) finish(); }; document.addEventListener('visibilitychange', leave); return () => document.removeEventListener('visibilitychange', leave); }, [finish]);
  const canRecord = state === 'live' && Boolean(recordType());
  const down = (event: React.PointerEvent) => { event.currentTarget.setPointerCapture(event.pointerId); window.clearTimeout(timer.current); if (canRecord) timer.current = window.setTimeout(record, HOLD_MS); };
  const up = (cancelled: boolean) => { if (recorder.current?.state === 'recording') return finish(); window.clearTimeout(timer.current); if (!cancelled) snap(); return undefined; };

  return <div className="studio is-camera"><div className="studio-stage" ref={holder}><StageFrame size={size} className="is-dark">
    <video ref={video} className={`camera-live${facing === 'user' ? ' is-mirrored' : ''}${state === 'live' ? ' is-on' : ''}`} muted playsInline autoPlay />
    {state === 'opening' && <IonSpinner />}
    {state === 'none' && <div className="camera-start"><h2>Tu historia</h2><p>Dura 24 horas y luego desaparece.</p>
      <button type="button" onClick={() => onPick('photos')}><IonIcon icon={imagesOutline} />Elegir foto o video</button>
      {(Capacitor.isNativePlatform() || matchMedia('(pointer: coarse)').matches) && <><button type="button" onClick={() => onPick('camera')}><IonIcon icon={cameraOutline} />Tomar foto</button><button type="button" onClick={() => onPick('video')}><IonIcon icon={videocamOutline} />Grabar video</button></>}
      <button type="button" onClick={onText}><IonIcon icon={textOutline} />Escribir</button></div>}
    {error && <p className="studio-note" role="alert">{error}</p>}
    {state === 'live' && !recording && !error && <p className="camera-hint">{canRecord ? silent ? 'Toca para foto. Mantén para video sin sonido.' : 'Toca para foto. Mantén para video.' : 'Toca para tomar la foto.'}</p>}
  </StageFrame></div>
    <div className="studio-top"><button type="button" className="media-round" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div>
    {state !== 'none' && <footer className={`camera-bar${recording ? ' is-recording' : ''}`}>
      <button type="button" className="media-round" aria-label="Elegir foto o video" onClick={() => onPick('photos')}><IonIcon icon={imagesOutline} /></button>
      <button type="button" className="media-round" aria-label="Escribir" onClick={onText}><IonIcon icon={textOutline} /></button>
      <button type="button" className="camera-shutter" disabled={state !== 'live'} style={{ '--limit': `${STORY_SECONDS}s` } as CSSProperties} aria-label={t`Tomar foto. Mantén presionado para grabar hasta ${STORY_SECONDS} segundos`} onPointerDown={down} onPointerUp={() => up(false)} onPointerCancel={() => up(true)} onContextMenu={(event) => event.preventDefault()} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); snap(); } }}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>
      <span />
      <button type="button" className="media-round" aria-label="Cambiar de cámara" onClick={() => { workoutHaptics.tap(); setFacing((current) => current === 'user' ? 'environment' : 'user'); }}><IonIcon icon={cameraReverseOutline} /></button></footer>}
  </div>;
}
