import { library, parseCourse, validateCourse, type Course, type Library } from '@vitamate/domain';
import { COURSES } from '@vitamate/domain/learn-content';
import { supabaseAdmin } from './supabase.js';

export interface PublishedRow { course: string; version: number; status: string; source: string }
const LIVE = new Set(['published', 'beta']);
let cache: { at: number; rows: PublishedRow[] } | null = null;

/** La versión más alta de cada curso que esté publicada o despublicada; lo demás son borradores. */
export async function publishedRows(): Promise<PublishedRow[]> {
  if (!supabaseAdmin) return [];
  if (cache && Date.now() - cache.at < 120_000) return cache.rows;
  const { data, error } = await supabaseAdmin.from('learn_content').select('course, version, status, source').in('status', ['published', 'beta', 'unpublished']).order('version', { ascending: false }).limit(200);
  // Sin la tabla o sin red se sigue con el contenido incluido.
  if (error) return cache?.rows ?? [];
  const rows = [...new Map([...(data as PublishedRow[])].reverse().map((row) => [row.course, row])).values()];
  cache = { at: Date.now(), rows };
  return rows;
}
export const forgetContent = (): void => { cache = null; };

export function mergeCourses(rows: PublishedRow[]): Course[] {
  const courses = new Map(COURSES.map((course) => [course.id, course]));
  for (const row of rows) {
    if (row.status === 'unpublished') { courses.delete(row.course); continue; }
    const course = { ...parseCourse(row.source), status: row.status as Course['status'] };
    if (LIVE.has(row.status) && course.id === row.course && !validateCourse(course).length) courses.set(course.id, course);
  }
  return [...courses.values()];
}
export async function learnLibrary(): Promise<Library> { return library(mergeCourses(await publishedRows())); }
