/** Cuentas ficticias para probar en local. Contraseña de todas: vitamatedemo */
import { randomUUID } from 'node:crypto';
import { calculateNutritionTarget, generateStarterWorkoutPlan, type MealEntry, type UserProfile, type WeightEntry, type WorkoutSession } from '../../packages/domain/src/index.ts';

const url = process.env.SUPABASE_URL ?? '', key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error('Sólo para la base local.');
const call = async (path: string, body: unknown, prefer = '') => { const answer = await fetch(`${url}${path}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, apikey: key, 'content-type': 'application/json', prefer }, body: JSON.stringify(body) }); if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`); return answer.status === 204 ? null : answer.json() as Promise<Record<string, unknown>>; };
const ago = (days: number, hour = 9) => { const date = new Date(); date.setDate(date.getDate() - days); date.setHours(hour, 15, 0, 0); return date.toISOString(); };

const profileOf = (fullName: string, changes: Partial<UserProfile> = {}): UserProfile => ({
  fullName, preferredName: fullName.split(' ')[0], dateOfBirth: '1992-04-12', biologicalSexForCalculation: 'female', heightCm: 164, weightKg: 68.4, primaryGoal: 'fat_loss', activityLevel: 'light',
  weeklyTrainingDays: 4, trainingMinutes: 45, equipment: 'Gimnasio completo', dietaryPattern: 'omnivore', mealsPerDay: 4, cookingLevel: 'intermediate', favoriteFoods: ['Aguacate'], dislikedFoods: [], allergies: ['Cacahuate'], preferredCuisines: ['Mexicana'],
  availableCookingMinutes: 30, foodBudget: 'balanced', weeklyFoodBudgetMxn: 1200, mealPreparationPreference: 'cook_fresh', mealPrepStructure: 'same_by_meal', mealPrepRotationDays: 3, supplements: [], trainingPreference: 'gym', preferredSport: '', coachStyle: 'calm', safetyFlags: [],
  consents: { terms: true, privacy: true, ai: true }, locale: 'es-MX', timezone: 'America/Mexico_City', units: 'metric', completedAt: ago(40), ...changes,
});

async function account(email: string, username: string, profile: UserProfile, history = false) {
  const { id } = await call('/auth/v1/admin/users', { email, password: 'vitamatedemo' }) as { id: string };
  const plan = generateStarterWorkoutPlan(profile);
  const meals: MealEntry[] = history ? Array.from({ length: 21 }, (_, day) => ([['Avena con plátano', 'breakfast', 390, 16, 62, 9, 8], ['Pollo con arroz y ensalada', 'lunch', 560, 44, 58, 15, 14], ['Tacos de pescado', 'dinner', 430, 32, 41, 14, 20]] as const).filter((_, index) => (day + index) % 5).map(([name, mealType, calories, proteinG, carbohydratesG, fatG, hour]) => ({ id: randomUUID(), name, mealType, calories, proteinG, carbohydratesG, fatG, occurredAt: ago(day, hour), createdAt: ago(day, hour), source: 'manual' as const, confirmed: true as const }))).flat() : [];
  const weightEntries: WeightEntry[] = Array.from({ length: history ? 8 : 1 }, (_, week) => ({ id: randomUUID(), weightKg: Math.round((profile.weightKg + week * .35) * 10) / 10, recordedAt: ago(week * 7, 7) }));
  const workoutSessions: WorkoutSession[] = history ? [1, 3, 6, 8, 10, 13].map((day, index) => { const unit = plan.days[index % plan.days.length]; return { id: randomUUID(), workoutDayId: unit.id, workoutTitle: unit.title, startedAt: ago(day, 18), completedAt: ago(day, 19), durationMinutes: 44, perceivedEffort: 7, source: 'guided' as const, exerciseResults: unit.exercises.slice(0, 4).map((exercise) => ({ exerciseId: exercise.id, exerciseSlug: exercise.slug, exerciseName: exercise.name, targetReps: exercise.targetReps, completedReps: (exercise.targetReps ?? 0) * exercise.sets, targetSeconds: exercise.targetSeconds, completedSeconds: 0, difficulty: 3, sets: exercise.targetReps ? Array.from({ length: exercise.sets }, (_, set) => ({ setNumber: set + 1, targetReps: exercise.targetReps!, completedReps: exercise.targetReps!, loadKg: 20 + index * 2.5 })) : undefined })) }; }) : [];
  const now = new Date().toISOString();
  await call('/rest/v1/profiles', { id, preferred_name: profile.preferredName, updated_at: now, profile_data: { snapshotUpdatedAt: now, appSnapshot: { schemaVersion: 6, cloudUpdatedAt: now, profile, nutritionTarget: calculateNutritionTarget(profile), workoutPlan: plan, meals, weightEntries, workoutSessions, planSelectionCompleted: true, preferences: { countEveryRep: false, routineReviewed: true, tour: 99 } } } });
  await call('/rest/v1/social_profiles', { user_id: id, username });
  console.log(email, id);
}
await account('ana@demo.test', 'ana_demo', profileOf('Ana Prueba Ficticia'), true);
await account('beto@demo.test', 'beto_demo', profileOf('Beto Prueba Ficticia', { biologicalSexForCalculation: 'male', heightCm: 176, weightKg: 82, primaryGoal: 'muscle_gain', allergies: [] }), true);
await account('nora@demo.test', 'nora_nutri', profileOf('Nora Ejemplo Ficticio'));
await account('tono@demo.test', 'tono_coach', profileOf('Toño Ejemplo Ficticio', { biologicalSexForCalculation: 'male', heightCm: 180, weightKg: 80 }));
await account('admin@demo.test', 'rodrigo', profileOf('Admin Ficticio'));
const staff = await (await fetch(`${url}/rest/v1/social_profiles?username=eq.rodrigo&select=user_id`, { headers: { authorization: `Bearer ${key}`, apikey: key } })).json() as Array<{ user_id: string }>;
await call('/rest/v1/social_staff', { user_id: staff[0].user_id, owner: true });
