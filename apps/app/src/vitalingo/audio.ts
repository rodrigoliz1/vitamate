/** La voz del iPhone dice las frases; para hablar, se graba unos segundos y se escucha en el servidor. */
import { LINGO_LANGS, type LingoLang } from '@vitamate/domain/lingo';
import { canNarrate, narrator } from '../learn/narrator';
import { toWav } from '../media/voice';

export const canSay = canNarrate;
export function say(text: string, lang: LingoLang, slow = false): void {
  if (canNarrate) void narrator.play([text], 0, 'VitaLingo', slow ? 0.35 : 0.9, LINGO_LANGS[lang].voice).catch(() => undefined);
}
export const hush = () => narrator.stop();

export const canRecord = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices) && typeof MediaRecorder !== 'undefined';
export async function record(maxSeconds = 8): Promise<{ stop(): void; audio: Promise<string> }> {
  narrator.stop();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
  const audio = new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(stop, maxSeconds * 1_000);
    recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
    recorder.onstop = () => {
      window.clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      toWav(new Blob(parts, { type: recorder.mimeType })).then((wav) => wav.arrayBuffer()).then((buffer) => {
        const bytes = new Uint8Array(buffer);
        let text = '';
        for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768));
        resolve(btoa(text));
      }).catch(reject);
    };
  });
  recorder.start();
  return { stop, audio };
}
