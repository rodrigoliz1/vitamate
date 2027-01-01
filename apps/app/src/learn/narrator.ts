import { useEffect, useSyncExternalStore } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { uiLanguage } from '@vitamate/domain';

type State = 'stopped' | 'playing' | 'paused' | 'ended';
interface Update { state: State; index: number }
interface NarratorPlugin {
  play(options: { parts: string[]; from: number; speed: number; language: string; title: string }): Promise<void>;
  pause(): Promise<void>; resume(): Promise<void>; stop(): Promise<void>;
  seek(options: { index: number }): Promise<void>; speed(options: { value: number }): Promise<void>;
  warm(options: { language: string; texts: string[]; slow: string[]; hold: boolean }): Promise<void>; release(options: { now: boolean }): Promise<void>; say(options: { text: string; language: string; slow: boolean }): Promise<void>; hush(): Promise<void>;
  tune(options: { name: string; base64: string; rate: number }): Promise<void>; chime(options: { name: string }): Promise<void>;
  addListener(event: 'narrator', listener: (update: Update) => void): Promise<PluginListenerHandle>;
}
const Native = registerPlugin<NarratorPlugin>('Narrator');
const native = Capacitor.getPlatform() === 'ios';
export const canNarrate = native || (typeof window !== 'undefined' && 'speechSynthesis' in window);

let now: Update = { state: 'stopped', index: 0 };
const watchers = new Set<() => void>();
const set = (next: Update) => { now = next; watchers.forEach((tell) => tell()); };
let listening = false;

// En la web lee el navegador, un párrafo a la vez: Chrome corta los textos largos.
let parts: string[] = [];
let speed = 1;
let language = 'es-MX';
let turn = 0;
function speakWeb(index: number): void {
  turn += 1;
  const mine = turn;
  window.speechSynthesis.cancel();
  if (index >= parts.length) { set({ state: 'ended', index: parts.length - 1 }); return; }
  const utterance = new SpeechSynthesisUtterance(parts[index]);
  utterance.lang = language;
  const voices = window.speechSynthesis.getVoices();
  utterance.voice = voices.find(({ lang }) => lang.replace('_', '-') === language) ?? voices.find(({ lang }) => lang.startsWith(language.slice(0, 2))) ?? null;
  utterance.rate = speed;
  utterance.onend = () => { if (mine === turn && now.state === 'playing') speakWeb(index + 1); };
  utterance.onerror = () => { if (mine === turn) set({ state: 'stopped', index }); };
  window.speechSynthesis.speak(utterance);
  set({ state: 'playing', index });
}

export const narrator = {
  async play(list: string[], from: number, title: string, rate: number, voice?: string): Promise<void> {
    parts = list; speed = rate; language = voice ?? (uiLanguage() === 'en' ? 'en-US' : 'es-MX');
    if (!native) { speakWeb(from); return; }
    turn += 1;
    const mine = turn;
    if (!listening) { listening = true; await Native.addListener('narrator', set); }
    if (mine !== turn) return; // Se detuvo o se pidió otra lectura mientras tanto.
    await Native.play({ parts, from, speed, language, title });
  },
  pause(): void { if (native) void Native.pause(); else { window.speechSynthesis.pause(); set({ ...now, state: 'paused' }); } },
  resume(): void { if (native) void Native.resume(); else { window.speechSynthesis.resume(); set({ ...now, state: 'playing' }); } },
  seek(index: number): void { const next = Math.min(Math.max(0, index), parts.length - 1); if (native) void Native.seek({ index: next }); else speakWeb(next); },
  speed(value: number): void { speed = value; if (native) void Native.speed({ value }); else if (now.state === 'playing') speakWeb(now.index); },
  stop(): void { void narrator.silence().catch(() => undefined); },
  /** Detiene la voz y espera a que calle de verdad. En el iPhone siempre se pide: el aviso de que empezó puede venir en camino. */
  async silence(): Promise<void> {
    turn += 1;
    if (native) { await Native.stop(); return; }
    if (!canNarrate || now.state === 'stopped') return;
    window.speechSynthesis.cancel(); set({ state: 'stopped', index: now.index });
  },
};
const subscribe = (tell: () => void) => { watchers.add(tell); return () => { watchers.delete(tell); }; };
export function useNarrator(): Update {
  const value = useSyncExternalStore(subscribe, () => now);
  useEffect(() => () => narrator.stop(), []);
  return value;
}

// En la web, la voz guardada en el equipo contesta antes que la que viene de internet.
const webVoices = new Map<string, SpeechSynthesisVoice | null>();
function webVoice(wanted: string): SpeechSynthesisVoice | null {
  const known = webVoices.get(wanted);
  if (known) return known;
  const all = window.speechSynthesis.getVoices(), code = (voice: SpeechSynthesisVoice) => voice.lang.replace('_', '-');
  const same = all.filter((voice) => code(voice) === wanted), near = all.filter((voice) => code(voice).startsWith(wanted.slice(0, 2)) && code(voice) !== 'zh-HK');
  const found = same.find(({ localService }) => localService) ?? near.find(({ localService }) => localService) ?? same[0] ?? near[0] ?? null;
  if (found) webVoices.set(wanted, found);
  return found;
}

/** En una llamada el audio es de quienes hablan. */
let lent = false;
/** Lo que la pantalla tenía abierto: al colgar se recupera. */
let wanted: { language: string; texts: string[]; slow: string[]; hold: boolean } | null = null;

/** Frases sueltas de VitaLingo. En el iPhone ya están convertidas en sonido cuando se tocan. */
export const quickVoice = {
  /** Prepara lo que se va a oír. Con `hold` el audio se queda abierto hasta `release`. */
  warm(voice: string, texts: string[] = [], slow: string[] = [], hold = false): void {
    if (!native) { if (canNarrate) webVoice(voice); return; }
    if (hold) wanted = { language: voice, texts, slow, hold };
    void Native.warm({ language: voice, texts, slow, hold: hold && !lent }).catch(() => undefined);
  },
  lend(on: boolean): void { lent = on; if (!native) { if (on) quickVoice.hush(); return; } if (on) { void Native.hush().catch(() => undefined); void Native.release({ now: true }).catch(() => undefined); } else if (wanted) void Native.warm(wanted).catch(() => undefined); },
  say(text: string, voice: string, slow: boolean): void {
    if (lent) return;
    if (native) { void Native.say({ text, language: voice, slow }).catch(() => undefined); return; }
    if (now.state === 'playing' || now.state === 'paused') narrator.stop();
    const speech = window.speechSynthesis, utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice; utterance.voice = webVoice(voice); utterance.rate = slow ? .5 : 1;
    // Cancelar sin que haya nada sonando retrasa la siguiente frase en Chrome.
    if (speech.speaking || speech.pending) speech.cancel();
    speech.resume();
    speech.speak(utterance);
  },
  hush(): void { if (native) void Native.hush().catch(() => undefined); else if (canNarrate) { narrator.stop(); window.speechSynthesis.cancel(); } },
  release(): void { wanted = null; if (native) void Native.release({ now: false }).catch(() => undefined); },
};

/** Los efectos salen por el mismo motor que la voz: el de la web se queda mudo cuando la voz toma el audio. */
export const nativeChimes = native ? {
  tune: (name: string, base64: string, rate: number) => Native.tune({ name, base64, rate }),
  chime: (name: string) => Native.chime({ name }),
} : null;
