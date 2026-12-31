/** Contenido oficial incluido en la app: funciona sin conexión. Se carga aparte (`@vitamate/domain/learn-content`). */
import { ACADEMY_IDS, parseCourse } from '../parse.js';
import type { AcademyId, Course } from '../types.js';
import body from './body.js';
import nutrition from './nutrition.js';
import training from './training.js';

export interface Academy { id: AcademyId; name: string; theme: string; color: string; /** Cursos anunciados y todavía sin contenido. */ soon: string[] }
const academy = (id: AcademyId, name: string, theme: string, color: string, soon: string[]): Academy => ({ id, name, theme, color, soon });
export const ACADEMIES: Academy[] = [
  academy('nutrition', 'VITA NUTRITION', 'Nutrición y alimentación', '#d96a1f', ['Planificación de comidas', 'Nutrición deportiva', 'Hábitos alimentarios sostenibles']),
  academy('training', 'VITA TRAINING', 'Ejercicio y actividad física', '#5a7a16', ['Técnica de ejercicios', 'Entrenamiento en casa', 'Entrenamiento en gimnasio']),
  academy('body', 'VITA BODY', 'El cuerpo humano', '#2f6fc0', ['Fisiología del ejercicio', 'Adaptaciones corporales']),
  academy('sleep', 'VITA SLEEP', 'Sueño y recuperación', '#4b4fa8', ['Fundamentos del sueño', 'Ritmos circadianos', 'Sueño y rendimiento']),
  academy('mind', 'VITA MIND', 'Bienestar emocional', '#8a5aa8', ['Gestión cotidiana del estrés', 'Formación de hábitos', 'Concentración']),
  academy('health', 'VITA HEALTH', 'Salud y prevención', '#177f7f', ['Conceptos básicos de salud', 'Higiene', 'Comprender información médica']),
  academy('women', 'VITA WOMEN', 'Salud femenina', '#c2544f', ['Ciclo menstrual', 'Cambios hormonales', 'Perimenopausia y menopausia']),
];
export const academyOf = (id: AcademyId): Academy => ACADEMIES[ACADEMY_IDS.indexOf(id)];
export const COURSE_SOURCES: string[] = [nutrition, training, body];
export const COURSES: Course[] = COURSE_SOURCES.map(parseCourse);
