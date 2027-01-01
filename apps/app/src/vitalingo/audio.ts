/** La voz del teléfono dice las frases, y el propio teléfono escucha las que dice la persona. */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { LINGO_LANGS, lingoItem, lingoPieces, lingoTokens, type LingoCourseId, type LingoExercise, type LingoLang } from '@vitamate/domain/lingo';
import { canNarrate, quickVoice } from '../learn/narrator';
import { control, playing } from '../soul/playing';

export const canSay = canNarrate;
/** Con el micrófono abierto la voz se calla: se oiría a sí misma. */
let listening = false;
export function say(text: string, lang: LingoLang, slow = false): void { if (canNarrate && !listening) quickVoice.say(text, LINGO_LANGS[lang].voice, slow); }
export const hush = () => quickVoice.hush();
/** Pantallas que tienen el audio abierto. Al pasar de una a otra, la que se va avisa después de que la nueva ya empezó. */
const holders = new Set<object>();
/** Convierte en sonido lo que se va a oír, antes de que lo toquen. Con `holder` el audio queda abierto hasta su `release`. */
export const warm = (lang: LingoLang, texts: string[] = [], slow: string[] = [], holder?: object) => { if (holder) holders.add(holder); if (canNarrate) quickVoice.warm(LINGO_LANGS[lang].voice, unique(texts), unique(slow), holders.size > 0); };
/** Sólo la última pantalla en irse calla la voz y suelta el audio. */
export const release = (holder: object) => { if (holders.delete(holder) && !holders.size) { hush(); quickVoice.release(); } };
const unique = (texts: string[]) => [...new Set(texts.filter(Boolean))].slice(0, 160);

/** Cada palabra tal como se toca en pantalla. */
export const wordsOf = (text: string, tokens = lingoTokens(text)) => lingoPieces(text, tokens).filter(({ word }) => word >= 0).map((piece) => piece.text);

/** Todo lo que un ejercicio puede decir, de lo más a lo menos probable. */
export function lessonVoices(course: LingoCourseId, exercises: LingoExercise[]): { texts: string[]; slow: string[] } {
  const first: string[] = [], later: string[] = [], slow: string[] = [];
  for (const exercise of exercises) {
    if ('say' in exercise && exercise.say) { first.push(exercise.say); slow.push(exercise.say); later.push(...wordsOf(exercise.say, lingoItem(course, exercise.item)?.cut.to)); }
    if (exercise.type === 'picture' || exercise.type === 'blank') first.push(...exercise.options);
    if (exercise.type === 'match') first.push(...exercise.right);
    if ((exercise.type === 'bank' || exercise.type === 'listen') && exercise.toTarget) first.push(...exercise.chips);
  }
  return { texts: [...first, ...later], slow };
}

interface SpeechUpdate { text?: string; final?: boolean; level?: number; ended?: boolean }
const Speech = registerPlugin<{
  start(options: { language: string; phrase: string }): Promise<void>; stop(): Promise<void>;
  addListener(event: 'speech', listener: (update: SpeechUpdate) => void): Promise<PluginListenerHandle>;
}>('Speech');
const native = Capacitor.getPlatform() === 'ios';

interface WebResult { readonly length: number; [index: number]: { [index: number]: { transcript: string } } }
interface WebRecognition { lang: string; interimResults: boolean; continuous: boolean; start(): void; abort(): void; onresult: ((event: { results: WebResult }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null }
const Web = typeof window === 'undefined' ? undefined : ((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => WebRecognition) | undefined;
export const canListen = native || Boolean(Web);

export interface Hearing { onText(text: string): void; onLevel(level: number): void; /** Se cerró solo, o no se pudo abrir. */ onEnd(problem?: 'denied' | 'failed'): void }
/** Escucha hasta que se pida parar. Devuelve cómo detenerlo; después de eso ya no avisa nada. */
export function listen(lang: LingoLang, phrase: string, hearing: Hearing): () => void {
  if (listening) { hearing.onEnd('failed'); return () => undefined; }
  listening = true;
  let open = true;
  let drop: () => void = () => undefined;
  // El ambiente de VITASOUL se colaría en el micrófono.
  const ambience = playing.get().state === 'playing';
  if (ambience) control('pause');
  const close = () => { if (!open) return; open = false; listening = false; drop(); };
  const resume = () => { if (ambience && playing.get().state === 'paused') control('resume'); };
  const end = (problem?: 'denied' | 'failed') => { if (!open) return; close(); hearing.onEnd(problem); };
  // Tras una pausa larga el reconocimiento empieza de nuevo: se conserva lo que ya se había oído.
  let before = '', last = '';
  const heard = (text: string) => { if (!open) return; if (last.length > 6 && text.length < last.length * .5) before += ` ${last}`; last = text; hearing.onText(`${before} ${text}`.trim()); };
  hush();
  if (native) {
    let handle: PluginListenerHandle | null = null;
    drop = () => { void handle?.remove(); void Speech.stop().catch(() => undefined).then(resume); };
    void (async () => {
      try {
        handle = await Speech.addListener('speech', (update) => { if (update.level !== undefined && open) hearing.onLevel(update.level); if (update.text) heard(update.text); if (update.ended) end(); });
        if (!open) { void handle.remove(); return; }
        await Speech.start({ language: LINGO_LANGS[lang].voice, phrase });
        if (!open) void Speech.stop();
      } catch (error) { end((error as { code?: string }).code === 'DENIED' ? 'denied' : 'failed'); }
    })();
  } else {
    const web = new Web!();
    web.lang = LINGO_LANGS[lang].voice; web.interimResults = true; web.continuous = true;
    web.onresult = ({ results }) => { let text = ''; for (let index = 0; index < results.length; index += 1) text += ` ${results[index][0].transcript}`; hearing.onLevel(.4 + Math.random() * .5); heard(text.trim()); };
    web.onerror = ({ error }) => end(error === 'not-allowed' ? 'denied' : 'failed');
    web.onend = () => end();
    const timer = window.setTimeout(() => end(), 15_000);
    drop = () => { window.clearTimeout(timer); web.onend = null; web.onerror = null; web.abort(); resume(); };
    try { web.start(); } catch { end('failed'); }
  }
  return close;
}
