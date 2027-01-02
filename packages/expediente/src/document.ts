import { ageOnDate } from '../../domain/src/index.js';
import { PRO_SCOPES, dietDayTotals, dietLine, optionTotals, type CaseFile, type CaseRecord, type DietPlan, type ProKind, type SharedData, type TrainingExercise, type TrainingPlan } from '../../domain/src/pro/index.js';
import { isotype, lockup } from './logo.js';
import { PAGE, Pdf, measure, wrap, type Face } from './pdf.js';

const INK = '#101214', MUTED = '#5F6663', RULE = '#DDE1DA', SOFT = '#F5F7F0', LIME = '#AFD83A', FOREST = '#4C6B12';
const LEFT = 48, RIGHT = PAGE.width - 48, WIDE = RIGHT - LEFT, FLOOR = PAGE.height - 62;
const KIND: Record<ProKind, string> = { nutrition: 'Nutrición', training: 'Entrenamiento' };
export const RECORD_KIND = { history: 'Historial', assessment: 'Evaluación', measurement: 'Medición', note: 'Nota', document: 'Documento', goal: 'Objetivo', summary: 'Resumen' } as const;
export const ORIGIN = { measured: 'Medido en consulta', estimated: 'Estimado', imported: 'De un aparato', manual: 'Lo dijo la persona' } as const;
const PLAN_STATE = { draft: 'Borrador', offered: 'Por aceptar', active: 'Activo', paused: 'En pausa', ended: 'Terminado' } as const, VISIT = { requested: 'Solicitada', proposed: 'Propuesta', confirmed: 'Confirmada', cancelled: 'Cancelada', done: 'Realizada', missed: 'No asistió' } as const;
const EVERY: Record<string, string> = { once: 'Una vez', daily: 'Cada día', weekly: 'Cada semana', biweekly: 'Cada dos semanas', monthly: 'Cada mes' }, WEEK = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const GOAL: Record<string, string> = { fat_loss: 'Bajar grasa', muscle_gain: 'Ganar músculo', maintenance: 'Mantenerse', maintain: 'Mantenerse', recomposition: 'Recomposición corporal', fitness: 'Mejorar condición', habits: 'Crear hábitos', strength: 'Ganar fuerza', performance: 'Rendimiento', health: 'Salud' }, ACTIVITY: Record<string, string> = { sedentary: 'Sedentaria', light: 'Ligera', moderate: 'Moderada', high: 'Alta', very_high: 'Muy alta' };
const FLAG: Record<string, string> = { pregnancy_or_breastfeeding: 'Embarazo o lactancia', eating_disorder: 'Trastorno alimentario', recent_surgery: 'Cirugía reciente', chest_pain_or_fainting: 'Dolor de pecho o desmayos', uncontrolled_condition: 'Una condición sin controlar', medical_exercise_restriction: 'Restricción médica para hacer ejercicio' };

const date = (key: string) => new Date(key.length === 10 ? `${key}T12:00:00` : key).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const moment = (iso: string) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dayOf = (iso: string) => { const at = new Date(iso); return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`; };
const number = (value: number) => (Math.round(value * 10) / 10).toLocaleString('es-MX');
interface Measured { metric: string; value: number; unit: string; method: string; origin: keyof typeof ORIGIN; note?: string }

interface Column { label: string; width: number; align?: 'left' | 'right'; bold?: boolean }
/** La hoja: lleva la altura, abre páginas y repite lo que haga falta. */
class Sheet {
  readonly pdf = new Pdf();
  y = 0;
  constructor(private readonly running: string, private readonly title: string) {}
  page(): void {
    this.pdf.page(); isotype(this.pdf, LEFT - 2, 24, 20);
    this.pdf.text(LEFT + 24, 38, fit(this.running, 280, 9, 'bold'), { size: 9, face: 'bold' }); this.pdf.text(RIGHT, 38, this.title, { size: 9, color: MUTED, align: 'right' });
    this.pdf.line([[LEFT, 50], [RIGHT, 50]], RULE); this.y = 76;
  }
  need(height: number): boolean { if (this.y + height <= FLOOR) return false; this.page(); return true; }
  section(title: string, note = ''): void {
    this.need(96); if (this.y > 80) this.y += 14;
    this.pdf.box(LEFT, this.y, 4, 16, { fill: LIME, radius: 2 }); this.pdf.text(LEFT + 13, this.y + 13, title, { size: 14.5, face: 'bold' }); this.y += 28;
    if (note) this.paragraph(note, { size: 9, color: MUTED, after: 8 });
  }
  heading(title: string, aside = '', keep = 54): void { this.need(keep); this.pdf.text(LEFT, this.y + 9, title, { size: 11, face: 'bold' }); if (aside) this.pdf.text(RIGHT, this.y + 9, aside, { size: 9, color: MUTED, align: 'right' }); this.y += 20; }
  paragraph(text: string, { x = LEFT, width = WIDE, size = 10, face = 'regular' as Face, color = INK, after = 6 } = {}): void {
    const step = size * 1.42;
    for (const line of wrap(text, width, size, face)) { this.need(step); this.pdf.text(x, this.y + size * 0.9, line, { size, face, color }); this.y += step; }
    this.y += after;
  }
  facts(rows: Array<[string, string | undefined | null]>, columns = 3): void {
    const shown = rows.filter((row): row is [string, string] => Boolean(row[1])), gap = 16, width = (WIDE - gap * (columns - 1)) / columns;
    for (let at = 0; at < shown.length; at += columns) {
      const row = shown.slice(at, at + columns).map(([label, value]) => ({ label, lines: wrap(value, width, 10.5) })), height = 15 + Math.max(...row.map(({ lines }) => lines.length)) * 14 + 9;
      if (height < FLOOR - 90) this.need(height);
      row.forEach(({ label, lines }, index) => { const x = LEFT + index * (width + gap); this.pdf.text(x, this.y + 8, label, { size: 8.5, color: MUTED }); lines.forEach((line, turn) => this.pdf.text(x, this.y + 22 + turn * 14, line, { size: 10.5 })); });
      this.y += height;
    }
  }
  table(columns: Column[], rows: string[][]): void {
    const pad = 6, head = () => { this.pdf.box(LEFT, this.y, WIDE, 20, { fill: SOFT, radius: 4 }); let x = LEFT; for (const one of columns) { this.pdf.text(one.align === 'right' ? x + one.width - pad : x + pad, this.y + 13, one.label, { size: 8.5, face: 'bold', color: MUTED, align: one.align }); x += one.width; } this.y += 20; };
    this.need(52); head();
    for (const row of rows) {
      const cells = row.map((text, index) => wrap(text, columns[index].width - pad * 2, 9.5, columns[index].bold ? 'bold' : 'regular')), most = Math.max(...cells.map((lines) => lines.length));
      // Una fila más alta que la hoja se reparte; las demás nunca se parten.
      for (let from = 0; from < most;) {
        let room = Math.floor((FLOOR - this.y - 10) / 13); if (room < Math.min(most - from, 30)) { this.page(); head(); room = Math.floor((FLOOR - this.y - 10) / 13); }
        const take = Math.min(room, most - from); let x = LEFT;
        cells.forEach((lines, index) => { const one = columns[index]; lines.slice(from, from + take).forEach((line, turn) => this.pdf.text(one.align === 'right' ? x + one.width - pad : x + pad, this.y + 14 + turn * 13, line, { size: 9.5, face: one.bold ? 'bold' : 'regular', align: one.align })); x += one.width; });
        this.y += take * 13 + 8; from += take;
      }
      this.pdf.line([[LEFT, this.y], [RIGHT, this.y]], RULE, 0.5);
    }
    this.y += 12;
  }
  /** Fecha a la izquierda y lo escrito a la derecha. */
  entry(day: string, title: string, body: string, foot = ''): void {
    const x = LEFT + 92, width = WIDE - 92; this.need(46);
    this.pdf.text(LEFT, this.y + 9, date(day), { size: 9, color: MUTED });
    if (title) this.paragraph(title, { x, width, face: 'bold', size: 10.5, after: 1 });
    if (body) this.paragraph(body, { x, width, after: foot ? 2 : 6 });
    if (foot) this.paragraph(foot, { x, width, size: 8.5, color: MUTED, after: 6 });
    this.pdf.line([[LEFT, this.y], [RIGHT, this.y]], RULE, 0.5); this.y += 9;
  }
}
function fit(text: string, width: number, size: number, face: Face): string { if (measure(text, size, face) <= width) return text; let cut = [...text]; while (cut.length && measure(`${cut.join('')}…`, size, face) > width) cut = cut.slice(0, -1); return `${cut.join('').trim()}…`; }
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function cover(sheet: Sheet, file: CaseFile, title: string): void {
  const { pdf } = sheet, license = file.pro.credentials.find(({ kind }) => kind === 'license'), name = file.name ?? 'Sin nombre';
  pdf.page(); pdf.box(0, 0, PAGE.width, 186, { fill: INK }); lockup(pdf, LEFT, 38, 138, '#FFFFFF');
  pdf.text(RIGHT, 56, 'Documento confidencial', { size: 9, color: '#B9BFBB', align: 'right' });
  pdf.text(LEFT, 112, title, { size: 12, color: '#C6E372' });
  let size = 30; while (size > 20 && measure(name, size, 'bold') > WIDE) size -= 1;
  pdf.text(LEFT, 146, fit(name, WIDE, size, 'bold'), { size, face: 'bold', color: '#FFFFFF' });
  sheet.y = 210;
  sheet.facts([['Profesional', file.pro.name], ['Cédula profesional', license?.number], ['Lugar', [file.pro.org ?? file.pro.place, file.pro.city].filter(Boolean).join(', ')], ['Inicio de la relación', file.since && date(file.since)], ['Fin de la relación', file.endedAt && date(file.endedAt)], ['Exportado', moment(file.exportedAt)], ['Folio', file.id.slice(0, 8).toUpperCase()]], 3);
  pdf.line([[LEFT, sheet.y], [RIGHT, sheet.y]], RULE); sheet.y += 18;
}
function shared(sheet: Sheet, one: SharedData): void {
  const info = (one.basics ?? {}) as { dateOfBirth?: string; heightCm?: number; primaryGoal?: string; activityLevel?: string; weeklyTrainingDays?: number; trainingMinutes?: number };
  const rows: Array<[string, string | undefined]> = [['Edad', info.dateOfBirth && `${ageOnDate(info.dateOfBirth)} años`], ['Fecha de nacimiento', info.dateOfBirth && date(info.dateOfBirth)], ['Estatura', info.heightCm ? `${info.heightCm} cm` : undefined], ['Peso actual', one.weightKg ? `${number(one.weightKg)} kg` : undefined], ['Objetivo', GOAL[info.primaryGoal ?? ''] ?? info.primaryGoal], ['Actividad', ACTIVITY[info.activityLevel ?? ''] ?? info.activityLevel], ['Entrena', info.weeklyTrainingDays ? `${plural(info.weeklyTrainingDays, 'día', 'días')}, ${info.trainingMinutes} min` : undefined], ['Alergias', one.diet ? one.diet.allergies?.join(', ') || 'Ninguna registrada' : undefined], ['No le gusta', one.diet?.dislikedFoods?.join(', ') || undefined], ['Condiciones que marcó', one.health?.safetyFlags.map((flag) => FLAG[flag] ?? flag.replace(/_/g, ' ')).join(', ') || undefined]];
  if (!rows.some(([, value]) => value)) return;
  sheet.section('Datos de la persona', 'Los escribió en su app y los comparte hoy con su profesional.'); sheet.facts(rows);
}
function measurements(sheet: Sheet, records: CaseRecord[]): void {
  const all = records.map((one) => ({ day: one.day, at: one.created_at, ...(one.value as unknown as Measured) })).sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));
  if (!all.length) return;
  sheet.section('Mediciones');
  const names = [...new Set(all.map(({ metric }) => metric))], width = (WIDE - 16) / 2, height = 116;
  const charts = names.map((name) => all.filter(({ metric }) => metric === name)).filter((series) => series.length > 1);
  for (let at = 0; at < charts.length; at += 2) {
    sheet.need(height + 14);
    charts.slice(at, at + 2).forEach((series, index) => chart(sheet.pdf, LEFT + index * (width + 16), sheet.y, width, height, series));
    sheet.y += height + 14;
  }
  sheet.table([{ label: 'Fecha', width: 78 }, { label: 'Medida', width: 112, bold: true }, { label: 'Valor', width: 84, align: 'right' }, { label: 'Cómo se obtuvo', width: WIDE - 274 }], [...all].reverse().map((one) => [date(one.day), one.metric, `${number(one.value)} ${one.unit}`, [ORIGIN[one.origin], one.method, one.note].filter(Boolean).join(' · ')]));
}
function chart(pdf: Pdf, x: number, y: number, width: number, height: number, series: Array<Measured & { day: string }>): void {
  const first = series[0], last = series[series.length - 1], change = Math.round((last.value - first.value) * 10) / 10, comparable = series.every(({ unit }) => unit === last.unit);
  pdf.box(x, y, width, height, { stroke: RULE, radius: 10 });
  pdf.text(x + 14, y + 20, fit(last.metric, width - 110, 9.5, 'regular'), { size: 9.5, color: MUTED }); pdf.text(x + 14, y + 40, `${number(last.value)} ${last.unit}`, { size: 17, face: 'bold' });
  if (comparable) pdf.text(x + width - 14, y + 20, change ? `${change > 0 ? '+' : '−'}${number(Math.abs(change))} ${last.unit}` : 'Sin cambio', { size: 9.5, face: 'bold', color: FOREST, align: 'right' });
  const times = series.map(({ day }) => Date.parse(day)), values = series.map(({ value }) => value), low = Math.min(...values), high = Math.max(...values), span = high - low || 1, top = y + 54, floor = y + height - 26;
  const px = (time: number) => x + 16 + (time - times[0]) / (times[times.length - 1] - times[0] || 1) * (width - 32), py = (value: number) => floor - (high === low ? 0.5 : (value - low) / span) * (floor - top);
  const points = series.map(({ value }, index): [number, number] => [px(times[index]), py(value)]);
  if (comparable) { pdf.line([[x + 14, floor + 6], [x + width - 14, floor + 6]], RULE, 0.5); pdf.line(points, LIME, 2); if (points.length <= 24) points.forEach(([cx, cy]) => pdf.dot(cx, cy, 2.2, FOREST)); else pdf.dot(...points[points.length - 1], 3, FOREST); }
  else pdf.text(x + 14, floor, 'Las unidades cambiaron: no se comparan.', { size: 8.5, color: MUTED });
  pdf.text(x + 14, y + height - 9, date(first.day), { size: 8, color: MUTED }); pdf.text(x + width - 14, y + height - 9, date(last.day), { size: 8, color: MUTED, align: 'right' });
}
const reps = (one: TrainingExercise) => one.seconds ? `${one.seconds} s` : one.repsMin && one.repsMax && one.repsMin !== one.repsMax ? `${one.repsMin} a ${one.repsMax}` : String(one.repsMax ?? one.repsMin ?? '');
function diet(sheet: Sheet, plan: DietPlan): void {
  const { target } = plan;
  sheet.facts([['Energía al día', target.calories ? `${number(target.calories)} kcal` : null], ['Proteína', target.proteinG ? `${number(target.proteinG)} g` : null], ['Carbohidratos', target.carbohydratesG ? `${number(target.carbohydratesG)} g` : null], ['Grasa', target.fatG ? `${number(target.fatG)} g` : null], ['Agua', target.waterMl ? `${number(target.waterMl)} ml` : null]], 5);
  if (plan.notes) sheet.paragraph(plan.notes);
  plan.days.forEach((day, index) => {
    if (!day.meals.length) return;
    const size = plan.days.length, totals = dietDayTotals(day), name = size === 1 ? 'Cada día' : size % 7 === 0 ? `${WEEK[index % 7]}${size > 7 ? `, semana ${Math.floor(index / 7) + 1}` : ''}` : `Día ${index + 1}`;
    sheet.heading(name, totals.kcal ? `${number(Math.round(totals.kcal))} kcal · ${Math.round(totals.protein)} g proteína · ${Math.round(totals.carbs)} g carbohidratos · ${Math.round(totals.fat)} g grasa` : '', 130);
    sheet.table([{ label: 'Comida', width: 96, bold: true }, { label: 'Qué', width: WIDE - 156 }, { label: 'kcal', width: 60, align: 'right' }], day.meals.flatMap((meal) => meal.options.map((option, turn) => [turn ? 'Alternativa' : `${meal.label}${meal.time ? `\n${meal.time}` : ''}`, [option.name, ...option.items.map((item) => `• ${dietLine(item)}`), ...option.steps.map((step, at) => `${at + 1}. ${step}`), option.note, turn ? '' : meal.note].filter(Boolean).join('\n'), optionTotals(option).kcal ? number(Math.round(optionTotals(option).kcal)) : ''])));
  });
}
function training(sheet: Sheet, plan: TrainingPlan): void {
  if (plan.goal) sheet.facts([['Objetivo del programa', plan.goal]], 1); if (plan.notes) sheet.paragraph(plan.notes);
  plan.weeks.forEach((week, index) => week.days.forEach((day) => {
    sheet.heading(`${plan.weeks.length > 1 ? `Semana ${index + 1}${week.label ? ` (${week.label})` : ''} · ` : ''}${day.name}`, [day.weekday === null ? '' : WEEK[day.weekday], day.minutes ? `${day.minutes} min` : ''].filter(Boolean).join(' · '), 120);
    if (day.warmup) sheet.paragraph(`Calentamiento: ${day.warmup}`, { size: 9.5 });
    if (day.exercises.length) sheet.table([{ label: 'Ejercicio', width: 190, bold: true }, { label: 'Series', width: 44, align: 'right' }, { label: 'Repeticiones', width: 74, align: 'right' }, { label: 'Carga', width: 56, align: 'right' }, { label: 'Descanso', width: 58, align: 'right' }, { label: 'Indicaciones', width: WIDE - 422 }], day.exercises.map((one) => [one.name, String(one.sets), reps(one), one.loadKg ? `${number(one.loadKg)} kg` : '', one.restSeconds ? `${one.restSeconds} s` : '', [one.rpe ? `RPE ${one.rpe}` : '', one.rir !== null && one.rir !== undefined ? `RIR ${one.rir}` : '', one.tempo, one.note, one.alternatives?.length ? `Alternativas: ${one.alternatives.map(({ name }) => name).join(', ')}` : ''].filter(Boolean).join('\n')]));
    if (day.cooldown) sheet.paragraph(`Para cerrar: ${day.cooldown}`, { size: 9.5 });
  }));
}
const answerText = (value: string | number | boolean | undefined) => value === true ? 'Sí' : value === false ? 'No' : value === undefined || value === '' ? 'Sin respuesta' : String(value);
function write(one: CaseRecord): [title: string, body: string] {
  const value = one.value as { title?: string; text?: string; fields?: Array<{ label: string; value: string }>; file?: { name: string } };
  return [value.title ?? '', [value.text, ...(value.fields ?? []).filter((field) => field.value).map((field) => `${field.label}: ${field.value}`), value.file?.name && `Archivo: ${value.file.name}`].filter(Boolean).join('\n')];
}

export interface Extras { plans: ReadonlyMap<string, DietPlan | TrainingPlan>; shared?: SharedData | null; restored?: boolean }
/** El expediente completo en PDF, tamaño carta. */
export async function casePdf(file: CaseFile, { plans, shared: now, restored }: Extras): Promise<Uint8Array> {
  const clinical = file.kinds.includes('nutrition'), title = clinical ? file.kinds.length > 1 ? 'Expediente de nutrición y entrenamiento' : 'Expediente de nutrición' : 'Ficha de seguimiento deportivo', name = file.name ?? 'Sin nombre', sheet = new Sheet(name, title), { pdf } = sheet;
  cover(sheet, file, title);
  const replaced = new Set(file.records.map((one) => one.replaces).filter(Boolean)), current = file.records.filter((one) => !replaced.has(one.id)), of = (kind: CaseRecord['kind']) => current.filter((one) => one.kind === kind);
  if (now) shared(sheet, now);
  const history = of('history');
  if (history.length) { sheet.section('Historial'); for (const one of history) { sheet.heading(file.kinds.length > 1 ? KIND[one.area] : 'Lo que se registró', date(one.day)); for (const field of ((one.value as { fields?: Array<{ label: string; value: string }> }).fields ?? []).filter(({ value }) => value)) { sheet.need(40); sheet.paragraph(field.label, { size: 9, color: MUTED, after: 0 }); sheet.paragraph(field.value, { after: 7 }); } } }
  measurements(sheet, of('measurement'));
  for (const [kind, label] of [['assessment', 'Evaluaciones'], ['goal', 'Objetivos'], ['note', 'Notas de consulta'], ['summary', 'Resúmenes'], ['document', 'Documentos']] as const) {
    const list = of(kind); if (!list.length) continue;
    sheet.section(label, kind === 'document' ? 'Los archivos se entregan aparte, en la carpeta «Documentos» de la exportación completa.' : '');
    for (const one of list) { const [head, body] = write(one); sheet.entry(one.day, head, body, one.replaces ? 'Corrige un registro anterior, que aparece al final.' : ''); }
  }
  for (const plan of file.plans) {
    const last = plan.versions[0], value = last && plans.get(`${plan.id}:${last.version}`);
    if (!last) continue;
    sheet.section(plan.title, [KIND[plan.kind], `versión ${last.version}`, PLAN_STATE[plan.state].toLowerCase(), `desde el ${date(last.starts)}`, last.ends ? `hasta el ${date(last.ends)}` : ''].filter(Boolean).join(' · '));
    if (value) { if (plan.kind === 'nutrition') diet(sheet, value as DietPlan); else training(sheet, value as TrainingPlan); }
    if (plan.versions.length > 1) { sheet.heading('Versiones publicadas'); sheet.table([{ label: 'Versión', width: 60 }, { label: 'Título', width: WIDE - 270, bold: true }, { label: 'Publicada', width: 120 }, { label: 'Inicio', width: 90 }], plan.versions.map((one) => [String(one.version), one.title, moment(one.publishedAt), date(one.starts)])); }
  }
  const answered = file.forms.filter((form) => file.answers.some((one) => one.form === form.id));
  if (answered.length) { sheet.section('Seguimiento', 'Lo que la persona contestó.'); for (const form of answered) { sheet.heading(form.title, EVERY[form.every] ?? ''); for (const one of file.answers.filter((answer) => answer.form === form.id)) sheet.entry(one.day, '', form.questions.map((question) => `${question.label}${/[?!.:]$/.test(question.label.trim()) ? '' : ':'} ${answerText(one.answers[question.id])}`).join('\n')); } }
  if (file.appointments.length) { sheet.section('Citas'); sheet.table([{ label: 'Cuándo', width: 138 }, { label: 'Estado', width: 84 }, { label: 'Modalidad', width: 84 }, { label: 'Nota', width: WIDE - 306 }], file.appointments.map((one) => [moment(one.starts), VISIT[one.state], one.modality === 'remote' ? 'En línea' : 'Presencial', one.note])); }
  if (file.consents.length) {
    sheet.section('Autorizaciones', 'Lo que la persona permitió o retiró, y cuándo.');
    sheet.table([{ label: 'Fecha', width: 138 }, { label: 'Qué', width: WIDE - 248, bold: true }, { label: 'Decisión', width: 110 }], file.consents.map((one) => [moment(one.at), one.scope === 'care' ? 'Atenderse con este profesional' : PRO_SCOPES.find(({ id }) => id === one.scope)?.label ?? one.scope, one.granted ? 'Autorizó' : 'Retiró']));
  }
  const old = file.records.filter((one) => replaced.has(one.id));
  if (old.length) { sheet.section('Registros corregidos', 'Se conservan como se escribieron. Su corrección aparece en la sección que le toca.'); for (const one of old) { const [head, body] = write(one), value = one.value as unknown as Measured; sheet.entry(one.day, `${RECORD_KIND[one.kind]}${head ? `: ${head}` : ''}`, one.kind === 'measurement' ? `${value.metric}: ${number(value.value)} ${value.unit}` : body, `Guardado ${moment(one.created_at)}`); } }
  if (!file.records.length && !file.plans.some(({ version }) => version) && !answered.length) { sheet.section('Sin registros'); sheet.paragraph('Todavía no hay nada escrito en este expediente.'); }

  sheet.need(96); sheet.y += 38; pdf.line([[LEFT, sheet.y], [LEFT + 230, sheet.y]], INK, 0.75);
  pdf.text(LEFT, sheet.y + 15, fit(file.pro.name, 320, 10.5, 'bold'), { size: 10.5, face: 'bold' }); sheet.y += 20;
  for (const one of file.pro.credentials) sheet.paragraph([one.title, one.institution, one.number && `${one.kind === 'license' ? 'cédula' : 'folio'} ${one.number}`].filter(Boolean).join(' · '), { size: 9, color: MUTED, after: 0 });
  const contact = [file.pro.phone, file.pro.email].filter(Boolean).join(' · '); if (contact) sheet.paragraph(contact, { size: 9, color: MUTED });

  const foot = `${restored ? 'Restaurado de un respaldo · ' : ''}Confidencial. Quien lo exportó responde por su resguardo.`;
  for (let index = 0; index < pdf.count; index += 1) { pdf.go(index); pdf.line([[LEFT, PAGE.height - 44], [RIGHT, PAGE.height - 44]], RULE, 0.5); pdf.text(LEFT, PAGE.height - 29, foot, { size: 8, color: MUTED }); pdf.text(RIGHT, PAGE.height - 29, `Folio ${file.id.slice(0, 8).toUpperCase()} · ${index + 1} de ${pdf.count}`, { size: 8, color: MUTED, align: 'right' }); }
  return pdf.bytes(`${title}: ${name}`);
}
