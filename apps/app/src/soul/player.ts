/** El ambiente que suena. En iPhone lo lleva la app nativa, para que siga con la pantalla apagada; en la web, Web Audio. */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { mixWav, SOUNDS, type SoundMix } from '@vitamate/domain/soul';
import { toBase64 } from '../seal/crypto';
import { playing, type PlayState } from './playing';

interface SoulSoundPlugin {
  play(options: { base64: string; title: string }): Promise<void>;
  timer(options: { seconds: number }): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  addListener(event: 'soulSound', listener: (data: { state: PlayState }) => void): Promise<PluginListenerHandle>;
}
const Native = registerPlugin<SoulSoundPlugin>('SoulSound');
const native = Capacitor.getPlatform() === 'ios';

const emit = playing.emit;
if (native) void Native.addListener('soulSound', ({ state }) => emit(state === 'stopped' ? { state, endsAt: null } : { state }));

let context: AudioContext | null = null;
let now: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
let ending: number | undefined;
const fadeOut = (seconds: number) => {
  if (!context || !now) return;
  const { source, gain } = now;
  gain.gain.cancelScheduledValues(context.currentTime);
  gain.gain.setValueAtTime(gain.gain.value, context.currentTime);
  gain.gain.linearRampToValueAtTime(0, context.currentTime + seconds);
  source.stop(context.currentTime + seconds);
};

let turn = 0;
export const sound = {
  async play(mix: SoundMix): Promise<void> {
    const mine = ++turn;
    if (!native) { context ??= new AudioContext(); void context.resume(); } // Dentro del toque, o el navegador lo calla.
    const wav = mixWav(mix);
    if (!wav) return sound.stop();
    emit({ names: SOUNDS.filter(({ id }) => (mix[id] ?? 0) > 0).map(({ name }) => name), from: window.location.pathname === '/vitasoul/sonidos' ? '/vitasoul/sonidos' : '/vitasoul/dormir' });
    if (native) { await Native.play({ base64: toBase64(wav), title: 'VITASOUL' }); return; }
    const buffer = await context!.decodeAudioData(wav.buffer);
    if (mine !== turn) return;
    fadeOut(0.5);
    const source = context!.createBufferSource();
    const gain = context!.createGain();
    source.buffer = buffer; source.loop = true;
    gain.gain.setValueAtTime(0, context!.currentTime); gain.gain.linearRampToValueAtTime(1, context!.currentTime + 0.8);
    source.connect(gain).connect(context!.destination);
    source.start();
    now = { source, gain };
    emit({ state: 'playing' });
  },
  async timer(minutes: number | null): Promise<void> {
    const seconds = (minutes ?? 0) * 60;
    emit({ endsAt: seconds ? Date.now() + seconds * 1_000 : null });
    if (native) { await Native.timer({ seconds }); return; }
    window.clearTimeout(ending);
    if (seconds) ending = window.setTimeout(() => { fadeOut(30); window.setTimeout(() => { if ((playing.get().endsAt ?? Infinity) <= Date.now() + 1_000) void sound.stop(); }, 30_000); }, (seconds - 30) * 1_000);
  },
  async pause(): Promise<void> {
    if (native) { await Native.pause(); return; }
    await context?.suspend(); emit({ state: 'paused' });
  },
  async resume(): Promise<void> {
    if (native) { await Native.resume(); return; }
    await context?.resume(); emit({ state: 'playing' });
  },
  async stop(): Promise<void> {
    turn += 1;
    window.clearTimeout(ending);
    if (native) await Native.stop().catch(() => undefined); else { fadeOut(0.6); now = null; }
    emit({ state: 'stopped', endsAt: null });
  },
};
