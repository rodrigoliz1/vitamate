/** Controles y exámenes de la edición 2. Aquí se califica; las respuestas correctas sólo las tiene el servidor. */
import { gradeText, lingoRandom, lingoShuffle, lingoTokens, type LingoLang, type LingoLevel } from './course.js';
import { lingoHear } from './speech.js';

export type ExamSkill = 'read' | 'listen' | 'speak' | 'write';
export const EXAM_SKILLS: readonly ExamSkill[] = ['read', 'listen', 'speak', 'write'];
export const EXAM_RULES = { total: .8, skill: .7, waitDays: 3, minutes: 180 } as const;
/** choice: elegir. text: escribir algo con respuesta cerrada. say: decir una frase. open: respuesta libre, la revisa un evaluador. */
export interface ExamItem { id: string; skill: ExamSkill; type: 'choice' | 'text' | 'say' | 'open'; prompt: string; text?: string; audio?: string; options?: string[]; points: number }
export interface ExamPaper { schema: 1; exam: string; lang: LingoLang; level: LingoLevel; kind: 'control' | 'level'; version: number; /** Si está, `items` es un banco y se sacan tantas preguntas por habilidad. */ each?: Partial<Record<ExamSkill, number>>; items: ExamItem[] }
export type ExamKey = Record<string, { answer?: number; accept?: string[] }>;
export type ExamAnswers = Record<string, string | number>;
export interface ExamResult { total: number; skills: Partial<Record<ExamSkill, number>>; /** Respuestas libres que aún no revisa nadie. */ pending: string[]; /** null: no se puede decidir todavía. */ passed: boolean | null }

/** Un control se arma del banco: lo no visto primero, y siempre la misma cantidad por habilidad. */
export function drawExam(bank: ExamItem[], each: Partial<Record<ExamSkill, number>>, seen: Set<string>, seed: number): ExamItem[] {
  const random = lingoRandom(seed);
  return EXAM_SKILLS.flatMap((skill) => lingoShuffle(bank.filter((item) => item.skill === skill), random).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id))).slice(0, each[skill] ?? 0));
}
/** `skip`: habilidades que la persona no puede presentar por accesibilidad. No cuentan, y el diploma lista las que sí. */
export function gradeExam(paper: ExamPaper, key: ExamKey, answers: ExamAnswers, skip: readonly ExamSkill[] = [], marks: Record<string, number> = {}): ExamResult {
  const won: Partial<Record<ExamSkill, [got: number, of: number]>> = {}, pending: string[] = [];
  for (const item of paper.items) {
    if (skip.includes(item.skill)) continue;
    const given = answers[item.id], right = key[item.id] ?? {}, tally = won[item.skill] ??= [0, 0];
    let score = 0;
    if (item.type === 'open') {
      const mark = marks[item.id];
      if (typeof given === 'string' && given.trim() && mark === undefined) { pending.push(item.id); continue; }
      score = Math.min(1, Math.max(0, mark ?? 0));
    } else if (item.type === 'choice') score = Number(typeof given === 'number' && given === right.answer);
    else if (typeof given === 'string' && right.accept?.length) {
      if (item.type === 'say') score = Number(right.accept.some((option) => lingoHear(given, lingoTokens(option), paper.lang).passed));
      else { const verdict = gradeText(given, right.accept); score = verdict === 'right' ? 1 : verdict === 'wrong' ? 0 : .5; }
    }
    tally[0] += score * item.points; tally[1] += item.points;
  }
  const skills = Object.fromEntries(Object.entries(won).filter(([, [, of]]) => of > 0).map(([skill, [got, of]]) => [skill, got / of])) as ExamResult['skills'];
  const sums = Object.values(won).reduce<[number, number]>((sum, [got, of]) => [sum[0] + got, sum[1] + of], [0, 0]), total = sums[1] ? sums[0] / sums[1] : 0;
  // Se compara con un margen mínimo para que 0.8 no falle por un redondeo.
  const reached = total + 1e-9 >= EXAM_RULES.total && Object.values(skills).length > 0 && Object.values(skills).every((value) => value + 1e-9 >= EXAM_RULES.skill);
  return { total, skills, pending, passed: pending.length ? null : reached };
}
export interface ExamTry { version: number; started: string; submitted: string | null; passed: boolean | null }
/** Qué versión toca: una no vista o, si ya las vio todas, la más antigua. Tras reprobar se esperan tres días. */
export function nextExam(versions: number[], tries: ExamTry[], now = Date.now()): { version: number } | { wait: string } | null {
  if (!versions.length) return null;
  const sorted = [...tries].sort((a, b) => b.started.localeCompare(a.started)), failed = sorted.find((one) => one.submitted && one.passed === false);
  const until = failed ? Date.parse(failed.submitted!) + EXAM_RULES.waitDays * 86_400_000 : 0;
  if (until > now) return { wait: new Date(until).toISOString() };
  const last = (version: number) => sorted.find((one) => one.version === version)?.started ?? '';
  return { version: [...versions].sort((a, b) => last(a).localeCompare(last(b)) || a - b)[0]! };
}
