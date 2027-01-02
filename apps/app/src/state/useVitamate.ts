import { errorText } from '../services/errorText';
import { forgetDrafts } from '../social/drafts';
import { keepLocal } from '../services/keep';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { FAVORITE_LIMIT, type FavoriteDish, calculateNutritionTarget, buildWorkoutFeedback, defaultRoutine, generateStarterWorkoutPlan, mergeHealthWorkouts, mergeRuns, type RunForHistory, nudgeLevel, routineFor, replaceWeeklyMealPlanIngredient, replaceWeeklyMealPlanOption, selectWeeklyMealPlanOption, t, weeklyMealPlanForDate, habitLogId, localDateKey, type AppLocale, type Habit, type HabitSize, type Quit, type QuitEvent, type CoachChatMessage, type CoachMemoryUpdate, type HealthDocumentSummary, type MealEntry, type MealPlanOption, type MeasurementUnits, type PersonalFood, type PersonalGoal, type RoutineSchedule, type IntimacyEntry, type SleepEntry, type UserProfile, type WeightEntry, type WorkoutDay, type WorkoutExerciseResult, type WorkoutSession } from '@vitamate/domain';
import { browserLocalRepository, type AppPreferences, type LessonState, type VitamateSnapshot } from '../data/localRepository';
import { activeWorkoutRepository } from '../data/activeWorkoutRepository';
import { fetchCloudSnapshot, forgetCloudBase, hasPendingChanges, keepBase, reconcileCloudSnapshot, syncHistory } from '../services/cloudRepository';
import { mergeSnapshots, snapshotBase } from '../data/mergeSnapshot';
import { storedUser, supabase, supabaseConfigured } from '../services/supabase';
import { forgetVault } from '../seal/keys';
import { claimPromotionalTrial as claimRemotePromotionalTrial, deleteAccount as deleteRemoteAccount, fetchBillingStatus, reconcileCheckout as reconcileStripeCheckout, reconcileVoiceCheckout as reconcileStripeVoiceCheckout, registerAccount, requestAuthOtp, requestPasswordReset, resendRegistrationOtp, type BillingEntitlement, type BillingOffer, type OtpVerificationType, type ProfileChanges, type PromotionalTrialOffer, type VoiceCreditBalance, type VoiceCreditOffer } from '../services/api';
import { isCancelled, loadBillingOffers, loadVoiceOffers, manageSubscription, nativeBilling, purchaseVoiceTime, restoreSubscriptions, startSubscription, watchPurchases } from '../services/nativeBilling';
import { readNativeHealthSummary, supportsNativeHealth, type NativeHealthSummary } from '../services/nativeHealth';
import { dayOfLog } from '../models/pills';
import type { WellnessReminder } from '../models/reminders';
import { useToday } from './today';
import { buildMenu, menuWithDishes, needsMenu, withMenu } from './menu';
import { notificationPermission, syncReminderNotifications } from '../services/reminders';
import { clearInbox, closeInbox } from '../services/inbox';
import { cycleDisk } from '../cycle/disk';
import { setCoachNotices, syncEngagementNotices } from '../services/engagementNotices';
import { pillsAllowed } from '../services/pills';
import { disableRemoteNotifications, enableRemoteNotifications, setCoachFollowUp, setNudges } from '../services/pushNotifications';

const localSnapshotOwnerKey = 'vitamate.snapshot.owner.v1';
const billingKey = 'vitamate.billing.v1';
const healthKey = 'vitamate.health.connected';
/** Sin fecha de fin conocida, el último acceso confirmado vale una semana sin conexión. */
const OFFLINE_ACCESS_MS = 7 * 86_400_000;

function savedBilling(userId: string): BillingEntitlement | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(billingKey) ?? 'null') as { at: number; entitlement: BillingEntitlement } | null;
    return value?.entitlement.userId === userId && (value.entitlement.currentPeriodEnd || Date.now() - value.at < OFFLINE_ACCESS_MS) ? value.entitlement : null;
  } catch { return null; }
}

/** El permiso de Apple Health pertenece a quien lo dio, no al teléfono. */
function healthConnected(userId: string | null): boolean {
  if (!userId || !supportsNativeHealth()) return false;
  const value = window.localStorage.getItem(healthKey);
  if (value === 'true') keepLocal(healthKey, window.localStorage.getItem(localSnapshotOwnerKey) ?? userId);
  return window.localStorage.getItem(healthKey) === userId;
}

function createId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi) cryptoApi.getRandomValues(bytes);
  else
    bytes.forEach((_, index) => {
      bytes[index] = Math.floor(Math.random() * 256);
    });
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const value = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

/** Si cambian los días o las comidas desde el cuestionario, el horario los sigue. */
function matchRoutine(profile: UserProfile, previous: UserProfile | null): UserProfile {
  if (!profile.routine) return profile;
  const fresh = defaultRoutine(profile);
  return {
    ...profile,
    routine: {
      ...profile.routine,
      meals: previous && previous.mealsPerDay !== profile.mealsPerDay ? fresh.meals : profile.routine.meals,
      trainingDays: profile.routine.trainingDays.length !== profile.weeklyTrainingDays ? fresh.trainingDays : profile.routine.trainingDays,
    },
  };
}

/** El último pesaje manda: actualiza el peso del perfil y las metas, sin rehacer el menú. */
function withWeights(current: VitamateSnapshot, entries: WeightEntry[]): VitamateSnapshot {
  const weightEntries = [...entries].sort((left, right) => right.recordedAt.localeCompare(left.recordedAt));
  const weightKg = weightEntries[0]?.weightKg;
  if (!current.profile || weightKg === undefined || weightKg === current.profile.weightKg) return { ...current, weightEntries };
  const profile = { ...current.profile, weightKg };
  return { ...current, weightEntries, profile, nutritionTarget: calculateNutritionTarget(profile) };
}

type FromHealth = { workoutDayId?: string; id?: string; source?: string; externalId?: string; healthId?: string };
const healthIdOf = (entry?: FromHealth) => entry?.workoutDayId === 'vitarun' ? entry.id : entry?.externalId ?? entry?.healthId ?? (entry?.source === 'apple_health' ? entry.id : undefined);
/** Lo que se borra aquí no debe volver con la siguiente lectura de Apple Health. */
function hide(current: VitamateSnapshot, entry?: FromHealth): string[] | undefined {
  const id = healthIdOf(entry);
  return id ? [...(current.hiddenHealthIds ?? []).filter((item) => item !== id), id].slice(-500) : current.hiddenHealthIds;
}

export type RestorableEntry =
  | { list: 'meals'; item: MealEntry }
  | { list: 'workoutSessions'; item: WorkoutSession }
  | { list: 'sleepEntries'; item: SleepEntry }
  | { list: 'weightEntries'; item: WeightEntry }
  | { list: 'reminders'; item: WellnessReminder }
  | { list: 'goals'; item: PersonalGoal };

const MENU_CHANGES: Array<keyof ProfileChanges> = ['primaryGoal', 'activityLevel', 'dietaryPattern', 'mealsPerDay', 'weeklyFoodBudgetMxn', 'allergies', 'dislikedFoods', 'favoriteFoods'];
const WORKOUT_CHANGES: Array<keyof ProfileChanges> = ['primaryGoal', 'trainingDays', 'trainingMinutes', 'trainingPreference'];

export function useVitamate() {
  const [snapshot, setSnapshot] = useState<VitamateSnapshot>(() => browserLocalRepository.load());
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMessage, setCloudMessage] = useState('');
  const [sessionReady, setSessionReady] = useState(!supabase);
  const [cloudSnapshotReady, setCloudSnapshotReady] = useState(!supabase);
  const [cloudFailed, setCloudFailed] = useState(false);
  const [billing, setBilling] = useState<BillingEntitlement | null>(null);
  const [promoTrial, setPromoTrial] = useState<PromotionalTrialOffer | null>(null);
  const [billingOffers, setBillingOffers] = useState<BillingOffer[]>([]);
  const [voiceBalance, setVoiceBalance] = useState<VoiceCreditBalance | null>(null);
  const [voiceOffers, setVoiceOffers] = useState<VoiceCreditOffer[]>([]);
  const [billingConfigured, setBillingConfigured] = useState<boolean | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingMessage, setBillingMessage] = useState('');
  const [healthSummary, setHealthSummary] = useState<NativeHealthSummary | null>(null);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthMessage, setHealthMessage] = useState('');
  const syncing = useRef<Promise<'uploaded' | 'downloaded' | 'same' | null> | null>(null);
  const latestSnapshot = useRef(snapshot);
  const logDoseRef = useRef<(id: string, time: string | undefined, day: string, outcome: 'completed' | 'skipped' | null, at?: string) => void>(() => undefined);
  const currentUserId = useRef<string | null>(null);
  /** De quién es la copia que esta pestaña tiene en memoria. El dueño guardado en disco lo cambia también otra pestaña. */
  const memoryOwner = useRef<string | null | undefined>(undefined);
  if (memoryOwner.current === undefined) memoryOwner.current = window.localStorage.getItem(localSnapshotOwnerKey);
  const authRevision = useRef(0);
  const cloudEmailRef = useRef<string | null>(null);
  const retryCloud = useRef<() => void>(() => undefined);

  useEffect(() => {
    latestSnapshot.current = snapshot;
  }, [snapshot]);
  useEffect(() => { cloudEmailRef.current = cloudEmail; }, [cloudEmail]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    let sessionUserId: string | null | undefined;
    const applySession = async (session: { user: Pick<Session['user'], 'id' | 'email'> } | null) => {
      if (cancelled || sessionUserId === (session?.user.id ?? null)) return;
      sessionUserId = session?.user.id ?? null;
      currentUserId.current = sessionUserId;
      const revision = ++authRevision.current;
      const isCurrent = () => !cancelled && revision === authRevision.current;
      setCloudEmail(session?.user.email ?? null);
      setCloudUserId(session?.user.id ?? null);
      setBilling(session ? savedBilling(session.user.id) : null);
      setPromoTrial(null);
      setVoiceBalance(null);
      setBillingOffers([]);
      setVoiceOffers([]);
      setBillingConfigured(null);
      setHealthSummary(null);
      if (!session) {
        setCloudFailed(false);
        setCloudSnapshotReady(true);
        return;
      }
      setCloudSnapshotReady(false);
      const localOwner = window.localStorage.getItem(localSnapshotOwnerKey);
      const put = (value: VitamateSnapshot) => {
        latestSnapshot.current = value;
        setSnapshot(value);
        browserLocalRepository.save(value);
      };
      if (localOwner && localOwner !== session.user.id) put(browserLocalRepository.empty());
      else if (memoryOwner.current && memoryOwner.current !== session.user.id) {
        // Otra pestaña ya entró con esta cuenta: se suelta lo de la anterior sin tocar lo que aquella guardó.
        const empty = browserLocalRepository.empty();
        latestSnapshot.current = empty;
        setSnapshot(empty);
      }
      memoryOwner.current = session.user.id;
      // Snapshots created before account scoping are adopted once by the
      // first authenticated account after this migration.
      keepLocal(localSnapshotOwnerKey, session.user.id);
      // Con datos de esta cuenta se abre de inmediato; la nube se pone al día por detrás.
      if (latestSnapshot.current.profile) {
        setCloudSnapshotReady(true);
        return;
      }
      try {
        const remote = await fetchCloudSnapshot(session.user.id);
        if (!isCurrent()) return;
        if (remote) { put(remote); keepBase(session.user.id, remote); }
        setCloudFailed(false);
        setCloudSnapshotReady(true);
      } catch {
        // «No pude leer» no es «no hay copia»: empezar de cero borraría su historial.
        if (isCurrent()) setCloudFailed(true);
      }
    };
    retryCloud.current = () => {
      const userId = currentUserId.current;
      sessionUserId = undefined;
      void supabase!.auth.getSession().then(({ data }) => applySession(data.session ?? (userId ? { user: { id: userId, email: cloudEmailRef.current ?? undefined } } : null)));
    };
    /** Sin internet la sesión no se puede renovar, pero la persona sigue siendo la misma. */
    const offlineSession = async () => {
      const user = await storedUser();
      return user ? { user } : null;
    };
    // Con mala señal, renovar la sesión puede tardar medio minuto: a los dos segundos se abre con la guardada.
    const quick = Promise.race([
      supabase.auth.getSession().then(({ data }) => data.session, () => null),
      new Promise<null>((resolve) => { window.setTimeout(() => resolve(null), 2_000); }),
    ]);
    void quick
      .then(async (session) => applySession(session ?? await offlineSession()))
      .finally(() => { if (!cancelled) setSessionReady(true); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // También cuando la sesión se cierra desde otro teléfono.
      if (event === 'SIGNED_OUT') void clearInbox();
      // Sólo un cierre explícito saca de la cuenta; un arranque sin red llega aquí sin sesión.
      if (session || event === 'SIGNED_OUT') void applySession(session);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  const refreshBilling = useCallback(async () => {
    if (!cloudUserId) {
      setBilling(null);
      setPromoTrial(null);
      return null;
    }
    setBillingBusy(true);
    setBillingMessage('');
    try {
      const result = await fetchBillingStatus();
      if (currentUserId.current !== cloudUserId) return null;
      setBilling(result.entitlement);
      keepLocal(billingKey, JSON.stringify({ at: Date.now(), entitlement: result.entitlement }));
      setPromoTrial(result.promoTrial ?? null);
      setVoiceBalance(result.voiceBalance ?? null);
      const serverVoiceOffers = result.voiceOffers ?? [];
      const [offers, callOffers] = await Promise.all([loadBillingOffers(result.offers).catch(() => (nativeBilling ? [] : result.offers)), loadVoiceOffers(serverVoiceOffers).catch(() => serverVoiceOffers)]);
      if (currentUserId.current !== cloudUserId) return null;
      setBillingOffers(offers);
      setVoiceOffers(callOffers);
      setBillingConfigured(nativeBilling ? offers.length > 0 : result.configured);
      return result.entitlement;
    } catch (error) {
      if (currentUserId.current !== cloudUserId) return null;
      setBillingConfigured(null);
      setBillingMessage(errorText(error, 'No fue posible consultar tu suscripción.'));
      return null;
    } finally {
      if (currentUserId.current === cloudUserId) setBillingBusy(false);
    }
  }, [cloudUserId]);

  const claimPromotionalTrial = useCallback(async () => {
    if (!cloudUserId) throw new Error('Primero inicia sesión en tu cuenta.');
    setBillingBusy(true);
    setBillingMessage('');
    try {
      const result = await claimRemotePromotionalTrial();
      setBilling(result.entitlement);
      setPromoTrial(result.promoTrial);
      return result.entitlement;
    } catch (error) {
      const message = errorText(error, 'No fue posible activar tu regalo Premium.');
      setBillingMessage(message);
      throw error;
    } finally {
      setBillingBusy(false);
    }
  }, [cloudUserId]);

  useEffect(() => {
    void refreshBilling();
  }, [refreshBilling]);
  useEffect(() => cloudUserId ? watchPurchases(cloudUserId, { voice: setVoiceBalance, subscription: () => void refreshBilling() }) : undefined, [cloudUserId, refreshBilling]);

  // Cada registro cambia qué avisos hacen falta. Al salir sin sesión se retiran.
  const noticesFor = sessionReady && cloudSnapshotReady ? (cloudUserId ? 'account' : 'none') : 'waiting';
  // Al cerrar sesión también se retiran los recordatorios: el teléfono puede cambiar de manos.
  useEffect(() => {
    if (noticesFor !== 'waiting') void syncReminderNotifications(noticesFor === 'account' ? snapshot.reminders : []).catch(() => undefined);
  }, [noticesFor, snapshot.reminders]);
  useEffect(() => {
    if (noticesFor === 'waiting') return undefined;
    const sync = () => void syncEngagementNotices(noticesFor === 'account' ? latestSnapshot.current : null);
    const timer = window.setTimeout(sync, 1200);
    window.addEventListener('vitamate:native-resume', sync);
    // Al empezar a entrenar sobra el aviso de «toca entrenar»; al salir, vuelve a hacer falta.
    let training = activeWorkoutRepository.isOpen();
    const unsubscribe = activeWorkoutRepository.subscribe(() => {
      const open = activeWorkoutRepository.isOpen();
      if (open !== training) sync();
      training = open;
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('vitamate:native-resume', sync);
    };
  }, [noticesFor, snapshot.profile, snapshot.meals, snapshot.workoutSessions, snapshot.weightEntries, snapshot.sleepEntries, snapshot.reminders, snapshot.habits, snapshot.habitLogs, snapshot.quits, snapshot.quitEvents, snapshot.waterLogs, snapshot.preferences.momentNotices, snapshot.preferences.momentDay, snapshot.preferences.mealDays]);

  const update = useCallback((recipe: (current: VitamateSnapshot) => VitamateSnapshot) => {
    // Persistimos antes de que una navegación externa (Checkout, enlace mágico,
    // cierre de Safari) pueda desmontar React. Evita reiniciar el cuestionario.
    const changed = recipe(latestSnapshot.current);
    // Sin cambios no hay nada que sellar: una copia intacta no debe parecer más nueva que la de otro teléfono.
    if (changed === latestSnapshot.current) return;
    const next = { ...changed, cloudUpdatedAt: new Date().toISOString() };
    latestSnapshot.current = next;
    browserLocalRepository.save(next);
    if (currentUserId.current) keepBase(currentUserId.current);
    setSnapshot(next);
  }, []);

  // El lunes empieza otra semana aunque la app siga abierta.
  const today = useToday();
  useEffect(() => {
    if (cloudSnapshotReady && snapshot.profile && snapshot.nutritionTarget && needsMenu(snapshot.mealPlans)) {
      update((current) => current.profile && needsMenu(current.mealPlans) ? { ...current, mealPlans: withMenu(current.mealPlans, buildMenu(current.profile, current.nutritionTarget, current.mealPlans, current.meals, new Date(), current.favoriteDishes)) } : current);
    }
  }, [cloudSnapshotReady, snapshot.mealPlans, snapshot.nutritionTarget, snapshot.profile, today, update]);

  const importHealthSummary = useCallback(
    (summary: NativeHealthSummary) => {
      setHealthSummary(summary);
      if (!summary.sleepEntries.length && !summary.workouts.length) return;
      update((snapshot) => {
        // Solo desde que usa VITAMATE: lo anterior no debe regalar trofeos ni semanas.
        const since = snapshot.profile ? new Date(snapshot.profile.completedAt).setHours(0, 0, 0, 0) : Infinity;
        const hidden = new Set(snapshot.hiddenHealthIds);
        const workoutSessions = mergeHealthWorkouts(snapshot.workoutSessions, summary.workouts.filter((workout) => Date.parse(workout.startedAt) >= since && !hidden.has(workout.id)));
        const current = workoutSessions === snapshot.workoutSessions ? snapshot : { ...snapshot, workoutSessions };
        const existingByExternalId = new Map(current.sleepEntries.filter((entry) => entry.externalId).map((entry) => [entry.externalId!, entry]));
        const imported = summary.sleepEntries.filter((entry) => !entry.externalId || !hidden.has(entry.externalId)).map((entry) => {
          const existing = entry.externalId ? existingByExternalId.get(entry.externalId) : undefined;
          if (existing && existing.durationMinutes >= entry.durationMinutes) return existing;
          return {
            ...entry,
            id: existing?.id ?? createId(),
            createdAt: existing?.createdAt ?? new Date().toISOString(),
          } satisfies SleepEntry;
        });
        if (imported.every((entry) => existingByExternalId.get(entry.externalId!) === entry)) return current;
        const importedIds = new Set(imported.map((entry) => entry.externalId));
        return {
          ...current,
          sleepEntries: [...imported, ...current.sleepEntries.filter((entry) => !entry.externalId || !importedIds.has(entry.externalId))].sort((left, right) => right.endedAt.localeCompare(left.endedAt)).slice(0, 180),
        };
      });
    },
    [update],
  );

  useEffect(() => {
    if (!cloudSnapshotReady || !healthConnected(cloudUserId)) return;
    void readNativeHealthSummary()
      .then(importHealthSummary)
      .catch(() => undefined);
  }, [cloudSnapshotReady, cloudUserId, importHealthSummary]);

  useEffect(() => {
    const resume = () => {
      void refreshBilling();
      if (healthConnected(cloudUserId)) {
        void readNativeHealthSummary()
          .then(importHealthSummary)
          .catch(() => undefined);
      }
    };
    window.addEventListener('vitamate:native-resume', resume);
    return () => window.removeEventListener('vitamate:native-resume', resume);
  }, [cloudUserId, importHealthSummary, refreshBilling]);

  useEffect(() => {
    const complete = (event: Event) => {
      const reminderId = (event as CustomEvent<{ reminderId?: string; time?: string }>).detail?.reminderId;
      const time = (event as CustomEvent<{ time?: string }>).detail?.time;
      if (!reminderId) return;
      logDoseRef.current(reminderId, time, localDateKey(), 'completed');
    };
    window.addEventListener('vitamate:reminder-completed', complete);
    return () => window.removeEventListener('vitamate:reminder-completed', complete);
  }, [update]);

  const completeOnboarding = useCallback(
    (profile: UserProfile) => {
      const nutritionTarget = calculateNutritionTarget(profile);
      update((current) => ({
        ...current,
        profile,
        nutritionTarget,
        workoutPlan: generateStarterWorkoutPlan(profile),
        mealPlans: [buildMenu(profile, nutritionTarget)],
        planSelectionCompleted: false,
        preferences: { ...current.preferences, routineReviewed: Boolean(profile.routine), tour: current.preferences.tour ?? 0 },
        weightEntries: current.weightEntries.length
          ? current.weightEntries
          : [
              {
                id: createId(),
                weightKg: profile.weightKg,
                recordedAt: new Date().toISOString(),
              },
            ],
      }));
    },
    [update],
  );

  const addMeal = useCallback(
    (
      meal: Omit<MealEntry, 'id' | 'createdAt' | 'source' | 'confirmed'> & {
        id?: string;
        source?: MealEntry['source'];
      },
    ) => {
      const now = new Date().toISOString();
      const entry: MealEntry = {
        ...meal,
        id: meal.id ?? createId(),
        createdAt: now,
        source: meal.source ?? 'manual',
        confirmed: true,
      };
      update((current) => ({ ...current, meals: [entry, ...current.meals] }));
      return entry.id;
    },
    [update],
  );

  const deleteMeal = useCallback(
    (id: string) => {
      update((current) => ({
        ...current,
        meals: current.meals.filter((meal) => meal.id !== id),
      }));
    },
    [update],
  );

  const updateMeal = useCallback(
    (id: string, changes: Pick<MealEntry, 'name' | 'mealType' | 'occurredAt' | 'calories' | 'proteinG' | 'carbohydratesG' | 'fatG'>) => {
      update((current) => ({
        ...current,
        meals: current.meals.map((meal) => (meal.id === id ? { ...meal, ...changes, confirmed: true } : meal)),
      }));
    },
    [update],
  );

  const completeWorkout = useCallback(
    (day: WorkoutDay, durationMinutes: number, perceivedEffort: number) => {
      const session: WorkoutSession = {
        id: createId(),
        workoutDayId: day.id,
        workoutTitle: day.title,
        completedAt: new Date().toISOString(),
        durationMinutes,
        perceivedEffort,
      };
      update((current) => ({
        ...current,
        workoutSessions: [session, ...current.workoutSessions],
      }));
    },
    [update],
  );

  const completeGuidedWorkout = useCallback(
    (day: WorkoutDay, startedAt: string, durationMinutes: number, results: WorkoutExerciseResult[]) => {
      update((current) => {
        if (!current.profile) return current;
        const effort = Math.max(1, Math.min(10, Math.round((results.reduce((sum, result) => sum + result.difficulty, 0) / Math.max(1, results.length)) * 2)));
        const session: WorkoutSession = {
          id: createId(),
          workoutDayId: day.id,
          workoutTitle: day.title,
          startedAt,
          completedAt: new Date().toISOString(),
          durationMinutes,
          perceivedEffort: effort,
          exerciseResults: results,
          source: 'guided',
          activityType: day.focus.toLocaleLowerCase('es-MX').includes('aerób') ? 'cardio' : 'strength',
          caloriesBurned: Math.round(durationMinutes * Math.max(4, current.profile.weightKg * 0.075)),
          requirementCreditMinutes: durationMinutes,
          feedback: buildWorkoutFeedback(current.profile, current.workoutSessions, results, durationMinutes),
        };
        return {
          ...current,
          workoutSessions: [session, ...current.workoutSessions],
        };
      });
    },
    [update],
  );

  const addManualWorkout = useCallback(
    (workout: { id?: string; workoutDayId?: string; title: string; activityType: WorkoutSession['activityType']; completedAt: string; durationMinutes: number; caloriesBurned: number; perceivedEffort: number; sport?: string; shared?: WorkoutSession['shared'] }) => {
      const id = workout.id ?? createId();
      const session: WorkoutSession = {
        id,
        workoutDayId: workout.workoutDayId ?? 'manual',
        workoutTitle: workout.title,
        completedAt: workout.completedAt,
        startedAt: new Date(new Date(workout.completedAt).getTime() - workout.durationMinutes * 60_000).toISOString(),
        durationMinutes: workout.durationMinutes,
        perceivedEffort: workout.perceivedEffort,
        source: 'manual',
        activityType: workout.activityType,
        caloriesBurned: workout.caloriesBurned,
        requirementCreditMinutes: workout.durationMinutes,
        ...(workout.sport ? { sport: workout.sport } : {}),
        ...(workout.shared ? { shared: workout.shared } : {}),
        feedback: workout.workoutDayId || workout.sport ? undefined : t`Actividad registrada por VITACOACH: ${workout.durationMinutes} min y ${workout.caloriesBurned} kcal estimadas.`,
      };
      // Aceptar dos veces lo mismo no lo cuenta dos veces.
      update((current) => session.shared && current.workoutSessions.some(({ shared }) => shared?.id === session.shared!.id) ? current : ({
        ...current,
        workoutSessions: [session, ...current.workoutSessions].sort((left, right) => right.completedAt.localeCompare(left.completedAt)),
      }));
      return id;
    },
    [update],
  );

  /** Las actividades de VITARUN aparecen en Entrenar. Sólo desde que usa VITAMATE, igual que lo de Apple Health. */
  const syncRuns = useCallback((runs: RunForHistory[], gone: ReadonlySet<string>) => {
    update((current) => {
      if (!current.profile) return current;
      const since = new Date(current.profile.completedAt).setHours(0, 0, 0, 0), workoutSessions = mergeRuns(current.workoutSessions, runs.filter(({ at }) => Date.parse(at) >= since), gone, new Set(current.hiddenHealthIds));
      return workoutSessions === current.workoutSessions ? current : { ...current, workoutSessions };
    });
  }, [update]);

  const deleteWorkoutSession = useCallback(
    (id: string) => {
      update((current) => ({
        ...current,
        workoutSessions: current.workoutSessions.filter((session) => session.id !== id),
        hiddenHealthIds: hide(current, current.workoutSessions.find((session) => session.id === id)),
      }));
    },
    [update],
  );

  const updateWorkoutSession = useCallback(
    (
      id: string,
      changes: {
        workoutTitle: string;
        activityType: WorkoutSession['activityType'];
        completedAt: string;
        durationMinutes: number;
        caloriesBurned: number;
        perceivedEffort: number;
      },
    ) => {
      update((current) => ({
        ...current,
        workoutSessions: current.workoutSessions.map((session) =>
          session.id === id && session.source === 'manual'
            ? {
                ...session,
                ...changes,
                startedAt: new Date(new Date(changes.completedAt).getTime() - changes.durationMinutes * 60_000).toISOString(),
                requirementCreditMinutes: changes.durationMinutes,
              }
            : session,
        ),
      }));
    },
    [update],
  );

  const savePersonalFood = useCallback(
    (
      input: Omit<PersonalFood, 'id' | 'createdAt' | 'updatedAt'> & {
        id?: string;
      },
    ) => {
      const now = new Date().toISOString();
      update((current) => {
        const existing = input.id ? current.personalFoods.find((food) => food.id === input.id) : undefined;
        const food: PersonalFood = {
          ...input,
          id: input.id ?? createId(),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        return {
          ...current,
          personalFoods: existing ? current.personalFoods.map((item) => (item.id === food.id ? food : item)) : [food, ...current.personalFoods],
        };
      });
    },
    [update],
  );

  const deletePersonalFood = useCallback(
    (id: string) => {
      update((current) => ({
        ...current,
        personalFoods: current.personalFoods.filter((food) => food.id !== id),
      }));
    },
    [update],
  );

  const setLocale = useCallback(
    (locale: AppLocale) => {
      update((current) => (current.profile ? { ...current, profile: { ...current.profile, locale } } : current));
    },
    [update],
  );

  const updateProfile = useCallback(
    (input: UserProfile) => {
      const profile = matchRoutine(input, latestSnapshot.current.profile);
      const nutritionTarget = calculateNutritionTarget(profile);
      const newPlan = buildMenu(profile, nutritionTarget, latestSnapshot.current.mealPlans, latestSnapshot.current.meals, new Date(), latestSnapshot.current.favoriteDishes);
      update((current) => ({
        ...current,
        profile,
        nutritionTarget,
        workoutPlan: generateStarterWorkoutPlan(profile),
        mealPlans: withMenu(current.mealPlans, newPlan),
      }));
    },
    [update],
  );

  /** Cambios sueltos pedidos a VITACOACH: rehace sólo lo que depende de ellos. */
  const applyProfileChanges = useCallback(
    ({ trainingDays, trainingTime, ...changes }: ProfileChanges) => {
      const touched = (keys: Array<keyof ProfileChanges>) => keys.some((key) => (key === 'trainingDays' ? trainingDays : (changes as ProfileChanges)[key]) !== undefined);
      update((current) => {
        if (!current.profile) return current;
        const days = trainingDays?.length ? trainingDays : undefined;
        const merged: UserProfile = { ...current.profile, ...changes, ...(days ? { weeklyTrainingDays: days.length } : {}) };
        if (days || trainingTime) {
          const routine = routineFor(current.profile);
          merged.routine = { ...routine, trainingDays: days ?? routine.trainingDays, trainingTime: trainingTime ?? routine.trainingTime };
        }
        const profile = matchRoutine(merged, current.profile);
        const nutritionTarget = calculateNutritionTarget(profile);
        const menu = touched(MENU_CHANGES) ? buildMenu(profile, nutritionTarget, current.mealPlans, current.meals, new Date(), current.favoriteDishes) : null;
        return {
          ...current, profile, nutritionTarget,
          workoutPlan: touched(WORKOUT_CHANGES) ? generateStarterWorkoutPlan(profile) : current.workoutPlan,
          mealPlans: menu ? withMenu(current.mealPlans, menu) : current.mealPlans,
        };
      });
    },
    [update],
  );

  /** Horarios y unidades: no recalculan metas ni menús. */
  const saveRoutine = useCallback(
    (routine: RoutineSchedule) => {
      update((current) => {
        if (!current.profile) return current;
        const profile = { ...current.profile, routine, weeklyTrainingDays: routine.trainingDays.length };
        return {
          ...current,
          profile,
          workoutPlan: profile.weeklyTrainingDays === current.profile.weeklyTrainingDays ? current.workoutPlan : generateStarterWorkoutPlan(profile),
          preferences: { ...current.preferences, routineReviewed: true },
        };
      });
    },
    [update],
  );

  const saveMeasurement = useCallback(
    (measurement: MeasurementUnits) => {
      update((current) => (current.profile ? { ...current, profile: { ...current.profile, measurement, units: measurement.weight === 'lb' ? 'imperial' : 'metric' } } : current));
    },
    [update],
  );

  const savePreferences = useCallback(
    (changes: Partial<AppPreferences>) => {
      update((current) => ({ ...current, preferences: { ...current.preferences, ...changes } }));
    },
    [update],
  );

  const addGoal = useCallback(
    (goal: Omit<PersonalGoal, 'id' | 'createdAt'>) => {
      const entry: PersonalGoal = { ...goal, id: createId(), createdAt: new Date().toISOString() };
      update((current) => ({ ...current, engagement: { ...current.engagement, goals: [entry, ...current.engagement.goals].slice(0, 30) } }));
      return entry.id;
    },
    [update],
  );

  const deleteGoal = useCallback(
    (id: string) => {
      update((current) => ({ ...current, engagement: { ...current.engagement, goals: current.engagement.goals.filter((goal) => goal.id !== id) } }));
    },
    [update],
  );

  const recordAchievements = useCallback(
    ({ trophyIds, goalIds, level }: { trophyIds: string[]; goalIds: string[]; level: number }) => {
      const now = new Date().toISOString();
      update((current) => ({
        ...current,
        engagement: {
          trophies: { ...Object.fromEntries(trophyIds.map((id) => [id, now])), ...current.engagement.trophies },
          goals: current.engagement.goals.map((goal) => (goalIds.includes(goal.id) && !goal.completedAt ? { ...goal, completedAt: now } : goal)),
          level: Math.max(level, current.engagement.level),
        },
      }));
    },
    [update],
  );

  const updateCurrentMealPlan = useCallback(
    (recipe: (plan: NonNullable<ReturnType<typeof weeklyMealPlanForDate>>) => NonNullable<ReturnType<typeof weeklyMealPlanForDate>>) => {
      update((current) => {
        const plan = weeklyMealPlanForDate(current.mealPlans);
        if (!plan) return current;
        const nextPlan = recipe(plan);
        return {
          ...current,
          mealPlans: current.mealPlans.map((item) => (item.id === plan.id ? nextPlan : item)),
        };
      });
    },
    [update],
  );

  /** Guarda la lista de platillos y acomoda la semana en curso con ella. */
  const saveFavoriteDishes = useCallback((change: (dishes: FavoriteDish[]) => FavoriteDish[]) => update((current) => {
    const favoriteDishes = change(current.favoriteDishes).slice(-FAVORITE_LIMIT);
    const menu = current.profile ? menuWithDishes(current.profile, current.nutritionTarget, current.mealPlans, current.meals, favoriteDishes) : null;
    return { ...current, favoriteDishes, mealPlans: menu ? withMenu(current.mealPlans, menu) : current.mealPlans };
  }), [update]);

  const selectMealPlanOption = useCallback(
    (slotId: string, optionIndex: 0 | 1) => {
      updateCurrentMealPlan((plan) => selectWeeklyMealPlanOption(plan, slotId, optionIndex));
    },
    [updateCurrentMealPlan],
  );

  const replaceMealPlanOption = useCallback(
    (slotId: string, option: MealPlanOption) => {
      updateCurrentMealPlan((plan) => replaceWeeklyMealPlanOption(plan, slotId, option));
    },
    [updateCurrentMealPlan],
  );

  const replaceMealPlanIngredient = useCallback(
    (ingredientToReplace: string, replacementIngredient: string, slotId?: string) => {
      updateCurrentMealPlan((plan) => replaceWeeklyMealPlanIngredient(plan, ingredientToReplace, replacementIngredient, slotId));
    },
    [updateCurrentMealPlan],
  );

  const addWeight = useCallback(
    (weightKg: number, details: { id?: string; recordedAt?: string } = {}) => {
      const entry: WeightEntry = {
        id: details.id ?? createId(),
        weightKg,
        recordedAt: details.recordedAt ?? new Date().toISOString(),
      };
      update((current) => withWeights(current, [entry, ...current.weightEntries]));
      return entry.id;
    },
    [update],
  );

  const deleteWeight = useCallback(
    (id: string) => {
      update((current) => withWeights(current, current.weightEntries.filter((entry) => entry.id !== id)));
    },
    [update],
  );

  const saveLesson = useCallback((id: string, changes: Partial<Omit<LessonState, 'id'>>) => update((current) => {
    const known = current.lessons.find((item) => item.id === id);
    return { ...current, lessons: [{ at: new Date().toISOString(), place: 0, ...known, ...changes, id }, ...current.lessons.filter((item) => item.id !== id)].slice(0, 400) };
  }), [update]);
  const saveHabit = useCallback((habit: Habit) => update((current) => ({ ...current, habits: current.habits.some(({ id }) => id === habit.id) ? current.habits.map((item) => item.id === habit.id ? habit : item) : [...current.habits, habit].slice(-40) })), [update]);
  const deleteHabit = useCallback((id: string) => update((current) => ({ ...current, habits: current.habits.filter((habit) => habit.id !== id), habitLogs: current.habitLogs.filter(({ habitId }) => habitId !== id) })), [update]);
  /** `null` quita la marca de ese día. */
  const logHabit = useCallback((habitId: string, day: string, size: HabitSize | null) => update((current) => {
    const id = habitLogId(habitId, day);
    const rest = current.habitLogs.filter((log) => log.id !== id);
    return { ...current, habitLogs: size ? [{ id, habitId, day, size, at: new Date().toISOString() }, ...rest].slice(0, 4_000) : rest };
  }), [update]);
  const saveQuit = useCallback((quit: Quit) => update((current) => ({ ...current, quits: current.quits.some(({ id }) => id === quit.id) ? current.quits.map((item) => item.id === quit.id ? quit : item) : [...current.quits, quit].slice(-20) })), [update]);
  const deleteQuit = useCallback((id: string) => update((current) => ({ ...current, quits: current.quits.filter((quit) => quit.id !== id), quitEvents: current.quitEvents.filter(({ quitId }) => quitId !== id) })), [update]);
  const addQuitEvent = useCallback((event: QuitEvent) => update((current) => ({ ...current, quitEvents: [event, ...current.quitEvents.filter(({ id }) => id !== event.id)].slice(0, 4_000) })), [update]);
  const deleteQuitEvent = useCallback((id: string) => update((current) => ({ ...current, quitEvents: current.quitEvents.filter((event) => event.id !== id) })), [update]);

  /** Agrega o corrige. Lo que ya estaba con el mismo id se reemplaza sólo si `replace`. */
  const saveIntimacy = useCallback((entries: IntimacyEntry[], replace = true) => update((current) => {
    const fresh = replace ? entries : entries.filter(({ id }) => !current.intimacy.some((item) => item.id === id));
    if (!fresh.length) return current;
    const ids = new Set(fresh.map(({ id }) => id));
    return { ...current, intimacy: [...fresh, ...current.intimacy.filter(({ id }) => !ids.has(id))].sort((left, right) => right.at.localeCompare(left.at)).slice(0, 4_000) };
  }), [update]);
  const deleteIntimacy = useCallback((id: string | null) => update((current) => ({ ...current, intimacy: id === null ? [] : current.intimacy.filter((entry) => entry.id !== id) })), [update]);

  /** Devuelve a su lista algo que se acaba de borrar. */
  const restoreEntry = useCallback(
    (entry: RestorableEntry) => {
      const back = <T extends { id: string }>(list: T[], item: T) => [item, ...list.filter(({ id }) => id !== item.id)];
      const healthId = entry.list === 'sleepEntries' || entry.list === 'workoutSessions' ? healthIdOf(entry.item as FromHealth) : undefined;
      update((snapshot) => {
        const current = healthId ? { ...snapshot, hiddenHealthIds: snapshot.hiddenHealthIds?.filter((id) => id !== healthId) } : snapshot;
        if (entry.list === 'weightEntries') return withWeights(current, back(current.weightEntries, entry.item));
        if (entry.list === 'goals') return { ...current, engagement: { ...current.engagement, goals: back(current.engagement.goals, entry.item) } };
        if (entry.list === 'meals') return { ...current, meals: back(current.meals, entry.item) };
        if (entry.list === 'workoutSessions') return { ...current, workoutSessions: back(current.workoutSessions, entry.item).sort((left, right) => right.completedAt.localeCompare(left.completedAt)) };
        if (entry.list === 'sleepEntries') return { ...current, sleepEntries: back(current.sleepEntries, entry.item).sort((left, right) => right.endedAt.localeCompare(left.endedAt)) };
        return { ...current, reminders: back(current.reminders, entry.item) };
      });
    },
    [update],
  );

  const addSleep = useCallback(
    (input: Omit<SleepEntry, 'id' | 'createdAt'> & { id?: string }) => {
      const entry: SleepEntry = {
        ...input,
        id: input.id ?? createId(),
        createdAt: new Date().toISOString(),
      };
      update((current) => ({
        ...current,
        sleepEntries: [entry, ...current.sleepEntries].sort((left, right) => right.endedAt.localeCompare(left.endedAt)).slice(0, 180),
      }));
      return entry.id;
    },
    [update],
  );

  const deleteSleep = useCallback(
    (id: string) => {
      update((current) => ({
        ...current,
        sleepEntries: current.sleepEntries.filter((entry) => entry.id !== id),
        hiddenHealthIds: hide(current, current.sleepEntries.find((entry) => entry.id === id)),
      }));
    },
    [update],
  );

  const saveReminder = useCallback(
    (
      input: Omit<WellnessReminder, 'id' | 'createdAt' | 'updatedAt'> & {
        id?: string;
      },
    ) => {
      const now = new Date().toISOString();
      const id = input.id ?? createId();
      update((current) => {
        const existing = input.id ? current.reminders.find((reminder) => reminder.id === input.id) : undefined;
        const reminder: WellnessReminder = {
          ...input,
          id,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        return {
          ...current,
          reminders: existing ? current.reminders.map((item) => (item.id === reminder.id ? reminder : item)) : [reminder, ...current.reminders],
        };
      });
      return id;
    },
    [update],
  );

  const deleteReminder = useCallback(
    (id: string) => {
      update((current) => ({
        ...current,
        reminders: current.reminders.filter((reminder) => reminder.id !== id),
      }));
    },
    [update],
  );

  /** Una sola respuesta por dosis: la nueva reemplaza a la anterior y `null` la quita. */
  const logDose = useCallback((reminderId: string, time: string | undefined, day: string, outcome: 'completed' | 'skipped' | null, at = new Date().toISOString()) => update((current) => {
    const rest = time ? current.reminderLogs.filter((log) => !(log.reminderId === reminderId && log.time === time && dayOfLog(log) === day)) : current.reminderLogs;
    return { ...current, reminderLogs: outcome ? [{ id: createId(), reminderId, ...(time ? { time } : {}), day, completedAt: at, outcome }, ...rest].slice(0, 1_500) : rest };
  }), [update]);
  logDoseRef.current = logDose;
  const completeReminder = useCallback((reminderId: string, time?: string, outcome: 'completed' | 'skipped' = 'completed') => logDose(reminderId, time, localDateKey(), outcome), [logDose]);

  const addWater = useCallback((ml: number, at = new Date().toISOString(), id = createId()) => {
    update((current) => current.waterLogs.some((log) => log.id === id) ? current : { ...current, waterLogs: [{ id, at, ml }, ...current.waterLogs].sort((left, right) => right.at.localeCompare(left.at)).slice(0, 2_000) });
    return id;
  }, [update]);
  const deleteWater = useCallback((id: string) => update((current) => ({ ...current, waterLogs: current.waterLogs.filter((log) => log.id !== id) })), [update]);

  const followUps = latestSnapshot.current.profile ? routineFor(latestSnapshot.current.profile).notices.followUp : undefined;
  useEffect(() => { if (followUps !== undefined) setCoachFollowUp(followUps); }, [followUps]);
  const nudges = latestSnapshot.current.profile ? nudgeLevel(routineFor(latestSnapshot.current.profile)) : undefined;
  useEffect(() => { if (nudges !== undefined) setNudges(nudges); }, [nudges]);
  // Con el permiso ya dado, los avisos del servidor y su enlace quedan listos en cada apertura.
  useEffect(() => {
    if (!cloudUserId) return;
    void notificationPermission().then((permission) => permission === 'granted' ? enableRemoteNotifications(cloudUserId) : undefined).catch(() => undefined);
  }, [cloudUserId]);

  const enableNotifications = useCallback(async () => {
    const permission = await syncReminderNotifications(latestSnapshot.current.reminders, true);
    if (permission !== 'granted') throw new Error('No se concedió permiso para mostrar notificaciones. Puedes activarlo después desde Configuración.');
    await syncEngagementNotices(latestSnapshot.current);
    pillsAllowed();
    // El calendario local ya está activo en este punto. APNs es una capa
    // adicional y puede no estar disponible en el simulador o antes del
    // siguiente despliegue del backend, por lo que nunca invalida el permiso.
    if (cloudUserId) await enableRemoteNotifications(cloudUserId).catch(() => undefined);
    return permission;
  }, [cloudUserId]);

  const appendCoachMessages = useCallback(
    (messages: CoachChatMessage[]) => {
      update((current) => ({
        ...current,
        coachMessages: [...current.coachMessages, ...messages].slice(-200),
      }));
    },
    [update],
  );

  const mergeCoachMessages = useCallback(
    (messages: CoachChatMessage[]) => {
      update((current) => {
        // Cada visita al chat trae lo mismo: sin nada nuevo no se guarda ni se sube.
        const known = new Map(current.coachMessages.map((message) => [message.id, message]));
        if (messages.every((message) => known.has(message.id) && JSON.stringify(known.get(message.id)) === JSON.stringify({ ...known.get(message.id), ...message }))) return current;
        const merged = new Map(current.coachMessages.map((message) => [message.id, message]));
        for (const message of messages) merged.set(message.id, message);
        return {
          ...current,
          coachMessages: [...merged.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-200),
        };
      });
    },
    [update],
  );

  /** Quita lo que ya se borró, aquí o en otro teléfono. */
  const clearCoach = useCallback(
    (clearedAt: string | null, forgottenAt: string | null) => {
      update((current) => {
        const coachMessages = clearedAt ? current.coachMessages.filter(({ createdAt }) => Date.parse(createdAt) > Date.parse(clearedAt)) : current.coachMessages;
        const coachMemories = forgottenAt ? current.coachMemories.filter(({ updatedAt }) => Date.parse(updatedAt) > Date.parse(forgottenAt)) : current.coachMemories;
        return coachMessages.length === current.coachMessages.length && coachMemories.length === current.coachMemories.length ? current : { ...current, coachMessages, coachMemories };
      });
    },
    [update],
  );

  const applyCoachMemoryUpdates = useCallback(
    (updates: CoachMemoryUpdate[]) => {
      if (!updates.length) return;
      update((current) => {
        const memories = new Map(current.coachMemories.map((memory) => [memory.key, memory]));
        const now = new Date().toISOString();
        for (const item of updates) {
          if (item.operation === 'delete') {
            memories.delete(item.key);
            continue;
          }
          memories.set(item.key, {
            key: item.key,
            category: item.category,
            content: item.content,
            importance: item.importance,
            confidence: item.confidence,
            expiresAt: item.ttlDays === null ? null : new Date(Date.now() + item.ttlDays * 86_400_000).toISOString(),
            updatedAt: now,
          });
        }
        const active = [...memories.values()].filter((memory) => !memory.expiresAt || new Date(memory.expiresAt).getTime() > Date.now());
        return {
          ...current,
          coachMemories: active.sort((a, b) => b.importance - a.importance || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 60),
        };
      });
    },
    [update],
  );

  const addHealthDocument = useCallback(
    (document: Omit<HealthDocumentSummary, 'id' | 'uploadedAt'>) => {
      const entry: HealthDocumentSummary = {
        ...document,
        id: createId(),
        uploadedAt: new Date().toISOString(),
      };
      update((current) => ({
        ...current,
        healthDocuments: [entry, ...current.healthDocuments].slice(0, 20),
      }));
      return entry.id;
    },
    [update],
  );

  const requestMagicLink = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Falta configurar la clave publicable de Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: nativeBilling ? 'mx.vitamate://auth/callback' : `${window.location.origin}/progreso`,
        },
      });
      if (error) throw error;
      setCloudMessage('Revisa tu correo y abre el enlace para iniciar sesión.');
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const requestOtp = useCallback(async (email: string) => {
    const profile = latestSnapshot.current.profile;
    if (!profile) throw new Error('Completa primero tu cuestionario.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const response = await requestAuthOtp({
        email,
        fullName: profile.fullName || profile.preferredName,
        preferredName: profile.preferredName,
      });
      setCloudMessage('Enviamos un código a tu correo.');
      return response;
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const registerWithPassword = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Falta configurar Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const response = await registerAccount({ email, password });
      setCloudMessage('Enviamos un código a tu correo.');
      return response;
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const resendRegistrationCode = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Falta configurar Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const response = await resendRegistrationOtp(email.trim().toLocaleLowerCase('es-MX'));
      setCloudMessage('Enviamos un código nuevo a tu correo.');
      return response;
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Falta configurar Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLocaleLowerCase('es-MX'),
        password,
      });
      if (error) throw error;
      setCloudMessage('Sesión iniciada. Recuperando tu cuenta…');
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const requestPasswordRecovery = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Falta configurar Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const response = await requestPasswordReset(email.trim().toLocaleLowerCase('es-MX'));
      setCloudMessage('Si existe una cuenta con ese correo, enviamos un código de recuperación.');
      return response;
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const resetPasswordWithOtp = useCallback(async (email: string, token: string, password: string) => {
    if (!supabase) throw new Error('Falta configurar Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const { error: verificationError } = await supabase.auth.verifyOtp({
        email: email.trim().toLocaleLowerCase('es-MX'),
        token,
        type: 'recovery',
      });
      if (verificationError) throw verificationError;
      const { error: passwordError } = await supabase.auth.updateUser({
        password,
      });
      if (passwordError) throw passwordError;
      setCloudMessage('Contraseña actualizada. Tu sesión está lista.');
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const verifyOtp = useCallback(async (email: string, token: string, verificationType: OtpVerificationType) => {
    if (!supabase) throw new Error('Falta configurar Supabase en la PWA.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: verificationType,
      });
      if (error) throw error;
      setCloudMessage('Cuenta verificada. Tu historial ya puede protegerse en la nube.');
    } finally {
      setCloudBusy(false);
    }
  }, []);

  const completePlanSelection = useCallback(() => {
    update((current) => ({ ...current, planSelectionCompleted: true }));
  }, [update]);

  const reconcileCheckout = useCallback(async (sessionId: string) => {
    setBillingBusy(true);
    setBillingMessage('');
    try {
      const result = await reconcileStripeCheckout(sessionId);
      setBilling(result.entitlement);
      return result;
    } catch (error) {
      setBillingMessage(errorText(error, 'No fue posible confirmar tu suscripción.'));
      throw error;
    } finally {
      setBillingBusy(false);
    }
  }, []);

  const reconcileVoiceCheckout = useCallback(async (sessionId: string) => {
    setBillingBusy(true);
    setBillingMessage('');
    try {
      const result = await reconcileStripeVoiceCheckout(sessionId);
      setVoiceBalance(result.voiceBalance);
      return result;
    } catch (error) {
      setBillingMessage(errorText(error, 'No fue posible confirmar tus minutos.'));
      throw error;
    } finally {
      setBillingBusy(false);
    }
  }, []);

  const purchaseVoiceCredits = useCallback(
    async (offer: VoiceCreditOffer) => {
      if (!cloudUserId) throw new Error('Primero inicia sesión en tu cuenta.');
      setBillingBusy(true);
      setBillingMessage('');
      try {
        const result = await purchaseVoiceTime(offer, cloudUserId);
        if (result.voiceBalance) setVoiceBalance(result.voiceBalance);
        return result;
      } catch (error) {
        if (isCancelled(error)) return null;
        const message = errorText(error, 'No fue posible comprar minutos.');
        setBillingMessage(message);
        throw error;
      } finally {
        setBillingBusy(false);
      }
    },
    [cloudUserId],
  );

  const purchaseSubscription = useCallback(
    async (interval: 'month' | 'year') => {
      if (!cloudUserId) throw new Error('Primero inicia sesión en tu cuenta.');
      setBillingBusy(true);
      setBillingMessage('');
      try {
        const result = await startSubscription(interval, cloudUserId);
        if (result.entitlement) setBilling(result.entitlement);
        return result.entitlement ?? null;
      } catch (error) {
        if (isCancelled(error)) return null;
        const message = errorText(error, 'No fue posible completar la suscripción.');
        setBillingMessage(message);
        throw error;
      } finally {
        setBillingBusy(false);
      }
    },
    [cloudUserId],
  );

  const restoreSubscription = useCallback(async () => {
    if (!cloudUserId) throw new Error('Primero inicia sesión en tu cuenta.');
    setBillingBusy(true);
    setBillingMessage('');
    try {
      const result = await restoreSubscriptions(cloudUserId);
      setBilling(result.entitlement);
      return result.entitlement;
    } catch (error) {
      const message = errorText(error, 'No fue posible restaurar tus compras.');
      setBillingMessage(message);
      throw error;
    } finally {
      setBillingBusy(false);
    }
  }, [cloudUserId]);

  const openSubscriptionManagement = useCallback(async () => {
    setBillingBusy(true);
    setBillingMessage('');
    try {
      const webPurchase = billing?.source === 'stripe' || (billing?.source !== 'apple' && Boolean(billing?.stripeCustomerId));
      if (nativeBilling && webPurchase) {
        throw new Error('Este plan fue adquirido en vitamate.mx. Adminístralo desde el sitio web donde realizaste la compra.');
      }
      await manageSubscription();
    } finally {
      setBillingBusy(false);
    }
  }, [billing?.source]);

  const connectHealth = useCallback(async () => {
    setHealthBusy(true);
    setHealthMessage('');
    try {
      const summary = await readNativeHealthSummary(true);
      if (cloudUserId) keepLocal(healthKey, cloudUserId);
      importHealthSummary(summary);
      setHealthMessage('Apple Health está conectado. Tus pasos, actividades, calorías y sueño ya cuentan en VITAMATE.');
      return summary;
    } catch (error) {
      const message = errorText(error, 'No fue posible conectar Apple Health.');
      setHealthMessage(message);
      throw error;
    } finally {
      setHealthBusy(false);
    }
  }, [cloudUserId, importHealthSummary]);

  const refreshHealth = useCallback(async () => {
    setHealthBusy(true);
    setHealthMessage('');
    try {
      const summary = await readNativeHealthSummary();
      importHealthSummary(summary);
      return summary;
    } catch (error) {
      const message = errorText(error, 'No fue posible actualizar Apple Health.');
      setHealthMessage(message);
      throw error;
    } finally {
      setHealthBusy(false);
    }
  }, [importHealthSummary]);

  /** Una sola sincronización a la vez; lo que se edite mientras viaja se suma al resultado. */
  const sync = useCallback(() => {
    if (syncing.current) return syncing.current;
    const userId = cloudUserId;
    const run = async () => {
      let direction: 'uploaded' | 'downloaded' | 'same' | null = null;
      for (let turn = 0; turn < 5 && userId; turn += 1) {
        const sent = latestSnapshot.current;
        if (!sent.profile || currentUserId.current !== userId) return direction;
        const result = await reconcileCloudSnapshot(userId, sent);
        if (currentUserId.current !== userId) return direction;
        direction = direction === 'downloaded' ? direction : result.direction;
        const now = latestSnapshot.current;
        const edited = now !== sent && now.cloudUpdatedAt !== sent.cloudUpdatedAt;
        const next = edited ? { ...mergeSnapshots(snapshotBase(userId, sent), now, result.snapshot), cloudUpdatedAt: new Date().toISOString() } : result.snapshot;
        if (next.cloudUpdatedAt !== now.cloudUpdatedAt) {
          latestSnapshot.current = next;
          browserLocalRepository.save(next);
          setSnapshot(next);
        }
        // Primero la copia, luego la base; el historial es una proyección y se completa después si falla.
        keepBase(userId, result.snapshot);
        await syncHistory(userId, result.snapshot).catch(() => undefined);
        if (!edited && latestSnapshot.current === (next.cloudUpdatedAt !== now.cloudUpdatedAt ? next : now)) return direction;
      }
      return direction;
    };
    syncing.current = run().finally(() => { syncing.current = null; });
    return syncing.current;
  }, [cloudUserId]);

  const syncCloud = useCallback(async () => {
    if (!cloudUserId) throw new Error('Primero inicia sesión.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      const direction = await sync();
      setCloudMessage(direction === 'downloaded' ? 'Recuperamos la copia más reciente de la nube.' : 'Tus datos están guardados en la nube.');
    } finally {
      setCloudBusy(false);
    }
  }, [cloudUserId, sync]);

  const canSync = Boolean(cloudUserId && cloudSnapshotReady && snapshot.profile);
  // Al abrir, al volver a la app y al recuperar internet: así se ve lo que se hizo en otro teléfono.
  useEffect(() => {
    if (!canSync) return undefined;
    const pull = () => { if (document.visibilityState === 'visible') void sync().catch(() => undefined); };
    pull();
    window.addEventListener('online', pull);
    window.addEventListener('vitamate:native-resume', pull);
    document.addEventListener('visibilitychange', pull);
    return () => { window.removeEventListener('online', pull); window.removeEventListener('vitamate:native-resume', pull); document.removeEventListener('visibilitychange', pull); };
  }, [canSync, sync]);
  // Cada cambio se guarda solo. Si la red falla, se insiste cada vez más espaciado.
  useEffect(() => {
    if (!canSync || !cloudUserId || !hasPendingChanges(cloudUserId, snapshot)) return undefined;
    let wait = 900;
    let timer = window.setTimeout(function push() {
      sync().catch(() => { wait = Math.min(wait * 4, 120_000); timer = window.setTimeout(push, wait); });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [canSync, cloudUserId, snapshot, sync]);

  const signOutCloud = useCallback(async () => {
    if (!supabase) return;
    setCloudBusy(true);
    try {
      if (cloudUserId && hasPendingChanges(cloudUserId, latestSnapshot.current)) {
        await sync().catch(() => undefined);
        if (hasPendingChanges(cloudUserId, latestSnapshot.current)) throw new Error('Hay cambios que todavía no llegan a tu cuenta. Conéctate a internet y vuelve a intentarlo.');
      }
      await closeInbox();
      await disableRemoteNotifications();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      activeWorkoutRepository.clear();
      forgetDrafts();
      setCloudMessage('Sesión cerrada. Tus datos están guardados en tu cuenta.');
    } finally {
      setCloudBusy(false);
    }
  }, [cloudUserId, sync]);

  const deleteAccount = useCallback(async (eraseCases = false) => {
    if (!supabase || !cloudUserId) throw new Error('No encontramos una sesión activa.');
    setCloudBusy(true);
    setCloudMessage('');
    try {
      await deleteRemoteAccount(eraseCases);
      await forgetVault(cloudUserId);
      await cycleDisk(cloudUserId).clear().catch(() => undefined);
      await cycleDisk(`soul-${cloudUserId}`).clear().catch(() => undefined);
      await clearInbox();
      await supabase.auth.signOut({ scope: 'local' });
      const empty = browserLocalRepository.empty();
      browserLocalRepository.save(empty);
      activeWorkoutRepository.clear();
      window.localStorage.removeItem(localSnapshotOwnerKey);
      memoryOwner.current = null;
      window.localStorage.removeItem(billingKey);
      window.localStorage.removeItem(healthKey);
      forgetCloudBase();
      latestSnapshot.current = empty;
      setSnapshot(empty);
      setBilling(null);
      setPromoTrial(null);
      setVoiceBalance(null);
      setCloudMessage('Tu cuenta y sus datos fueron eliminados.');
    } finally {
      setCloudBusy(false);
    }
  }, [cloudUserId]);

  const billingPeriodActive = !billing?.currentPeriodEnd || Date.parse(billing.currentPeriodEnd) > Date.now();
  const isPremium = billing?.userId === cloudUserId && billing?.plan === 'premium' && ['active', 'trialing'].includes(billing.status) && billingPeriodActive;
  useEffect(() => {
    setCoachNotices(isPremium);
    if (noticesFor === 'account') void syncEngagementNotices(latestSnapshot.current);
  }, [isPremium, noticesFor]);

  return {
    snapshot,
    completeOnboarding,
    completePlanSelection,
    updateProfile,
    saveRoutine,
    saveMeasurement,
    savePreferences,
    saveIntimacy,
    deleteIntimacy,
    addGoal,
    deleteGoal,
    recordAchievements,
    selectMealPlanOption,
    saveFavoriteDishes,
    replaceMealPlanOption,
    replaceMealPlanIngredient,
    addMeal,
    updateMeal,
    deleteMeal,
    completeWorkout,
    completeGuidedWorkout,
    addManualWorkout,
    updateWorkoutSession,
    syncRuns,
    deleteWorkoutSession,
    addWeight,
    saveLesson,
    saveHabit,
    deleteHabit,
    logHabit,
    saveQuit,
    deleteQuit,
    addQuitEvent,
    deleteQuitEvent,
    deleteWeight,
    restoreEntry,
    applyProfileChanges,
    addSleep,
    deleteSleep,
    saveReminder,
    deleteReminder,
    completeReminder,
    logDose,
    addWater,
    deleteWater,
    enableNotifications,
    appendCoachMessages,
    mergeCoachMessages,
    applyCoachMemoryUpdates,
    clearCoach,
    addHealthDocument,
    savePersonalFood,
    deletePersonalFood,
    setLocale,
    requestMagicLink,
    requestOtp,
    registerWithPassword,
    resendRegistrationCode,
    signInWithPassword,
    requestPasswordRecovery,
    resetPasswordWithOtp,
    verifyOtp,
    syncCloud,
    signOutCloud,
    deleteAccount,
    refreshBilling,
    reconcileCheckout,
    reconcileVoiceCheckout,
    billing: {
      entitlement: billing,
      promoTrial,
      offers: billingOffers,
      configured: billingConfigured,
      busy: billingBusy,
      message: billingMessage,
      isPremium,
      native: nativeBilling,
      refresh: refreshBilling,
      purchase: purchaseSubscription,
      claimPromotionalTrial,
      restore: restoreSubscription,
      manage: openSubscriptionManagement,
      voiceBalance,
      voiceOffers,
      purchaseVoice: purchaseVoiceCredits,
      setVoiceBalance,
    },
    health: {
      supported: supportsNativeHealth(),
      summary: healthSummary,
      busy: healthBusy,
      message: healthMessage,
      connect: connectHealth,
      refresh: refreshHealth,
    },
    cloud: {
      configured: supabaseConfigured,
      email: cloudEmail,
      userId: cloudUserId,
      sessionReady,
      snapshotReady: cloudSnapshotReady,
      /** De quién son los avisos de este teléfono: nulo sin sesión, indefinido mientras no se sabe. */
      noticeOwner: noticesFor === 'waiting' ? undefined : cloudUserId,
      failed: cloudFailed,
      retry: () => retryCloud.current(),
      busy: cloudBusy,
      message: cloudMessage,
    },
  };
}
