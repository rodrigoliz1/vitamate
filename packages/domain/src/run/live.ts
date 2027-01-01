import { Climb, SampleFilter } from './filter.js';
import { cornersOf, LineFollower, type Corner } from './follow.js';
import { bearing, drawable, metersBetween, packLine, turn, unpackLine, validSpot, type Spot } from './geo.js';
import { RUN_SPORTS, type RunSportId } from './sports.js';
import type { RunPause, RunSample, RunTrack } from './track.js';
import { BLOCKS, WorkoutRunner, type RunWorkout, type WorkoutStep } from './workout.js';

/**
 * La actividad en curso. Recibe lecturas y botones, en orden, y nada más: con las mismas entradas da siempre el mismo
 * resultado. Por eso basta guardar las entradas para recuperar una corrida si la app se cierra.
 * En el iPhone corre dentro de la app aunque la pantalla esté bloqueada; en la web, en la página.
 */
export type RunMetric = 'time' | 'distance' | 'pace' | 'split' | 'hr';
export interface RunCues { /** Cada cuántos metros; 0 apagado. */ every: number; /** Cada cuántos segundos; 0 apagado. */ seconds: number; say: RunMetric[]; laps: boolean; goal: boolean; blocks: boolean; route: boolean; gps: boolean; segments: boolean }
export const CUES: RunCues = { every: 1_000, seconds: 0, say: ['time', 'pace', 'split'], laps: true, goal: true, blocks: true, route: true, gps: true, segments: false };
export interface LiveGoal { kind: 'distance' | 'time' | 'pace'; value: number }
export interface LiveSegment { id: string; name: string; line: string; best?: number }
export interface LiveConfig {
  sport: RunSportId; autoPause: boolean; lang: 'es' | 'en'; miles?: boolean;
  voice: boolean; cues: RunCues;
  goal?: LiveGoal | null; workout?: Pick<RunWorkout, 'name' | 'groups'> | null;
  /** Ruta elegida y segmentos cercanos, como texto compacto. */
  route?: string | null; segments?: LiveSegment[];
}
export type LiveInput = ({ k: 's' } & RunSample) | { k: 'pause' | 'resume' | 'lap' | 'tick' | 'end'; t: number };
export type LivePhase = 'running' | 'paused' | 'auto' | 'done';
export type GpsState = 'good' | 'fair' | 'poor' | 'lost' | 'none';
export interface LiveCue { kind: 'split' | 'time' | 'lap' | 'goal' | 'block' | 'off' | 'back' | 'near-end' | 'turn' | 'lost' | 'found' | 'auto' | 'go' | 'segment'; text: string; /** Vibra en el reloj o el teléfono. */ buzz?: boolean }
export interface LiveView {
  phase: LivePhase; elapsed: number; active: number; meters: number;
  /** s/km de los últimos 20 s; nulo si no hay datos recientes. */
  pace: number | null; average: number | null; speed: number; up: number | null; hr: number | null; cad: number | null; pow: number | null;
  gps: GpsState; acc: number | null; lap: { number: number; active: number; meters: number };
  goal: { kind: LiveGoal['kind']; value: number; ratio: number; /** Metros o segundos que faltan; en ritmo, segundos por km de diferencia. */ left: number; done: boolean } | null;
  block: { kind: WorkoutStep['kind']; by: WorkoutStep['by']; amount: number; left: number; ratio: number; round: number; rounds: number; index: number; total: number; pace?: [number, number] } | null; blocksDone: boolean;
  route: { left: number; away: number; off: boolean; to: Spot | null } | null;
  segment: { id: string; name: string; state: 'near' | 'on' | 'done'; seconds: number; left: number; best: number | null } | null;
  at: Spot | null; dir: number | null;
}
const FRESH = 10;

export class LiveRun {
  readonly config: LiveConfig;
  readonly samples: RunSample[] = []; readonly pauses: RunPause[] = []; readonly laps: number[] = [];
  phase: LivePhase = 'running';
  private filter: SampleFilter; private climb = new Climb(); private info;
  private now = 0; private meters = 0; private shown = 0; private hasAlt = false;
  private pausedAt = 0; private pausedSum = 0;
  private window: Array<{ t: number; d: number }> = [];
  private still: number | null = null; private wake: RunSample[] = [];
  private heard = -1; private lost = false; private acc: number | null = null; private spot: RunSample | null = null;
  private seen: { hr?: [number, number]; cad?: [number, number]; pow?: [number, number] } = {};
  private nextSplit: number; private nextTime: number; private splitAt = 0; private lapAt = 0; private lapMeters = 0;
  private goalDone = false; private nearEnd = false; private ended = false;
  private runner: WorkoutRunner | null; private follower: LineFollower | null; private corners: Corner[] = [];
  private odo: number | null = null; private odoAt = 0;
  private watch: Array<LiveSegment & { spots: Spot[]; told?: boolean }>; private on: { item: LiveRun['watch'][number]; follow: LineFollower; from: number } | null = null; private result: LiveView['segment'] = null; private resultAt = 0;
  private cues: LiveCue[] = [];

  constructor(config: LiveConfig) {
    this.config = config; this.info = RUN_SPORTS[config.sport]; this.filter = new SampleFilter(config.sport);
    this.runner = config.workout ? new WorkoutRunner(config.workout) : null;
    const line = config.route ? unpackLine(config.route) : [];
    this.follower = line.length > 1 ? new LineFollower(line) : null;
    if (this.follower) this.corners = cornersOf(line, this.follower.sums);
    this.watch = (config.segments ?? []).slice(0, 40).map((item) => ({ ...item, spots: unpackLine(item.line) })).filter(({ spots }) => spots.length > 1);
    this.nextSplit = config.cues.every || Infinity; this.nextTime = config.cues.seconds || Infinity;
    if (this.runner?.step) this.tell('block', this.blockText(this.runner.step), true);
  }

  get active(): number { return Math.max(0, (this.phase === 'paused' || this.phase === 'auto' ? this.pausedAt : this.now) - this.pausedSum); }
  get track(): RunTrack { return { samples: this.samples, pauses: [...this.pauses, ...(this.phase === 'paused' || this.phase === 'auto' ? [{ from: this.pausedAt, to: this.now, auto: this.phase === 'auto' }] : [])], laps: this.laps, end: this.now }; }

  input(event: LiveInput): LiveCue[] {
    this.cues = [];
    if (this.phase === 'done') return this.cues;
    // El reloj nunca retrocede: una lectura atrasada se guarda, pero no mueve la cuenta.
    const late = event.t < this.now;
    if (!late) this.now = event.t;
    if (event.k === 's') { const { k: _, ...sample } = event; this.samples.push(sample); if (!late) this.sample(sample); }
    else if (event.k === 'pause') { if (this.phase !== 'paused') this.pause(false, this.phase === 'auto' ? this.pausedAt : this.now); }
    else if (event.k === 'resume') this.resume(this.now);
    else if (event.k === 'lap') this.lap();
    else if (event.k === 'end') { this.meters += this.filter.settle()?.meters ?? 0; this.resume(this.now, false); this.phase = 'done'; return this.cues; }
    this.beat();
    return this.cues;
  }

  private pause(auto: boolean, from: number) {
    // La manual manda: si ya estaba en pausa sola, se vuelve manual y no se reanuda sin la persona.
    this.meters += this.filter.settle()?.meters ?? 0;
    this.phase = auto ? 'auto' : 'paused'; this.pausedAt = from; this.window = []; this.wake = []; this.still = null;
    if (auto) this.tell('auto', this.say('Pausa automática', 'Auto paused'), true);
  }
  private resume(at: number, tell = true) {
    if (this.phase !== 'paused' && this.phase !== 'auto') return;
    const auto = this.phase === 'auto';
    this.pauses.push({ from: this.pausedAt, to: Math.max(at, this.pausedAt), auto }); this.pausedSum += Math.max(0, at - this.pausedAt);
    this.phase = 'running'; this.filter.cut(); this.window = []; this.odo = null; this.still = null;
    if (auto && tell) this.tell('go', this.say('Continuamos', 'Resumed'), true);
  }
  private lap() {
    if (this.phase !== 'running') return;
    this.laps.push(this.now);
    const seconds = this.active - this.lapAt, meters = this.meters - this.lapMeters;
    if (this.config.cues.laps) this.tell('lap', `${this.say('Vuelta', 'Lap')} ${this.laps.length}. ${this.spoken(seconds)}.${meters >= 50 ? ` ${this.paceText(seconds / meters * 1_000)}.` : ''}`, true);
    this.lapAt = this.active; this.lapMeters = this.meters;
    if (this.runner?.step?.by === 'open') this.begin(this.runner.skip(this.active, this.meters));
  }

  private sample(sample: RunSample) {
    for (const key of ['hr', 'cad', 'pow'] as const) if (sample[key]) this.seen[key] = [sample[key]!, sample.t];
    if (!this.info.gps) { this.indoor(sample); return; }
    if (!validSpot(sample)) return;
    this.acc = sample.acc ?? null;
    if (sample.acc !== undefined && (sample.acc < 0 || sample.acc > 50)) return;
    if (this.lost) { this.lost = false; if (this.config.cues.gps) this.tell('found', this.say('Señal de GPS recuperada', 'GPS signal is back')); }
    this.heard = sample.t; this.spot = sample;
    if (this.phase === 'paused') return;
    const speed = this.speedOf(sample);
    if (this.phase === 'auto') {
      if (speed >= this.info.go) this.wake.push(sample); else this.wake = [];
      const first = this.wake[0];
      if (!first || sample.t - first.t < 1.5 || metersBetween(first as Required<RunSample>, sample as Required<RunSample>) < 2) return;
      const wake = this.wake; this.resume(first.t); wake.forEach((item) => this.move(item));
      return;
    }
    if (this.config.autoPause) {
      if (speed < this.info.still) { this.still ??= sample.t; if (sample.t - this.still >= this.info.wait) { this.pause(true, this.still); return; } }
      else if (speed >= (this.info.still + this.info.go) / 2) this.still = null;
    }
    this.move(sample);
  }
  /** La velocidad del propio GPS (Doppler) es más fiable que restar posiciones; sin ella, se mide contra hace unos segundos. */
  private speedOf(sample: RunSample): number {
    if (sample.spd !== undefined && sample.spd >= 0) return sample.spd;
    let past: RunSample | undefined;
    for (let index = this.samples.length - 2; index >= Math.max(0, this.samples.length - 12) && !past; index -= 1) { const item = this.samples[index]!; if (validSpot(item) && sample.t - item.t >= 4) past = item; }
    return past ? Math.max(0, metersBetween(past as Required<RunSample>, sample as Required<RunSample>) - Math.min(4, (sample.acc ?? 5) * .4)) / (sample.t - past.t) : this.info.go;
  }
  private move(sample: RunSample) {
    const { verdict, meters } = this.filter.add(sample);
    if (verdict === 'bad' || verdict === 'jump') return;
    this.meters += meters; this.shown = Math.max(this.shown, this.meters + this.filter.pending);
    if (sample.alt !== undefined) { this.climb.add(sample.alt, Boolean(sample.baro)); this.hasAlt = true; }
    this.track20(sample.t);
    this.follow(sample as Required<RunSample>);
  }
  private indoor(sample: RunSample) {
    if (sample.odo === undefined || this.phase === 'paused') return;
    if (this.odo !== null && sample.odo > this.odo) { if (this.phase === 'auto') this.resume(sample.t); this.meters += Math.min(sample.odo - this.odo, this.info.max * Math.max(1, sample.t - this.odoAt)); this.still = null; }
    else if (this.odo !== null && this.config.autoPause && this.info.wait < 100) { this.still ??= sample.t; if (this.phase === 'running' && sample.t - this.still >= this.info.wait) this.pause(true, this.still); }
    this.odo = sample.odo; this.odoAt = sample.t; this.track20(sample.t);
  }
  private track20(t: number) { this.window.push({ t, d: this.meters }); while (this.window.length > 2 && this.window[1]!.t <= t - 20) this.window.shift(); }

  private follow(spot: Required<RunSample>) {
    const { cues } = this.config;
    const change = this.follower?.add(spot, spot.acc ?? 5);
    if (this.follower && cues.route) {
      if (change === 'off') this.tell('off', this.say('Te saliste de la ruta', 'You are off the route'), true);
      if (change === 'back') this.tell('back', this.say('Estás de nuevo en la ruta', 'Back on the route'));
      // Con tiempo para reaccionar: unos ocho segundos antes, y nunca a menos de 35 m.
      const ahead = Math.max(35, Math.min(150, (spot.spd ?? 3) * 8));
      while (this.corners.length && this.corners[0]!.d <= this.follower.done) this.corners.shift();
      if (this.corners.length && !this.follower.off && this.follower.away < 25 && this.follower.done > 0 && this.corners[0]!.d - this.follower.done <= ahead) {
        const { side } = this.corners.shift()!;
        this.tell('turn', side === 'left' ? this.say('Gira a la izquierda', 'Turn left') : side === 'right' ? this.say('Gira a la derecha', 'Turn right') : this.say('Da la vuelta', 'Turn around'), true);
      }
      if (!this.nearEnd && this.follower.total > 800 && this.follower.left < 300 && this.follower.done > this.follower.total * .5) { this.nearEnd = true; this.tell('near-end', this.say('Faltan menos de 300 metros para terminar la ruta', 'Less than 300 meters to the end of the route')); }
    }
    if (this.on) {
      const { item, follow, from } = this.on, moved = follow.add(spot, spot.acc ?? 5);
      if (moved === 'end') {
        const seconds = spot.t - from, best = item.best ?? null;
        this.result = { id: item.id, name: item.name, state: 'done', seconds, left: 0, best }; this.resultAt = spot.t; this.on = null;
        if (cues.segments) this.tell('segment', `${item.name}. ${this.spoken(seconds)}.${best === null ? '' : seconds < best ? this.say(' Tu mejor tiempo.', ' Your best time.') : ` ${this.say('A', '')} ${Math.round(seconds - best)} ${this.say('segundos de tu mejor tiempo.', 'seconds off your best.')}`}`, true);
      } else if (moved === 'off') this.on = null;
      return;
    }
    for (const item of this.watch) {
      const start = item.spots[0]!, away = metersBetween(start, spot);
      if (away < 25 && turn(bearing(start, item.spots.find((next) => metersBetween(start, next) > 15) ?? item.spots[1]!), spot.dir ?? bearing(start, item.spots[1]!)) < 70) { const follow = new LineFollower(item.spots); follow.add(spot); this.on = { item, follow, from: spot.t }; item.told = false; if (cues.segments) this.tell('segment', `${this.say('Empieza', 'Starting')} ${item.name}`, true); return; }
      if (away < 150 && !item.told) { item.told = true; if (cues.segments) this.tell('segment', `${item.name}, ${this.say('en unos metros', 'just ahead')}`); } else if (away > 400) item.told = false;
    }
  }

  /** El trazo hasta ahora, en trozos, para dibujarlo al volver a la pantalla. */
  get trace(): string[] {
    const parts: Spot[][] = [[]], cuts = this.pauses.map(({ to }) => to); let cut = 0;
    for (const sample of this.samples) {
      while (cut < cuts.length && sample.t >= cuts[cut]!) { cut += 1; parts.push([]); }
      if (validSpot(sample) && (sample.acc ?? 0) <= 50 && !this.pauses.some(({ from, to }) => sample.t > from && sample.t < to)) parts[parts.length - 1]!.push(sample);
    }
    // El último tramo va siempre, aunque apenas empiece: si no, lo que sigue se uniría con lo de antes de la pausa.
    return parts.filter((part, index) => part.length > 1 || (index && index === parts.length - 1)).map((part) => packLine(part.length > 2 ? drawable(part, 1_200) : part));
  }

  /** Lo que depende del tiempo y la distancia. */
  private beat() {
    const { cues, goal } = this.config;
    if (this.info.gps && !this.lost && this.phase !== 'paused' && this.now - Math.max(this.heard, 0) > 20) { this.lost = true; this.window = []; if (cues.gps && this.heard >= 0) this.tell('lost', this.say('Sin señal de GPS. El tiempo sigue corriendo', 'GPS signal lost. Time keeps running'), true); }
    if (this.phase !== 'running') return;
    const active = this.active, unit = this.config.miles ? 1_609.344 : 1_000;
    if (this.runner && !this.runner.done) { this.begin(this.runner.update(active, this.meters)); }
    if (this.meters >= this.nextSplit) {
      const every = cues.every, passed = Math.floor(this.meters / every) * every, seconds = active - this.splitAt;
      const label = every === unit ? `${this.say(this.config.miles ? 'Milla' : 'Kilómetro', this.config.miles ? 'Mile' : 'Kilometer')} ${Math.round(passed / unit)}` : this.distanceText(passed);
      const pace = cues.say.includes('pace') && active > 0 ? `${this.say('Ritmo medio', 'Average pace')}, ${this.paceText(active / this.meters * 1_000)}` : '';
      const split = cues.say.includes('split') ? `${this.say('Este tramo', 'This split')}, ${this.spoken(seconds)}` : '';
      this.tell('split', [label, cues.say.includes('time') ? `${this.say('Tiempo', 'Time')}, ${this.spoken(active)}` : '', split, pace, cues.say.includes('distance') && every !== unit ? this.distanceText(this.meters) : '', cues.say.includes('hr') && this.fresh('hr') ? `${this.say('Pulso', 'Heart rate')}, ${Math.round(this.fresh('hr')!)}` : ''].filter(Boolean).join('. ') + '.', true);
      this.nextSplit = passed + every; this.splitAt = active;
    }
    if (active >= this.nextTime) { this.tell('time', `${this.spoken(active)}. ${this.distanceText(this.meters)}.${this.meters > 100 ? ` ${this.say('Ritmo medio', 'Average pace')}, ${this.paceText(active / this.meters * 1_000)}.` : ''}`); this.nextTime = (Math.floor(active / cues.seconds) + 1) * cues.seconds; }
    if (goal && goal.kind !== 'pace' && !this.goalDone && (goal.kind === 'distance' ? this.meters : active) >= goal.value) { this.goalDone = true; if (cues.goal) this.tell('goal', this.say('Llegaste a tu meta', 'You reached your goal'), true); }
  }
  private begin(steps: WorkoutStep[]) {
    const last = steps.at(-1);
    if (last && this.config.cues.blocks) this.tell('block', this.blockText(last), true);
    if (this.runner?.done && !this.ended) { this.ended = true; if (this.config.cues.blocks) this.tell('block', this.say('Terminaste tu entrenamiento', 'Workout complete'), true); }
  }

  private fresh(key: 'hr' | 'cad' | 'pow'): number | null { const value = this.seen[key]; return value && this.now - value[1] <= FRESH ? value[0] : null; }
  view(): LiveView {
    const active = this.active, { goal } = this.config, first = this.window[0], last = this.window.at(-1);
    const recent = this.phase === 'running' && first && last && this.now - last.t <= 8 && last.t - first.t >= 6 ? (last.d - first.d) / (last.t - first.t) : null;
    const average = this.meters >= 30 && active > 0 ? active / this.meters * 1_000 : null;
    const step = this.runner?.step ?? null, progress = this.runner?.progress(active, this.meters);
    const used = goal ? goal.kind === 'distance' ? this.meters : active : 0;
    const segment = this.on ? { id: this.on.item.id, name: this.on.item.name, state: 'on' as const, seconds: this.now - this.on.from, left: this.on.follow.left, best: this.on.item.best ?? null }
      : this.result && this.now - this.resultAt < 12 ? this.result : null;
    return {
      phase: this.phase, elapsed: this.now, active, meters: Math.max(this.shown, this.meters), pace: recent && recent > .3 ? 1_000 / recent : null, average, speed: recent ?? 0,
      up: this.hasAlt ? Math.round(this.climb.up) : null, hr: this.fresh('hr'), cad: this.fresh('cad'), pow: this.fresh('pow'),
      gps: !this.info.gps ? 'none' : this.lost || this.heard < 0 ? 'lost' : (this.acc ?? 99) <= 12 ? 'good' : (this.acc ?? 99) <= 25 ? 'fair' : 'poor', acc: this.acc,
      lap: { number: this.laps.length + 1, active: active - this.lapAt, meters: this.meters - this.lapMeters },
      goal: goal ? goal.kind === 'pace' ? { ...goal, ratio: 0, left: average === null ? 0 : average - goal.value, done: false } : { ...goal, ratio: Math.min(1, used / goal.value), left: Math.max(0, goal.value - used), done: this.goalDone } : null,
      block: step && progress ? { kind: step.kind, by: step.by, amount: step.amount, ...progress, round: step.round, rounds: step.rounds, index: this.runner!.index, total: this.runner!.steps.length, ...(step.pace ? { pace: step.pace } : {}) } : null, blocksDone: Boolean(this.runner?.done),
      route: this.follower ? { left: this.follower.left, away: this.follower.away, off: this.follower.off, to: this.follower.off ? this.follower.target : null } : null,
      segment, at: this.spot ? { lat: this.spot.lat!, lon: this.spot.lon! } : null, dir: this.spot?.dir ?? null,
    };
  }

  // ---------- Voz ----------
  private tell(kind: LiveCue['kind'], text: string, buzz = false) { this.cues.push({ kind, text, ...(buzz ? { buzz } : {}) }); }
  private say(es: string, en: string): string { return this.config.lang === 'en' ? en : es; }
  private spoken(seconds: number): string {
    const whole = Math.max(0, Math.round(seconds)), h = Math.floor(whole / 3_600), m = Math.floor(whole / 60) % 60, s = whole % 60;
    const one = (value: number, es: string, en: string) => value ? `${value} ${this.say(es, en)}${value === 1 ? '' : 's'}` : '';
    return [one(h, 'hora', 'hour'), one(m, 'minuto', 'minute'), h ? '' : one(s, 'segundo', 'second')].filter(Boolean).join(', ') || this.say('0 segundos', '0 seconds');
  }
  private paceText(perKm: number): string {
    if (!this.info.pace) { const speed = 3_600 / perKm / (this.config.miles ? 1.609344 : 1); return `${(Math.round(speed * 10) / 10).toString().replace('.', this.say(' punto ', '.'))} ${this.config.miles ? this.say('millas por hora', 'miles per hour') : this.say('kilómetros por hora', 'kilometers per hour')}`; }
    return `${this.spoken(perKm * (this.config.miles ? 1.609344 : 1))} ${this.config.miles ? this.say('por milla', 'per mile') : this.say('por kilómetro', 'per kilometer')}`;
  }
  private distanceText(meters: number): string {
    if (!this.config.miles && meters < 1_000) return `${Math.round(meters)} ${this.say('metros', 'meters')}`;
    const value = Math.round(meters / (this.config.miles ? 1_609.344 : 1_000) * 10) / 10;
    return `${String(value).replace('.', this.say(' punto ', '.'))} ${this.config.miles ? this.say(value === 1 ? 'milla' : 'millas', value === 1 ? 'mile' : 'miles') : this.say(value === 1 ? 'kilómetro' : 'kilómetros', value === 1 ? 'kilometer' : 'kilometers')}`;
  }
  private blockText(step: WorkoutStep): string {
    const name = this.say(...BLOCKS[step.kind].say), count = step.rounds > 1 && step.kind === 'fast' ? ` ${step.round} ${this.say('de', 'of')} ${step.rounds}` : '';
    return `${name}${count}${step.by === 'open' ? '' : `. ${step.by === 'time' ? this.spoken(step.amount) : this.distanceText(step.amount)}`}${step.pace ? `. ${this.say('Entre', 'Between')} ${this.paceText(step.pace[0])} ${this.say('y', 'and')} ${this.paceText(step.pace[1])}` : ''}`;
  }
}
/** Reconstruye una corrida a partir de lo guardado. Los avisos ya dados no se repiten. */
export function replay(config: LiveConfig, inputs: Iterable<LiveInput>): LiveRun { const run = new LiveRun(config); for (const input of inputs) run.input(input); return run; }
