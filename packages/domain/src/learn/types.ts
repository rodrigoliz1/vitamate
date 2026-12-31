/** VITALEARN: modelos. Sin dependencias del resto de la app. */
export type AcademyId = 'nutrition' | 'training' | 'body' | 'sleep' | 'mind' | 'health' | 'women';
export type ContentStatus = 'draft' | 'review' | 'specialist_review' | 'published' | 'beta' | 'unpublished';

export interface ContentSource { title: string; url: string; consulted: string }
export interface Concept { id: string; term: string; definition: string }

export type Block = { kind: 'title' | 'text' | 'idea' | 'example'; text: string } | { kind: 'list'; items: string[] };
export type Figure = 'body-front' | 'body-back' | 'skeleton' | 'organs';
export type Simulation = 'cardiac' | 'volume' | 'plate';

interface Base { id: string; concept: string; prompt: string; explanation: string; difficulty: 1 | 2 | 3 }
export type Exercise = Base & (
  | { type: 'choice' | 'case' | 'fix' | 'fill'; context?: string; options: string[]; answer: number }
  | { type: 'chart'; context?: string; unit: string; data: Array<{ label: string; value: number }>; options: string[]; answer: number }
  | { type: 'truefalse'; answer: boolean }
  | { type: 'match'; pairs: Array<[string, string]> }
  | { type: 'order'; steps: string[] }
  | { type: 'classify'; categories: string[]; items: Array<{ text: string; category: number }> }
  | { type: 'hotspot'; figure: Figure; answer: string }
  | { type: 'short'; keywords: string[][]; min: number }
  | { type: 'sim'; sim: Simulation; min: number; max: number }
);
export type ExerciseType = Exercise['type'];

export interface Lesson { id: string; title: string; minutes: number; objective: string; blocks: Block[]; concepts: Concept[]; exercises: Exercise[] }
export interface Unit { id: string; title: string; description: string; lessons: Lesson[] }
export interface Course {
  id: string; academy: AcademyId; title: string; description: string; level: 1 | 2 | 3; version: number; status: ContentStatus;
  language: 'es' | 'en'; reviewedOn: string; reviewer: string; premium: boolean; requires: string[];
  objectives: string[]; sources: ContentSource[]; units: Unit[];
}

/** Lo que responde la persona: índice, verdadero/falso, orden elegido, región, texto o valor. */
export type Answer = number | boolean | string | number[];
export interface Given { x: string; r: Answer }

export type AssessmentScope = 'unit' | 'course' | 'diagnostic';
interface EventBase { id: string; at: string; /** Fecha local de la persona. */ day: string; seconds: number }
export type LearnEvent = EventBase & (
  | { type: 'lesson'; ref: string; answers: Given[] }
  | { type: 'review' | 'practice'; ref: string; answers: Given[] }
  | { type: 'exam'; scope: AssessmentScope; ref: string; answers: Given[] }
);

export type DailyGoal = { kind: 'minutes' | 'lessons' | 'concepts'; value: number } | { kind: 'off'; value: 0 };
export interface LearnProfile {
  interests: AcademyId[]; knowledge: 1 | 2 | 3; goal: DailyGoal; format: 'exercises' | 'reading' | 'visual' | 'mixed';
  /** Hora local "HH:MM" o vacío si no quiere recordatorio. */
  reminder: string;
  /** Aparecer en la liga y compararse con amistades. Apagado hasta que lo pida. */
  ranked: boolean;
  sound: boolean; calm: boolean; activeCourse: string; onboarded: boolean; updatedAt: string;
}
