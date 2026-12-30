// Compone las pistas y deja los archivos listos para subir. Uso: node music/build.mjs [id...]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { RATE, wav } from './synth.mjs';
import { render, TRACKS } from './tracks.mjs';

const out = fileURLToPath(new URL('./out/', import.meta.url));
if (!isMainThread) {
  const track = TRACKS.find(({ id }) => id === workerData);
  const { sides, seconds, hook } = render(track);
  const raw = `${out}${track.id}.wav`;
  writeFileSync(raw, wav(sides));
  execFileSync('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '128000', '-s', '2', raw, `${out}${track.id}.m4a`]);
  // Silueta del volumen para el recorte, y medidas para revisar la mezcla sin oírla.
  const [l, r] = sides; const count = 96; const step = Math.floor(l.length / count); const peaks = [];
  for (let k = 0; k < count; k += 1) { let sum = 0; for (let i = 0; i < step; i += 1) sum += l[k * step + i] ** 2 + r[k * step + i] ** 2; peaks.push(Math.sqrt(sum / step / 2)); }
  const top = Math.max(...peaks); let peak = 0; let bad = 0; let mid = 0; let side = 0; const bands = [0, 0, 0, 0]; const low = [0, 0, 0];
  for (let i = 0; i < l.length; i += 1) { const x = (l[i] + r[i]) / 2; peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i])); if (!Number.isFinite(x)) bad += 1; mid += x * x; side += ((l[i] - r[i]) / 2) ** 2; let last = 0; [150, 1_000, 5_000].forEach((f, k) => { low[k] += (x - low[k]) * (1 - Math.exp(-2 * Math.PI * f / RATE)); bands[k] += (low[k] - last) ** 2; last = low[k]; }); bands[3] += (x - last) ** 2; }
  const total = bands.reduce((a, b) => a + b);
  parentPort.postMessage({ id: track.id, title: track.title, mood: track.mood, bpm: track.bpm, seconds: Math.round(seconds * 10) / 10, hook: Math.round(hook * 1_000) / 1_000, peaks: peaks.map((v) => Math.max(4, Math.round(v / top * 100))), check: { pico: peak.toFixed(2), rms: (10 * Math.log10(mid / l.length)).toFixed(1), estereo: (side / mid).toFixed(2), bandas: bands.map((v) => Math.round(v / total * 100)).join('/'), malos: bad } });
} else {
  const wanted = process.argv.slice(2);
  const list = TRACKS.filter(({ id }) => !wanted.length || wanted.includes(id));
  mkdirSync(out, { recursive: true });
  const done = []; const queue = [...list];
  const run = async () => { for (let track = queue.shift(); track; track = queue.shift()) done.push(await new Promise((resolve, reject) => { const worker = new Worker(new URL(import.meta.url), { workerData: track.id }); worker.once('message', resolve); worker.once('error', reject); })); };
  await Promise.all([run(), run(), run(), run(), run()]);
  for (const { id, check, seconds } of done) console.log(id.padEnd(18), `${seconds}s`, JSON.stringify(check));
  if (!wanted.length) { writeFileSync(new URL('./catalog.json', import.meta.url), `${JSON.stringify(TRACKS.map(({ id }) => { const { check: _check, ...track } = done.find((item) => item.id === id); return track; }), null, 1).replace(/\n\s+(\d+,?)/g, '$1').replace(/(\d)\n\s+\]/g, '$1]')}\n`); for (const { id } of list) rmSync(`${out}${id}.wav`); }
}
