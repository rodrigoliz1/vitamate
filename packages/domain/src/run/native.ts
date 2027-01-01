import { LiveRun, type LiveInput } from './live.js';
import { packTrack } from './track.js';

/**
 * Entrada para el iPhone: la misma lógica que la web, cargada por RunRecorder.swift en JavaScriptCore.
 * Ahí sigue corriendo con la pantalla bloqueada, cuando la página está detenida. Entra y sale texto.
 */
let run: LiveRun | null = null;
const out = (cues: unknown[] = []) => JSON.stringify({ view: run!.view(), cues });
(globalThis as unknown as { VitaRun: unknown }).VitaRun = {
  start(config: string) { run = new LiveRun(JSON.parse(config)); return out(); },
  /** Vuelve a pasar lo guardado, sin avisos. */
  load(config: string, inputs: string) { run = new LiveRun(JSON.parse(config)); for (const input of JSON.parse(inputs) as LiveInput[]) run.input(input); return out(); },
  input(input: string) { return out(run!.input(JSON.parse(input))); },
  trace() { return JSON.stringify(run!.trace); },
  track() { return JSON.stringify(packTrack(run!.track)); },
};
