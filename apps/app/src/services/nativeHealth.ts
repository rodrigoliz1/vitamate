import { Capacitor } from '@capacitor/core';
import { Health, type HealthSample, type Workout } from '@capgo/capacitor-health';
import type { HealthWorkout, SleepEntry } from '@vitamate/domain';

export interface NativeHealthSummary {
  stepsToday?: number;
  averageSteps7Days?: number;
  activeCaloriesToday?: number;
  averageActiveCalories7Days?: number;
  workouts: HealthWorkout[];
  /** Falso en conexiones previas a que VITAMATE leyera entrenamientos. */
  workoutsRequested: boolean;
  restingHeartRate?: number;
  sleepEntries: Array<Omit<SleepEntry, 'id' | 'createdAt'>>;
  source: 'Apple Health';
  updatedAt: string;
}

const readTypes = ['steps', 'calories', 'restingHeartRate', 'sleep', 'workouts'] as const;
const WORKOUT_DAYS = 14;
export function supportsNativeHealth(): boolean { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'; }

const startOfToday = () => { const date = new Date(); date.setHours(0, 0, 0, 0); return date; };

async function restingHeartRateToday(): Promise<number | undefined> {
  const result = await Health.queryAggregated({ dataType: 'restingHeartRate', startDate: startOfToday().toISOString(), endDate: new Date().toISOString(), bucket: 'day', aggregation: 'average' });
  const values = result.samples.map((sample) => sample.value).filter(Number.isFinite);
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : undefined;
}

/** Hoy y el promedio de los siete días anteriores; hoy no entra porque va a la mitad. */
async function dailyTotals(dataType: 'steps' | 'calories'): Promise<{ today?: number; average?: number }> {
  const today = startOfToday();
  const start = new Date(today); start.setDate(start.getDate() - 7);
  const result = await Health.queryAggregated({ dataType, startDate: start.toISOString(), endDate: new Date().toISOString(), bucket: 'day', aggregation: 'sum' });
  const samples = result.samples.filter((sample) => Number.isFinite(sample.value));
  const sum = (values: typeof samples) => values.reduce((total, sample) => total + sample.value, 0);
  const current = samples.filter((sample) => Date.parse(sample.startDate) >= today.getTime());
  const previous = samples.filter((sample) => Date.parse(sample.startDate) < today.getTime() && sample.value > 0);
  return { today: current.length ? Math.round(sum(current)) : undefined, average: previous.length ? Math.round(sum(previous) / previous.length) : undefined };
}

type Activity = [title: string, activityType: HealthWorkout['activityType']];
const strength: Activity = ['Entrenamiento de fuerza', 'strength'];
const ACTIVITIES: Partial<Record<Workout['workoutType'], Activity>> = {
  walking: ['Caminata', 'other'], running: ['Carrera', 'cardio'], runningTreadmill: ['Carrera en banda', 'cardio'], hiking: ['Senderismo', 'cardio'],
  cycling: ['Ciclismo', 'cardio'], bikingStationary: ['Bicicleta fija', 'cardio'], elliptical: ['Elíptica', 'cardio'], rowing: ['Remo', 'cardio'], rowingMachine: ['Remo', 'cardio'],
  stairClimbing: ['Escaladora', 'cardio'], stairs: ['Escaleras', 'cardio'], stepTraining: ['Step', 'cardio'], jumpRope: ['Cuerda', 'cardio'],
  swimming: ['Natación', 'cardio'], swimmingPool: ['Natación', 'cardio'], swimmingOpenWater: ['Natación', 'cardio'],
  highIntensityIntervalTraining: ['Intervalos', 'cardio'], mixedCardio: ['Cardio', 'cardio'], dance: ['Baile', 'cardio'], cardioDance: ['Baile', 'cardio'], socialDance: ['Baile', 'cardio'],
  strengthTraining: strength, traditionalStrengthTraining: strength, functionalStrengthTraining: ['Fuerza funcional', 'strength'], weightlifting: strength,
  crossTraining: ['Entrenamiento cruzado', 'strength'], coreTraining: ['Abdomen y core', 'strength'],
  yoga: ['Yoga', 'mobility'], pilates: ['Pilates', 'mobility'], flexibility: ['Estiramiento', 'mobility'], barre: ['Barre', 'mobility'], taiChi: ['Tai chi', 'mobility'], mindAndBody: ['Cuerpo y mente', 'mobility'],
  soccer: ['Fútbol', 'sport'], basketball: ['Básquetbol', 'sport'], tennis: ['Tenis', 'sport'], volleyball: ['Voleibol', 'sport'], baseball: ['Béisbol', 'sport'], americanFootball: ['Fútbol americano', 'sport'],
  boxing: ['Box', 'sport'], kickboxing: ['Kickboxing', 'sport'], martialArts: ['Artes marciales', 'sport'], pickleball: ['Pickleball', 'sport'], badminton: ['Bádminton', 'sport'], squash: ['Squash', 'sport'],
  racquetball: ['Ráquetbol', 'sport'], tableTennis: ['Tenis de mesa', 'sport'], golf: ['Golf', 'sport'], climbing: ['Escalada', 'sport'], skatingSports: ['Patinaje', 'sport'], surfingSports: ['Surf', 'sport'],
};

async function readWorkouts(): Promise<HealthWorkout[]> {
  const start = startOfToday(); start.setDate(start.getDate() - WORKOUT_DAYS);
  const { workouts } = await Health.queryWorkouts({ startDate: start.toISOString(), endDate: new Date().toISOString(), limit: 200, ascending: false });
  return workouts.filter((workout) => workout.platformId && workout.duration >= 60).map((workout) => {
    const [title, activityType] = ACTIVITIES[workout.workoutType] ?? ['Actividad', 'other'];
    return {
      id: workout.platformId!.toLowerCase(),
      title,
      activityType,
      startedAt: new Date(workout.startDate).toISOString(),
      endedAt: new Date(workout.endDate).toISOString(),
      durationMinutes: Math.round(workout.duration / 60),
      ...(workout.totalEnergyBurned ? { caloriesBurned: Math.round(workout.totalEnergyBurned) } : {}),
    };
  });
}

function sleepNightKey(endedAt: string): string {
  // Lo dormido antes de medianoche pertenece a la noche con la que se despierta.
  const date = new Date(Date.parse(endedAt) + 6 * 3_600_000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function normalizeAppleSleep(samples: HealthSample[]): Array<Omit<SleepEntry, 'id' | 'createdAt'>> {
  const byNightAndSource = new Map<string, HealthSample[]>();
  for (const sample of samples) {
    if (!Number.isFinite(sample.value) || sample.value <= 0 || !sample.sleepState || sample.sleepState === 'inBed') continue;
    const key = `${sleepNightKey(sample.endDate)}::${sample.sourceId ?? sample.sourceName ?? 'apple-health'}`;
    byNightAndSource.set(key, [...(byNightAndSource.get(key) ?? []), sample]);
  }
  const bestByNight = new Map<string, HealthSample[]>();
  for (const [key, sourceSamples] of byNightAndSource) {
    const night = key.split('::')[0];
    const detailed = sourceSamples.filter((sample) => ['rem', 'deep', 'light'].includes(sample.sleepState ?? ''));
    const asleep = sourceSamples.filter((sample) => sample.sleepState === 'asleep');
    const chosen = detailed.length ? detailed : asleep;
    const current = bestByNight.get(night) ?? [];
    const total = chosen.reduce((sum, sample) => sum + sample.value, 0);
    const currentTotal = current.reduce((sum, sample) => sum + sample.value, 0);
    if (total > currentTotal) bestByNight.set(night, chosen);
  }
  return [...bestByNight.entries()].map(([night, nightSamples]) => {
    const startedAt = nightSamples.map((sample) => sample.startDate).sort()[0];
    const endedAt = nightSamples.map((sample) => sample.endDate).sort().at(-1)!;
    const stageMinutes = (stage: HealthSample['sleepState']) => Math.round(nightSamples.filter((sample) => sample.sleepState === stage).reduce((sum, sample) => sum + sample.value, 0));
    return {
      startedAt,
      endedAt,
      durationMinutes: Math.min(1_440, Math.round(nightSamples.reduce((sum, sample) => sum + sample.value, 0))),
      source: 'apple_health' as const,
      externalId: `apple-health-sleep:${night}`,
      stages: {
        remMinutes: stageMinutes('rem') || undefined,
        deepMinutes: stageMinutes('deep') || undefined,
        lightMinutes: stageMinutes('light') || undefined,
      },
    };
  }).sort((left, right) => right.endedAt.localeCompare(left.endedAt));
}

async function readSleepEntries(): Promise<Array<Omit<SleepEntry, 'id' | 'createdAt'>>> {
  // Desde un mediodía: una ventana que empieza a media noche recortaría la primera.
  const start = startOfToday(); start.setDate(start.getDate() - 8); start.setHours(12);
  const result = await Health.readSamples({ dataType: 'sleep', startDate: start.toISOString(), endDate: new Date().toISOString(), limit: 4_000, ascending: false });
  return normalizeAppleSleep(result.samples);
}

export async function readNativeHealthSummary(requestPermission = false): Promise<NativeHealthSummary> {
  if (!supportsNativeHealth()) throw new Error('Apple Health sólo está disponible en la app de iPhone.');
  const available = await Health.isAvailable();
  if (!available.available) throw new Error('Apple Health no está disponible en este dispositivo.');
  if (requestPermission) await Health.requestAuthorization({ read: [...readTypes], write: [] });
  const status = await Health.checkAuthorization({ read: [...readTypes] });
  const workoutsRequested = status.readAuthorized.includes('workouts');
  if (!requestPermission) {
    if (!status.readAuthorized.length) throw new Error('Conecta Apple Health para ver tu actividad autorizada.');
  }
  const [steps, calories, restingHeartRate, sleepEntries, workouts] = await Promise.all([
    dailyTotals('steps').catch(() => ({ today: undefined, average: undefined })),
    dailyTotals('calories').catch(() => ({ today: undefined, average: undefined })),
    restingHeartRateToday().catch(() => undefined),
    readSleepEntries().catch(() => []),
    workoutsRequested ? readWorkouts().catch(() => []) : [],
  ]);
  return {
    stepsToday: steps.today, averageSteps7Days: steps.average,
    activeCaloriesToday: calories.today, averageActiveCalories7Days: calories.average,
    restingHeartRate, sleepEntries, workouts, workoutsRequested, source: 'Apple Health', updatedAt: new Date().toISOString(),
  };
}
