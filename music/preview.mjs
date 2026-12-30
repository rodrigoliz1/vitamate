// Muestra de las 12 pistas en un solo archivo, diez segundos de cada una.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RATE, wav } from './synth.mjs';
import { render, TRACKS } from './tracks.mjs';

const out = fileURLToPath(new URL('./out/', import.meta.url)); mkdirSync(out, { recursive: true });
const size = 10 * RATE; const sum = [0, 1].map(() => new Float32Array(size * TRACKS.length));
TRACKS.forEach((track, place) => { const { sides, hook } = render(track); const from = Math.round(hook * RATE); for (const c of [0, 1]) for (let i = 0; i < size - RATE / 4; i += 1) sum[c][place * size + i] = sides[c][from + i] * Math.min(1, i / 2_000, (size - RATE / 4 - i) / 14_000); });
writeFileSync(`${out}muestra.wav`, wav(sum));
execFileSync('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '160000', `${out}muestra.wav`, `${out}muestra-12-pistas.m4a`]);
