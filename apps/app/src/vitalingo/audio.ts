/** La voz del iPhone dice las frases; para hablar, se graba unos segundos y se escucha en el servidor. */
import { LINGO_LANGS, type LingoLang } from '@vitamate/domain/lingo';
import { canNarrate, narrator } from '../learn/narrator';
import { control, playing } from '../soul/playing';
import { toWav } from '../media/voice';

export const canSay = canNarrate;
/** Con el micrófono abierto la voz se calla: se oiría en la grabación. */
let recording = false;
export function say(text: string, lang: LingoLang, slow = false): void {
  if (canNarrate && !recording) void narrator.play([text], 0, 'VitaLingo', slow ? 0.5 : 1, LINGO_LANGS[lang].voice).catch(() => undefined);
}
export const hush = () => narrator.stop();

export const canRecord = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices) && typeof MediaRecorder !== 'undefined';
export async function record(maxSeconds = 8): Promise<{ stop(): void; audio: Promise<string> }> {
  if (recording) throw new Error('busy');
  recording = true;
  let stream: MediaStream | null = null;
  let ambience = false;
  const close = () => {
    recording = false;
    stream?.getTracks().forEach((track) => track.stop());
    if (ambience && playing.get().state === 'paused') control('resume');
    ambience = false;
  };
  try {
    await narrator.silence().catch(() => undefined);
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    // El ambiente de VITASOUL se colaría en la grabación.
    ambience = playing.get().state === 'playing';
    if (ambience) control('pause');
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    const audio = new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(stop, maxSeconds * 1_000);
      recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
      // Tras un error, el navegador también avisa que terminó.
      recorder.onstop = () => {
        window.clearTimeout(timer);
        close();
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
  } catch (error) { close(); throw error; }
}
