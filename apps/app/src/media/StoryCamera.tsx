import { useRef, type CSSProperties } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { cameraOutline, cameraReverseOutline, closeOutline, imagesOutline, textOutline, videocamOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { STORY_SECONDS, t } from '@vitamate/domain';
import { StageFrame, useStage } from './Stage';
import { useLiveCamera, useShutter } from './useLiveCamera';

export type StartFrom = 'photos' | 'camera' | 'video';

/** Toca para foto, mantén para video. Si no hay cámara en vivo se usa la del sistema. */
export function StoryCamera({ onPhoto, onVideo, onPick, onText, onClose, error }: { onPhoto(photo: HTMLCanvasElement): void; onVideo(file: Blob, flip: boolean, zoom: number): void; onPick(from: StartFrom): void; onText(): void; onClose(): void; error: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const size = useStage(holder);
  const frame = useRef<HTMLDivElement>(null);
  const camera = useLiveCamera({ frame, seconds: STORY_SECONDS, onPhoto, onVideo });
  const { video, state, facing, silent, recording, lens, zoom, zoomTo, canRecord } = camera;
  const shutter = useShutter(camera, () => void camera.snap());

  return <div className="studio is-camera"><div className="studio-stage" ref={holder}><StageFrame frameRef={frame} size={size} className="is-dark is-zoomable">
    <video ref={video} className={`camera-live${facing === 'user' ? ' is-mirrored' : ''}${state === 'live' ? ' is-on' : ''}`} style={lens.own || zoom === 1 ? undefined : { scale: String(zoom) }} muted playsInline autoPlay />
    {state === 'opening' && <IonSpinner />}
    {state === 'none' && <div className="camera-start"><h2>Tu historia</h2><p>Se ve 24 horas y luego queda en tu archivo.</p>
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
      <button type="button" className="camera-shutter" disabled={state !== 'live'} style={{ '--limit': `${STORY_SECONDS}s` } as CSSProperties} aria-label={t`Tomar foto. Mantén presionado para grabar hasta ${STORY_SECONDS} segundos`} {...shutter}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /></svg><i /></button>
      <span />
      <button type="button" className="media-round" aria-label="Cambiar de cámara" onClick={camera.turn}><IonIcon icon={cameraReverseOutline} /></button></footer>}
  </div>;
}
