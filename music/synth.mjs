// Sintetizador de VITAMATE: todo el sonido nace de fórmulas, sin muestras ni grabaciones de nadie.
export const RATE = 44_100;
const TAU = Math.PI * 2;
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296; }; }

/** Sierra sin aliasing audible. */
const blep = (t, dt) => { if (t < dt) { const x = t / dt; return x + x - x * x - 1; } if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; } return 0; };

/** Filtro de estado variable (TPT): estable aunque el corte se mueva. */
class Filter {
  constructor() { this.a = 0; this.b = 0; }
  run(x, cut, q) {
    const g = Math.tan(Math.PI * Math.min(cut, RATE * .45) / RATE); const k = 1 / q;
    const h = 1 / (1 + g * (g + k)); const v3 = x - this.b;
    const band = h * (this.a + g * v3); const low = this.b + g * band;
    this.a = 2 * band - this.a; this.b = 2 * low - this.b;
    this.low = low; this.band = band; this.high = x - k * band - low;
    return low;
  }
}

export class Song {
  constructor({ bpm, seconds, seed = 1, swing = 0 }) {
    Object.assign(this, { bpm, seconds, swing, beat: 60 / bpm, rnd: random(seed) });
    this.size = Math.ceil(seconds * RATE);
    this.buses = {};
    this.kicks = [];
  }
  bus(name) { return this.buses[name] ??= [new Float32Array(this.size), new Float32Array(this.size)]; }
  /** Tiempo de un dieciseisavo, con swing. */
  at(bar, step = 0) { const odd = Math.floor(step) % 2 === 1; return (bar * 4 + step / 4 + (odd ? this.swing / 4 : 0)) * this.beat; }
  /** Escribe una voz mono en un canal con paneo de potencia constante. */
  put(bus, time, length, pan, make) {
    const [l, r] = this.bus(bus); const from = Math.round(time * RATE); const count = Math.min(Math.ceil(length * RATE), this.size - from);
    if (from < 0 || count <= 0) return;
    const gl = Math.cos((pan + 1) * Math.PI / 4); const gr = Math.sin((pan + 1) * Math.PI / 4);
    const fade = Math.min(count, 260);
    for (let i = 0; i < count; i += 1) { let v = make(i / RATE, i); if (i > count - fade) v *= (count - i) / fade; l[from + i] += v * gl; r[from + i] += v * gr; }
  }

  // ---------- Percusión ----------
  kick(t, vel = 1, { tone = 50, punch = 170, tau = .16, click = .25 } = {}) {
    this.kicks.push(t); let phase = 0;
    this.put('drums', t, tau * 4.5, 0, (s) => { phase += TAU * (tone + punch * Math.exp(-s / .028)) / RATE; return (Math.sin(phase) * Math.exp(-s / tau) * Math.min(1, s / .0012) + (this.rnd() * 2 - 1) * Math.exp(-s / .0025) * click) * vel * .95; });
  }
  snare(t, vel = 1, { tone = 188, tau = .11, bright = 5_200, pan = 0 } = {}) {
    const f = new Filter(); let phase = 0;
    this.put('drums', t, tau * 5, pan, (s) => { phase += TAU * (tone + 70 * Math.exp(-s / .012)) / RATE; f.run(this.rnd() * 2 - 1, bright, .8); return (Math.sin(phase) * Math.exp(-s / .055) * .55 + (f.band * .9 + f.high * .35) * Math.exp(-s / tau)) * vel * .62 * Math.min(1, s / .0008); });
  }
  clap(t, vel = 1, { pan = 0, tau = .1 } = {}) {
    const f = new Filter();
    this.put('drums', t, .5, pan, (s) => { const n = s < .033 ? Math.exp(-(s % .011) / .0035) : Math.exp(-(s - .033) / tau); f.run(this.rnd() * 2 - 1, 1_500, 1.3); return (f.band + f.high * .12) * n * vel * .75; });
    this.send('drums', 'verb', t, .5, .1);
  }
  hat(t, vel = 1, { open = false, pan = .15, tau } = {}) {
    const f = new Filter(); const d = tau ?? (open ? .16 : .032);
    this.put('drums', t, d * 5, pan, (s) => { f.run(this.rnd() * 2 - 1, 8_200, .9); return f.high * Math.exp(-s / d) * vel * .3 * Math.min(1, s / .0006); });
  }
  shaker(t, vel = 1, pan = -.3) { const f = new Filter(); this.put('drums', t, .11, pan, (s) => { f.run(this.rnd() * 2 - 1, 6_000, 1.2); return f.band * Math.sin(Math.min(1, s / .09) * Math.PI) ** 1.5 * vel * .34; }); }
  rim(t, vel = 1, pan = .25) { this.put('drums', t, .09, pan, (s) => (Math.sin(TAU * 1_720 * s) * .6 + Math.sin(TAU * 820 * s) * .5) * Math.exp(-s / .013) * vel * .5); }
  conga(t, midi, vel = 1, pan = -.2) { let phase = 0; const f0 = hz(midi); this.put('drums', t, .5, pan, (s) => { phase += TAU * f0 * (1 + .35 * Math.exp(-s / .014)) / RATE; return (Math.sin(phase) + .25 * Math.sin(phase * 1.58)) * Math.exp(-s / .1) * Math.min(1, s / .001) * vel * .5; }); }
  /** Güiro: raspado de cumbia. */
  guiro(t, length, vel = 1, pan = .35) { const f = new Filter(); this.put('drums', t, length, pan, (s) => { const teeth = Math.exp(-((s * (90 + 130 * s / length)) % 1) * 5); f.run((this.rnd() * 2 - 1) * teeth, 4_300, 2.2); return f.band * Math.sin(Math.min(1, s / length) * Math.PI) ** .6 * vel * .42; }); }
  crash(t, vel = 1) { const f = new Filter(); const g = new Filter(); this.put('drums', t, 2.6, -.1, (s) => { const n = this.rnd() * 2 - 1; f.run(n, 5_200, .8); g.run(n, 9_500, 2); return (f.high * .6 + g.band * .5) * Math.exp(-s / .7) * Math.min(1, s / .002) * vel * .26; }); }
  riser(t, length, vel = 1) { const f = new Filter(); this.put('fx', t, length, 0, (s) => { const k = s / length; f.run(this.rnd() * 2 - 1, 400 + 7_500 * k * k, 2.6); return f.band * k * k * vel * .26; }); }

  // ---------- Voces ----------
  /** Resta sustractiva: varias sierras desafinadas, filtro con envolvente. */
  saw(bus, t, midi, length, vel, { voices = 1, spread = .12, cut = 1_800, env = 0, decay = .25, q = .8, attack = .005, release = .08, pan = 0, square = false, width = .6, glide = 0, vibrato = 0 } = {}) {
    const total = length + release; const f0 = hz(midi); const from = glide ? hz(glide) : f0;
    for (const side of voices > 1 ? [-1, 1] : [0]) {
      const each = voices > 1 ? Math.ceil(voices / 2) : 1; const filter = new Filter();
      const osc = Array.from({ length: each }, (_, i) => ({ p: this.rnd(), d: 2 ** ((voices > 1 ? (i - (each - 1) / 2 + side * .25) / each * spread * 2 : 0) / 12) }));
      this.put(bus, t, total, Math.max(-1, Math.min(1, pan + side * width)), (s) => {
        let f = from === f0 ? f0 : f0 + (from - f0) * Math.exp(-s / .035); if (vibrato) f *= 1 + vibrato * Math.sin(TAU * 5.2 * s) * Math.min(1, s / .35);
        let x = 0;
        for (const o of osc) { const dt = f * o.d / RATE; o.p += dt; if (o.p >= 1) o.p -= 1; let v = 2 * o.p - 1 - blep(o.p, dt); if (square) { const w = (o.p + .5) % 1; v -= 2 * w - 1 - blep(w, dt); } x += v; }
        const amp = Math.min(1, s / attack) * (s > length ? Math.exp(-(s - length) / (release / 4)) : 1);
        return filter.run(x / Math.sqrt(each), cut + env * Math.exp(-s / decay), q) * amp * vel * .34;
      });
    }
  }
  sub(t, midi, length, vel = 1, { drive = 1.2, glide = 0, tau = 9, bus = 'bass' } = {}) {
    const f0 = hz(midi); const from = glide ? hz(glide) : f0; let phase = 0; const norm = Math.tanh(drive);
    this.put(bus, t, length + .05, 0, (s) => { phase += TAU * (f0 + (from - f0) * Math.exp(-s / .045)) / RATE; const amp = Math.min(1, s / .004) * Math.exp(-s / tau) * (s > length ? Math.exp(-(s - length) / .014) : 1); return Math.tanh((Math.sin(phase) + .18 * Math.sin(phase * 2)) * drive) / norm * amp * vel * .62; });
  }
  /** FM de dos operadores: piano eléctrico, campana o marimba según la relación. */
  fm(bus, t, midi, length, vel, { ratio = 1, index = 1.4, indexTau = .35, tau = 1.1, ring = 0, attack = .003, release = .14, pan = 0, tremolo = 0, detune = 0 } = {}) {
    const f = hz(midi) * 2 ** (detune / 1_200); const key = Math.min(1.3, 520 / f) ** .4; let c = 0; let m = 0;
    this.put(bus, t, Math.min(length + release, tau * 6), pan, (s) => {
      c += TAU * f / RATE; m += TAU * f * ratio / RATE;
      const amp = Math.min(1, s / attack) * Math.exp(-s / (tau * key)) * (s > length ? Math.exp(-(s - length) / (release / 4)) : 1) * (tremolo ? 1 - tremolo * (.5 + .5 * Math.sin(TAU * 4.6 * (t + s))) : 1);
      return (Math.sin(c + Math.sin(m) * index * vel * Math.exp(-s / indexTau)) + (ring ? ring * Math.sin(c * 4.01) * Math.exp(-s / .06) : 0)) * amp * vel * .4;
    });
  }
  /** Cuerda pulsada (Karplus-Strong): guitarra, arpa. */
  pluck(bus, t, midi, length, vel, { bright = .5, damp = .996, pan = 0, release = .1 } = {}) {
    const period = RATE / hz(midi) - .5; const n = Math.floor(period); const frac = period - n; const line = new Float32Array(n + 1); let last = 0;
    for (let i = 0; i <= n; i += 1) { last += ((this.rnd() * 2 - 1) - last) * (.15 + bright * .8); line[i] = last; }
    let mean = 0; for (const v of line) mean += v / (n + 1); for (let i = 0; i <= n; i += 1) line[i] -= mean;
    let at = 0; let low = 0;
    this.put(bus, t, length + release, pan, (s) => { const next = (at + 1) % (n + 1); const out = line[at] * (1 - frac) + line[next] * frac; const y = (out + low) * .5; low = out; line[at] = y * damp; at = next; return out * vel * .9 * (s > length ? Math.exp(-(s - length) / (release / 4)) : 1); });
  }
  /** Colchón: sierras abiertas que entran despacio. */
  pad(bus, t, notes, length, vel, options = {}) { for (const note of notes) this.saw(bus, t, note, length, vel / Math.sqrt(notes.length), { voices: 6, spread: .16, cut: 900, attack: length * .22, release: .9, q: .7, width: .85, ...options }); }
  crackle(vel = 1) { const [l, r] = this.bus('fx'); let low = 0; for (let i = 0; i < this.size; i += 1) { low += ((this.rnd() * 2 - 1) - low) * .06; const dust = this.rnd() < .00016 ? (this.rnd() * 2 - 1) * this.rnd() * .5 : 0; const v = (low * .035 + dust) * vel; l[i] += v; r[i] += v * .8 + (dust ? 0 : low * .008); } }

  // ---------- Mezcla ----------
  send(from, to, t, length, gain) { const a = this.bus(from); const b = this.bus(to); const start = Math.round(t * RATE); const end = Math.min(this.size, start + length * RATE); for (let i = start; i < end; i += 1) { b[0][i] += a[0][i] * gain; b[1][i] += a[1][i] * gain; } }
  sidechain(names, depth = .6, back = .2) {
    const gain = new Float32Array(this.size).fill(1);
    for (const t of this.kicks) { const from = Math.round(t * RATE); for (let i = 0; i < back * 3 * RATE && from + i < this.size; i += 1) { const s = i / RATE; gain[from + i] = Math.min(gain[from + i], 1 - depth * Math.min(1, s / .004) * Math.exp(-s / back * 1.6)); } }
    for (const name of names) for (const side of this.bus(name)) for (let i = 0; i < this.size; i += 1) side[i] *= gain[i];
  }
  /** Eco cruzado, con tono más opaco en cada vuelta. */
  echo(from, steps, feedback, wet) {
    const [l, r] = this.bus(from); const gap = Math.round(steps / 4 * this.beat * RATE); const a = new Float32Array(this.size); const b = new Float32Array(this.size); let la = 0; let lb = 0;
    for (let i = gap; i < this.size; i += 1) { la += ((l[i - gap] + r[i - gap]) * .5 + b[i - gap] * feedback - la) * .42; lb += (a[i - gap] - lb) * .42; a[i] = la; b[i] = lb * feedback; }
    for (let i = 0; i < this.size; i += 1) { l[i] += a[i] * wet; r[i] += b[i] * wet / feedback * .8; }
  }
  /** Reverberación de Schroeder-Moorer, estéreo. */
  reverb(sends, { size = .84, damp = .35, wet = 1 } = {}) {
    const input = new Float32Array(this.size); const pre = Math.round(.018 * RATE);
    for (const [name, gain] of Object.entries(sends)) { const [l, r] = this.bus(name); for (let i = pre; i < this.size; i += 1) input[i] += (l[i - pre] + r[i - pre]) * gain * .5; }
    const out = this.bus('space');
    [0, 23].forEach((offset, side) => {
      const sum = new Float32Array(this.size);
      for (const n of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) { const line = new Float32Array(n + offset); let at = 0; let low = 0; for (let i = 0; i < this.size; i += 1) { const y = line[at]; low = y * (1 - damp) + low * damp; line[at] = input[i] * .16 + low * size; sum[i] += y; at = at + 1 === line.length ? 0 : at + 1; } }
      for (const n of [556, 441, 341, 225]) { const line = new Float32Array(n + offset); let at = 0; for (let i = 0; i < this.size; i += 1) { const y = line[at]; const x = sum[i]; sum[i] = y - x; line[at] = x + y * .5; at = at + 1 === line.length ? 0 : at + 1; } }
      for (let i = 0; i < this.size; i += 1) out[side][i] += sum[i] * wet;
    });
  }
  /** Oscilación de cinta: afinación que respira. */
  wow(names, depth = .0016, rate = .7) { for (const name of names) for (const side of this.bus(name)) { const copy = side.slice(); for (let i = 0; i < this.size; i += 1) { const back = (1 + Math.sin(TAU * rate * i / RATE) * .8 + Math.sin(TAU * 5.1 * i / RATE) * .08) * depth * RATE; const p = i - back; const k = Math.floor(p); if (k > 0) side[i] = copy[k] + (copy[k + 1] - copy[k]) * (p - k); } } }
  lowpass(names, cut) { for (const name of names) for (const side of this.bus(name)) { const f = new Filter(); for (let i = 0; i < this.size; i += 1) side[i] = f.run(side[i], typeof cut === 'function' ? cut(i / RATE) : cut, .75); } }
  /** Suma, quita retumbe, empareja volumen percibido y limita con adelanto. */
  master(levels = {}, { target = -15, fadeOut = 1.6 } = {}) {
    const out = [new Float32Array(this.size), new Float32Array(this.size)];
    for (const [name, sides] of Object.entries(this.buses)) { const g = levels[name] ?? 1; sides.forEach((side, c) => { for (let i = 0; i < this.size; i += 1) out[c][i] += side[i] * g; }); }
    for (const side of out) { const f = new Filter(); for (let i = 0; i < this.size; i += 1) { f.run(side[i], 30, .72); side[i] = f.high; } }
    // Más presencia y menos grave: se va a oír en bocinas de teléfono y audífonos.
    for (const side of out) { const low = new Filter(); const top = new Filter(); for (let i = 0; i < this.size; i += 1) { const x = side[i]; low.run(x, 110, .7); top.run(x, 2_800, .7); side[i] = x - low.low * .24 + top.high * .75; } }
    // Volumen percibido aproximado: sin graves, que casi no se oyen en el teléfono.
    let power = 0; for (const side of out) { const f = new Filter(); for (let i = 0; i < this.size; i += 1) { f.run(side[i], 120, .7); power += f.high * f.high; } }
    const gain = 10 ** (target / 20) / Math.sqrt(power / this.size / 2 + 1e-9);
    const look = Math.round(.003 * RATE); const ceiling = .84; let env = 1; const need = new Float32Array(this.size).fill(1);
    for (const side of out) for (let i = 0; i < this.size; i += 1) { const x = side[i] * gain; side[i] = Math.tanh(x * .92) / .92; need[i] = Math.min(need[i], ceiling / Math.max(ceiling, Math.abs(side[i]))); }
    const hold = new Float32Array(this.size);
    for (let i = 0; i < this.size; i += 1) { let m = 1; for (let k = 0; k <= look && i + k < this.size; k += 12) m = Math.min(m, need[i + k]); hold[i] = m; }
    const fade = fadeOut * RATE;
    for (let i = 0; i < this.size; i += 1) { env = hold[i] < env ? env + (hold[i] - env) * .06 : env + (hold[i] - env) * .0004; const edge = Math.min(1, i / 220, (this.size - 1 - i) / fade); for (const side of out) side[i] = Math.max(-ceiling - .06, Math.min(ceiling + .06, side[i] * env * edge)); }
    return out;
  }
}

export function wav([l, r]) {
  const data = Buffer.alloc(44 + l.length * 4); const text = (s, at) => data.write(s, at, 'ascii');
  text('RIFF', 0); data.writeUInt32LE(36 + l.length * 4, 4); text('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22); data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34); text('data', 36); data.writeUInt32LE(l.length * 4, 40);
  for (let i = 0; i < l.length; i += 1) { data.writeInt16LE(Math.round(l[i] * 32_767), 44 + i * 4); data.writeInt16LE(Math.round(r[i] * 32_767), 46 + i * 4); }
  return data;
}
