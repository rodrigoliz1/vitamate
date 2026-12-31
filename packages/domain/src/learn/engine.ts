/** El progreso se calcula siempre a partir de los sucesos: mismo resultado en el teléfono y en el servidor. */
import { grade, learnOrder } from './grade.js';
import { LEARN_RULES as RULES } from './rules.js';
import type { AcademyId, AssessmentScope, Course, Exercise, Lesson, LearnEvent, LearnProfile, Unit } from './types.js';

export const dayShift = (day: string, amount: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + amount * 86_400_000).toISOString().slice(0, 10);
export const dayGap = (from: string, to: string): number => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
/** Lunes de la semana. */
export const weekOf = (day: string): string => dayShift(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));

export interface Library { courses: Course[]; lessons: Map<string, { course: Course; unit: Unit; lesson: Lesson }>; exercises: Map<string, { course: Course; lesson: Lesson; exercise: Exercise }> }
export function library(courses: Course[]): Library {
  const lessons: Library['lessons'] = new Map();
  const exercises: Library['exercises'] = new Map();
  for (const course of courses) for (const unit of course.units) for (const lesson of unit.lessons) {
    lessons.set(lesson.id, { course, unit, lesson });
    for (const exercise of lesson.exercises) exercises.set(exercise.id, { course, lesson, exercise });
  }
  return { courses, lessons, exercises };
}

/** Ejercicios que componen una evaluación: repartidos entre las lecciones, siempre los mismos para un intento dado. */
export function examOf(lib: Library, scope: AssessmentScope, ref: string): Exercise[] {
  const lessons = scope === 'unit'
    ? lib.courses.flatMap((course) => course.units).find((unit) => unit.id === ref)?.lessons ?? []
    : scope === 'course' ? lib.courses.find((course) => course.id === ref)?.units.flatMap((unit) => unit.lessons) ?? []
    : lib.courses.flatMap((course) => course.units.flatMap((unit) => unit.lessons));
  const size = scope === 'unit' ? RULES.unitExam : scope === 'course' ? RULES.courseExam : RULES.diagnostic;
  const gradable = lessons.map((lesson) => lesson.exercises.filter(({ type }) => type !== 'short' && type !== 'sim'));
  const picked: Exercise[] = [];
  const step = scope === 'diagnostic' ? Math.max(1, Math.floor(gradable.length / size)) : 1;
  for (let round = 0; picked.length < size && round < 8; round += 1) {
    for (let index = 0; index < gradable.length && picked.length < size; index += step) {
      const list = gradable[index];
      const exercise = list[learnOrder(`${ref}:${index}`, list.length)[round]];
      if (exercise && !picked.includes(exercise)) picked.push(exercise);
    }
  }
  return picked;
}

export interface Mastery { concept: string; box: number; due: string; seen: number; right: number; wrong: number; last: string }
export interface Attempt { event: LearnEvent; correct: number; total: number; score: number; passed: boolean; xp: number }
export interface Progress {
  xp: number; byAcademy: Record<AcademyId, number>; lessons: Set<string>; perfect: Set<string>; units: Set<string>; courses: Map<string, string>;
  exams: Map<string, { best: number; passed: boolean; tries: number }>;
  mastery: Map<string, Mastery>; missed: Map<string, number>;
  days: Map<string, { xp: number; seconds: number; lessons: number; concepts: number }>;
  weeks: Map<string, number>; attempts: Attempt[];
}

const emptyAcademies = (): Record<AcademyId, number> => ({ nutrition: 0, training: 0, body: 0, sleep: 0, mind: 0, health: 0, women: 0 });

export function progressOf(lib: Library, events: LearnEvent[]): Progress {
  const state: Progress = { xp: 0, byAcademy: emptyAcademies(), lessons: new Set(), perfect: new Set(), units: new Set(), courses: new Map(), exams: new Map(), mastery: new Map(), missed: new Map(), days: new Map(), weeks: new Map(), attempts: [] };
  const seen = new Set<string>();
  const reviews = new Map<string, number>();
  const ordered = [...events].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  for (const event of ordered) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    // Cada ejercicio cuenta una vez por suceso, aunque llegue repetido.
    const answers = [...new Map(event.answers.map((given) => [given.x, given])).values()].flatMap((given) => {
      const found = lib.exercises.get(given.x);
      return found ? [{ ...found, ok: grade(found.exercise, given.r) }] : [];
    });
    if (!answers.length) continue;
    const correct = answers.filter(({ ok }) => ok).length;
    let score = correct / answers.length;
    let passed = false;
    let xp = 0;
    let academy = answers[0].course.academy;
    const gain = (amount: number, to: AcademyId = academy) => { xp += amount; state.byAcademy[to] += amount; };

    if (event.type === 'lesson') {
      const found = lib.lessons.get(event.ref);
      // Terminada solo si respondió todos sus ejercicios.
      if (!found || !found.lesson.exercises.every((exercise) => event.answers.some((given) => given.x === exercise.id))) continue;
      academy = found.course.academy;
      passed = true;
      if (!state.lessons.has(event.ref)) { state.lessons.add(event.ref); gain(RULES.xp.lesson); }
      if (score === 1 && !state.perfect.has(event.ref)) { state.perfect.add(event.ref); gain(RULES.xp.perfect); }
    } else if (event.type === 'review') {
      const count = reviews.get(event.day) ?? 0;
      // Solo premia si al menos un concepto ya tocaba repasarse.
      const due = answers.some(({ exercise }) => { const item = state.mastery.get(exercise.concept); return item && item.due <= event.day; });
      if (due && count < RULES.xp.reviewsPerDay) { reviews.set(event.day, count + 1); gain(RULES.xp.review); }
      passed = true;
    } else if (event.type === 'exam') {
      const wanted = examOf(lib, event.scope, event.ref);
      if (!wanted.length || !wanted.every((exercise) => event.answers.some((given) => given.x === exercise.id))) continue;
      score = answers.filter(({ exercise, ok }) => ok && wanted.includes(exercise)).length / wanted.length;
      passed = score >= RULES.pass;
      if (event.scope !== 'diagnostic') {
        const key = `${event.scope}:${event.ref}`;
        const before = state.exams.get(key);
        state.exams.set(key, { best: Math.max(score, before?.best ?? 0), passed: passed || Boolean(before?.passed), tries: (before?.tries ?? 0) + 1 });
        if (passed && !before?.passed) gain(RULES.xp.exam);
      }
    }

    // Dominio por concepto: una vez por suceso, con su peor resultado.
    const concepts = new Map<string, boolean>();
    for (const { exercise, ok } of answers) {
      concepts.set(exercise.concept, ok && (concepts.get(exercise.concept) ?? true));
      if (!ok) state.missed.set(exercise.id, (state.missed.get(exercise.id) ?? 0) + 1);
    }
    for (const [concept, ok] of concepts) {
      const item = state.mastery.get(concept) ?? { concept, box: 0, due: event.day, seen: 0, right: 0, wrong: 0, last: event.day };
      const due = item.due <= event.day;
      if (event.type === 'exam' && event.scope === 'diagnostic') { if (ok) item.box = Math.max(item.box, 2); }
      else if (!ok) item.box = Math.max(0, item.box - 2);
      else if (due) item.box = Math.min(RULES.intervals.length - 1, item.box + 1);
      // Acertar antes de tiempo no adelanta ni atrasa la próxima fecha.
      if (!ok || due) item.due = dayShift(event.day, ok ? RULES.intervals[item.box] : 0);
      item.seen += 1; item[ok ? 'right' : 'wrong'] += 1; item.last = event.day;
      state.mastery.set(concept, item);
    }

    // Unidades y cursos que este suceso completó.
    for (const course of lib.courses) {
      for (const unit of course.units) if (!state.units.has(unit.id) && unit.lessons.every((lesson) => state.lessons.has(lesson.id))) { state.units.add(unit.id); gain(RULES.xp.unit, course.academy); }
      if (!state.courses.has(course.id) && course.units.every((unit) => state.units.has(unit.id)) && state.exams.get(`course:${course.id}`)?.passed) { state.courses.set(course.id, event.day); gain(RULES.xp.course, course.academy); }
    }

    state.xp += xp;
    const day = state.days.get(event.day) ?? { xp: 0, seconds: 0, lessons: 0, concepts: 0 };
    day.xp += xp; day.seconds += Math.min(1_800, Math.max(0, event.seconds || 0)); day.lessons += event.type === 'lesson' ? 1 : 0; day.concepts += event.type === 'review' ? concepts.size : 0;
    state.days.set(event.day, day);
    state.weeks.set(weekOf(event.day), (state.weeks.get(weekOf(event.day)) ?? 0) + xp);
    state.attempts.push({ event, correct, total: answers.length, score, passed, xp });
  }
  return state;
}

export interface LearnStreak { current: number; best: number; freezes: number; today: boolean; frozen: string[]; weeks: number }
export function streakOf(days: Iterable<string>, today: string): LearnStreak {
  const studied = [...new Set(days)].filter((day) => day <= today).sort();
  let current = 0; let best = 0; let freezes = 0; let since = 0; let last = '';
  const frozen: string[] = [];
  for (const day of studied) {
    const gap = last ? dayGap(last, day) : 1;
    if (gap === 2 && freezes > 0) { freezes -= 1; frozen.push(dayShift(last, 1)); current += 1; }
    else current = gap === 1 ? current + 1 : 1;
    since += 1;
    if (since >= RULES.freezeEvery) { since = 0; freezes = Math.min(RULES.freezeMax, freezes + 1); }
    best = Math.max(best, current);
    last = day;
  }
  const gap = last ? dayGap(last, today) : Infinity;
  // Ayer sin estudiar hoy todavía no rompe nada; anteayer, solo si queda un comodín.
  if (gap > 2 || (gap === 2 && freezes === 0)) current = 0;
  const active = new Set(studied.map(weekOf));
  let weeks = 0;
  for (let week = weekOf(today); active.has(week) || (weeks === 0 && week === weekOf(today)); week = dayShift(week, -7)) if (active.has(week)) weeks += 1;
  return { current, best, freezes, today: last === today, frozen, weeks };
}

/** Liga según las semanas ya cerradas. Una semana sin estudiar baja una liga. */
export function leagueOf(weeks: Map<string, number>, today: string): { tier: number; xp: number; goal: number | null } {
  const now = weekOf(today);
  const first = [...weeks.keys()].sort()[0];
  let tier = 0;
  for (let week = first ?? now; week < now; week = dayShift(week, 7)) {
    const xp = weeks.get(week) ?? 0;
    if (tier < RULES.promote.length && xp >= RULES.promote[tier]) tier += 1;
    else if (tier > 0 && xp < RULES.demote) tier -= 1;
  }
  return { tier, xp: weeks.get(now) ?? 0, goal: RULES.promote[tier] ?? null };
}

export function levelOf(xp: number): { index: number; name: string; next: number | null; fraction: number } {
  let index = 0;
  while (index + 1 < RULES.levels.length && xp >= RULES.levels[index + 1].xp) index += 1;
  const next = RULES.levels[index + 1]?.xp ?? null;
  return { index, name: RULES.levels[index].name, next, fraction: next === null ? 1 : (xp - RULES.levels[index].xp) / (next - RULES.levels[index].xp) };
}

export const masteryShare = (box: number): number => box / (RULES.intervals.length - 1);
export const dueConcepts = (state: Progress, today: string): Mastery[] => [...state.mastery.values()].filter((item) => item.due <= today).sort((a, b) => a.box - b.box || a.due.localeCompare(b.due));

/** Ejercicios del repaso: conceptos vencidos (o los más flojos), prefiriendo lo que se ha fallado. */
export function reviewSet(lib: Library, state: Progress, today: string, size: number = RULES.review): Exercise[] {
  const due = dueConcepts(state, today);
  const pool = due.length ? due : [...state.mastery.values()].sort((a, b) => a.box - b.box);
  const all = [...lib.exercises.values()].map(({ exercise }) => exercise);
  const picked: Exercise[] = [];
  for (const item of pool) {
    const options = all.filter((exercise) => exercise.concept === item.concept);
    if (!options.length) continue;
    // Alterna ejercicios del mismo concepto: el más fallado y, a igualdad, el que toca en este intento.
    const turn = learnOrder(`${item.concept}:${item.seen}`, options.length);
    picked.push(turn.map((index) => options[index]).sort((a, b) => (state.missed.get(b.id) ?? 0) - (state.missed.get(a.id) ?? 0))[0]);
    if (picked.length >= size) break;
  }
  return picked;
}

export interface Recommendation { kind: 'review' | 'lesson' | 'exam' | 'course'; ref: string }
export function nextLessonOf(course: Course, state: Progress): Lesson | undefined {
  return course.units.flatMap((unit) => unit.lessons).find((lesson) => !state.lessons.has(lesson.id));
}
export function recommend(lib: Library, state: Progress, profile: LearnProfile, today: string): Recommendation[] {
  const list: Recommendation[] = [];
  if (dueConcepts(state, today).length >= 3) list.push({ kind: 'review', ref: '' });
  const rank = (course: Course) => (course.id === profile.activeCourse ? 0 : profile.interests.includes(course.academy) ? 1 : 2);
  for (const course of [...lib.courses].sort((a, b) => rank(a) - rank(b) || a.level - b.level)) {
    if (state.courses.has(course.id)) continue;
    const lesson = nextLessonOf(course, state);
    list.push(lesson ? { kind: 'lesson', ref: lesson.id } : { kind: 'exam', ref: course.id });
  }
  return list.slice(0, 3);
}

export function learnGoalProgress(profile: LearnProfile, state: Progress, today: string): { done: number; target: number; fraction: number } | null {
  if (profile.goal.kind === 'off') return null;
  const day = state.days.get(today);
  const done = !day ? 0 : profile.goal.kind === 'minutes' ? Math.floor(day.seconds / 60) : profile.goal.kind === 'lessons' ? day.lessons : day.concepts;
  return { done, target: profile.goal.value, fraction: Math.min(1, done / profile.goal.value) };
}

export interface Achievement { id: string; name: string; detail: string; icon: 'spark' | 'unit' | 'academy' | 'streak' | 'body' | 'food' | 'move' | 'review' | 'team'; earned: string | null }
export function achievementsOf(lib: Library, state: Progress, today: string): Achievement[] {
  const first = (test: (subset: Progress['attempts']) => boolean): string | null => {
    for (let index = 0; index < state.attempts.length; index += 1) if (test(state.attempts.slice(0, index + 1))) return state.attempts[index].event.day;
    return null;
  };
  const courseDone = (academy: AcademyId) => { const found = lib.courses.find((course) => course.academy === academy && state.courses.has(course.id)); return found ? state.courses.get(found.id)! : null; };
  const unitLessons = lib.courses.flatMap((course) => course.units);
  const make = (id: string, icon: Achievement['icon'], name: string, detail: string, earned: string | null): Achievement => ({ id, icon, name, detail, earned });
  const streak = streakOf(state.days.keys(), today);
  return [
    make('first-lesson', 'spark', 'Primera lección', 'Termina una lección.', first((list) => list.some(({ event }) => event.type === 'lesson'))),
    make('first-unit', 'unit', 'Primera unidad', 'Termina todas las lecciones de una unidad.', first((list) => { const done = new Set(list.map(({ event }) => event.type === 'lesson' ? event.ref : '')); return unitLessons.some((unit) => unit.lessons.every((lesson) => done.has(lesson.id))); })),
    make('first-academy', 'academy', 'Primer curso completo', 'Termina un curso y aprueba su evaluación final.', [...state.courses.values()].sort()[0] ?? null),
    make('week', 'streak', 'Constancia semanal', 'Estudia siete días seguidos.', streak.best >= 7 ? first((list) => streakOf(list.map(({ event }) => event.day), today).best >= 7) : null),
    make('anatomy', 'body', 'Especialista en anatomía', 'Completa el curso del cuerpo humano.', courseDone('body')),
    make('nutrition', 'food', 'Explorador de nutrición', 'Termina cinco lecciones de nutrición.', first((list) => new Set(list.filter(({ event }) => event.type === 'lesson' && lib.lessons.get(event.ref)?.course.academy === 'nutrition').map(({ event }) => event.ref)).size >= 5)),
    make('training', 'move', 'Dominio del entrenamiento', 'Completa el curso de entrenamiento.', courseDone('training')),
    make('review', 'review', 'Repaso constante', 'Termina diez repasos.', first((list) => list.filter(({ event }) => event.type === 'review').length >= 10)),
  ];
}

export interface Mission { id: string; name: string; done: number; target: number }
export function missionsOf(state: Progress, today: string): Mission[] {
  const week = weekOf(today);
  const mine = state.attempts.filter(({ event }) => weekOf(event.day) === week);
  const lessons = mine.filter(({ event }) => event.type === 'lesson').length;
  const concepts = [...state.days].filter(([day]) => weekOf(day) === week).reduce((sum, [, day]) => sum + day.concepts, 0);
  const exams = mine.filter(({ event, passed }) => event.type === 'exam' && event.scope !== 'diagnostic' && passed).length;
  return [
    { id: 'lessons', name: 'Completa tres lecciones esta semana', done: Math.min(3, lessons), target: 3 },
    { id: 'concepts', name: 'Repasa cinco conceptos', done: Math.min(5, concepts), target: 5 },
    { id: 'exam', name: 'Aprueba una evaluación', done: Math.min(1, exams), target: 1 },
  ];
}

export const DEFAULT_LEARN_PROFILE: LearnProfile = { interests: [], knowledge: 1, goal: { kind: 'minutes', value: 5 }, format: 'mixed', reminder: '', ranked: false, sound: true, calm: false, activeCourse: '', onboarded: false, updatedAt: '' };
