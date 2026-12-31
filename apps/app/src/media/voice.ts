import { useCallback, useEffect, useRef, useState } from 'react';
import { useIonViewWillLeave } from '@ionic/react';
import { t, voicePeaks, type VoiceNote } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { plainFetch } from '../services/video';
import { workoutHaptics } from '../services/workoutActivity';

export interface Recording { blob: Blob; kind: 'm4a' | 'wav'; url: string; seconds: number; peaks: number[] }
const NATIVE = 'audio/mp4;codecs=mp4a.40.2';
const LEVEL_MS = 70;
const HOLD_MS = 350;
const CANCEL_PX = 90;

/** WAV de 16 kHz en un canal: lo abre cualquier teléfono, venga del navegador que venga. */
export async function toWav(blob: Blob): Promise<Blob> {
  const context = new OfflineAudioContext(1, 1, 16_000);
  const sound = await context.decodeAudioData(await blob.arrayBuffer());
  const render = new OfflineAudioContext(1, Math.max(1, Math.ceil(sound.duration * 16_000)), 16_000);
  const source = render.createBufferSource();
  source.buffer = sound;
  source.connect(render.destination);
  source.start();
  const samples = (await render.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at: number, text: string) => [...text].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 16_000, true); view.setUint32(28, 32_000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 32_767, true));
  return new Blob([view], { type: 'audio/wav' });
}

export async function uploadVoice({ blob, kind, seconds, peaks }: Recording): Promise<VoiceNote> {
  const ticket = await networkApi.voiceTicket(kind);
  const answer = await plainFetch(ticket.url, { method: 'PUT', headers: { 'content-type': kind === 'wav' ? 'audio/wav' : 'audio/mp4' }, body: blob }).catch(() => null);
  if (!answer?.ok) throw new Error('No pudimos subir tu nota de voz. Revisa tu conexión e inténtalo de nuevo.');
  return { clip: ticket.path, seconds, peaks };
}

const micError = (reason: unknown) => reason instanceof DOMException && reason.name === 'NotAllowedError' ? 'Permite el acceso al micrófono para VITAMATE en Ajustes.' : 'No pudimos usar el micrófono. Inténtalo de nuevo.';

/**
 * Mantener presionado graba y al soltar se manda; un toque corto deja la grabación corriendo.
 * Mientras se mantiene, deslizar a la izquierda la cancela.
 */
export function useVoiceNote({ limit, onDone, onError }: { limit: number; onDone(recording: Recording): void; onError(text: string): void }) {
  const [state, setState] = useState<{ held: boolean; seconds: number; levels: number[]; pull: number } | null>(null);
  const session = useRef<{ recorder: MediaRecorder; stream: MediaStream; context: AudioContext; timer: number; levels: number[]; from: number; send: boolean } | null>(null);
  const starting = useRef(false);
  const wanted = useRef(true);
  const holding = useRef(false);
  const latest = useRef({ onDone, onError });
  latest.current = { onDone, onError };

  const end = useCallback((send: boolean) => {
    wanted.current = false;
    const current = session.current;
    if (!current) return;
    current.send = send;
    session.current = null;
    window.clearInterval(current.timer);
    if (current.recorder.state !== 'inactive') current.recorder.stop();
    setState(null);
  }, []);

  const start = useCallback(async () => {
    if (starting.current || session.current) return;
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') { latest.current.onError('Este navegador no puede grabar audio.'); return; }
    starting.current = true;
    wanted.current = true;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      // Si en lo que respondía el permiso la persona ya se fue, no se graba nada.
      if (!wanted.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      const native = MediaRecorder.isTypeSupported(NATIVE) && !('userAgentData' in navigator);
      const recorder = new MediaRecorder(stream, { ...(native ? { mimeType: NATIVE } : {}), audioBitsPerSecond: 48_000 });
      const context = new AudioContext();
      void context.resume().catch(() => undefined);
      const meter = context.createAnalyser();
      meter.fftSize = 1_024;
      context.createMediaStreamSource(stream).connect(meter);
      const wave = new Float32Array(meter.fftSize);
      const parts: Blob[] = [];
      const levels: number[] = [];
      const current = { recorder, stream, context, levels, from: performance.now(), send: false, timer: 0 };
      recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
      recorder.onstop = () => {
        const seconds = Math.min(limit, Math.round((performance.now() - current.from) / 100) / 10);
        current.stream.getTracks().forEach((track) => track.stop());
        void context.close().catch(() => undefined);
        if (session.current === current) { session.current = null; window.clearInterval(current.timer); setState(null); }
        if (!current.send) return;
        if (seconds < .7) { latest.current.onError('Mantén presionado el micrófono para grabar.'); return; }
        void (async () => {
          const raw = new Blob(parts, { type: 'audio/mp4' });
          const blob = native ? raw : await toWav(raw);
          latest.current.onDone({ blob, kind: native ? 'm4a' : 'wav', url: URL.createObjectURL(blob), seconds, peaks: voicePeaks(levels) });
        })().catch(() => latest.current.onError('No pudimos preparar tu nota de voz. Inténtalo de nuevo.'));
      };
      // Otra app o una llamada puede quitar el micrófono: se manda nada y se avisa.
      stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (session.current === current) { end(false); latest.current.onError('Se interrumpió la grabación.'); } });
      recorder.start(1_000);
      session.current = current;
      workoutHaptics.tap();
      setState((before) => ({ held: before?.held ?? holding.current, seconds: 0, levels: [], pull: 0 }));
      current.timer = window.setInterval(() => {
        meter.getFloatTimeDomainData(wave);
        levels.push(Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length));
        const seconds = (performance.now() - current.from) / 1_000;
        if (seconds >= limit) { end(true); return; }
        setState((before) => before && { ...before, seconds, levels: levels.slice(-48) });
      }, LEVEL_MS);
    } catch (reason) {
      stream?.getTracks().forEach((track) => track.stop());
      latest.current.onError(micError(reason));
    } finally { starting.current = false; }
  }, [limit, end]);

  const press = useCallback((event: React.PointerEvent) => {
    event.preventDefault();
    if (session.current || starting.current) return;
    const { clientX: x, timeStamp } = event;
    let pull = 0;
    holding.current = true;
    void start();
    const move = (next: PointerEvent) => {
      pull = Math.max(0, x - next.clientX);
      setState((before) => before && { ...before, pull: Math.min(1, pull / CANCEL_PX) });
      if (pull >= CANCEL_PX) { stop(); workoutHaptics.tap(); end(false); }
    };
    const up = (next: PointerEvent) => {
      stop();
      if (session.current && next.type === 'pointerup' && next.timeStamp - timeStamp >= HOLD_MS) end(true);
      else setState((before) => before && { ...before, held: false, pull: 0 });
    };
    const stop = () => { holding.current = false; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, [start, end]);
  useEffect(() => {
    const hidden = () => { if (document.hidden) end(false); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); end(false); };
  }, [end]);
  useIonViewWillLeave(() => end(false));
  return { recording: state, start, press, send: () => end(true), cancel: () => end(false) };
}

export const timeText = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const voiceLabel = (seconds: number): string => t`Nota de voz de ${timeText(seconds)}`;

// ---------- Escuchar ----------

let playing: HTMLAudioElement | null = null;
/** Una nota a la vez. El archivo se pide hasta que se toca, y otra vez si su enlace venció. */
export function useVoicePlayer(note: VoiceNote, link?: () => Promise<string>) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'failed'>('idle');
  const [at, setAt] = useState(0);
  const [rate, setRate] = useState(1);
  const source = useRef({ link, clip: note.clip });
  source.current = { link, clip: note.clip };
  useIonViewWillLeave(() => audio.current?.pause());
  useEffect(() => () => { audio.current?.pause(); if (playing === audio.current) playing = null; }, []);
  const open = async (): Promise<HTMLAudioElement> => {
    if (audio.current && !audio.current.error) return audio.current;
    const element = audio.current ?? new Audio();
    audio.current = element;
    element.preload = 'auto';
    // El primer toque abre el permiso de sonido aunque el enlace tarde en llegar.
    element.src = source.current.link ? await source.current.link() : source.current.clip;
    element.ontimeupdate = () => setAt(element.currentTime);
    element.onplaying = () => setState('playing');
    element.onwaiting = () => setState('loading');
    element.onpause = () => setState('idle');
    element.onended = () => { element.currentTime = 0; setAt(0); setState('idle'); };
    element.onerror = () => setState('failed');
    return element;
  };
  const toggle = async () => {
    if (state === 'playing') { audio.current?.pause(); return; }
    setState('loading');
    try {
      const element = await open();
      if (playing && playing !== element) playing.pause();
      playing = element;
      element.playbackRate = rate;
      await element.play();
    } catch (reason) { if (!(reason instanceof DOMException && reason.name === 'AbortError')) setState('failed'); }
  };
  const seek = (ratio: number) => { const next = Math.max(0, Math.min(.995, ratio)) * note.seconds; setAt(next); if (audio.current) audio.current.currentTime = next; else void open().then((element) => { element.currentTime = next; }, () => undefined); };
  const speed = () => { const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; setRate(next); if (audio.current) audio.current.playbackRate = next; };
  return { state, at, rate, toggle, seek, speed };
}
