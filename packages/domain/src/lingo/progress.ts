/** El avance de VitaLingo se calcula de la lista de sucesos; teléfono y servidor llegan a lo mismo. */
import { courseLangs, LINGO_NODES, lingoUnits, type LingoCourseId } from './course.js';
import { LINGO_MASTERED, lingoRemember, readLingoMark, type LingoMemory } from './memory.js';

export interface LingoEvent {
  id: string; at: string; day: string; course: LingoCourseId;
  /** miss: un error, descuenta su vida al momento. legend: el nivel dorado de una unidad. */
  kind: 'lesson' | 'practice' | 'jump' | 'buy' | 'miss' | 'legend' | 'exam';
  /** Sin edición es la primera. La 2 usa otros identificadores y nunca se mezcla con ella. */
  edition?: 2;
  /** Edición 2: lo recordado en la lección, un texto por palabra (ver memory.ts). */
  marks?: string[];
  /** Edición 2: examen aprobado. Sólo lo escribe el servidor. */
  exam?: string;
  unit?: string; node?: number;
  /** Los errores de esta lección ya se descontaron con sucesos «miss». */
  charged?: boolean;
  /** Mejor seguidilla de aciertos de la lección. */
  combo?: number;
  /** Salto de nivel: abre esta unidad y todas las anteriores. */
  through?: boolean;
  /** false: se quedó sin vidas o salió después de fallar. Cuesta vidas y no da XP. */
  done: boolean;
  correct: number; mistakes: number; strong: string[]; weak: string[]; seconds: number;
  item?: 'hearts' | 'freeze' | 'boost';
}
export interface LingoProfile { course: LingoCourseId; goal: 10 | 20 | 30 | 50; reason: string; reminder: string; ranked: boolean; sound: boolean; speak: boolean; onboarded: boolean; updatedAt: string; /** Cursos cuyo examen de ubicación ya se hizo o se saltó. */ placed?: LingoCourseId[] }
export const DEFAULT_LINGO_PROFILE: LingoProfile = { course: 'es-en', goal: 20, reason: '', reminder: '', ranked: false, sound: true, speak: false, onboarded: false, updatedAt: '' };

export const LINGO_RULES = {
  hearts: 5, heartHours: 4, gemsStart: 100, price: { hearts: 250, freeze: 150, boost: 100, legend: 100 }, maxFreezes: 2, boostMinutes: 15,
  xp: { lesson: 10, perfect: 5, again: 5, practice: 10, jump: 30, legend: 40, exam: 50, combo: 2, superCombo: 5 }, gems: { lesson: 5, perfect: 2, quest: 10, unit: 20, streak: 50 }, jumpMistakes: 2, legendMistakes: 2,
  /** Aciertos seguidos para el premio chico y el grande; el grande además devuelve una vida. */
  combo: [5, 10], streakGifts: [7, 30, 100, 365],
  /** Gemas por cada medalla, de la primera a la séptima. */
  awardGems: [10, 20, 30, 50, 80, 120, 200],
  leagues: [['Semilla', 'Seed'], ['Brote', 'Sprout'], ['Hoja', 'Leaf'], ['Rama', 'Branch'], ['Árbol', 'Tree'], ['Bosque', 'Forest'], ['Selva', 'Jungle'], ['Montaña', 'Mountain'], ['Cumbre', 'Summit'], ['Cielo', 'Sky']],
  promote: [40, 60, 90, 120, 150, 180, 220, 260, 300], demote: 20,
  /** Días hasta volver a repasar, según cuántas veces seguidas se ha acertado. */
  spacing: [0, 1, 3, 7, 14, 30],
} as const;

export const lingoDayShift = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const lingoWeek = (day: string) => lingoDayShift(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));

export interface LingoWord { level: number; due: string; seen: number; misses: number }
export interface LingoCourseState { xp: number; done: Set<string>; legend: Set<string>; words: Map<string, LingoWord>; lessons: number }
/** Edición 2. `done` guarda «unidad:lección» y `missions` las misiones aprobadas con 85 %. */
export interface LingoSecond { xp: number; lessons: number; done: Set<string>; missions: Map<number, { day: string; confirmed: boolean }>; memory: Map<string, LingoMemory>; exams: Set<string> }
export const LINGO2 = { lessons: 9, mission: 8, units: 240, pass: .85, confirmDays: 7 } as const;
/** «en2.u007» es la unidad 7 del curso de inglés. */
export function lingo2Unit(course: LingoCourseId, id: string | undefined): number | null {
  const found = /^([a-z]{2})2\.u(\d{3})$/.exec(id ?? '');
  const unit = found && found[1] === courseLangs(course).to ? Number(found[2]) : 0;
  return unit >= 1 && unit <= LINGO2.units ? unit : null;
}
export interface LingoProgress {
  xp: number; gems: number; hearts: number; nextHeartAt: number | null; boostUntil: number; legends: number;
  streak: number; best: number; freezes: number; days: Set<string>; frozen: Set<string>;
  today: { xp: number; lessons: number; perfect: number };
  league: { tier: number; xp: number; goal: number | null };
  courses: Map<LingoCourseId, LingoCourseState>;
  second: Map<LingoCourseId, LingoSecond>;
  lessons: number; perfect: number; units: number;
  /** Para las medallas: unidades recorridas a pie, mejor seguidilla, repasos, idiomas y palabras que llegaron a dominarse. */
  walked: number; combo: number; practices: number; languages: number; mastered: Set<string>;
}
export const LINGO_QUESTS = [
  { id: 'xp', es: 'Gana 30 XP', en: 'Earn 30 XP', goal: 30, value: (day: { xp: number }) => day.xp },
  { id: 'lessons', es: 'Termina 2 lecciones', en: 'Finish 2 lessons', goal: 2, value: (day: { lessons: number }) => day.lessons },
  { id: 'perfect', es: 'Una lección sin errores', en: 'One lesson with no mistakes', goal: 1, value: (day: { perfect: number }) => day.perfect },
] as const;

const blank = (): LingoCourseState => ({ xp: 0, done: new Set(), legend: new Set(), words: new Map(), lessons: 0 });
const blankSecond = (): LingoSecond => ({ xp: 0, lessons: 0, done: new Set(), missions: new Map(), memory: new Map(), exams: new Set() });
interface Day { xp: number; lessons: number; perfect: number; paid: Set<string> }
/** El cálculo a medias: se le aplica un suceso tras otro y se puede guardar y retomar (ver ledger.ts). */
export interface LingoCore {
  state: LingoProgress; awarded: Map<string, number>; weeks: Map<string, number>; daily: Map<string, Day>;
  /** Desde cuándo corre la recarga de la siguiente vida, y último día estudiado. */
  since: number; last: string;
  /** Cuántos sucesos lleva y cuál fue el último. */
  count: number; at: string; id: string;
}
export const lingoCore = (): LingoCore => ({
  state: { xp: 0, gems: LINGO_RULES.gemsStart, hearts: LINGO_RULES.hearts, nextHeartAt: null, boostUntil: 0, legends: 0, streak: 0, best: 0, freezes: 0, days: new Set(), frozen: new Set(), today: { xp: 0, lessons: 0, perfect: 0 }, league: { tier: 0, xp: 0, goal: LINGO_RULES.promote[0] }, courses: new Map(), second: new Map(), lessons: 0, perfect: 0, units: 0, walked: 0, combo: 0, practices: 0, languages: 0, mastered: new Set() },
  awarded: new Map(), weeks: new Map(), daily: new Map(), since: 0, last: '', count: 0, at: '', id: '',
});
/** El orden de los sucesos es siempre el mismo, en cualquier teléfono y en el servidor. */
export const lingoOrder = (a: { at: string; id: string }, b: { at: string; id: string }): number => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

const HEART = LINGO_RULES.heartHours * 3_600_000;
function refill(hearts: number, since: number, time: number): { hearts: number; since: number } {
  if (hearts >= LINGO_RULES.hearts) return { hearts, since: time };
  const gained = Math.floor((time - since) / HEART);
  if (gained <= 0) return { hearts, since };
  const next = Math.min(LINGO_RULES.hearts, hearts + gained);
  return { hearts: next, since: next >= LINGO_RULES.hearts ? time : since + gained * HEART };
}
function study(core: LingoCore, day: string): void {
  const { state } = core;
  if (state.days.has(day)) return;
  if (core.last) {
    const gap: string[] = [];
    for (let cursor = lingoDayShift(core.last, 1); cursor < day; cursor = lingoDayShift(cursor, 1)) gap.push(cursor);
    if (gap.length && gap.length <= state.freezes) { state.freezes -= gap.length; gap.forEach((missed) => state.frozen.add(missed)); }
    else if (gap.length) state.streak = 0;
  }
  state.days.add(day); state.streak += 1; state.best = Math.max(state.best, state.streak);
  if ((LINGO_RULES.streakGifts as readonly number[]).includes(state.streak)) state.gems += LINGO_RULES.gems.streak;
  if (day > core.last) core.last = day;
}
const heart = (state: LingoProgress) => { state.hearts = Math.min(LINGO_RULES.hearts, state.hearts + 1); };
const combos = (state: LingoProgress, combo: number): number => {
  state.combo = Math.max(state.combo, combo);
  if (combo >= LINGO_RULES.combo[1]) { heart(state); return LINGO_RULES.xp.superCombo; }
  return combo >= LINGO_RULES.combo[0] ? LINGO_RULES.xp.combo : 0;
};

/** Lo que gana un suceso de la edición 1, o null si no suma nada. */
function first(core: LingoCore, event: LingoEvent, course: LingoCourseState): number | null {
  const { state } = core;
  const perfect = event.mistakes === 0;
  if (event.kind === 'legend') {
    if (state.gems < LINGO_RULES.price.legend || course.legend.has(event.unit ?? '')) return null;
    state.gems -= LINGO_RULES.price.legend;
    if (event.done && event.mistakes > LINGO_RULES.legendMistakes) return null;
  }
  if (!event.done) return null;
  if (event.kind === 'practice') { state.practices += 1; heart(state); return LINGO_RULES.xp.practice; }
  if (event.unit && event.kind === 'legend') { course.legend.add(event.unit); state.legends += 1; return LINGO_RULES.xp.legend; }
  if (event.unit && event.kind === 'jump') {
    const units = lingoUnits(event.course);
    const at = units.findIndex(({ id }) => id === event.unit);
    const opened = (event.through ? units.slice(0, at + 1) : units.slice(at, at + 1)).filter((unit) => LINGO_NODES.some((_, node) => !course.done.has(`${unit.id}:${node}`)));
    if ((!event.through && event.mistakes > LINGO_RULES.jumpMistakes) || at < 0 || !opened.length) return null;
    for (const unit of opened) LINGO_NODES.forEach((_, node) => course.done.add(`${unit.id}:${node}`));
    if (!event.through) state.walked += 1;
    state.gems += LINGO_RULES.gems.lesson;
    return LINGO_RULES.xp.jump;
  }
  if (!event.unit || event.node === undefined) return 0;
  const key = `${event.unit}:${event.node}`;
  let gained: number = LINGO_RULES.xp.again;
  if (!course.done.has(key)) {
    course.done.add(key); gained = LINGO_RULES.xp.lesson + (perfect ? LINGO_RULES.xp.perfect : 0);
    state.gems += LINGO_RULES.gems.lesson + (perfect ? LINGO_RULES.gems.perfect : 0);
    if (LINGO_NODES.every((_, node) => course.done.has(`${event.unit}:${node}`))) { state.gems += LINGO_RULES.gems.unit; state.walked += 1; }
  }
  return gained + combos(state, event.combo ?? 0);
}
/** Lo que gana un suceso de la edición 2. La misión pide 85 %; a los 7 días un repaso la confirma sin cerrar nada. */
function second(core: LingoCore, event: LingoEvent, course: LingoSecond): number | null {
  const { state } = core;
  for (const text of event.marks ?? []) {
    const mark = readLingoMark(text);
    if (!mark) continue;
    course.memory.set(`${mark.id}:${mark.skill}`, lingoRemember(course.memory.get(`${mark.id}:${mark.skill}`), mark.grade, event.day, mark.via));
    const sides = (['r', 'p'] as const).flatMap((skill) => course.memory.get(`${mark.id}:${skill}`) ?? []);
    if (sides.every((side) => side.stability >= LINGO_MASTERED)) state.mastered.add(mark.id);
  }
  if (!event.done) return null;
  const passed = event.correct > 0 && event.correct / (event.correct + event.mistakes) >= LINGO2.pass;
  const unit = lingo2Unit(event.course, event.unit);
  if (event.kind === 'practice') {
    const mission = unit ? course.missions.get(unit) : undefined;
    if (unit && mission && passed) course.missions.set(unit, { ...mission, confirmed: true });
    state.practices += 1; heart(state);
    return LINGO_RULES.xp.practice;
  }
  if (event.kind === 'exam') {
    if (!event.exam || course.exams.has(event.exam)) return null;
    course.exams.add(event.exam); state.gems += LINGO_RULES.gems.unit;
    return LINGO_RULES.xp.exam;
  }
  if (!unit) return null;
  if (event.kind === 'jump') {
    if (!event.through && !passed) return null;
    let opened = 0;
    for (let each = event.through ? 1 : unit; each <= unit; each += 1) {
      if (course.missions.has(each)) continue;
      opened += 1; course.missions.set(each, { day: event.day, confirmed: true });
      for (let node = 0; node < LINGO2.lessons; node += 1) course.done.add(`${each}:${node}`);
    }
    if (!opened) return null;
    if (!event.through) state.walked += 1;
    state.gems += LINGO_RULES.gems.lesson;
    return LINGO_RULES.xp.jump;
  }
  if (event.kind !== 'lesson' || event.node === undefined || event.node >= LINGO2.lessons) return null;
  const key = `${unit}:${event.node}`;
  let gained: number = LINGO_RULES.xp.again;
  if (!course.done.has(key) && (event.node !== LINGO2.mission || passed)) {
    const perfect = event.mistakes === 0;
    course.done.add(key); gained = LINGO_RULES.xp.lesson + (perfect ? LINGO_RULES.xp.perfect : 0);
    state.gems += LINGO_RULES.gems.lesson + (perfect ? LINGO_RULES.gems.perfect : 0);
    if (event.node === LINGO2.mission) { course.missions.set(unit, { day: event.day, confirmed: false }); state.gems += LINGO_RULES.gems.unit; state.walked += 1; }
  }
  return gained + combos(state, event.combo ?? 0);
}

/** Aplica un suceso. Tienen que llegar en el orden de `lingoOrder`. */
export function lingoApply(core: LingoCore, event: LingoEvent): void {
  const { state } = core;
  const time = Date.parse(event.at);
  core.count += 1; core.at = event.at; core.id = event.id;
  ({ hearts: state.hearts, since: core.since } = refill(state.hearts, core.since, time));
  if (event.kind === 'buy') {
    if (event.item === 'hearts' && state.gems >= LINGO_RULES.price.hearts && state.hearts < LINGO_RULES.hearts) { state.gems -= LINGO_RULES.price.hearts; state.hearts = LINGO_RULES.hearts; }
    if (event.item === 'boost' && state.gems >= LINGO_RULES.price.boost && state.boostUntil <= time) { state.gems -= LINGO_RULES.price.boost; state.boostUntil = time + LINGO_RULES.boostMinutes * 60_000; }
    if (event.item === 'freeze' && state.gems >= LINGO_RULES.price.freeze && state.freezes < LINGO_RULES.maxFreezes) { state.gems -= LINGO_RULES.price.freeze; state.freezes += 1; }
    return;
  }
  let course: LingoCourseState | LingoSecond;
  if (event.edition === 2) { course = state.second.get(event.course) ?? blankSecond(); state.second.set(event.course, course as LingoSecond); }
  else {
    const old = state.courses.get(event.course) ?? blank();
    course = old; state.courses.set(event.course, old);
    for (const [list, right] of [[event.strong, true], [event.weak, false]] as const) for (const id of list) {
      const word = { ...(old.words.get(id) ?? { level: 0, due: event.day, seen: 0, misses: 0 }) };
      word.seen += 1;
      // Sólo sube si ya tocaba repasarlo: acertar dos veces el mismo día no cuenta doble.
      if (!right) { word.level = 0; word.misses += 1; word.due = event.day; }
      else if (word.due <= event.day) { word.level = Math.min(LINGO_RULES.spacing.length - 1, word.level + 1); word.due = lingoDayShift(event.day, LINGO_RULES.spacing[word.level]!); }
      old.words.set(id, word);
      if (word.level >= 3) state.mastered.add(`${event.course}:${id}`);
    }
  }
  const lose = (count: number) => { if (state.hearts >= LINGO_RULES.hearts) core.since = time; state.hearts = Math.max(0, state.hearts - count); };
  if (event.kind === 'miss') { lose(1); return; }
  // Los exámenes y el repaso no cuestan vidas; las lecciones de antes traían sus errores juntos.
  if (event.edition !== 2 && event.kind === 'lesson' && !event.charged && event.mistakes > 0) lose(event.mistakes);
  const won = event.edition === 2 ? second(core, event, course as LingoSecond) : first(core, event, course as LingoCourseState);
  if (won === null) return;

  const gained = time < state.boostUntil ? won * 2 : won;
  const day = core.daily.get(event.day) ?? { xp: 0, lessons: 0, perfect: 0, paid: new Set<string>() };
  core.daily.set(event.day, day);
  if (event.mistakes === 0) { day.perfect += 1; state.perfect += 1; }
  day.lessons += 1; day.xp += gained; course.lessons += 1; course.xp += gained; state.lessons += 1; state.xp += gained;
  // Un idioma cuenta una sola vez, aunque se estudie en las dos ediciones.
  if ((state.courses.get(event.course)?.lessons ?? 0) + (state.second.get(event.course)?.lessons ?? 0) === LANGUAGE_LESSONS) state.languages += 1;
  const week = lingoWeek(event.day);
  core.weeks.set(week, (core.weeks.get(week) ?? 0) + gained);
  for (const quest of LINGO_QUESTS) if (!day.paid.has(quest.id) && quest.value(day) >= quest.goal) { day.paid.add(quest.id); state.gems += LINGO_RULES.gems.quest; }
  study(core, event.day);
  // Cada medalla paga sus gemas una sola vez, al ganarla.
  for (const award of lingoAchievements(state)) for (let level = core.awarded.get(award.id) ?? 0; level < award.level; level += 1) { state.gems += LINGO_RULES.awardGems[level] ?? 0; core.awarded.set(award.id, level + 1); }
}

/** Cómo se ve el avance en este momento. No cambia el cálculo: se puede pedir cada minuto sin releer el historial. */
export function lingoView(core: LingoCore, today: string, now = Date.now()): LingoProgress {
  const { hearts, since } = refill(core.state.hearts, core.since, now);
  const state: LingoProgress = { ...core.state, hearts, nextHeartAt: hearts < LINGO_RULES.hearts ? since + HEART : null, days: new Set(core.state.days), frozen: new Set(core.state.frozen), mastered: new Set(core.state.mastered),
    courses: new Map([...core.state.courses].map(([id, course]) => [id, { ...course, done: new Set(course.done), legend: new Set(course.legend), words: new Map(course.words) }])),
    second: new Map([...core.state.second].map(([id, course]) => [id, { ...course, done: new Set(course.done), missions: new Map(course.missions), memory: new Map(course.memory), exams: new Set(course.exams) }])) };
  // La racha se ve viva hoy y ayer; los días perdidos que cubre un protector no la rompen.
  if (core.last) {
    let missed = 0;
    for (let cursor = lingoDayShift(core.last, 1); cursor < today; cursor = lingoDayShift(cursor, 1)) missed += 1;
    if (missed > state.freezes) state.streak = 0;
  }
  const todays = core.daily.get(today);
  state.today = { xp: todays?.xp ?? 0, lessons: todays?.lessons ?? 0, perfect: todays?.perfect ?? 0 };

  const current = lingoWeek(today);
  let tier = 0;
  for (let week = [...core.weeks.keys()].sort()[0] ?? current; week < current; week = lingoDayShift(week, 7)) {
    const xp = core.weeks.get(week) ?? 0;
    if (tier < LINGO_RULES.promote.length && xp >= LINGO_RULES.promote[tier]!) tier += 1;
    else if (tier > 0 && xp < LINGO_RULES.demote) tier -= 1;
  }
  state.league = { tier, xp: core.weeks.get(current) ?? 0, goal: LINGO_RULES.promote[tier] ?? null };
  state.units = 0;
  for (const [id, course] of state.courses) state.units += lingoUnits(id).filter((unit) => LINGO_NODES.every((_, node) => course.done.has(`${unit.id}:${node}`))).length;
  for (const course of state.second.values()) state.units += course.missions.size;
  return state;
}
/** El cálculo completo, desde el primer suceso. */
export function lingoProgress(events: LingoEvent[], today: string, now = Date.now()): LingoProgress {
  const core = lingoCore();
  for (const event of [...events].sort(lingoOrder)) lingoApply(core, event);
  return lingoView(core, today, now);
}

/** Edición 2: lo que toca repasar hoy, primero lo más olvidado. */
export function lingo2Due(course: LingoCourseId, progress: LingoProgress, today: string, limit = 20): Array<{ id: string; skill: 'r' | 'p'; weak?: 'h' | 'v' }> {
  return [...progress.second.get(course)?.memory ?? []].filter(([, memory]) => memory.due <= today).sort(([a, one], [b, two]) => one.due.localeCompare(two.due) || one.stability - two.stability || (a < b ? -1 : 1))
    .slice(0, limit).map(([key, memory]) => ({ id: key.slice(0, -2), skill: key.slice(-1) as 'r' | 'p', ...(memory.weak ? { weak: memory.weak } : {}) }));
}
/** Edición 2: misiones aprobadas hace 7 días o más que todavía no se confirman. */
export const lingo2Confirm = (course: LingoCourseId, progress: LingoProgress, today: string): number[] =>
  [...progress.second.get(course)?.missions ?? []].filter(([, mission]) => !mission.confirmed && lingoDayShift(mission.day, LINGO2.confirmDays) <= today).map(([unit]) => unit).sort((a, b) => a - b);

/** El primer nivel sin terminar, en orden. */
export function lingoNext(course: LingoCourseId, progress: LingoProgress): { unit: string; node: number } | null {
  const done = progress.courses.get(course)?.done;
  for (const unit of lingoUnits(course)) for (let node = 0; node < LINGO_NODES.length; node += 1) if (!done?.has(`${unit.id}:${node}`)) return { unit: unit.id, node };
  return null;
}
/** Lo que toca repasar: primero lo más flojo y lo más atrasado. */
export function lingoDue(course: LingoCourseId, progress: LingoProgress, today: string, limit = 12): string[] {
  return [...progress.courses.get(course)?.words ?? []].filter(([, word]) => word.due <= today || word.level === 0)
    .sort(([, a], [, b]) => a.level - b.level || a.due.localeCompare(b.due) || b.misses - a.misses).slice(0, limit).map(([id]) => id);
}

/** Lecciones que hacen falta para que un idioma cuente en la medalla de políglota. */
const LANGUAGE_LESSONS = 5;
type AwardFacts = Pick<LingoProgress, 'best' | 'xp' | 'lessons' | 'perfect' | 'walked' | 'legends' | 'mastered' | 'combo' | 'practices' | 'languages'>;
const AWARDS: ReadonlyArray<{ id: string; es: string; en: string; steps: readonly number[]; unit: readonly [string, string]; value(facts: AwardFacts): number }> = [
  { id: 'streak', es: 'Constancia', en: 'Consistency', steps: [3, 7, 14, 30, 60, 100, 365], unit: ['días seguidos', 'days in a row'], value: (facts) => facts.best },
  { id: 'xp', es: 'Energía', en: 'Energy', steps: [100, 500, 2_000, 5_000, 10_000, 25_000], unit: ['XP', 'XP'], value: (facts) => facts.xp },
  { id: 'lessons', es: 'Estudiante', en: 'Student', steps: [5, 25, 75, 150, 300, 600], unit: ['lecciones y repasos', 'lessons and reviews'], value: (facts) => facts.lessons },
  { id: 'combo', es: 'En llamas', en: 'On fire', steps: [5, 10, 15, 20], unit: ['aciertos seguidos en una lección', 'right answers in a row in one lesson'], value: (facts) => facts.combo },
  { id: 'perfect', es: 'Sin fallos', en: 'Flawless', steps: [1, 10, 25, 50, 100], unit: ['lecciones perfectas', 'perfect lessons'], value: (facts) => facts.perfect },
  { id: 'words', es: 'Buena memoria', en: 'Good memory', steps: [10, 50, 150, 400, 800, 1_500], unit: ['palabras y frases dominadas', 'words and phrases mastered'], value: (facts) => facts.mastered.size },
  { id: 'units', es: 'Explorador', en: 'Explorer', steps: [1, 4, 8, 16, 40], unit: ['unidades', 'units'], value: (facts) => facts.walked },
  { id: 'practice', es: 'Repaso', en: 'Review', steps: [3, 15, 40, 100, 250], unit: ['repasos', 'reviews'], value: (facts) => facts.practices },
  { id: 'legends', es: 'Leyenda', en: 'Legend', steps: [1, 5, 15, 40], unit: ['unidades doradas', 'golden units'], value: (facts) => facts.legends },
  { id: 'languages', es: 'Políglota', en: 'Polyglot', steps: [1, 2, 3, 5], unit: ['idiomas con 5 lecciones', 'languages with 5 lessons'], value: (facts) => facts.languages },
];
export function lingoAchievements(progress: AwardFacts) {
  return AWARDS.map(({ value: read, ...award }) => {
    const value = read(progress);
    const level = award.steps.filter((goal) => value >= goal).length;
    return { ...award, value, level, goal: award.steps[Math.min(level, award.steps.length - 1)]! };
  });
}
export type LingoAward = ReturnType<typeof lingoAchievements>[number];
/** Las medallas que aparecieron entre un momento y otro. De cada una, sólo la más alta. */
export const lingoNewAwards = (before: AwardFacts, after: AwardFacts): LingoAward[] => {
  const old = new Map(lingoAchievements(before).map((award) => [award.id, award.level]));
  return lingoAchievements(after).filter((award) => award.level > (old.get(award.id) ?? 0));
};

/** Palabras y frases que se han fallado y aún no se dominan. */
export function lingoMistakes(course: LingoCourseId, progress: LingoProgress): string[] {
  return [...progress.courses.get(course)?.words ?? []].filter(([, word]) => word.misses > 0 && word.level < 3).sort(([, a], [, b]) => b.misses - a.misses || a.level - b.level).map(([id]) => id);
}
