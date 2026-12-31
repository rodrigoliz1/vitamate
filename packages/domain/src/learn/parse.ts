/**
 * Formato de autoría de un curso, en texto plano:
 *
 *   key: value                 cabecera del curso (title, academy, level, version, status…)
 *   source: Título | https://… | 2026-12-31
 *   goal: objetivo del curso
 *   %% id | Título | Descripción            unidad
 *   @@ id | Título | minutos                lección
 *   = objetivo de la lección
 *   # subtítulo   - punto   > idea clave   ! ejemplo   texto suelto
 *   $ concepto | Término | Definición       (también es la tarjeta de memoria)
 *   ?tipo concepto pregunta                 ejercicio; tipo: choice case fix fill chart truefalse match order classify hotspot short sim
 *   + correcta   ~ incorrecta   * a|sinónimo (palabras esperadas)   : explicación
 *   A = B (match)   1. paso (order)   [Categoría] a; b (classify)   | etiqueta = 5 (chart)
 *   ^ situación o dato   & clave valor (figure, sim, min, max, unit, true/false)
 */
import type { AcademyId, Block, ContentStatus, Course, Exercise, ExerciseType, Lesson } from './types.js';

export const FIGURES: Record<string, string[]> = {
  'body-front': ['pectoral', 'deltoid', 'biceps', 'abs', 'quadriceps', 'forearm', 'tibialis'],
  'body-back': ['trapezius', 'lats', 'triceps', 'glutes', 'hamstrings', 'calves', 'lowerback'],
  skeleton: ['skull', 'clavicle', 'ribs', 'spine', 'humerus', 'pelvis', 'femur', 'tibia'],
  organs: ['brain', 'lungs', 'heart', 'liver', 'stomach', 'intestine', 'kidneys'],
};
export const ACADEMY_IDS: AcademyId[] = ['nutrition', 'training', 'body', 'sleep', 'mind', 'health', 'women'];
const STATUSES: ContentStatus[] = ['draft', 'review', 'specialist_review', 'published', 'beta', 'unpublished'];
const TYPES: ExerciseType[] = ['choice', 'case', 'fix', 'fill', 'chart', 'truefalse', 'match', 'order', 'classify', 'hotspot', 'short', 'sim'];

interface Draft { type: ExerciseType; concept: string; prompt: string; explanation: string; context: string; right: string[]; wrong: string[]; keywords: string[][]; pairs: Array<[string, string]>; steps: string[]; categories: string[]; items: Array<{ text: string; category: number }>; data: Array<{ label: string; value: number }>; set: Record<string, string> }

/** La posición correcta cambia de un ejercicio a otro, pero es siempre la misma para el mismo. */
export function turnOf(id: string, length: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return length ? hash % length : 0;
}

function build(draft: Draft, id: string): Exercise {
  const base = { id, concept: draft.concept, prompt: draft.prompt, explanation: draft.explanation, difficulty: 1 as 1 | 2 | 3 };
  const options = () => {
    const turn = turnOf(id, draft.wrong.length + 1);
    const list = [...draft.wrong];
    list.splice(turn, 0, draft.right[0] ?? '');
    return { options: list, answer: turn };
  };
  const context = draft.context ? { context: draft.context } : {};
  switch (draft.type) {
    case 'choice': case 'case': case 'fix': case 'fill': return { ...base, type: draft.type, difficulty: draft.type === 'choice' ? 1 : 2, ...context, ...options() };
    case 'chart': return { ...base, type: 'chart', difficulty: 2, ...context, unit: draft.set.unit ?? '', data: draft.data, ...options() };
    case 'truefalse': return { ...base, type: 'truefalse', answer: draft.set.answer === 'true' };
    case 'match': return { ...base, type: 'match', difficulty: 2, pairs: draft.pairs };
    case 'order': return { ...base, type: 'order', difficulty: 2, steps: draft.steps };
    case 'classify': return { ...base, type: 'classify', difficulty: 2, categories: draft.categories, items: draft.items };
    case 'hotspot': return { ...base, type: 'hotspot', difficulty: 2, figure: (draft.set.figure ?? '') as never, answer: draft.right[0] ?? '' };
    case 'short': return { ...base, type: 'short', difficulty: 3, keywords: draft.keywords, min: Number(draft.set.min ?? 1) };
    case 'sim': return { ...base, type: 'sim', difficulty: 3, sim: (draft.set.sim ?? '') as never, min: Number(draft.set.min), max: Number(draft.set.max) };
  }
}

export function parseCourse(source: string): Course {
  const course: Course = { id: '', academy: 'health', title: '', description: '', level: 1, version: 1, status: 'draft', language: 'es', reviewedOn: '', reviewer: '', premium: false, requires: [], objectives: [], sources: [], units: [] };
  let lesson: Lesson | null = null;
  let draft: Draft | null = null;
  const flush = () => { if (draft && lesson) lesson.exercises.push(build(draft, `${lesson.id}-e${lesson.exercises.length + 1}`)); draft = null; };
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const mark = line.slice(0, 2);
    const rest = line.slice(2).trim();
    if (mark === '%%') {
      flush(); lesson = null;
      const [id = '', title = '', description = ''] = rest.split('|').map((part) => part.trim());
      course.units.push({ id, title, description, lessons: [] });
    } else if (mark === '@@') {
      flush();
      const [id = '', title = '', minutes = '4'] = rest.split('|').map((part) => part.trim());
      lesson = { id, title, minutes: Number(minutes), objective: '', blocks: [], concepts: [], exercises: [] };
      course.units[course.units.length - 1]?.lessons.push(lesson);
    } else if (!lesson) {
      const at = line.indexOf(':');
      if (at < 0) continue;
      const key = line.slice(0, at).trim();
      const value = line.slice(at + 1).trim();
      if (key === 'source') { const [title = '', url = '', consulted = ''] = value.split('|').map((part) => part.trim()); course.sources.push({ title, url, consulted }); }
      else if (key === 'goal') course.objectives.push(value);
      else if (key === 'requires') course.requires = value.split(',').map((part) => part.trim()).filter(Boolean);
      else if (key === 'level' || key === 'version') course[key] = Number(value) as 1;
      else if (key === 'premium') course.premium = value === 'true';
      else if (key === 'id' || key === 'title' || key === 'description' || key === 'reviewedOn' || key === 'reviewer') course[key] = value;
      else if (key === 'academy') course.academy = value as AcademyId;
      else if (key === 'status') course.status = value as ContentStatus;
      else if (key === 'language') course.language = value as 'es' | 'en';
    } else if (line.startsWith('?')) {
      flush();
      const [type, concept, ...prompt] = line.slice(1).split(/\s+/);
      draft = { type: type as ExerciseType, concept: concept ?? '', prompt: prompt.join(' '), explanation: '', context: '', right: [], wrong: [], keywords: [], pairs: [], steps: [], categories: [], items: [], data: [], set: {} };
    } else if (draft) {
      if (line.startsWith('+ ')) draft.right.push(rest);
      else if (line.startsWith('~ ')) draft.wrong.push(rest);
      else if (line.startsWith(': ')) draft.explanation = rest;
      else if (line.startsWith('^ ')) draft.context = rest;
      else if (line.startsWith('& ')) { const [key, ...value] = rest.split(/\s+/); draft.set[key] = value.join(' '); }
      else if (line.startsWith('* ')) draft.keywords.push(rest.split('|').map((part) => part.trim()));
      else if (line.startsWith('| ')) { const [label, value] = rest.split('='); draft.data.push({ label: label.trim(), value: Number(value) }); }
      else if (/^\d+\. /.test(line)) draft.steps.push(line.replace(/^\d+\. /, ''));
      else if (line.startsWith('[')) {
        const [, category = '', list = ''] = /^\[(.+?)\]\s*(.*)$/.exec(line) ?? [];
        const index = draft.categories.push(category) - 1;
        for (const text of list.split(';')) if (text.trim()) draft.items.push({ text: text.trim(), category: index });
      } else if (line.includes(' = ')) { const [a, b] = line.split(' = '); draft.pairs.push([a.trim(), b.trim()]); }
    } else if (line.startsWith('= ')) lesson.objective = rest;
    else if (line.startsWith('$ ')) { const [id = '', term = '', definition = ''] = rest.split('|').map((part) => part.trim()); lesson.concepts.push({ id, term, definition }); }
    else {
      const last: Block | undefined = lesson.blocks[lesson.blocks.length - 1];
      if (mark === '# ') lesson.blocks.push({ kind: 'title', text: rest });
      else if (mark === '> ') lesson.blocks.push({ kind: 'idea', text: rest });
      else if (mark === '! ') lesson.blocks.push({ kind: 'example', text: rest });
      else if (mark === '- ') { if (last?.kind === 'list') last.items.push(rest); else lesson.blocks.push({ kind: 'list', items: [rest] }); }
      else lesson.blocks.push({ kind: 'text', text: line });
    }
  }
  flush();
  return course;
}

/** Devuelve lo que impide publicar. Lista vacía: el curso está completo. */
export function validateCourse(course: Course): string[] {
  const errors: string[] = [];
  const bad = (text: string) => errors.push(text);
  if (!/^[a-z0-9-]{3,40}$/.test(course.id)) bad('Identificador de curso inválido.');
  if (!course.title || !course.description) bad('Faltan título o descripción.');
  if (!ACADEMY_IDS.includes(course.academy)) bad('Academia desconocida.');
  if (!STATUSES.includes(course.status)) bad('Estado desconocido.');
  if (![1, 2, 3].includes(course.level) || !(course.version >= 1)) bad('Nivel o versión inválidos.');
  if (!course.sources.length) bad('Falta al menos una fuente.');
  for (const source of course.sources) if (!source.title || !/^https:\/\/\S+$/.test(source.url) || !/^\d{4}-\d{2}-\d{2}$/.test(source.consulted)) bad(`Fuente incompleta: ${source.title || source.url}`);
  if (!course.units.length) bad('El curso no tiene unidades.');
  const ids = new Set<string>();
  const unique = (id: string) => { if (!/^[a-z0-9-]{2,48}$/.test(id) || ids.has(id)) bad(`Identificador repetido o inválido: ${id}`); ids.add(id); };
  const concepts = new Set(course.units.flatMap((unit) => unit.lessons.flatMap((lesson) => lesson.concepts.map((concept) => concept.id))));
  for (const unit of course.units) {
    unique(unit.id);
    if (!unit.title || !unit.lessons.length) bad(`Unidad incompleta: ${unit.id}`);
    for (const lesson of unit.lessons) {
      unique(lesson.id);
      const where = `Lección ${lesson.id}`;
      if (!lesson.title || !lesson.objective || !lesson.blocks.length) bad(`${where}: falta título, objetivo o contenido.`);
      if (!(lesson.minutes >= 1 && lesson.minutes <= 10)) bad(`${where}: duración inválida.`);
      if (!lesson.concepts.length || lesson.concepts.some((concept) => !concept.term || !concept.definition)) bad(`${where}: conceptos incompletos.`);
      if (lesson.exercises.length < 3) bad(`${where}: necesita al menos 3 ejercicios.`);
      for (const exercise of lesson.exercises) {
        const at = `${where}, ${exercise.id}`;
        if (!TYPES.includes(exercise.type)) { bad(`${at}: tipo desconocido.`); continue; }
        if (!concepts.has(exercise.concept)) bad(`${at}: concepto inexistente «${exercise.concept}».`);
        if (!exercise.prompt || !exercise.explanation) bad(`${at}: falta pregunta o explicación.`);
        if ('options' in exercise && (exercise.options.length < 2 || exercise.options.some((option) => !option) || new Set(exercise.options).size !== exercise.options.length)) bad(`${at}: opciones vacías o repetidas.`);
        if (exercise.type === 'match' && (exercise.pairs.length < 2 || new Set(exercise.pairs.map(([, b]) => b)).size !== exercise.pairs.length)) bad(`${at}: parejas incompletas o ambiguas.`);
        if (exercise.type === 'order' && exercise.steps.length < 3) bad(`${at}: faltan pasos.`);
        if (exercise.type === 'classify' && (exercise.categories.length < 2 || exercise.items.length < 3)) bad(`${at}: clasificación incompleta.`);
        if (exercise.type === 'chart' && (exercise.data.length < 2 || exercise.data.some((row) => !Number.isFinite(row.value)))) bad(`${at}: datos de gráfica inválidos.`);
        if (exercise.type === 'hotspot' && !FIGURES[exercise.figure]?.includes(exercise.answer)) bad(`${at}: figura o región desconocida.`);
        if (exercise.type === 'short' && (!exercise.keywords.length || exercise.min < 1 || exercise.min > exercise.keywords.length)) bad(`${at}: criterios de respuesta abierta inválidos.`);
        if (exercise.type === 'sim' && (!['cardiac', 'volume', 'plate'].includes(exercise.sim) || !(exercise.min <= exercise.max))) bad(`${at}: simulación inválida.`);
      }
    }
  }
  return errors;
}
