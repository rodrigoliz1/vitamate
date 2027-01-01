/** VITAMATE PRO de prueba, sólo por la API: nada se escribe directo en la base. Después de seed.mts, con la API en 3001. */
import { randomUUID as id } from 'node:crypto';
import { copyDay, emptyDiet, emptyTraining, proClient, proExercise, type DietItem, type DietMeal, type ProKind, type ProScope, type TrainingDay } from '../../packages/domain/src/pro/index.ts';
import { signToken } from './server.mjs';

const auth = process.env.SUPABASE_URL ?? '', api = process.env.API ?? 'http://127.0.0.1:3001';
if (![auth, api].every((url) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))) throw new Error('Sólo para la base local.');
const enter = async (name: string) => {
  const { user } = await (await fetch(`${auth}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${name}@demo.test`, password: 'vitamatedemo' }) })).json() as { user: { id: string } };
  const token = signToken({ sub: user.id, role: 'authenticated', aal: 'aal2' });
  return { id: user.id, ...proClient(async <T,>(path: string, body: unknown) => { const answer = await fetch(`${api}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body ?? {}) }); const value = await answer.json().catch(() => ({})); if (!answer.ok) throw new Error(`${path}: ${JSON.stringify(value)}`); return value as T; }) };
};
const [nora, tono, ana, beto, admin] = await Promise.all(['nora', 'tono', 'ana', 'beto', 'admin'].map(enter));
type One = typeof nora;
const pixel = Buffer.concat([Buffer.from('ffd8ffe000104a4649460001', 'hex'), Buffer.alloc(60)]).toString('base64');
const day = (plus: number) => new Date(Date.now() + plus * 86_400_000 - 6 * 3_600_000).toISOString().slice(0, 10);

async function verify(who: One, kind: ProKind, name: string, document: string, more: object) {
  await who.saveProfile({ kinds: [kind], card: { name, country: 'México', city: 'Ciudad de México', modality: ['in_person', 'remote'], languages: ['Español'], hours: { days: [0, 1, 2, 3, 4], from: '09:00', to: '18:00', minutes: 60, timezone: 'America/Mexico_City' }, ...more }, terms: 1, listed: true, openCode: true });
  const { path } = await who.upload({ folder: 'credential', type: 'image/jpeg', data: pixel }), credential = id();
  await who.credential({ id: credential, kind: kind === 'nutrition' ? 'license' : 'certificate', area: kind, title: document, institution: 'Institución Ficticia', number: '0000000', year: 2016, file: path });
  await who.submit(); await admin.staffDecide({ id: who.id, state: 'verified', valid: [credential] });
}
async function link(pro: One, patient: One, kinds: ProKind[], scopes: ProScope[]) { const token = (await pro.invite({ kinds, scopes })).url.split('#')[1]; return (await patient.accept({ token, kinds, scopes, agree: true, version: 1 })).id; }
await verify(nora, 'nutrition', 'Nora Ejemplo Ficticio', 'Licenciatura en Nutrición', { specialties: ['Nutrición clínica'], bio: 'Cuenta de demostración.' });
await verify(tono, 'training', 'Toño Ejemplo Ficticio', 'Certificación en fuerza', { specialties: ['Fuerza'], bio: 'Cuenta de demostración.' });
const anaNora = await link(nora, ana, ['nutrition'], ['basics', 'diet', 'meals', 'body', 'team']), betoNora = await link(nora, beto, ['nutrition'], ['basics', 'diet', 'meals', 'body']), anaTono = await link(tono, ana, ['training'], ['basics', 'workouts', 'body', 'team']);

const food = (name: string, grams: number, kcal: number, protein: number, carbs: number, fat: number): DietItem => ({ id: id(), name, quantity: grams, unit: 'g', grams, state: null, per100: { kcal, protein, carbs, fat }, source: 'usda' });
const meal = (label: string, time: string, mealType: DietMeal['mealType'], name: string, items: DietItem[], other?: [string, DietItem[]]): DietMeal => ({ id: id(), label, time, mealType, note: '', options: [{ id: id(), name, items, steps: [], note: '' }, ...(other ? [{ id: id(), name: other[0], items: other[1], steps: [], note: '' }] : [])] });
let diet = emptyDiet(); diet.target = { calories: 1750, proteinG: 115, carbohydratesG: 185, fatG: 60, waterMl: 2000 }; diet.notes = 'Distribuye el agua durante el día.';
diet.days[0].meals = [
  meal('Desayuno', '08:00', 'breakfast', 'Omelette con espinaca', [{ ...food('Huevo', 100, 143, 12.6, .7, 9.5), quantity: 2, unit: 'pieza' }, food('Espinaca', 60, 23, 2.9, 3.6, .4), { ...food('Tortilla de maíz', 50, 218, 5.7, 44.6, 2.9), quantity: 2, unit: 'pieza' }], ['Avena con plátano', [food('Avena', 50, 389, 16.9, 66, 6.9), { ...food('Plátano', 100, 89, 1.1, 22.8, .3), quantity: 1, unit: 'pieza' }]]),
  meal('Comida', '14:30', 'lunch', 'Pollo con arroz y ensalada', [food('Pechuga de pollo cocida', 150, 165, 31, 0, 3.6), food('Arroz cocido', 180, 130, 2.7, 28.2, .3), food('Jitomate', 120, 18, .9, 3.9, .2), { ...food('Aceite de oliva', 14, 884, 0, 0, 100), quantity: 1, unit: 'cucharada' }]),
  meal('Colación', '17:30', 'snack', 'Yogur con fresa', [food('Yogur griego natural', 200, 97, 9, 3.9, 5), food('Fresa', 150, 32, .7, 7.7, .3)]),
  meal('Cena', '20:30', 'dinner', 'Pescado con frijoles', [food('Tilapia cocida', 130, 128, 26, 0, 2.7), food('Frijoles cocidos', 180, 132, 8.9, 23.7, .5), food('Aguacate', 60, 160, 2, 8.5, 14.7)])];
for (let to = 1; to < 7; to += 1) diet = copyDay(diet, 0, to, id);
const save = async (pro: One, relation: string, kind: ProKind, title: string, value: unknown, publish = true) => { const plan = id(), { rev } = await pro.savePlan({ id: plan, link: relation, kind, title, rev: null, starts: day(0), ends: null, reviewOn: day(28), value: value as never }); if (publish) await pro.publishPlan({ id: plan, rev }); return plan; };
await save(nora, anaNora, 'nutrition', 'Plan de alimentación de enero', diet); await save(nora, betoNora, 'nutrition', 'Borrador para Beto', diet, false);
const exercise = (slug: string, sets: number, low: number, high: number, loadKg: number | null) => ({ id: id(), slug, name: proExercise(slug)?.name ?? slug, sets, repsMin: low, repsMax: high, seconds: null, loadKg, rpe: 7, rir: null, tempo: '', restSeconds: 120, note: '', alternatives: [] }), session = (name: string, weekday: number, exercises: ReturnType<typeof exercise>[]): TrainingDay => ({ id: id(), name, weekday, minutes: 50, warmup: '5 min de movilidad', cooldown: '', exercises }), today = (new Date(`${day(0)}T12:00:00Z`).getUTCDay() + 6) % 7;
await save(tono, anaTono, 'training', 'Fuerza general', { ...emptyTraining(), goal: 'Fuerza general', weeks: [{ label: 'Base', days: [session('Pierna', today, [exercise('squat', 4, 6, 8, 40), exercise('hip-thrust', 3, 8, 10, 50)]), session('Empuje y jalón', (today + 2) % 7, [exercise('bench', 4, 6, 8, 25), exercise('lat-pulldown', 3, 8, 12, 35)])] }] });
const question = (label: string, type: 'scale' | 'text') => ({ id: id().slice(0, 8), label, type }), form = id(), questions = [question('¿Cómo te fue con el plan?', 'scale'), question('¿Qué se te hizo difícil?', 'text')];
await nora.form({ id: form, link: anaNora, title: 'Seguimiento semanal', every: 'weekly', starts: day(0), questions });
await ana.message({ id: id(), link: anaNora, kind: 'request', text: '¿Puedo cambiar la tilapia por atún los jueves?' }); await nora.message({ id: id(), link: anaNora, kind: 'text', text: 'Hola, Ana. Ya tienes tu plan de enero.' });
for (const kind of [1, 3]) await nora.appointment({ id: id(), link: kind === 1 ? anaNora : betoNora, state: kind === 1 ? 'confirmed' : 'proposed', starts: `${day(kind)}T17:00:00.000Z`, minutes: 60, timezone: 'America/Mexico_City', modality: 'in_person', note: '' });
for (const [ago, kg] of [[60, 70.6], [30, 69.5], [0, 68.4]]) await nora.record({ id: id(), link: anaNora, area: 'nutrition', kind: 'measurement', day: day(-ago), value: { metric: 'Peso', unit: 'kg', value: kg, method: 'Báscula', origin: 'measured' } });
console.log('Listo: nora@ (nutrición) y tono@ (entrenamiento) con Ana y Beto.');
