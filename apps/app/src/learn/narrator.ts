import { useEffect, useSyncExternalStore } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { uiLanguage } from '@vitamate/domain';

type State = 'stopped' | 'playing' | 'paused' | 'ended';
interface Update { state: State; index: number }
interface NarratorPlugin {
  play(options: { parts: string[]; from: number; speed: number; language: string; title: string }): Promise<void>;
  pause(): Promise<void>; resume(): Promise<void>; stop(): Promise<void>;
  seek(options: { index: number }): Promise<void>; speed(options: { value: number }): Promise<void>;
  warm(options: { language: string }): Promise<void>; say(options: { text: string; language: string; slow: boolean }): Promise<void>; hush(): Promise<void>;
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

/** Frases sueltas de VitaLingo: en el iPhone van por un carril propio, sin preparar la pantalla bloqueada cada vez. */
export const quickVoice = {
  warm(voice: string): void { if (native) void Native.warm({ language: voice }).catch(() => undefined); },
  say(text: string, voice: string, slow: boolean): void { if (native) void Native.say({ text, language: voice, slow }).catch(() => undefined); else void narrator.play([text], 0, 'VitaLingo', slow ? 0.5 : 1, voice); },
  hush(): void { if (native) void Native.hush().catch(() => undefined); else narrator.stop(); },
};
