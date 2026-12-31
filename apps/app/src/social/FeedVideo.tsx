import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Capacitor } from '@capacitor/core';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { play, volumeHigh, volumeHighOutline, volumeMute, volumeMuteOutline } from 'ionicons/icons';
import { REEL_LENGTHS, REEL_SECONDS, t } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { setQuiet, useCovered, useQuiet } from '../media/music';
import { Trim } from '../media/StoryStudio';
import { grabFrames, uploadVideo, type VideoClip } from '../services/video';
import { stableUrl, uploadPhoto } from './data';
import { SheetFrame, useSubmit } from './ui';

/** Video del inicio: corre sin sonido cuando se ve completo y se detiene al salir de la pantalla. */
export function FeedVideo({ src, poster, seconds, ratio, music, onPlaying, onOpen, onDoubleTap }: { src: string; poster?: string; seconds?: number; ratio?: number | null; music?: boolean; onPlaying?(playing: boolean): void; /** Verlo a pantalla completa. */ onOpen?(): void; onDoubleTap?(origin: { x: number; y: number }): void }) {
  const player = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const quiet = useQuiet();
  const covered = useCovered();
  // Con música, el sonido del video no se oye: suena la pista.
  const muted = quiet || Boolean(music);
  const latest = useRef({ muted, covered });
  latest.current = { muted, covered };
  const check = useRef<() => void>(() => undefined);
  const [left, setLeft] = useState(seconds ?? 0);
  const stopped = useRef(reducedMotion());
  const tap = useRef({ at: 0, timer: 0 });
  useEffect(() => {
    const element = player.current;
    if (!element) return undefined;
    let shown = false;
    const run = () => {
      if (!shown || document.hidden || stopped.current || latest.current.covered) { element.pause(); return; }
      element.muted = latest.current.muted;
      void element.play().catch(() => { element.muted = true; if (!latest.current.muted) setQuiet(true); void element.play().catch(() => undefined); });
    };
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setNear(true); shown = entry.intersectionRatio > .6; run(); }, { threshold: [0, .6, .61] });
    check.current = run;
    watch.observe(element);
    document.addEventListener('visibilitychange', run);
    return () => { watch.disconnect(); document.removeEventListener('visibilitychange', run); element.pause(); };
  }, [near]);
  useEffect(() => { if (player.current) player.current.muted = muted; check.current(); }, [muted, covered]);
  const toggle = () => {
    const element = player.current;
    if (!element) return;
    stopped.current = !element.paused;
    if (stopped.current) element.pause(); else void element.play().catch(() => undefined);
  };
  const press = (event: React.MouseEvent) => {
    const now = Date.now();
    window.clearTimeout(tap.current.timer);
    if (now - tap.current.at < 300) { tap.current.at = 0; onDoubleTap?.({ x: event.clientX, y: event.clientY }); return; }
    tap.current = { at: now, timer: window.setTimeout(onOpen ?? toggle, onDoubleTap ? 300 : 0) };
  };
  return <div className="post-photos post-video" style={{ '--ratio': Math.max(.8, ratio ?? 1) } as CSSProperties}>
    <video ref={player} src={near ? stableUrl(src) : undefined} poster={poster ? stableUrl(poster) : undefined} muted={muted} loop playsInline preload={near ? 'metadata' : 'none'} onClick={press} onPlay={() => { setPlaying(true); onPlaying?.(true); }} onPause={() => { setPlaying(false); onPlaying?.(false); }} onTimeUpdate={(event) => { const { duration, currentTime } = event.currentTarget; if (Number.isFinite(duration)) setLeft(Math.max(0, duration - currentTime)); }} />
    {!playing && <button type="button" className="video-play" aria-label="Reproducir video" onClick={() => { stopped.current = false; setNear(true); void player.current?.play().catch(() => undefined); }}><IonIcon icon={play} /></button>}
    {left > 0 && <b className="post-count" translate="no" aria-hidden="true">{`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`}</b>}
    <button type="button" className="video-sound" aria-label={quiet ? 'Activar sonido' : 'Quitar sonido'} onClick={() => setQuiet(!quiet)}><IonIcon icon={quiet ? volumeMute : volumeHigh} /></button>
  </div>;
}

export interface ReadyVideo { video: string; poster: string; preview: string; seconds: number; ratio: number; /** El video ya recortado, para guardarlo como borrador. */ file: Blob }

/** Recortar, quitar el sonido y subir. La portada es el primer cuadro del tramo elegido. */
export function VideoDraft({ clip, onReady, onClose }: { clip: VideoClip | null; onReady(video: ReadyVideo): void; onClose(): void }) {
  return <IonModal isOpen={Boolean(clip)} onDidDismiss={onClose}>{clip && <Draft clip={clip} onReady={onReady} onClose={onClose} />}</IonModal>;
}

function Draft({ clip, onReady, onClose }: { clip: VideoClip; onReady(video: ReadyVideo): void; onClose(): void }) {
  const [cut, setCut] = useState({ start: 0, length: Math.min(REEL_SECONDS, clip.duration) });
  // En el teléfono se recorta de verdad; desde la web se sube el archivo completo.
  const native = Capacitor.isNativePlatform();
  const tooLong = !native && clip.duration > REEL_SECONDS + .5;
  const [limit, setLimit] = useState<number>(REEL_SECONDS);
  const shorten = (next: number) => { setLimit(next); setCut(({ start }) => { const length = Math.min(next, clip.duration); return { start: Math.min(start, clip.duration - length), length }; }); };
  const [muted, setMuted] = useState(false);
  const [thumbs, setThumbs] = useState<HTMLCanvasElement[]>([]);
  const { busy, error, submit } = useSubmit();
  const player = useRef<HTMLVideoElement>(null);
  const ratio = Math.min(1.91, Math.max(.5625, clip.width / clip.height));
  useEffect(() => {
    let live = true;
    void grabFrames(clip.url, Array.from({ length: 9 }, (_, index) => clip.duration * (index + .5) / 9), 200).then((next) => { if (live) setThumbs(next); }, () => undefined);
    return () => { live = false; };
  }, [clip]);
  useEffect(() => {
    const element = player.current;
    if (!element) return undefined;
    element.muted = muted || busy;
    if (busy) { element.pause(); return undefined; }
    void element.play().catch(() => { element.muted = true; void element.play().catch(() => undefined); });
    const loop = window.setInterval(() => { if (element.currentTime >= cut.start + cut.length - .04 || element.currentTime < cut.start - .3 || element.ended) { element.currentTime = cut.start; void element.play().catch(() => undefined); } }, 60);
    return () => window.clearInterval(loop);
  }, [cut, muted, busy]);
  const send = () => void submit(async () => {
    const [cover] = await grabFrames(clip.url, [cut.start + .05], 1_280);
    const preview = cover.toDataURL('image/jpeg', .84);
    const [sent, poster] = await Promise.all([uploadVideo(clip, cut.start, cut.length, muted), uploadPhoto(preview)]);
    onReady({ video: sent.path, file: sent.body, poster, preview, seconds: Math.round(cut.length * 10) / 10, ratio });
  });
  return <SheetFrame title="Tu video" onClose={onClose}>
    <div className="video-draft"><video ref={player} src={clip.url} playsInline style={{ aspectRatio: String(ratio) }} /><button type="button" className="media-round" aria-label={muted ? 'Activar sonido' : 'Quitar sonido'} aria-pressed={muted} onClick={() => setMuted(!muted)}><IonIcon icon={muted ? volumeMuteOutline : volumeHighOutline} /></button></div>
    {native ? <><div className="reel-lengths" role="group" aria-label="Duración">{REEL_LENGTHS.filter((seconds) => seconds < clip.duration || seconds === REEL_LENGTHS.find((item) => item >= clip.duration)).map((seconds) => <button key={seconds} type="button" aria-pressed={limit === seconds || (limit > clip.duration && seconds >= clip.duration)} disabled={busy} onClick={() => shorten(seconds)}>{seconds > 90 ? t`${seconds / 60} min` : t`${seconds} s`}</button>)}</div>
    <Trim max={limit} duration={clip.duration} thumbs={thumbs} value={cut} onChange={setCut} onSeek={(time) => { if (player.current) player.current.currentTime = time; }} /></> : <p className="editor-hint">{tooLong ? 'Desde la web, el video puede durar hasta 3 minutos. En la app para iPhone puedes recortarlo.' : 'Se sube el video completo. En la app para iPhone puedes recortarlo.'}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={busy || tooLong} onClick={send}>{busy ? <><IonSpinner /> Subiendo…</> : 'Usar este video'}</button></SheetFrame>;
}
