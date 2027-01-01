/** El avance de VitaLingo se calcula de la lista de sucesos; teléfono y servidor llegan a lo mismo. */
import { LINGO_NODES, lingoUnits, type LingoCourseId } from './course.js';

export interface LingoEvent {
  id: string; at: string; day: string; course: LingoCourseId;
  /** miss: un error, descuenta su vida al momento. legend: el nivel dorado de una unidad. */
  kind: 'lesson' | 'practice' | 'jump' | 'buy' | 'miss' | 'legend';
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
  xp: { lesson: 10, perfect: 5, again: 5, practice: 10, jump: 30, legend: 40, combo: 2, superCombo: 5 }, gems: { lesson: 5, perfect: 2, quest: 10, unit: 20, streak: 50 }, jumpMistakes: 2, legendMistakes: 2,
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
export interface LingoProgress {
  xp: number; gems: number; hearts: number; nextHeartAt: number | null; boostUntil: number; legends: number;
  streak: number; best: number; freezes: number; days: Set<string>; frozen: Set<string>;
  today: { xp: number; lessons: number; perfect: number };
  league: { tier: number; xp: number; goal: number | null };
  courses: Map<LingoCourseId, LingoCourseState>;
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
export function lingoProgress(events: LingoEvent[], today: string, now = Date.now()): LingoProgress {
  const state: LingoProgress = { xp: 0, gems: LINGO_RULES.gemsStart, hearts: LINGO_RULES.hearts, nextHeartAt: null, boostUntil: 0, legends: 0, streak: 0, best: 0, freezes: 0, days: new Set(), frozen: new Set(), today: { xp: 0, lessons: 0, perfect: 0 }, league: { tier: 0, xp: 0, goal: LINGO_RULES.promote[0] }, courses: new Map(), lessons: 0, perfect: 0, units: 0, walked: 0, combo: 0, practices: 0, languages: 0, mastered: new Set() };
  const awarded = new Map<string, number>();
  const weeks = new Map<string, number>();
  const daily = new Map<string, { xp: number; lessons: number; perfect: number; paid: Set<string> }>();
  const step = LINGO_RULES.heartHours * 3_600_000;
  let since = 0; // desde cuándo corre la recarga de la siguiente vida
  const refill = (time: number) => {
    if (state.hearts >= LINGO_RULES.hearts) { since = time; return; }
    const gained = Math.floor((time - since) / step);
    if (gained <= 0) return;
    state.hearts = Math.min(LINGO_RULES.hearts, state.hearts + gained); since = state.hearts >= LINGO_RULES.hearts ? time : since + gained * step;
  };
  let last = '';
  const study = (day: string) => {
    if (state.days.has(day)) return;
    if (last) {
      const gap: string[] = [];
      for (let cursor = lingoDayShift(last, 1); cursor < day; cursor = lingoDayShift(cursor, 1)) gap.push(cursor);
      if (gap.length && gap.length <= state.freezes) { state.freezes -= gap.length; gap.forEach((missed) => state.frozen.add(missed)); }
      else if (gap.length) state.streak = 0;
    }
    state.days.add(day); state.streak += 1; state.best = Math.max(state.best, state.streak);
    if ((LINGO_RULES.streakGifts as readonly number[]).includes(state.streak)) state.gems += LINGO_RULES.gems.streak;
    if (day > last) last = day;
  };

  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))) {
    const time = Date.parse(event.at);
    refill(time);
    if (event.kind === 'buy') {
      if (event.item === 'hearts' && state.gems >= LINGO_RULES.price.hearts && state.hearts < LINGO_RULES.hearts) { state.gems -= LINGO_RULES.price.hearts; state.hearts = LINGO_RULES.hearts; }
      if (event.item === 'boost' && state.gems >= LINGO_RULES.price.boost && state.boostUntil <= time) { state.gems -= LINGO_RULES.price.boost; state.boostUntil = time + LINGO_RULES.boostMinutes * 60_000; }
      if (event.item === 'freeze' && state.gems >= LINGO_RULES.price.freeze && state.freezes < LINGO_RULES.maxFreezes) { state.gems -= LINGO_RULES.price.freeze; state.freezes += 1; }
      continue;
    }
    let course = state.courses.get(event.course);
    if (!course) { course = blank(); state.courses.set(event.course, course); }
    for (const [list, right] of [[event.strong, true], [event.weak, false]] as const) for (const id of list) {
      const word = course.words.get(id) ?? { level: 0, due: event.day, seen: 0, misses: 0 };
      word.seen += 1;
      // Sólo sube si ya tocaba repasarlo: acertar dos veces el mismo día no cuenta doble.
      if (!right) { word.level = 0; word.misses += 1; word.due = event.day; }
      else if (word.due <= event.day) { word.level = Math.min(LINGO_RULES.spacing.length - 1, word.level + 1); word.due = lingoDayShift(event.day, LINGO_RULES.spacing[word.level]); }
      course.words.set(id, word);
      if (word.level >= 3) state.mastered.add(`${event.course}:${id}`);
    }
    const lose = (count: number) => { if (state.hearts >= LINGO_RULES.hearts) since = time; state.hearts = Math.max(0, state.hearts - count); };
    if (event.kind === 'miss') { lose(1); continue; }
    // Los exámenes y el repaso no cuestan vidas; las lecciones de antes traían sus errores juntos.
    if (event.kind === 'lesson' && !event.charged && event.mistakes > 0) lose(event.mistakes);
    if (event.kind === 'legend') {
      if (state.gems < LINGO_RULES.price.legend || course.legend.has(event.unit ?? '')) continue;
      state.gems -= LINGO_RULES.price.legend;
      if (event.done && event.mistakes > LINGO_RULES.legendMistakes) continue;
    }
    if (!event.done) continue;

    const day = daily.get(event.day) ?? { xp: 0, lessons: 0, perfect: 0, paid: new Set<string>() };
    daily.set(event.day, day);
    let gained = 0;
    const perfect = event.mistakes === 0;
    if (event.kind === 'practice') { gained = LINGO_RULES.xp.practice; state.practices += 1; state.hearts = Math.min(LINGO_RULES.hearts, state.hearts + 1); }
    else if (event.unit && event.kind === 'legend') { course.legend.add(event.unit); state.legends += 1; gained = LINGO_RULES.xp.legend; }
    else if (event.unit && event.kind === 'jump') {
      const units = lingoUnits(event.course);
      const at = units.findIndex(({ id }) => id === event.unit);
      const opened = (event.through ? units.slice(0, at + 1) : units.slice(at, at + 1)).filter((unit) => LINGO_NODES.some((_, node) => !course.done.has(`${unit.id}:${node}`)));
      if ((!event.through && event.mistakes > LINGO_RULES.jumpMistakes) || at < 0 || !opened.length) continue;
      for (const unit of opened) LINGO_NODES.forEach((_, node) => course.done.add(`${unit.id}:${node}`));
      if (!event.through) state.walked += 1;
      gained = LINGO_RULES.xp.jump; state.gems += LINGO_RULES.gems.lesson;
    } else if (event.unit && event.node !== undefined) {
      const key = `${event.unit}:${event.node}`;
      if (course.done.has(key)) gained = LINGO_RULES.xp.again;
      else {
        course.done.add(key); gained = LINGO_RULES.xp.lesson + (perfect ? LINGO_RULES.xp.perfect : 0);
        state.gems += LINGO_RULES.gems.lesson + (perfect ? LINGO_RULES.gems.perfect : 0);
        if (LINGO_NODES.every((_, node) => course.done.has(`${event.unit}:${node}`))) { state.gems += LINGO_RULES.gems.unit; state.walked += 1; }
      }
      const combo = event.combo ?? 0;
      state.combo = Math.max(state.combo, combo);
      if (combo >= LINGO_RULES.combo[1]) { gained += LINGO_RULES.xp.superCombo; state.hearts = Math.min(LINGO_RULES.hearts, state.hearts + 1); }
      else if (combo >= LINGO_RULES.combo[0]) gained += LINGO_RULES.xp.combo;
    }
    if (time < state.boostUntil) gained *= 2;
    if (perfect) { day.perfect += 1; state.perfect += 1; }
    day.lessons += 1; day.xp += gained; course.lessons += 1; if (course.lessons === LANGUAGE_LESSONS) state.languages += 1; course.xp += gained; state.lessons += 1; state.xp += gained;
    weeks.set(lingoWeek(event.day), (weeks.get(lingoWeek(event.day)) ?? 0) + gained);
    for (const quest of LINGO_QUESTS) if (!day.paid.has(quest.id) && quest.value(day) >= quest.goal) { day.paid.add(quest.id); state.gems += LINGO_RULES.gems.quest; }
    study(event.day);
    // Cada medalla paga sus gemas una sola vez, al ganarla.
    for (const award of lingoAchievements(state)) for (let level = awarded.get(award.id) ?? 0; level < award.level; level += 1) { state.gems += LINGO_RULES.awardGems[level] ?? 0; awarded.set(award.id, level + 1); }
  }

  refill(now);
  state.nextHeartAt = state.hearts < LINGO_RULES.hearts ? since + step : null;
  // La racha se ve viva hoy y ayer; los días perdidos que cubre un protector no la rompen.
  if (last) {
    let missed = 0;
    for (let cursor = lingoDayShift(last, 1); cursor < today; cursor = lingoDayShift(cursor, 1)) missed += 1;
    if (missed > state.freezes) state.streak = 0;
  }
  const todays = daily.get(today);
  if (todays) state.today = { xp: todays.xp, lessons: todays.lessons, perfect: todays.perfect };

  const current = lingoWeek(today);
  let tier = 0;
  for (let week = [...weeks.keys()].sort()[0] ?? current; week < current; week = lingoDayShift(week, 7)) {
    const xp = weeks.get(week) ?? 0;
    if (tier < LINGO_RULES.promote.length && xp >= LINGO_RULES.promote[tier]) tier += 1;
    else if (tier > 0 && xp < LINGO_RULES.demote) tier -= 1;
  }
  state.league = { tier, xp: weeks.get(current) ?? 0, goal: LINGO_RULES.promote[tier] ?? null };
  for (const [id, course] of state.courses) state.units += lingoUnits(id).filter((unit) => LINGO_NODES.every((_, node) => course.done.has(`${unit.id}:${node}`))).length;
  return state;
}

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
