import { steadyVideo } from '../media/steady';
import { useEffect, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { call as phone, cameraReverseOutline, chevronDown, lockClosed, mic, micOff, videocam, videocamOff } from 'ionicons/icons';
import { listenLive } from '../services/live';
import { registerCallPhone } from '../services/pushNotifications';
import { setNativeTheme } from '../services/nativePlatform';
import { answer, decline, flipCamera, forgetCall, hangUp, listenSystem, lookForCall, shrinkCall, toggleCamera, toggleMic, useCall, type CallView } from './calls';
import { useToast } from './page';
import { Avatar, Verified } from './ui';
import './calls.css';

const BACKUP_MS = 20_000;
const clock = (from: number, now: number) => { const seconds = Math.max(0, Math.floor((now - from) / 1_000)); const hours = Math.floor(seconds / 3_600); return `${hours ? `${hours}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}` : Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };

/** Vive sobre toda la app: una llamada puede llegar en cualquier pantalla. */
export function CallLayer({ userId }: { userId: string | null }) {
  const view = useCall();
  const [say, toast] = useToast();
  useEffect(() => {
    if (!userId) return undefined;
    const leave = listenSystem(say, registerCallPhone);
    void lookForCall();
    const stop = listenLive(({ event }) => { if (event === 'call') void lookForCall(); });
    const resume = () => { if (!document.hidden) void lookForCall(); };
    // Respaldo por si la señal en vivo no llega.
    const timer = window.setInterval(resume, BACKUP_MS);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('vitamate:native-resume', resume);
    return () => { leave(); stop(); window.clearInterval(timer); document.removeEventListener('visibilitychange', resume); window.removeEventListener('vitamate:native-resume', resume); forgetCall(); };
  }, [userId, say]);
  // Mientras suena en la pantalla del iPhone, la app no muestra otra.
  const quiet = view?.phase === 'incoming' && view.system;
  const full = Boolean(view && !view.small && !quiet);
  useEffect(() => { if (!full) return undefined; if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, [full]);
  return <>{view && !quiet && <><Sound stream={view.remote} />{view.small ? <CallPill view={view} /> : view.phase === 'incoming' ? <Incoming view={view} /> : <CallScreen view={view} say={say} />}</>}{toast}</>;
}

/** El sonido no depende de lo que se vea: sigue aunque la llamada se minimice. */
function Sound({ stream }: { stream: MediaStream | null }) {
  const element = useRef<HTMLAudioElement>(null);
  useEffect(() => { const audio = element.current; if (!audio) return; audio.srcObject = stream; if (stream) void audio.play().catch(() => undefined); }, [stream]);
  return <audio ref={element} autoPlay />;
}
function Picture({ stream, mirrored }: { stream: MediaStream | null; mirrored?: boolean }) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => { const video = element.current; if (!video) return undefined; video.srcObject = stream; if (!stream) return undefined; void video.play().catch(() => undefined); return steadyVideo(video); }, [stream]);
  return <video ref={element} className={mirrored ? 'is-mirrored' : ''} muted playsInline autoPlay />;
}

function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return undefined; setNow(Date.now()); const timer = window.setInterval(() => setNow(Date.now()), 1_000); return () => window.clearInterval(timer); }, [on]);
  return now;
}
function useStatus(view: CallView): string {
  const now = useNow(view.phase === 'live');
  if (view.phase === 'over') return view.note;
  if (view.phase === 'outgoing') return 'Llamando…';
  if (view.phase === 'connecting') return 'Conectando…';
  if (view.phase === 'weak') return 'Reconectando…';
  return view.since ? clock(view.since, now) : 'Conectando…';
}

function Incoming({ view }: { view: CallView }) {
  const { person, video } = view.call;
  return <section className="call is-incoming" role="alertdialog" aria-label={video ? 'Videollamada entrante' : 'Llamada entrante'}>
    <div className="call-who"><span className="call-face is-calling"><Avatar person={person} size={132} /></span><strong translate="no">{person.name}<Verified person={person} /></strong><p>{video ? 'Videollamada de VITAMATE' : 'Llamada de VITAMATE'}</p></div>
    <div className="call-answer"><span><button type="button" className="call-button is-red is-down" aria-label="Rechazar" onClick={decline}><IonIcon icon={phone} /></button><small>Rechazar</small></span>
      {video && <span><button type="button" className="call-button" aria-label="Contestar sin cámara" disabled={view.busy} onClick={() => void answer(false)}><IonIcon icon={videocamOff} /></button><small>Sin cámara</small></span>}
      <span><button type="button" className="call-button is-green" aria-label="Contestar" disabled={view.busy} onClick={() => void answer(video)}><IonIcon icon={video ? videocam : phone} /></button><small>Contestar</small></span></div></section>;
}

const HIDE_MS = 4_500;
function CallScreen({ view, say }: { view: CallView; say(text: string): void }) {
  const { person } = view.call;
  const status = useStatus(view);
  const live = view.phase === 'live' || view.phase === 'weak';
  const watching = live && view.peer.camera && Boolean(view.remote?.getVideoTracks().length);
  // Antes de que contesten, tu propia imagen ocupa la pantalla.
  const mirror = !live && view.camera && Boolean(view.local) && view.phase !== 'over';
  const [shown, setShown] = useState(true);
  const [touched, setTouched] = useState(0);
  useEffect(() => { setShown(true); if (!watching) return undefined; const timer = window.setTimeout(() => setShown(false), HIDE_MS); return () => window.clearTimeout(timer); }, [watching, touched, view.mic, view.camera]);
  return <section className={`call${watching || mirror ? ' has-picture' : ''}${shown ? '' : ' is-quiet'}`} role="dialog" aria-label="Llamada" onClick={(event) => { if ((event.target as Element).closest('button, .call-self')) return; if (watching && shown) setShown(false); else setTouched(touched + 1); }}>
    {watching && <div className="call-picture"><Picture stream={view.remote} /></div>}
    {mirror && <div className="call-picture"><Picture stream={view.local} mirrored={view.front} /></div>}
    <header className="call-top"><button type="button" className="media-round" aria-label="Minimizar llamada" onClick={() => shrinkCall(true)}><IonIcon icon={chevronDown} /></button><span><strong translate="no">{person.name}</strong><small role="status">{status}</small></span>{view.camera && live ? <button type="button" className="media-round" aria-label="Cambiar de cámara" disabled={view.busy} onClick={() => void flipCamera()}><IonIcon icon={cameraReverseOutline} /></button> : <i />}</header>
    {!watching && !mirror && <div className="call-who"><span className={`call-face${view.phase === 'outgoing' ? ' is-calling' : ''}`}><Avatar person={person} size={148} /></span>{live && !view.peer.mic && <p>Tiene el micrófono apagado</p>}</div>}
    {watching && !view.peer.mic && <p className="call-muted"><IonIcon icon={micOff} />Micrófono apagado</p>}
    {live && view.camera && view.local && <Self view={view} />}
    {view.phase !== 'over' && <footer className="call-controls">
      <button type="button" className={`call-button${view.camera ? ' is-on' : ''}`} aria-label={view.camera ? 'Apagar cámara' : 'Prender cámara'} aria-pressed={view.camera} disabled={view.busy || !view.local} onClick={() => void toggleCamera(say)}><IonIcon icon={view.camera ? videocam : videocamOff} /></button>
      <button type="button" className={`call-button${view.mic ? '' : ' is-on'}`} aria-label={view.mic ? 'Silenciar' : 'Activar micrófono'} aria-pressed={!view.mic} disabled={!view.local} onClick={toggleMic}><IonIcon icon={view.mic ? mic : micOff} /></button>
      <button type="button" className="call-button is-red is-down" aria-label="Colgar" onClick={() => void hangUp()}><IonIcon icon={phone} /></button></footer>}
    {!watching && <p className="call-safe"><IonIcon icon={lockClosed} />Llamada cifrada</p>}
  </section>;
}

/** Tu imagen: se arrastra y se queda en la esquina hacia donde la lanzas. */
function Self({ view }: { view: CallView }) {
  const box = useRef<HTMLDivElement>(null);
  const [corner, setCorner] = useState({ right: true, bottom: true });
  const grab = useRef<{ x: number; y: number; at: number; dx: number; dy: number; vx: number; vy: number } | null>(null);
  const move = (dx: number, dy: number) => { if (box.current) box.current.style.translate = `${dx}px ${dy}px`; };
  const up = () => {
    const held = grab.current;
    const element = box.current;
    grab.current = null;
    if (!held || !element) return;
    const before = element.getBoundingClientRect();
    const next = { right: before.left + before.width / 2 + held.vx * .16 > window.innerWidth / 2, bottom: before.top + before.height / 2 + held.vy * .16 > window.innerHeight / 2 };
    setCorner(next);
    // Sale desde donde se soltó hacia su nueva esquina.
    requestAnimationFrame(() => {
      move(0, 0);
      const after = element.getBoundingClientRect();
      element.animate([{ translate: `${before.left - after.left}px ${before.top - after.top}px` }, { translate: '0 0' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 420, easing: 'cubic-bezier(.22, 1.18, .36, 1)' });
    });
  };
  return <div ref={box} className={`call-self${corner.right ? ' is-right' : ''}${corner.bottom ? ' is-bottom' : ''}`}
    onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); grab.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, dx: 0, dy: 0, vx: 0, vy: 0 }; }}
    onPointerMove={(event) => { const held = grab.current; if (!held) return; const dx = event.clientX - held.x; const dy = event.clientY - held.y; const time = Math.max(1, event.timeStamp - held.at) / 1_000; Object.assign(held, { vx: (dx - held.dx) / time, vy: (dy - held.dy) / time, dx, dy, at: event.timeStamp }); move(dx, dy); }} onPointerUp={up} onPointerCancel={up}><Picture stream={view.local} mirrored={view.front} /></div>;
}

function CallPill({ view }: { view: CallView }) {
  const status = useStatus(view);
  return <button type="button" className="call-pill" aria-label="Volver a la llamada" onClick={() => shrinkCall(false)}><IonIcon icon={view.camera ? videocam : phone} /><span translate="no">{view.call.person.name}</span><b>{status}</b></button>;
}
