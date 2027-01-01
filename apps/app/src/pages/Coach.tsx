import { errorText } from '../services/errorText';
import { Fragment, type ChangeEvent, type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IonActionSheet, IonButton, IonContent, IonFooter, IonIcon, IonModal, IonPage, IonSpinner, useIonViewDidEnter, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useLocation } from 'react-router-dom';
import { add, arrowUp, callOutline, cameraOutline, checkmarkCircleOutline, closeOutline, documentAttachOutline, ellipsisHorizontal, hourglassOutline, imagesOutline, micOutline, micOffOutline, refreshOutline } from 'ionicons/icons';
import { WeekReview } from '../components/WeekReview';
import { assumedDays, COACH_PHOTOS, COACH_VOICE_SECONDS, talksAboutWeight, buildWeeklyNutritionBalance, buildWeeklyWorkoutBalance, calculateNutritionTarget, formatWeight, METRIC_UNITS, minimumGoalWeightKg, movementAllowance, summarizeNutritionDay, type CoachChatMessage, type CoachMemoryUpdate, type HealthDocumentSummary, type MealEntry, type MealPlanOption, type MealType, type PersonalGoal, type SleepEntry, type VoiceNote, type WorkoutSession, t, translate, uiLocale } from '@vitamate/domain';
import { CoachOptions } from '../components/CoachOptions';
import { RecordBar, VoicePlayer } from '../media/VoiceNote';
import { coachOnScreen } from '../services/pills';
import { pushToken } from '../services/pushNotifications';
import { uploadVoice, useVoiceNote, type Recording } from '../media/voice';
import { VoiceCreditsModal } from '../components/VoiceCreditsModal';
import type { VitamateSnapshot } from '../data/localRepository';
import { clearCoachMessages, coachVoiceLink, executeCoachAction as persistCoachAction, fetchCoachHistory, fetchCoachReply, fetchRealtimeToken, hearCoachVoice, heartbeatCoachCall, recalculateCoachMeal, recordCoachCall, resolveCoachTool, sendCoachMessage, startCoachCall, type CoachAction, type CoachChatContext, type CoachReply, type RealtimeCallUsage, type VoiceCreditBalance, type VoiceCreditOffer } from '../services/api';
import { isNativeIos, setKeyboardAccessory } from '../services/nativePlatform';
import type { ProKind } from '@vitamate/domain/pro';
import { careContext, coachAssistantContext, coachSuggestions, describeChanges, planHasSlot, savedLabel, weekdaysText } from '../services/coachAssistant';
import { confirmsDraft } from '../services/confirmsDraft';
import { goalTitle } from '../components/goalText';
import type { ProfileChanges } from '../services/api';
import type { WellnessReminder } from '../models/reminders';
import { useEngagement } from '../state/useAchievements';
import type { RestorableEntry } from '../state/useVitamate';
import { COACH_LOOKS, useCoachLook, type CoachVoice } from '../state/coachLook';
import { ChatCamera, type ChatMedia } from '../media/ChatCamera';
import { PhotoViewer } from '../media/Zoom';
import { pickMedia, type Picked } from '../media/pick';
import { takeHandOff } from '../media/shared';
import { openPath } from '../services/navigate';
import { CoachPhotos } from '../components/CoachPhotos';
import { fitPhotos, isPhotoText, photoText } from '../services/coachPhotos';

interface CoachProps {
  /** Lo de VITACYCLE que la persona autorizó; vacío si nada. */
  cycleLines(): string[];
  snapshot: VitamateSnapshot;
  healthSummary?: CoachChatContext['healthSummary'];
  voiceBalance: VoiceCreditBalance | null;
  voiceOffers: VoiceCreditOffer[];
  billingBusy: boolean;
  billingMessage: string;
  onRefreshVoice(): Promise<unknown>;
  onPurchaseVoice(offer: VoiceCreditOffer): Promise<unknown>;
  onVoiceBalance(balance: VoiceCreditBalance): void;
  onAppendMessages: (messages: CoachChatMessage[]) => void;
  onMergeMessages: (messages: CoachChatMessage[]) => void;
  onApplyMemoryUpdates: (updates: CoachMemoryUpdate[]) => void;
  onClear(clearedAt: string | null, forgottenAt: string | null): void;
  onAddMeal(
    meal: Omit<MealEntry, 'id' | 'createdAt' | 'source' | 'confirmed'> & {
      source?: MealEntry['source'];
      id?: string;
    },
  ): string;
  onDeleteMeal(id: string): void;
  onAddManualWorkout(workout: { id?: string; title: string; activityType: WorkoutSession['activityType']; completedAt: string; durationMinutes: number; caloriesBurned: number; perceivedEffort: number }): string;
  onDeleteWorkout(id: string): void;
  onAddSleep(sleep: Omit<SleepEntry, 'id' | 'createdAt'> & { id?: string }): string;
  onDeleteSleep(id: string): void;
  onAddWeight(weightKg: number, details?: { id?: string; recordedAt?: string }): string;
  onDeleteWeight(id: string): void;
  onSaveReminder(reminder: Omit<WellnessReminder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): string;
  onDeleteReminder(id: string): void;
  onEnableNotifications(): Promise<unknown>;
  onAddGoal(goal: Omit<PersonalGoal, 'id' | 'createdAt'>): string;
  onDeleteGoal(id: string): void;
  onApplyProfileChanges(changes: ProfileChanges): void;
  onRestoreEntry(entry: RestorableEntry): void;
  onAddHealthDocument(document: Omit<HealthDocumentSummary, 'id' | 'uploadedAt'>): string;
  /** Categorías que lleva un profesional. */
  managed: ProKind[];
  onPropose(proposal: { kind: ProKind; title: string; detail: string }): Promise<void>;
  onReplaceMealPlanOption(slotId: string, option: MealPlanOption): void;
  onReplaceMealPlanIngredient(ingredientToReplace: string, replacementIngredient: string, slotId?: string): void;
}

interface DoneAction { id: string; title: string; label: string; undo?(): void }
type PendingCoachRecord = { id: string; replacesId?: string } & (
  | { kind: 'profile'; changes: ProfileChanges }
  | { kind: 'proposal'; proposal: { kind: ProKind; title: string; detail: string } }
  | { kind: 'meal'; preview?: string; source: 'chat' | 'photo'; sourceMessageId: string; meal: Extract<CoachAction, { type: 'log_meal' }>['meal']; sourceChecked: boolean }
  | { kind: 'workout'; preview?: string; source: 'chat' | 'photo'; sourceMessageId: string; workout: Extract<CoachAction, { type: 'log_workout' }>['workout'] });
const WEEK_REPLIES = ['Me sentí con energía', 'Normal, una semana más', 'Terminé con cansancio', 'Me costó cumplir'];
/** Con esta pausa, la conversación vuelve a abrir con ideas. */
const QUIET_MS = 3 * 3_600_000;

const MANAGED_PLAN = 'Ese plan lo lleva tu profesional. Pídeme preparar una solicitud de cambio.';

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

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Desayuno',
  lunch: 'Comida',
  dinner: 'Cena',
  snack: 'Colación',
};

const Coach = ({ snapshot, managed, onPropose, cycleLines, healthSummary, voiceBalance, voiceOffers, billingBusy, billingMessage, onRefreshVoice, onPurchaseVoice, onVoiceBalance, onAppendMessages, onMergeMessages, onApplyMemoryUpdates, onClear, onAddMeal, onDeleteMeal, onAddManualWorkout, onDeleteWorkout, onAddSleep, onDeleteSleep, onAddWeight, onDeleteWeight, onSaveReminder, onDeleteReminder, onEnableNotifications, onAddGoal, onDeleteGoal, onApplyProfileChanges, onRestoreEntry, onAddHealthDocument, onReplaceMealPlanOption, onReplaceMealPlanIngredient }: CoachProps) => {
  const profile = snapshot.profile!;
  const units = profile.measurement ?? METRIC_UNITS;
  const location = useLocation();
  const locale = uiLocale();
  const english = locale === 'en-US';
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [hearing, setHearing] = useState<{ recording: Recording; state: 'working' | 'failed' } | null>(null);
  const [error, setError] = useState('');
  // Un mensaje puede traer varios registros ("desayuné… y comí…"); se confirman uno por uno.
  const [pendingQueue, setPendingQueue] = useState<PendingCoachRecord[]>([]);
  const pendingRecord = pendingQueue[0] ?? null;
  const setPendingRecord = (next: PendingCoachRecord | null) => setPendingQueue(([, ...rest]) => (next ? [next, ...rest] : rest));
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceCatalogOpen, setVoiceCatalogOpen] = useState(false);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  /** Abierta con lo que ya se eligió; vacía, con la cámara. */
  const [camera, setCamera] = useState<Picked[] | null>(null);
  const openCamera = (items: Picked[] = []) => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); setCamera(items); };
  const choosePhotos = async () => { try { const items = await pickMedia({ limit: COACH_PHOTOS }); if (items.length) openCamera(items); } catch (reason) { setError(errorText(reason, 'No pudimos abrir esa foto. Prueba con otra.')); } };
  const [viewing, setViewing] = useState<{ list: string[]; index: number } | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [voice, setVoice] = useCoachLook();
  const look = COACH_LOOKS[voice];
  // El chat temporal vive sólo en esta pantalla: nunca llega al estado que se guarda.
  const [temporary, setTemporary] = useState(false);
  const [temporaryMessages, setTemporaryMessages] = useState<CoachChatMessage[]>([]);
  const messages = temporary ? temporaryMessages : snapshot.coachMessages;
  const appendMessages = temporary ? (added: CoachChatMessage[]) => setTemporaryMessages((current) => [...current, ...added]) : onAppendMessages;
  const [lastActions, setLastActions] = useState<DoneAction[]>([]);
  const done = (action: Omit<DoneAction, 'id'>) => setLastActions((current) => [...current, { ...action, id: createId() }]);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const { history: engagement, streak } = useEngagement(snapshot);
  const current = useRef(snapshot);
  current.current = snapshot;
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const conversationRef = useRef<HTMLElement>(null);
  const documentRef = useRef<HTMLInputElement>(null);
  const lastMessage = messages[messages.length - 1];
  const opening = !lastMessage || Date.now() - Date.parse(lastMessage.createdAt) > QUIET_MS;
  const suggestions = busy || pendingRecord ? [] : quickReplies.length ? quickReplies : messages[messages.length - 1]?.metadata?.week ? WEEK_REPLIES.map((reply) => translate(reply)) : opening ? coachSuggestions(snapshot) : [];
  const startFresh = () => {
    setStuck(null);
    setPendingQueue([]);
    setLastActions([]);
    setQuickReplies([]);
    setError('');
  };
  const switchTemporary = (on: boolean) => {
    if (on === temporary) return;
    startFresh();
    setTemporaryMessages([]);
    setTemporary(on);
  };
  const clearConversation = async (forget: boolean) => {
    await clearCoachMessages(forget);
    const now = new Date().toISOString();
    onClear(now, forget ? now : null);
    if (!temporary) startFresh();
  };
  const openVoice = () => {
    void onRefreshVoice();
    if (voiceBalance && voiceBalance.totalRemainingSeconds <= 0) setVoiceCatalogOpen(true);
    else setVoiceOpen(true);
  };

  const context = (message = ''): CoachChatContext => {
    const todayNutrition = summarizeNutritionDay(snapshot.meals);
    const weeklyNutrition = buildWeeklyNutritionBalance(snapshot.meals, snapshot.nutritionTarget, new Date(), assumedDays({ ...snapshot, profile }).length);
    const weeklyWorkout = buildWeeklyWorkoutBalance(profile, snapshot.workoutSessions);
    const latestWeight = snapshot.weightEntries[0];
    const recentSleep = snapshot.sleepEntries.slice(0, 7);
    const parameters = new URLSearchParams(location.search);
    const planAction = parameters.get('planAction');
    const planChangeTarget =
      planAction === 'replace_meal'
        ? {
            type: 'replace_meal' as const,
            slotId: parameters.get('planSlotId') ?? undefined,
          }
        : planAction === 'replace_ingredient'
          ? {
              type: 'replace_ingredient' as const,
              ingredient: parameters.get('ingredient') ?? undefined,
            }
          : undefined;
    const normalizedMessage = message.toLocaleLowerCase('es-MX');
    const needsHealthDocuments = /laboratorio|análisis|analisis|estudio|documento|pdf|resultado|glucosa|colesterol|\blab\b|results?|blood|document|glucose|cholesterol/.test(normalizedMessage);
    const needsWorkoutCatalog = !message || /entren|ejercicio|rutina|serie|repetición|repeticion|gym|fuerza|cardio|workout|exercise|routine|train|strength|\bsets?\b|\breps?\b/.test(normalizedMessage);
    return {
      locale: locale,
      currentDateTime: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || profile.timezone,
      profile: {
        preferredName: profile.preferredName,
        weightKg: profile.weightKg,
        primaryGoal: profile.primaryGoal,
        activityLevel: profile.activityLevel,
        weeklyTrainingDays: profile.weeklyTrainingDays,
        trainingMinutes: profile.trainingMinutes,
        equipment: profile.equipment,
        dietaryPattern: profile.dietaryPattern,
        coachStyle: profile.coachStyle,
        safetyFlags: profile.safetyFlags,
        favoriteFoods: profile.favoriteFoods ?? [],
        dislikedFoods: profile.dislikedFoods ?? [],
        allergies: profile.allergies ?? [],
        preferredCuisines: profile.preferredCuisines ?? [],
        mealsPerDay: profile.mealsPerDay,
        cookingLevel: profile.cookingLevel,
        supplements: profile.supplements ?? [],
        trainingPreference: profile.trainingPreference,
        preferredSport: profile.preferredSport,
        mealPreparationPreference: profile.mealPreparationPreference,
        mealPrepStructure: profile.mealPrepStructure,
        mealPrepRotationDays: profile.mealPrepRotationDays,
        weeklyFoodBudgetMxn: profile.weeklyFoodBudgetMxn,
        measurement: profile.measurement ?? METRIC_UNITS,
      },
      nutritionTarget: snapshot.nutritionTarget
        ? {
            status: snapshot.nutritionTarget.status,
            calories: snapshot.nutritionTarget.calories,
            proteinG: snapshot.nutritionTarget.proteinG,
            carbohydratesG: snapshot.nutritionTarget.carbohydratesG,
            fatG: snapshot.nutritionTarget.fatG,
          }
        : undefined,
      recentWorkouts: snapshot.workoutSessions.slice(0, 5).map((session) => ({
        workoutTitle: session.workoutTitle,
        durationMinutes: session.durationMinutes,
        perceivedEffort: session.perceivedEffort,
        completedAt: session.completedAt,
        caloriesBurned: session.caloriesBurned,
        source: session.source,
      })),
      availableWorkouts: needsWorkoutCatalog
        ? (snapshot.workoutPlan?.days ?? []).slice(0, 4).map((day) => ({
            title: day.title,
            focus: day.focus,
            durationMinutes: day.durationMinutes,
            exercises: day.exercises.slice(0, 8).map((exercise) => `${exercise.name}: ${exercise.sets} × ${exercise.repRange}`),
          }))
        : [],
      todayNutrition,
      weeklyNutrition: weeklyNutrition
        ? {
            assumedDays: weeklyNutrition.assumedDays,
            consumed: weeklyNutrition.consumed,
            target: weeklyNutrition.target,
            balance: weeklyNutrition.balance,
          }
        : undefined,
      weeklyWorkout,
      weightTrend: latestWeight
        ? {
            latestKg: latestWeight.weightKg,
            previousKg: snapshot.weightEntries[1]?.weightKg ?? null,
          }
        : undefined,
      healthDocuments: needsHealthDocuments
        ? snapshot.healthDocuments.slice(0, 3).map(({ filename, uploadedAt, summary }) => ({
            filename,
            uploadedAt,
            summary: summary.slice(0, 1200),
          }))
        : [],
      healthSummary: healthSummary && {
        stepsToday: healthSummary.stepsToday,
        averageSteps7Days: healthSummary.averageSteps7Days,
        restingHeartRate: healthSummary.restingHeartRate,
        activeCaloriesToday: healthSummary.activeCaloriesToday,
        averageActiveCalories7Days: healthSummary.averageActiveCalories7Days,
        extraFoodAllowanceKcalToday: movementAllowance(profile, snapshot.nutritionTarget, healthSummary.activeCaloriesToday),
        source: healthSummary.source,
      },
      sleepSummary: {
        latestMinutes: recentSleep[0]?.durationMinutes,
        averageMinutes7Days: recentSleep.length ? Math.round(recentSleep.reduce((sum, entry) => sum + entry.durationMinutes, 0) / recentSleep.length) : undefined,
        recent: recentSleep.map(({ startedAt, endedAt, durationMinutes, quality, source }) => ({
          startedAt,
          endedAt,
          durationMinutes,
          quality,
          source,
        })),
      },
      ...(managed.length ? { professionalPlan: managed } : {}),
      care: careContext(snapshot, cycleLines()),
      ...coachAssistantContext(snapshot, engagement, streak),
      pendingDrafts: pendingQueue.slice(0, 10).map((record) => ({ id: record.id, kind: record.kind, name: record.kind === 'meal' ? record.meal.name : record.kind === 'workout' ? record.workout.title : record.kind === 'proposal' ? record.proposal.title : describeChanges(record.changes).map(({ label, value }) => `${label}: ${value}`).join('; ').slice(0, 200) })),
      planChangeTarget,
    };
  };

  useEffect(() => {
    const prefill = new URLSearchParams(location.search).get('draft');
    if (prefill) setDraft(prefill);
  }, [location.search]);
  // Fotos compartidas desde la app Fotos.
  useEffect(() => {
    if (location.pathname !== '/coach' || !new URLSearchParams(location.search).has('compartido')) return;
    const items = takeHandOff();
    if (items.length) setCamera(items);
    openPath('/coach', true);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (isNativeIos) return undefined;
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const syncKeyboardInset = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty('--vitacoach-keyboard-inset', `${inset}px`);
      document.documentElement.style.setProperty('--vitacoach-viewport-height', `${viewport.height}px`);
      document.documentElement.style.setProperty('--vitacoach-viewport-top', `${viewport.offsetTop}px`);
      document.documentElement.classList.toggle('vitacoach-keyboard-open', inset > 96);
    };
    syncKeyboardInset();
    viewport.addEventListener('resize', syncKeyboardInset);
    viewport.addEventListener('scroll', syncKeyboardInset);
    return () => {
      viewport.removeEventListener('resize', syncKeyboardInset);
      viewport.removeEventListener('scroll', syncKeyboardInset);
      document.documentElement.style.removeProperty('--vitacoach-keyboard-inset');
      document.documentElement.style.removeProperty('--vitacoach-viewport-height');
      document.documentElement.style.removeProperty('--vitacoach-viewport-top');
      document.documentElement.classList.remove('vitacoach-keyboard-open');
    };
  }, []);

  const rescueRef = useRef<() => Promise<void>>(async () => undefined);
  useIonViewDidEnter(() => {
    coachOnScreen(true);
    void rescueRef.current();
    void fetchCoachHistory(100)
      .then(({ messages: saved, clearedAt, forgottenAt }) => {
        if (clearedAt || forgottenAt) onClear(clearedAt ?? null, forgottenAt ?? null);
        if (saved.length) onMergeMessages(saved);
      })
      .catch(() => undefined);
    window.requestAnimationFrame(() => {
      const element = conversationRef.current;
      if (element) element.scrollTo({ top: element.scrollHeight, behavior: 'auto' });
    });
  });
  useEffect(() => {
    const element = conversationRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
  }, [messages.length, temporary, busy, pendingQueue.length, lastActions.length, hearing]);

  useIonViewWillEnter(() => setKeyboardAccessory(false));
  useIonViewWillLeave(() => { setKeyboardAccessory(true); coachOnScreen(false); });
  useEffect(() => {
    const keepLatestVisible = () => conversationRef.current?.scrollTo({ top: conversationRef.current.scrollHeight, behavior: 'auto' });
    const onKeyboard = () => { if (document.activeElement === composerRef.current) keepLatestVisible(); };
    window.addEventListener('vitamate:keyboard', onKeyboard);
    return () => window.removeEventListener('vitamate:keyboard', onKeyboard);
  }, []);
  // El campo crece con el texto y se detiene en su altura máxima, donde ya se desplaza.
  useLayoutEffect(() => {
    const field = composerRef.current;
    if (!field) return;
    field.style.height = 'auto';
    if (draft) field.style.height = `${field.scrollHeight}px`;
  }, [draft]);

  /** Quita algo por id y devuelve cómo recuperarlo. */
  const removeEntry = (kind: Extract<CoachAction, { type: 'delete_entry' }>['entry']['kind'], id: string): { label: string; undo(): void } => {
    const { meals, workoutSessions, sleepEntries, weightEntries, reminders, engagement: { goals } } = current.current;
    const missing = () => new Error('No encontré ese registro. Puede que ya no exista.');
    if (kind === 'meal') {
      const item = meals.find((entry) => entry.id === id);
      if (!item) throw missing();
      onDeleteMeal(id);
      return { label: item.name, undo: () => onRestoreEntry({ list: 'meals', item }) };
    }
    if (kind === 'workout') {
      const item = workoutSessions.find((entry) => entry.id === id);
      if (!item) throw missing();
      if (item.source === 'apple_health') throw new Error('Esa actividad viene de Salud. Bórrala ahí y desaparecerá aquí.');
      onDeleteWorkout(id);
      return { label: item.workoutTitle, undo: () => onRestoreEntry({ list: 'workoutSessions', item }) };
    }
    if (kind === 'sleep') {
      const item = sleepEntries.find((entry) => entry.id === id);
      if (!item) throw missing();
      onDeleteSleep(id);
      return { label: sleepLabel(item.durationMinutes), undo: () => onRestoreEntry({ list: 'sleepEntries', item }) };
    }
    if (kind === 'weight') {
      const item = weightEntries.find((entry) => entry.id === id);
      if (!item) throw missing();
      onDeleteWeight(id);
      return { label: formatWeight(item.weightKg, units.weight), undo: () => onRestoreEntry({ list: 'weightEntries', item }) };
    }
    if (kind === 'reminder') {
      const item = reminders.find((entry) => entry.id === id);
      if (!item) throw missing();
      onDeleteReminder(id);
      return { label: item.title, undo: () => onRestoreEntry({ list: 'reminders', item }) };
    }
    const item = goals.find((entry) => entry.id === id);
    if (!item) throw missing();
    onDeleteGoal(id);
    return { label: goalTitle(item, units), undo: () => onRestoreEntry({ list: 'goals', item }) };
  };

  const applyCoachAction = async (
    action: CoachAction,
    operation?: { source: 'TEXT' | 'CALL'; sourceMessageId?: string; sourceCallTurnId?: string; callId?: string },
  ): Promise<{ success: true; message: string }> => {
    const persistable = action.type === 'log_meal' || action.type === 'log_workout' || action.type === 'log_sleep' || action.type === 'log_weight';
    const persisted = persistable && operation
      ? await persistCoachAction({ action, ...operation, ...(temporary ? { temporary } : {}) })
      : null;
    const finish = (title: string, label: string, undo?: () => void) => {
      done({ title, label, undo });
      return { success: true as const, message: `${translate(title)}: ${label}` };
    };
    // La versión nueva ya quedó guardada: ahora sí se quita la que corrige.
    const replaced = (id?: string) => {
      if (!id) return undefined;
      try { return removeEntry(action.type === 'log_meal' ? 'meal' : 'workout', id).undo; } catch { return undefined; }
    };
    switch (action.type) {
      case 'log_meal': {
        const id = onAddMeal({ ...action.meal, id: persisted?.entityId, source: action.meal.entrySource === 'photo' ? 'photo' : 'manual' });
        const recover = replaced(action.replacesId);
        return finish(action.replacesId ? 'Comida corregida' : 'Comida registrada', action.meal.name, () => { onDeleteMeal(id); recover?.(); });
      }
      case 'log_workout': {
        const storedCalories = Number(persisted?.record.calories_burned);
        const id = onAddManualWorkout({
          id: persisted?.entityId,
          title: action.workout.title,
          activityType: action.workout.activityType,
          completedAt: action.workout.occurredAt,
          durationMinutes: action.workout.durationMinutes,
          caloriesBurned: Number.isFinite(storedCalories) && !action.workout.caloriesByUser ? storedCalories : action.workout.caloriesBurned,
          perceivedEffort: action.workout.perceivedEffort,
        });
        const recover = replaced(action.replacesId);
        return finish(action.replacesId ? 'Actividad corregida' : 'Actividad registrada', action.workout.title, () => { onDeleteWorkout(id); recover?.(); });
      }
      case 'log_sleep': {
        const id = onAddSleep({ ...action.sleep, id: persisted?.entityId, source: 'vitacoach' });
        return finish('Sueño registrado', sleepLabel(action.sleep.durationMinutes), () => onDeleteSleep(id));
      }
      case 'log_weight': {
        const before = current.current.nutritionTarget?.calories;
        const id = onAddWeight(action.weight.weightKg, { id: persisted?.entityId, recordedAt: action.weight.recordedAt });
        const after = calculateNutritionTarget({ ...current.current.profile!, weightKg: action.weight.weightKg }).calories;
        const latest = !current.current.weightEntries.some((entry) => entry.recordedAt > action.weight.recordedAt);
        const target = latest && before && after && before !== after ? t` · tu meta ahora es de ${after} kcal` : '';
        return finish('Peso registrado', `${formatWeight(action.weight.weightKg, units.weight)}${target}`, () => onDeleteWeight(id));
      }
      case 'delete_entry': {
        const { label, undo } = removeEntry(action.entry.kind, action.entry.id);
        return finish(savedLabel(action.entry.kind), label, undo);
      }
      case 'set_reminder': {
        const { id: requestedId, ...reminder } = action.reminder;
        const previous = current.current.reminders.find(({ id }) => id === requestedId);
        const id = onSaveReminder({ ...reminder, id: previous?.id, enabled: true });
        const label = `${reminder.title} · ${reminder.times.join(', ')} · ${weekdaysText(reminder.weekdays)}`;
        const result = finish(previous ? 'Recordatorio actualizado' : 'Recordatorio creado', label, () => (previous ? onRestoreEntry({ list: 'reminders', item: previous }) : onDeleteReminder(id)));
        // El estado se guarda en el siguiente render; el permiso se pide después.
        window.setTimeout(() => { void onEnableNotifications().catch((reason: unknown) => setError(errorText(reason, 'Activa las notificaciones para recibir este recordatorio.'))); }, 400);
        return result;
      }
      case 'add_goal': {
        const { goal } = action;
        const startWeight = current.current.weightEntries[0]?.weightKg ?? profile.weightKg;
        if (goal.kind === 'weight') {
          if (profile.safetyFlags.length) throw new Error('Por tu situación de salud, una meta de peso conviene verla con un profesional.');
          const minimum = minimumGoalWeightKg(profile.heightCm);
          if (goal.target < minimum) throw new Error(t`Para tu estatura, la meta más baja que manejamos es ${formatWeight(minimum, units.weight)}.`);
          if (Math.abs(goal.target - startWeight) < 0.3) throw new Error('Ese es casi tu peso actual.');
        }
        const id = onAddGoal({ ...goal, ...(goal.kind === 'weight' ? { start: startWeight } : {}) });
        return finish('Meta creada', goalTitle(goal, units), () => onDeleteGoal(id));
      }
      case 'update_profile':
        onApplyProfileChanges(action.changes);
        return finish(managed.length ? 'Preferencias actualizadas' : 'Plan actualizado', describeChanges(action.changes).map(({ label, value }) => `${translate(label)}: ${value}`).join(' · '));
      case 'propose_plan_change':
        await onPropose(action.proposal);
        return finish('Propuesta enviada', t`${action.proposal.title} · la revisa tu profesional`);
      case 'replace_plan_meal':
        if (managed.includes('nutrition')) throw new Error(MANAGED_PLAN);
        if (!planHasSlot(current.current, action.change.slotId)) throw new Error('No encontré esa comida en tu plan de esta semana.');
        onReplaceMealPlanOption(action.change.slotId, action.change.option);
        return finish('Plan alimenticio actualizado', t`${action.change.option.name} · plan y súper actualizados`);
      case 'replace_plan_ingredient':
        if (managed.includes('nutrition')) throw new Error(MANAGED_PLAN);
        onReplaceMealPlanIngredient(action.change.ingredientToReplace, action.change.replacementIngredient, action.change.slotId);
        return finish('Plan alimenticio actualizado', `${action.change.ingredientToReplace} → ${action.change.replacementIngredient}`);
      default:
        throw new Error('Actualiza VITAMATE para hacer este cambio.');
    }
  };

  const stageCoachAction = async (action: CoachAction, sourceMessageId: string, source: 'chat' | 'photo' = 'chat', preview?: string) => {
    // Corregir o quitar una tarjeta que aún no se guarda sólo cambia la tarjeta.
    const stage = (record: PendingCoachRecord) => setPendingQueue((queue) => {
      const index = queue.findIndex(({ id }) => id === record.replacesId);
      return index < 0 ? [...queue, record] : queue.map((item, position) => (position === index ? { ...record, replacesId: item.replacesId } : item));
    });
    if (action.type === 'delete_entry' && action.entry.id.startsWith('draft-')) {
      setPendingQueue((queue) => queue.filter(({ id }) => id !== action.entry.id));
      return;
    }
    const id = `draft-${createId()}`;
    if (action.type === 'log_meal') {
      // El servidor ya calculó porciones y totales cuando manda el desglose.
      const resolved = Boolean(action.meal.components?.length);
      return stage({ id, replacesId: action.replacesId, kind: 'meal', source, preview, sourceMessageId, meal: { ...action.meal, entrySource: source }, sourceChecked: resolved });
    }
    if (action.type === 'log_workout') return stage({ id, replacesId: action.replacesId, kind: 'workout', source, preview, sourceMessageId, workout: action.workout });
    if (action.type === 'propose_plan_change') return stage({ id, kind: 'proposal', proposal: action.proposal });
    if (action.type === 'update_profile') return stage({ id, kind: 'profile', changes: action.changes });
    await applyCoachAction(action);
  };

  const stageReply = async (reply: { action?: CoachAction | null; actions?: CoachAction[] | null; quickReplies?: string[] }, sourceMessageId: string, source: 'chat' | 'photo' = 'chat', preview?: string) => {
    setQuickReplies(reply.quickReplies ?? []);
    const actions = reply.actions?.length ? reply.actions : reply.action ? [reply.action] : [];
    const problems: string[] = [];
    for (const action of actions) {
      try { await stageCoachAction(action, sourceMessageId, source, preview); } catch (reason) { problems.push(translate(errorText(reason, 'No se pudo aplicar ese cambio.'))); }
    }
    if (problems.length) setError([...new Set(problems)].join(' '));
  };

  const recalculatePendingMeal = async () => {
    if (pendingRecord?.kind !== 'meal') return;
    const target = pendingRecord;
    setBusy(true);
    setError('');
    try {
      const result = await recalculateCoachMeal({
        description: target.meal.name,
        mealType: target.meal.mealType,
        occurredAt: target.meal.occurredAt,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || profile.timezone,
        locale: locale,
      });
      setPendingRecord({ ...target, meal: { ...result.meal, mealType: target.meal.mealType, occurredAt: target.meal.occurredAt }, sourceChecked: true });
    } catch (unknownError) {
      setError(errorText(unknownError, 'No pudimos recalcular. Puedes corregir los valores a mano.'));
    } finally {
      setBusy(false);
    }
  };

  // ---------- Respuestas que llegaron con la app cerrada ----------
  const waitingKey = 'vitamate.coach-waiting';
  const expect = (id: string | null) => { if (temporary) return; try { if (id) localStorage.setItem(waitingKey, JSON.stringify({ id, at: Date.now() })); else localStorage.removeItem(waitingKey); } catch { /* sin espacio: sólo se pierde la recuperación */ } };
  /** El iPhone corta la conexión al salir, pero VITACOACH sigue escribiendo: se recoge lo que contestó. */
  const recover = async (id: string, tries: number): Promise<CoachReply | null> => {
    for (let turn = 0; turn < tries; turn += 1) {
      if (turn) await new Promise((resolve) => { window.setTimeout(resolve, 3_000); });
      const reply = await fetchCoachReply(id).catch(() => null);
      if (reply) return reply;
    }
    return null;
  };
  const sendOrRecover = async (id: string, send: () => Promise<CoachReply>): Promise<CoachReply> => {
    expect(id);
    try { return await send(); } catch (reason) {
      // Con una respuesta del servidor no hay nada que esperar.
      const cut = !temporary && !(reason as { status?: number }).status && navigator.onLine !== false;
      const reply = cut ? await recover(id, 9) : null;
      if (reply) return reply;
      throw reason;
    } finally { expect(null); }
  };
  const rescued = useRef(false);
  const rescue = async () => {
    if (rescued.current || busy || temporary) return;
    rescued.current = true;
    const waiting = (() => { try { return JSON.parse(localStorage.getItem(waitingKey) ?? 'null') as { id: string; at: number } | null; } catch { return null; } })();
    if (!waiting) return;
    expect(null);
    if (Date.now() - waiting.at > 6 * 3_600_000) return;
    setBusy(true);
    try {
      const reply = await recover(waiting.id, Date.now() - waiting.at < 90_000 ? 9 : 1);
      if (reply?.assistantMessage) { onMergeMessages([reply.assistantMessage]); await stageReply(reply, waiting.id); }
    } finally { setBusy(false); }
  };
  rescueRef.current = rescue;

  const ask = async (
    content: string,
    options?: {
      appendUser?: boolean;
      history?: CoachChatMessage[];
      attachment?: { filename: string; mimeType: 'application/pdf'; dataUrl: string };
      voice?: VoiceNote;
    },
  ): Promise<string | null> => {
    if (!content.trim() || busy) return null;
    setError('');
    setLastActions([]);
    setQuickReplies([]);
    setBusy(true);
    const appendUser = options?.appendUser ?? true;
    const userMessage: CoachChatMessage = {
      id: createId(),
      role: 'user',
      content: content.trim(),
      createdAt: new Date().toISOString(),
      ...(options?.voice ? { metadata: { source: 'TEXT' as const, voice: options.voice } } : {}),
    };
    const history = options?.history ?? messages;
    if (appendUser) appendMessages([userMessage]);
    try {
      const reply = await sendOrRecover(userMessage.id, () => sendCoachMessage(context(content.trim()), history, content.trim(), options?.attachment, appendUser ? userMessage : undefined, snapshot.coachMemories, temporary, pushToken()));
      await stageReply(reply, userMessage.id);
      (temporary || !reply.assistantMessage ? appendMessages : onMergeMessages)([
        reply.assistantMessage ?? {
          id: createId(),
          role: 'assistant',
          content: reply.response,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (!temporary) onApplyMemoryUpdates(reply.memoryUpdates ?? []);
      return reply.response;
    } catch (unknownError) {
      setError(errorText(unknownError, english ? 'Could not contact VITACOACH.' : 'No fue posible contactar a VITACOACH.'));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event?: FormEvent, suggestion?: string) => {
    event?.preventDefault();
    const content = (suggestion ?? draft).trim();
    if (!content || busy) return;
    setDraft('');
    if (pendingRecord && confirmsDraft(content)) {
      appendMessages([{ id: createId(), role: 'user', content, createdAt: new Date().toISOString() }]);
      return void confirmPendingRecord();
    }
    await ask(content);
  };

  // La nota se sube, se pasa a texto y ese texto es el mensaje. El audio se queda para escucharlo.
  const heard = useRef(new Map<string, string>());
  const sendVoice = async (recording: Recording) => {
    if (busy) return;
    setError('');
    setHearing({ recording, state: 'working' });
    try {
      const uploaded = await uploadVoice(recording);
      const text = await hearCoachVoice(uploaded.clip, locale, temporary);
      heard.current.set(uploaded.clip, recording.url);
      const note = temporary ? { ...uploaded, clip: recording.url } : uploaded;
      setHearing(null);
      if (pendingRecord && confirmsDraft(text)) {
        appendMessages([{ id: createId(), role: 'user', content: text, createdAt: new Date().toISOString(), metadata: { source: 'TEXT', voice: note } }]);
        await confirmPendingRecord();
        return;
      }
      await ask(text, { voice: note });
    } catch (reason) {
      setHearing({ recording, state: 'failed' });
      setError(errorText(reason, 'No pudimos escuchar tu nota de voz. Inténtalo de nuevo o escríbela.'));
    }
  };
  const note = useVoiceNote({ limit: COACH_VOICE_SECONDS, onDone: (recording) => void sendVoice(recording), onError: setError });

  // Lo recién enviado se ve desde aquí; lo de antes, con un enlace.
  const sentPhotos = useRef(new Map<string, string[]>());
  const [stuck, setStuck] = useState<{ message: CoachChatMessage; photos: string[] } | null>(null);
  const deliverPhotos = async (message: CoachChatMessage, photos: string[]) => {
    setStuck(null);
    setLastActions([]);
    setQuickReplies([]);
    setBusy(true);
    setError('');
    try {
      const prompt = message.content === photoText(photos.length)
        ? 'Te mando esta foto. Mira qué es y ayúdame con ella: si es comida, ejercicio ya hecho o una báscula, prepáralo como registro.'
        : message.content;
      const fitted = await fitPhotos(photos);
      const reply = await sendOrRecover(message.id, () => sendCoachMessage(context(prompt), messages.filter(({ id }) => id !== message.id), prompt, fitted, message, snapshot.coachMemories, temporary, pushToken()));
      if (reply.photos?.length && !temporary) onMergeMessages([{ ...message, metadata: { source: 'TEXT', photos: reply.photos } }]);
      await stageReply(reply, message.id, 'photo', photos[0]);
      (temporary || !reply.assistantMessage ? appendMessages : onMergeMessages)([reply.assistantMessage ?? { id: createId(), role: 'assistant', content: reply.response, createdAt: new Date().toISOString() }]);
      if (!temporary) onApplyMemoryUpdates(reply.memoryUpdates ?? []);
    } catch (reason) {
      setStuck({ message, photos });
      setError(errorText(reason, 'No pudimos mandar la foto.'));
    } finally {
      setBusy(false);
    }
  };
  const sendPhotos = ({ photos, body }: ChatMedia) => {
    setCamera(null);
    if (busy || !photos.length) return;
    const message: CoachChatMessage = { id: createId(), role: 'user', content: body || photoText(photos.length), createdAt: new Date().toISOString() };
    sentPhotos.current.set(message.id, photos);
    setDraft('');
    appendMessages([message]);
    void deliverPhotos(message, photos);
  };

  const confirmPendingRecord = async () => {
    if (!pendingRecord) return;
    setBusy(true);
    setError('');
    try {
      if (pendingRecord.kind === 'profile') {
        await applyCoachAction({ type: 'update_profile', changes: pendingRecord.changes });
        setPendingRecord(null);
        return;
      }
      if (pendingRecord.kind === 'proposal') {
        await applyCoachAction({ type: 'propose_plan_change', proposal: pendingRecord.proposal });
        setPendingRecord(null);
        return;
      }
      if (pendingRecord.kind === 'workout') {
        await applyCoachAction({ type: 'log_workout', replacesId: pendingRecord.replacesId, workout: pendingRecord.workout }, { source: 'TEXT', sourceMessageId: pendingRecord.sourceMessageId });
        setPendingRecord(null);
        return;
      }
      const pendingMeal = pendingRecord;
      await applyCoachAction(
        { type: 'log_meal', replacesId: pendingMeal.replacesId, meal: { ...pendingMeal.meal, entrySource: pendingMeal.source } },
        { source: 'TEXT', sourceMessageId: pendingMeal.sourceMessageId },
      );
      setPendingRecord(null);
    } catch (unknownError) {
      setError(errorText(unknownError, 'No se pudo registrar. Tus cambios siguen disponibles para reintentar.'));
    } finally {
      setBusy(false);
    }
  };

  const handleHealthDocument = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf') return setError('Por ahora VITACOACH acepta estudios en PDF.');
    if (file.size > 3_000_000) return setError('El PDF debe pesar menos de 3 MB.');
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('No pudimos leer el PDF.'));
      reader.readAsDataURL(file);
    });
    const message = english
      ? `📄 Review my health document “${file.name}”. Summarize the measured findings, point out which values fall outside the lab's own reference range, and tell me what is worth discussing with a professional. Do not make a diagnosis.`
      : `📄 Revisa mi documento de salud “${file.name}”. Resume los hallazgos medidos, señala qué valores aparecen fuera del rango del propio laboratorio y explícame qué conviene conversar con un profesional. No hagas un diagnóstico.`;
    const reply = await ask(message, {
      history: messages,
      attachment: { filename: file.name, mimeType: 'application/pdf', dataUrl },
    });
    if (reply)
      onAddHealthDocument({
        filename: file.name,
        mimeType: file.type,
        summary: reply,
      });
  };

  /** Lo recién grabado se oye sin pedirlo; lo de antes, con un enlace nuevo. */
  const voiceSource = async (clip: string) => clip.startsWith('blob:') ? clip : heard.current.get(clip) ?? coachVoiceLink(clip);

  const composer = (
    <div className="coach-footer">
      {suggestions.length > 0 && !draft && <div className="suggestion-grid">
        {suggestions.map((suggestion) => (
          <button key={suggestion} type="button" disabled={busy} onClick={() => void submit(undefined, suggestion)}>
            {suggestion}
          </button>
        ))}
      </div>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {note.recording ? <div className="coach-composer"><RecordBar voice={note} /></div> : <form className="coach-composer" onSubmit={(event) => void submit(event)}>
        <button type="button" className="coach-tool-button" disabled={busy} aria-label={english ? 'Attach' : 'Adjuntar foto o estudio'} onClick={() => setPhotoPickerOpen(true)}>
          <IonIcon icon={add} />
        </button>
        <input ref={documentRef} hidden type="file" accept="application/pdf" onChange={(event) => void handleHealthDocument(event)} />
        <div className="coach-field">
          <textarea
            ref={composerRef}
            rows={1}
            maxLength={1500}
            value={draft}
            enterKeyHint="send"
            aria-label={english ? 'Message VITACOACH' : 'Mensaje para VITACOACH'}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={english ? 'Message' : 'Escribe un mensaje'}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
          />
          {draft.trim() ? (
            // pointerdown evita que el toque cierre el teclado antes de enviar.
            <button type="submit" className="coach-send" disabled={busy} onPointerDown={(event) => event.preventDefault()} aria-label={english ? 'Send message' : 'Enviar mensaje'}>
              <IonIcon icon={arrowUp} />
            </button>
          ) : (
            <><button type="button" className="coach-mic" disabled={busy} aria-label="Cámara y fotos" onClick={() => openCamera()}><IonIcon icon={cameraOutline} /></button>
            <button type="button" className="coach-mic" disabled={busy || Boolean(hearing)} aria-label="Grabar nota de voz" onPointerDown={note.press} onClick={(event) => { if (event.detail === 0) void note.start(); }}>
              <IonIcon icon={micOutline} />
            </button></>
          )}
        </div>
      </form>}
    </div>
  );

  return (
    <IonPage className={`app-page coach-page${isNativeIos ? ' native-coach-page' : ''}`}>
      <IonContent scrollY={false}>
        <main className="page-shell coach-shell vitacoach-shell">
          <header className="coach-bar">
            <button type="button" className="coach-identity" aria-label={english ? 'VITACOACH options' : 'Opciones de VITACOACH'} onClick={() => setOptionsOpen(true)}>
              <span className={`coach-avatar${busy ? ' is-thinking' : ''}`}><img src={look.small} alt="" /></span>
              <span>
                <h1>VITACOACH</h1>
                <small>{busy ? (english ? 'Typing…' : 'Escribiendo…') : temporary ? (english ? 'Temporary chat' : 'Chat temporal') : english ? 'Your coach' : 'Tu coach'}</small>
              </span>
            </button>
            <button type="button" className="coach-more" aria-label={english ? 'Clear or temporary chat' : 'Limpiar o chat temporal'} onClick={() => setOptionsOpen(true)}>
              <IonIcon icon={ellipsisHorizontal} />
            </button>
            {!temporary && <button
              className="voice-call-button"
              aria-label={english ? 'Call VITACOACH' : 'Llamar a VITACOACH'}
              onClick={(event) => {
                event.currentTarget.blur();
                openVoice();
              }}
            >
              <IonIcon icon={callOutline} />
              {voiceBalance && <span>{formatCallDuration(voiceBalance.totalRemainingSeconds)}</span>}
            </button>}
          </header>
          {temporary && <div className="coach-temporary" role="status">
            <IonIcon icon={hourglassOutline} aria-hidden="true" />
            <p>Esta conversación no se guarda. Lo que registres sí.</p>
            <button type="button" disabled={busy} onClick={() => switchTemporary(false)}>Salir</button>
          </div>}
          <section ref={conversationRef} data-conversation className="coach-conversation" aria-live="polite">
            {messages.length === 0 && (
              <div className="coach-welcome">
                <img src={look.photo} alt="" />
                <h2>{temporary ? 'Chat temporal' : english ? `Hi, ${profile.preferredName}` : `Hola, ${profile.preferredName}`}</h2>
                <p>{temporary ? 'Pregunta lo que quieras. Al salir, esta plática desaparece.' : english ? 'Tell me what you ate, how you trained or how you feel. I will log it and help you decide what is next.' : 'Cuéntame qué comiste, cómo entrenaste o cómo te sientes. Lo registro y te ayudo a decidir qué sigue.'}</p>
              </div>
            )}
            {messages.map((message, index) => {
              const fromCall = message.metadata?.source === 'CALL';
              const previous = messages[index - 1];
              const beginsCall = fromCall && previous?.metadata?.callId !== message.metadata?.callId;
              return (
                <Fragment key={message.id}>
                  {beginsCall && (
                    <div className="coach-call-divider" role="separator">
                      <span>{english ? 'Voice call' : 'Llamada con VITACOACH'}</span>
                      <time dateTime={message.metadata?.startedAt ?? message.createdAt}>
                        {new Date(message.metadata?.startedAt ?? message.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                      </time>
                    </div>
                  )}
                  <article className={`coach-message coach-message--${message.role}${fromCall ? ' coach-message--call' : ''}`}>
                    {message.role === 'assistant' && messages[index + 1]?.role !== 'assistant' && <img className="coach-face" src={look.small} alt="" />}
                    <div>
                      {message.metadata?.voice && <VoicePlayer note={message.metadata.voice} link={() => voiceSource(message.metadata!.voice!.clip)} />}
                      <CoachPhotos photos={message.metadata?.photos} fresh={sentPhotos.current.get(message.id)} onOpen={(list, index) => setViewing({ list, index })} />
                      {!((message.metadata?.photos || sentPhotos.current.has(message.id)) && isPhotoText(message.content)) && <p>{message.content}</p>}
                      {stuck?.message.id === message.id && <p className="coach-hearing"><button type="button" onClick={() => void deliverPhotos(stuck.message, stuck.photos)}>Reintentar</button></p>}
                    </div>
                  </article>
                  {message.metadata?.week && <WeekReview week={message.metadata.week} adult={talksAboutWeight(profile)} />}
                </Fragment>
              );
            })}
            {hearing && <article className="coach-message coach-message--user"><div>
              <VoicePlayer note={{ clip: hearing.recording.url, seconds: hearing.recording.seconds, peaks: hearing.recording.peaks }} />
              {hearing.state === 'working' ? <p className="coach-hearing" role="status">Pasando tu nota a texto…</p> : <p className="coach-hearing"><button type="button" onClick={() => void sendVoice(hearing.recording)}>Reintentar</button><button type="button" onClick={() => { setHearing(null); setError(''); }}>Descartar</button></p>}</div></article>}
            {pendingRecord && (
              <article className="coach-food-confirmation">
                {pendingRecord.kind !== 'profile' && pendingRecord.kind !== 'proposal' && pendingRecord.preview && <img src={pendingRecord.preview} alt={pendingRecord.kind === 'meal' ? 'Alimento analizado' : 'Actividad analizada'} />}
                <div>
                  <small>{pendingRecord.kind === 'proposal' ? 'Propuesta para tu profesional' : pendingRecord.kind === 'profile' ? managed.length ? 'Cambios a tus preferencias' : 'Cambios a tu plan' : pendingRecord.kind === 'meal' ? t`Borrador de alimento${pendingRecord.sourceChecked ? '' : ' · estimación'}` : 'Borrador de actividad física'}{pendingQueue.length > 1 ? t` · 1 de ${pendingQueue.length}` : ''}</small>
                  {pendingRecord.kind === 'proposal' ? <>
                    <label className="field"><span>Título</span><input maxLength={120} value={pendingRecord.proposal.title} onChange={({ target }) => setPendingRecord({ ...pendingRecord, proposal: { ...pendingRecord.proposal, title: target.value } })} /></label>
                    <label className="field"><span>Qué le pides</span><textarea rows={4} maxLength={1500} value={pendingRecord.proposal.detail} onChange={({ target }) => setPendingRecord({ ...pendingRecord, proposal: { ...pendingRecord.proposal, detail: target.value } })} /></label>
                    <p className="coach-changes-note">Tu plan no cambia hasta que tu profesional lo apruebe y lo publique.</p>
                  </> : pendingRecord.kind === 'profile' ? <>
                    <dl className="coach-changes">{describeChanges(pendingRecord.changes).map(({ key, label, value }) => <div key={key}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                    <p className="coach-changes-note">Al confirmar se ajusta sólo lo que depende de estos cambios.</p>
                  </> : pendingRecord.kind === 'meal' ? <>
                    <label className="field"><span>Alimento y porciones</span><input value={pendingRecord.meal.name} onChange={(event) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, name: event.target.value, components: [], confidence: 'LOW', sourceReference: null, estimationNote: 'Descripción modificada por el usuario; se volverá a consultar antes de guardar.' }, sourceChecked: false })} /></label>
                    <div className="form-grid">
                      <label className="field"><span>Momento</span><select value={pendingRecord.meal.mealType} onChange={(event) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, mealType: event.target.value as MealType } })}>{Object.entries(MEAL_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                      <label className="field"><span>Fecha y hora</span><input type="datetime-local" value={toLocalDateTimeInput(pendingRecord.meal.occurredAt)} onChange={(event) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, occurredAt: fromLocalDateTimeInput(event.target.value) } })} /></label>
                    </div>
                    <div className="form-grid coach-record-macros">
                      <NumberField label="kcal" value={pendingRecord.meal.calories} onChange={(value) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, calories: value, dataSource: 'user_override', estimationNote: 'Totales ajustados por el usuario antes de confirmar.' } })} />
                      <NumberField label="Proteína (g)" value={pendingRecord.meal.proteinG} onChange={(value) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, proteinG: value, dataSource: 'user_override', estimationNote: 'Totales ajustados por el usuario antes de confirmar.' } })} />
                      <NumberField label="Carbos (g)" value={pendingRecord.meal.carbohydratesG} onChange={(value) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, carbohydratesG: value, dataSource: 'user_override', estimationNote: 'Totales ajustados por el usuario antes de confirmar.' } })} />
                      <NumberField label="Grasa (g)" value={pendingRecord.meal.fatG} onChange={(value) => setPendingRecord({ ...pendingRecord, meal: { ...pendingRecord.meal, fatG: value, dataSource: 'user_override', estimationNote: 'Totales ajustados por el usuario antes de confirmar.' } })} />
                    </div>
                    <IonButton size="small" fill="outline" disabled={busy} onClick={() => void recalculatePendingMeal()}><IonIcon slot="start" icon={refreshOutline} />Recalcular</IonButton>
                  </> : <>
                    <label className="field"><span>Actividad</span><input value={pendingRecord.workout.title} onChange={(event) => setPendingRecord({ ...pendingRecord, workout: { ...pendingRecord.workout, title: event.target.value } })} /></label>
                    <div className="form-grid">
                      <label className="field"><span>Tipo</span><select value={pendingRecord.workout.activityType} onChange={(event) => setPendingRecord({ ...pendingRecord, workout: { ...pendingRecord.workout, activityType: event.target.value as NonNullable<WorkoutSession['activityType']> } })}><option value="cardio">Cardio</option><option value="strength">Fuerza</option><option value="sport">Deporte</option><option value="mobility">Movilidad</option><option value="other">Otra</option></select></label>
                      <label className="field"><span>Fecha y hora</span><input type="datetime-local" value={toLocalDateTimeInput(pendingRecord.workout.occurredAt)} onChange={(event) => setPendingRecord({ ...pendingRecord, workout: { ...pendingRecord.workout, occurredAt: fromLocalDateTimeInput(event.target.value) } })} /></label>
                    </div>
                    <div className="form-grid coach-record-macros">
                      <NumberField label="Minutos" value={pendingRecord.workout.durationMinutes} min={1} onChange={(value) => setPendingRecord({ ...pendingRecord, workout: { ...pendingRecord.workout, durationMinutes: value } })} />
                      <NumberField label="kcal activas" value={pendingRecord.workout.caloriesBurned} onChange={(value) => setPendingRecord({ ...pendingRecord, workout: { ...pendingRecord.workout, caloriesBurned: value, caloriesByUser: true } })} />
                      <NumberField label="Esfuerzo (1–10)" value={pendingRecord.workout.perceivedEffort} min={1} max={10} onChange={(value) => setPendingRecord({ ...pendingRecord, workout: { ...pendingRecord.workout, perceivedEffort: value } })} />
                    </div>
                  </>}
                  <div>
                    <IonButton size="small" className="primary-button" disabled={busy} onClick={() => void confirmPendingRecord()}>
                      {pendingRecord.kind === 'proposal' ? 'Enviar propuesta' : pendingRecord.kind === 'profile' ? 'Aplicar cambios' : pendingRecord.replacesId ? 'Confirmar corrección' : 'Confirmar y registrar'}
                    </IonButton>
                    <IonButton size="small" fill="clear" color="medium" onClick={() => setPendingRecord(null)}>
                      Descartar
                    </IonButton>
                  </div>
                </div>
              </article>
            )}
            {busy && (
              <article className="coach-message coach-message--assistant">
                <img className="coach-face" src={look.small} alt="" />
                <div>
                  <p className="coach-thinking" role="status" aria-label={english ? 'Thinking' : 'Pensando'}>
                    <IonSpinner name="dots" />
                  </p>
                </div>
              </article>
            )}
            {lastActions.map((action) => (
              <article className="coach-action-confirmed" key={action.id}>
                <IonIcon icon={checkmarkCircleOutline} />
                <div>
                  <strong>{action.title}</strong>
                  <span>{action.label}</span>
                </div>
                {action.undo && <button type="button" onClick={() => { action.undo!(); setLastActions((items) => items.filter(({ id }) => id !== action.id)); }}>Deshacer</button>}
              </article>
            ))}
          </section>
        </main>
      </IonContent>
      <IonFooter className="coach-input-footer">{composer}</IonFooter>
      <ChatCamera open={camera !== null} items={camera ?? undefined} stills={COACH_PHOTOS} name="VITACOACH" canOnce={false} caption={draft} onClose={() => setCamera(null)} onSend={sendPhotos} />
      <PhotoViewer photo={viewing ? viewing.list[viewing.index] : null} alt="Foto del chat" place={viewing && viewing.list.length > 1 ? { index: viewing.index, count: viewing.list.length, onStep: (by) => setViewing((now) => now && { ...now, index: Math.max(0, Math.min(now.list.length - 1, now.index + by)) }) } : undefined} onClose={() => setViewing(null)} />
      <IonActionSheet
        isOpen={photoPickerOpen}
        onDidDismiss={() => setPhotoPickerOpen(false)}
        header="Adjuntar a VITACOACH"
        buttons={[
          {
            text: 'Tomar foto',
            icon: cameraOutline,
            handler: () => { window.setTimeout(() => openCamera(), 250); },
          },
          {
            text: 'Elegir fotos',
            icon: imagesOutline,
            handler: () => { window.setTimeout(() => void choosePhotos(), 250); },
          },
          {
            text: 'Estudio de laboratorio en PDF',
            icon: documentAttachOutline,
            handler: () => documentRef.current?.click(),
          },
          { text: 'Cancelar', role: 'cancel' },
        ]}
      />
      <CoachOptions open={optionsOpen} voice={voice} temporary={temporary} canClear={snapshot.coachMessages.length > 0} busy={busy} onClose={() => setOptionsOpen(false)} onVoice={setVoice} onTemporary={switchTemporary} onClear={clearConversation} />
      <VoiceCall
        open={voiceOpen}
        voice={voice}
        english={english}
        getContext={() => context('')}
        onClose={() => setVoiceOpen(false)}
        onExhausted={() => {
          setVoiceOpen(false);
          setVoiceCatalogOpen(true);
        }}
        onAction={applyCoachAction}
        onEnded={async (event) => {
          const result = await recordCoachCall({ locale: locale, ...event });
          onVoiceBalance(result.voiceBalance);
          if (result.transcriptMessages.length) onMergeMessages(result.transcriptMessages);
          if (result.voiceBalance.totalRemainingSeconds <= 0) setVoiceCatalogOpen(true);
        }}
      />
      <VoiceCreditsModal isOpen={voiceCatalogOpen} balance={voiceBalance} offers={voiceOffers} busy={billingBusy} message={billingMessage} onDismiss={() => setVoiceCatalogOpen(false)} onPurchase={onPurchaseVoice} />
    </IonPage>
  );
};

function formatCallDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function toLocalDateTimeInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function fromLocalDateTimeInput(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function NumberField({ label, value, min = 0, max, onChange }: { label: string; value: number; min?: number; max?: number; onChange(value: number): void }) {
  // Se puede borrar y volver a escribir: el límite se aplica al salir.
  const [text, setText] = useState<string | null>(null);
  const clamp = (next: number) => Math.max(min, max === undefined ? next : Math.min(max, next));
  return <label className="field"><span>{label}</span><input type="number" inputMode="decimal" min={min} max={max} step="any" value={text ?? value} onChange={(event) => { setText(event.target.value); if (event.target.value !== '' && Number.isFinite(Number(event.target.value))) onChange(clamp(Number(event.target.value))); }} onBlur={() => { if (text === '') onChange(min); setText(null); }} /></label>;
}

function emptyRealtimeUsage(): RealtimeCallUsage {
  return {
    responses: 0,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    inputTextTokens: 0,
    inputAudioTokens: 0,
    cachedTextTokens: 0,
    cachedAudioTokens: 0,
    outputTextTokens: 0,
    outputAudioTokens: 0,
  };
}

interface RealtimeResponseUsage {
  input_tokens?: number;
  output_tokens?: number;
  input_token_details?: {
    text_tokens?: number;
    audio_tokens?: number;
    cached_tokens?: number;
    cached_tokens_details?: { text_tokens?: number; audio_tokens?: number };
  };
  output_token_details?: { text_tokens?: number; audio_tokens?: number };
}

function accumulateRealtimeUsage(current: RealtimeCallUsage, usage?: RealtimeResponseUsage): RealtimeCallUsage {
  if (!usage) return current;
  const input = usage.input_token_details;
  const cached = input?.cached_tokens_details;
  const output = usage.output_token_details;
  return {
    responses: current.responses + 1,
    inputTokens: current.inputTokens + Math.max(0, usage.input_tokens ?? 0),
    cachedInputTokens: current.cachedInputTokens + Math.max(0, input?.cached_tokens ?? 0),
    outputTokens: current.outputTokens + Math.max(0, usage.output_tokens ?? 0),
    inputTextTokens: current.inputTextTokens + Math.max(0, input?.text_tokens ?? 0),
    inputAudioTokens: current.inputAudioTokens + Math.max(0, input?.audio_tokens ?? 0),
    cachedTextTokens: current.cachedTextTokens + Math.max(0, cached?.text_tokens ?? 0),
    cachedAudioTokens: current.cachedAudioTokens + Math.max(0, cached?.audio_tokens ?? 0),
    outputTextTokens: current.outputTextTokens + Math.max(0, output?.text_tokens ?? 0),
    outputAudioTokens: current.outputAudioTokens + Math.max(0, output?.audio_tokens ?? 0),
  };
}

function sleepLabel(minutes: number): string {
  return t`${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

type VoiceCallState = 'IDLE' | 'CONNECTING' | 'LISTENING' | 'USER_SPEAKING' | 'PROCESSING' | 'COACH_SPEAKING' | 'INTERRUPTED' | 'RECONNECTING' | 'ENDING' | 'ERROR';

function VoiceCall({ open, voice, english, getContext, onClose, onExhausted, onAction, onEnded }: { open: boolean; voice: CoachVoice; english: boolean; getContext(): CoachChatContext; onClose(): void; onExhausted(): void; onAction(action: CoachAction, operation: { source: 'CALL'; callId: string; sourceCallTurnId: string }): Promise<{ success: true; message: string }>; onEnded(event: { callSessionId: string; durationSeconds: number; startedAt: string; endedAt: string; transcript: CoachChatMessage[]; usage: RealtimeCallUsage }): void | Promise<void> }) {
  const connectionFailureMessage = english ? 'The call could not connect with VITACOACH. Try again.' : 'No se logró enlazar la llamada con VITACOACH. Intentalo de nuevo';
  const [listening, setListening] = useState(false);
  const [callActive, setCallActive] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [meteringStarted, setMeteringStarted] = useState(false);
  const [maxDurationSeconds, setMaxDurationSeconds] = useState(0);
  const [connectionError, setConnectionError] = useState(false);
  const [requiresSecureContext, setRequiresSecureContext] = useState(false);
  const [status, setStatus] = useState(english ? 'Connecting with VITACOACH…' : 'Conectando con VITACOACH…');
  const [callState, setCallState] = useState<VoiceCallState>('IDLE');
  const activeRef = useRef(false);
  const speakingRef = useRef(false);
  const mutedRef = useRef(false);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const timezoneRef = useRef('UTC');
  const completedToolCallsRef = useRef(new Set<string>());
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const startedAtRef = useRef<string | null>(null);
  const reservationAtRef = useRef<string | null>(null);
  const callSessionIdRef = useRef<string | null>(null);
  const meteringStartedRef = useRef(false);
  const finalizedRef = useRef(false);
  const greetingSentRef = useRef(false);
  const usageRef = useRef<RealtimeCallUsage>(emptyRealtimeUsage());
  const transcriptRef = useRef(new Map<string, CoachChatMessage>());

  const appendFinalTranscript = (key: string, role: CoachChatMessage['role'], content: string) => {
    const normalized = content.trim();
    if (!normalized || transcriptRef.current.has(key)) return;
    transcriptRef.current.set(key, {
      id: createId(),
      role,
      content: normalized,
      createdAt: new Date().toISOString(),
      metadata: { source: 'CALL', ...(callSessionIdRef.current ? { callId: callSessionIdRef.current } : {}) },
    });
  };

  useEffect(() => {
    if (!meteringStarted) {
      setCallSeconds(0);
      return;
    }
    const startedAt = startedAtRef.current ? Date.parse(startedAtRef.current) : Date.now();
    const tick = () => setCallSeconds(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [meteringStarted]);

  useEffect(() => {
    if (!meteringStarted || !callSessionIdRef.current) return;
    const sessionId = callSessionIdRef.current;
    const timer = window.setInterval(() => void heartbeatCoachCall(sessionId), 15_000);
    return () => window.clearInterval(timer);
  }, [meteringStarted]);

  const playConnectionTone = () => {
    const AudioContextConstructor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;
    try {
      const audioContext = new AudioContextConstructor();
      const now = audioContext.currentTime;
      [420, 520, 660].forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        const startsAt = now + index * 0.11;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, startsAt);
        gain.gain.setValueAtTime(0.0001, startsAt);
        gain.gain.exponentialRampToValueAtTime(0.045, startsAt + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, startsAt + 0.085);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(startsAt);
        oscillator.stop(startsAt + 0.09);
      });
      window.setTimeout(() => void audioContext.close(), 650);
    } catch {
      /* El tono es decorativo; la llamada continúa si el navegador lo bloquea. */
    }
  };

  const startCall = async () => {
    if (activeRef.current) return;
    activeRef.current = true;
    startedAtRef.current = null;
    reservationAtRef.current = new Date().toISOString();
    callSessionIdRef.current = null;
    meteringStartedRef.current = false;
    setMeteringStarted(false);
    setMaxDurationSeconds(0);
    finalizedRef.current = false;
    completedToolCallsRef.current.clear();
    greetingSentRef.current = false;
    usageRef.current = emptyRealtimeUsage();
    mutedRef.current = false;
    setMuted(false);
    setConnectionError(false);
    setRequiresSecureContext(false);
    setCallActive(true);
    setStatus(english ? 'Connecting with VITACOACH…' : 'Conectando con VITACOACH…');
    setCallState('CONNECTING');
    transcriptRef.current.clear();
    playConnectionTone();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      activeRef.current = false;
      setCallActive(false);
      setConnectionError(true);
      setRequiresSecureContext(true);
      setStatus(connectionFailureMessage);
      setCallState('ERROR');
      return;
    }
    try {
      const callContext = getContext();
      timezoneRef.current = callContext.timezone;
      const secret = await fetchRealtimeToken(callContext, voice);
      callSessionIdRef.current = secret.callSessionId;
      setMaxDurationSeconds(secret.maxDurationSeconds);
      if (!secret.value) throw new Error('Token efímero vacío');
      const configuredVoice = secret.session?.audio?.output?.voice;
      if (configuredVoice && configuredVoice !== voice) throw new Error(`Voz inesperada: ${configuredVoice}`);
      if (!activeRef.current) {
        await finishReservation();
        return;
      }
      const peer = new RTCPeerConnection();
      peerRef.current = peer;
      const audio = audioRef.current;
      if (!audio) throw new Error('Salida de audio no disponible');
      audio.autoplay = true;
      audio.muted = false;
      audio.volume = 1;
      peer.ontrack = (event) => {
        audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
        void audio.play().catch(() => {
          if (!activeRef.current) return;
          setConnectionError(true);
          setStatus(connectionFailureMessage);
        });
      };
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!activeRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        peer.close();
        return;
      }
      streamRef.current = stream;
      for (const track of stream.getTracks()) peer.addTrack(track, stream);
      const channel = peer.createDataChannel('oai-events');
      channelRef.current = channel;
      channel.onopen = () => {
        if (!activeRef.current || greetingSentRef.current) return;
        greetingSentRef.current = true;
        setConnectionError(false);
        setListening(false);
        speakingRef.current = true;
        setSpeaking(true);
        setStatus(english ? 'VITACOACH is answering…' : 'VITACOACH está contestando…');
        setCallState('COACH_SPEAKING');
        const preferredName = callContext.profile.preferredName.trim().slice(0, 60);
        const greeting = english ? `Hi ${preferredName || 'there'}, how can I help you today?` : `${preferredName ? `Hola ${preferredName}` : 'Hola'}, ¿en qué te puedo ayudar hoy?`;
        channel.send(
          JSON.stringify({
            type: 'response.create',
            response: {
              output_modalities: ['audio'],
              max_output_tokens: 100,
              instructions: `This is the opening of the call. Say exactly this greeting, naturally and warmly, with no extra words: ${JSON.stringify(greeting)}`,
              metadata: { vitamate_event: 'call_greeting', voice },
            },
          }),
        );
      };
      channel.onerror = () => {
        if (!activeRef.current) return;
        setConnectionError(true);
        setStatus(connectionFailureMessage);
        setCallState('ERROR');
      };
      const resolveToolCall = async (callId: string, name: string, rawArguments: string) => {
        if (completedToolCallsRef.current.has(callId)) return;
        completedToolCallsRef.current.add(callId);
        setListening(false);
        setSpeaking(false);
        speakingRef.current = false;
        setStatus(english ? 'Updating your VITAMATE data…' : 'Actualizando tus datos en VITAMATE…');
        setCallState('PROCESSING');
        let output: Record<string, unknown>;
        try {
          const action = await resolveCoachTool(name, rawArguments, timezoneRef.current);
          const currentCallId = callSessionIdRef.current;
          if (!currentCallId) throw new Error(english ? 'The call reference was lost.' : 'Se perdió la referencia de la llamada.');
          output = await onAction(action, { source: 'CALL', callId: currentCallId, sourceCallTurnId: callId });
        } catch (error) {
          output = {
            success: false,
            message: error instanceof Error ? translate(error.message) : english ? 'The request could not be applied.' : 'No se pudo aplicar la solicitud.',
          };
        }
        if (!channelRef.current || channelRef.current.readyState !== 'open') return;
        channelRef.current.send(
          JSON.stringify({
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id: callId,
              output: JSON.stringify(output),
            },
          }),
        );
      };
      channel.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type?: string;
            call_id?: string;
            name?: string;
            arguments?: string;
            item_id?: string;
            response_id?: string;
            transcript?: string;
            error?: { message?: string };
            session?: { audio?: { output?: { voice?: string } } };
            response?: {
              usage?: RealtimeResponseUsage;
              output?: Array<{
                type?: string;
                name?: string;
                call_id?: string;
                arguments?: string;
                id?: string;
                content?: Array<{ type?: string; transcript?: string; text?: string }>;
              }>;
            };
          };
          if (payload.type === 'error') {
            setConnectionError(true);
            setSpeaking(false);
            speakingRef.current = false;
            setStatus(connectionFailureMessage);
            setCallState('ERROR');
          }
          if (payload.type === 'session.created' || payload.type === 'session.updated') {
            const activeVoice = payload.session?.audio?.output?.voice;
            if (activeVoice && activeVoice !== voice) {
              setConnectionError(true);
              setStatus(connectionFailureMessage);
            }
          }
          if (payload.type === 'input_audio_buffer.speech_started') {
            if (!meteringStartedRef.current && callSessionIdRef.current) {
              meteringStartedRef.current = true;
              startedAtRef.current = new Date().toISOString();
              setMeteringStarted(true);
              void startCoachCall(callSessionIdRef.current).catch(() => {
                setConnectionError(true);
                setStatus(connectionFailureMessage);
              });
            }
            if (speakingRef.current) setCallState('INTERRUPTED');
            else setCallState('USER_SPEAKING');
            setListening(true);
            setSpeaking(false);
            speakingRef.current = false;
            setStatus(english ? 'Listening…' : 'Escuchando…');
          }
          if (payload.type === 'response.output_audio.delta' || payload.type === 'response.output_audio_transcript.delta') {
            setListening(false);
            setSpeaking(true);
            speakingRef.current = true;
            setStatus(english ? 'VITACOACH is speaking…' : 'VITACOACH está respondiendo…');
            setCallState('COACH_SPEAKING');
            void audio.play().catch(() => undefined);
          }
          if (payload.type === 'conversation.item.input_audio_transcription.completed' && payload.transcript) {
            appendFinalTranscript(`user:${payload.item_id ?? createId()}`, 'user', payload.transcript);
          }
          if (payload.type === 'response.output_audio_transcript.done' && payload.transcript) {
            appendFinalTranscript(`assistant:${payload.response_id ?? payload.item_id ?? createId()}`, 'assistant', payload.transcript);
          }
          if (payload.type === 'response.done') {
            usageRef.current = accumulateRealtimeUsage(usageRef.current, payload.response?.usage);
            // Todas las herramientas del turno, y una sola respuesta al terminar.
            const toolCalls: Array<Promise<void>> = [];
            for (const output of payload.response?.output ?? []) {
              const finalTranscript = output.content?.find((content) => content.transcript || content.text);
              if (output.type === 'message' && finalTranscript) {
                appendFinalTranscript(`assistant:${output.id ?? createId()}`, 'assistant', finalTranscript.transcript ?? finalTranscript.text ?? '');
              }
              if (output.type !== 'function_call' || !output.name || !output.call_id) continue;
              toolCalls.push(resolveToolCall(output.call_id, output.name, output.arguments ?? '{}'));
            }
            if (toolCalls.length) void Promise.all(toolCalls).then(() => {
              if (channelRef.current?.readyState === 'open') channelRef.current.send(JSON.stringify({ type: 'response.create' }));
            });
            else {
              speakingRef.current = false;
              setSpeaking(false);
              setListening(!mutedRef.current);
              setStatus(mutedRef.current ? (english ? 'Microphone muted' : 'Micrófono silenciado') : english ? 'Listening…' : 'Escuchando…');
              setCallState(mutedRef.current ? 'IDLE' : 'LISTENING');
            }
          }
        } catch {
          /* Ignore non-JSON transport events. */
        }
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'connected') setConnectionError(false);
        if (['failed', 'disconnected'].includes(peer.connectionState) && activeRef.current) {
          setConnectionError(true);
          setStatus(connectionFailureMessage);
          setCallState(peer.connectionState === 'disconnected' ? 'RECONNECTING' : 'ERROR');
        }
      };
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const response = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret.value}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp,
      });
      if (!response.ok) throw new Error(`Realtime ${response.status}`);
      const answerSdp = await response.text();
      if (!activeRef.current) {
        peer.close();
        return;
      }
      await peer.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    } catch (error) {
      const { code, name } = error as Error & { code?: string };
      if (code === 'VOICE_CREDITS_EXHAUSTED') {
        stopTransport();
        onExhausted();
        return;
      }
      if (!activeRef.current) return;
      peerRef.current?.close();
      peerRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setListening(false);
      setSpeaking(false);
      speakingRef.current = false;
      setConnectionError(true);
      setStatus(name === 'NotAllowedError' ? (english ? 'VITAMATE needs the microphone. Turn it on in Settings and try again.' : 'VITAMATE necesita el micrófono. Actívalo en Ajustes y vuelve a intentarlo.') : connectionFailureMessage);
      setCallState('ERROR');
    }
  };
  const toggleMute = () => {
    if (!callActive) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    if (nextMuted) {
      setListening(false);
      setStatus(english ? 'Microphone muted' : 'Micrófono silenciado');
    } else {
      setListening(!speakingRef.current);
      setStatus(speakingRef.current ? (english ? 'VITACOACH is speaking…' : 'VITACOACH está respondiendo…') : english ? 'Listening…' : 'Escuchando…');
    }
  };
  function stopTransport() {
    activeRef.current = false;
    speakingRef.current = false;
    mutedRef.current = false;
    peerRef.current?.close();
    channelRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
    }
    peerRef.current = null;
    channelRef.current = null;
    streamRef.current = null;
    setListening(false);
    setSpeaking(false);
    setMuted(false);
    setCallActive(false);
    setMeteringStarted(false);
    setConnectionError(false);
    setCallState('IDLE');
  }
  async function finishReservation() {
    const callSessionId = callSessionIdRef.current;
    if (finalizedRef.current || !callSessionId) return;
    finalizedRef.current = true;
    const endedAt = new Date().toISOString();
    await onEnded({
      callSessionId,
      durationSeconds: callSeconds,
      startedAt: startedAtRef.current ?? reservationAtRef.current ?? endedAt,
      endedAt,
      usage: usageRef.current,
      transcript: [...transcriptRef.current.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt)),
    });
  }
  const retry = () => {
    void finishReservation().finally(() => {
      stopTransport();
      setRequiresSecureContext(false);
      window.setTimeout(() => void startCall(), 120);
    });
  };
  function close() {
    setCallState('ENDING');
    void finishReservation().catch(() => undefined);
    stopTransport();
    onClose();
  }
  useEffect(() => {
    if (meteringStarted && maxDurationSeconds > 0 && callSeconds >= maxDurationSeconds) close();
  }, [callSeconds, maxDurationSeconds, meteringStarted]);
  const activityStatus = muted ? (english ? 'Microphone muted' : 'Micrófono silenciado') : status;
  return (
    <IonModal
      isOpen={open}
      onWillPresent={() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
      onDidPresent={() => {
        closeButtonRef.current?.focus();
        void startCall();
      }}
      onDidDismiss={close}
      className="voice-call-modal"
    >
      <div className="voice-call" data-call-state={callState}>
        <audio
          ref={audioRef}
          className="voice-remote-audio"
          autoPlay
          playsInline
          aria-hidden="true"
          onPlaying={() => {
            if (!activeRef.current) return;
            setConnectionError(false);
            setRequiresSecureContext(false);
          }}
        />
        <button ref={closeButtonRef} className="voice-close" aria-label={english ? 'End call' : 'Finalizar llamada'} onClick={close}>
          <IonIcon icon={closeOutline} />
        </button>
        <div className={`voice-orb${speaking ? ' is-speaking' : listening ? ' is-listening' : callActive ? ' is-connecting' : ''}`}>
          <i aria-hidden="true" /><i aria-hidden="true" />
          <img src={COACH_LOOKS[voice].photo} alt="" />
        </div>
        <p className="eyebrow">VITACOACH</p>
        <h2>{english ? 'Voice call' : 'Llamada de voz'}</h2>
        <p className={`voice-timer${connectionError ? ' is-error' : ''}`}>{requiresSecureContext ? 'HTTPS requerido' : connectionError ? (english ? 'Connection error' : 'Error de conexión') : meteringStarted ? formatCallDuration(callSeconds) : '00:00'}</p>
        {!connectionError && <p className="voice-credit-status">{meteringStarted ? `${english ? 'Remaining' : 'Restante'}: ${formatCallDuration(Math.max(0, maxDurationSeconds - callSeconds))}` : english ? 'Your time starts with your first question.' : 'Tu tiempo empieza con tu primera consulta.'}</p>}
        <p className="voice-status" aria-live="polite">
          {activityStatus}
        </p>
        {connectionError && !requiresSecureContext && (
          <button type="button" className="voice-retry" onClick={retry}>
            <IonIcon icon={refreshOutline} />
            {english ? 'Retry with VITACOACH' : 'Reintentar con VITACOACH'}
          </button>
        )}
        <button className={`voice-mic${muted ? ' is-muted' : ' is-live'}`} aria-label={muted ? (english ? 'Unmute microphone' : 'Activar micrófono') : english ? 'Mute microphone' : 'Silenciar micrófono'} aria-pressed={muted} disabled={!callActive || connectionError} onClick={toggleMute}>
          <IonIcon icon={muted ? micOffOutline : micOutline} />
        </button>
      </div>
    </IonModal>
  );
}

export default Coach;
