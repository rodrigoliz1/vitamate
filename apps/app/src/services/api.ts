import type { DishProposal, MealType, AppLocale, CoachChatMessage, WeekStats, CoachMemory, CoachMemoryUpdate, FoodCatalogItem, GroceryEstimate, GroceryEstimateRequest, HealthDocumentSummary, MealEntry, MealPlanOption, NutritionTarget, SleepEntry, UserProfile, WeightEntry, WorkoutSession } from '@vitamate/domain';
import { supabase } from './supabase';
import { fetchJsonResponse, responseError } from './http';

// Production and native builds must never fall back to loopback: on an iPhone,
// localhost is the phone itself. Local development explicitly overrides this
// value through apps/app/.env.local.
const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? 'https://api.vitamate.mx';

function apiBaseUrl(): string {
  if (typeof window === 'undefined') return configuredBaseUrl.replace(/\/v1$/, '');
  // Development always uses Vite's same-origin /v1 proxy. Besides keeping
  // localhost free of production CORS configuration, this also works for LAN
  // iPhone tests and HTTPS tunnels without exposing the local API directly.
  if (import.meta.env.DEV) return '';
  try {
    const configured = new URL(configuredBaseUrl);
    const configuredIsLoopback = ['localhost', '127.0.0.1'].includes(configured.hostname);
    const currentIsLan = !['localhost', '127.0.0.1'].includes(window.location.hostname);
    // La PWA en un iPhone no puede usar 127.0.0.1: es el propio iPhone. Si
    // el entorno local apunta a loopback, usamos el mismo host LAN que abrió
    // Vite y conservamos el puerto de la API.
    if (configuredIsLoopback && currentIsLan) return `${window.location.protocol}//${window.location.hostname}:3001`;
  } catch {
    // La configuración validada durante build sigue siendo la alternativa.
  }
  return configuredBaseUrl.replace(/\/v1$/, '');
}

/** Dirección completa de una ruta; la necesita lo que corre fuera de la vista web. */
export const apiUrl = (path: string): string => `${apiBaseUrl()}${path}`;

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const fetchWithToken = async (accessToken?: string) =>
    fetchJsonResponse(`${apiBaseUrl()}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  // Sin internet se sabe al momento: renovar la sesión esperaría medio minuto antes de decirlo.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('No tienes conexión a internet. Lo que no la necesita sigue funcionando.');
  const session = supabase ? (await supabase.auth.getSession()).data.session : null;
  let result: Awaited<ReturnType<typeof fetchWithToken>>;
  try {
    result = await fetchWithToken(session?.access_token);
    // A suspended iOS WebView can resume with the cached session just before
    // Supabase rotates its access token. Refresh once and transparently retry
    // the authenticated request instead of treating the account as Free.
    if (result.response.status === 401 && session && supabase) {
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.data.session?.access_token) result = await fetchWithToken(refreshed.data.session.access_token);
    }
  } catch {
    throw new Error('No pudimos conectar con VITAMATE. Verifica tu conexión e inténtalo nuevamente.');
  }
  const { response, data } = result;
  if (!response.ok) {
    throw responseError(response.status, data);
  }
  if (data === null) throw new Error('VITAMATE devolvió una respuesta incompleta. Inténtalo nuevamente.');
  return data as T;
}

export type OtpVerificationType = 'email' | 'signup' | 'recovery';
export type OtpDelivery = 'otp' | 'magic_link';
export async function registerAccount(input: { email: string; password: string }): Promise<{ sent: true; verificationType: 'signup'; delivery: 'otp' }> {
  return request('/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
export async function resendRegistrationOtp(email: string): Promise<{
  sent: true;
  verificationType: OtpVerificationType;
  delivery: 'otp';
}> {
  return request('/v1/auth/resend-registration-code', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}
export async function requestPasswordReset(email: string): Promise<{ sent: true; verificationType: 'recovery'; delivery: 'otp' }> {
  return request('/v1/auth/request-password-reset', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}
export async function requestAuthOtp(input: { email: string; fullName: string; preferredName: string }): Promise<{
  sent: true;
  verificationType: OtpVerificationType;
  delivery: OtpDelivery;
}> {
  return request('/v1/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
/** `eraseCases`: un profesional ya decidió qué hacer con los expedientes que lleva. Sin eso el servidor se niega. */
export function deleteAccount(eraseCases = false): Promise<{ deleted: true }> {
  return request(`/v1/auth/account${eraseCases ? '?expedientes=borrar' : ''}`, { method: 'DELETE' });
}

export interface BillingEntitlement {
  userId: string;
  plan: 'free' | 'premium';
  status: 'free' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete' | 'incomplete_expired' | 'paused';
  billingInterval: 'month' | 'year' | null;
  currentPeriodEnd: string | null;
  trialEnd: string | null;
  trialUsed: boolean;
  cancelAtPeriodEnd: boolean;
  stripeCustomerId: string | null;
  source?: 'none' | 'stripe' | 'apple' | 'license';
  /** Hasta cuándo llegan sus licencias de un solo pago, si compró alguna. */
  licenseUntil?: string | null;
  appleProductId?: string | null;
  promoTrialStatus: 'unclaimed' | 'active' | 'expired';
  promoTrialClaimedAt: string | null;
  promoTrialEndsAt: string | null;
}

export interface PromotionalTrialOffer {
  enabled: boolean;
  state: 'available' | 'active' | 'expired' | 'unavailable';
  eligible: boolean;
  days: number;
  endsAt: string | null;
}

export interface BillingOffer {
  interval: 'month' | 'year';
  amount: number;
  currency: string;
  displayPrice?: string;
  trialAvailable?: boolean;
}
export interface VoiceCreditBalance {
  cycleStart: string;
  cycleEnd: string;
  monthlyAllowanceSeconds: number;
  monthlyUsedSeconds: number;
  monthlyRemainingSeconds: number;
  extraBalanceSeconds: number;
  totalRemainingSeconds: number;
}
export interface VoiceCreditOffer {
  id: 'voice_5' | 'voice_10' | 'voice_30' | 'voice_60';
  minutes: number;
  seconds: number;
  amount: number;
  currency: string;
  appleProductId: string;
  displayPrice?: string;
}
export function fetchBillingStatus(): Promise<{
  entitlement: BillingEntitlement;
  promoTrial: PromotionalTrialOffer;
  configured: boolean;
  offers: BillingOffer[];
  voiceBalance: VoiceCreditBalance;
  voiceOffers: VoiceCreditOffer[];
}> {
  return request('/v1/billing/status');
}

export function claimPromotionalTrial(): Promise<{
  entitlement: BillingEntitlement;
  promoTrial: PromotionalTrialOffer;
}> {
  return request('/v1/billing/promo-trial/claim', { method: 'POST' });
}

export function reconcileCheckout(sessionId: string): Promise<{
  entitlement: BillingEntitlement;
  reconciled: boolean;
  pending: boolean;
}> {
  return request('/v1/billing/reconcile-checkout', {
    method: 'POST',
    body: JSON.stringify({ sessionId }),
  });
}

export async function createCheckout(interval: 'month' | 'year', returnUrl: string): Promise<{ url: string; trialGranted: boolean }> {
  return request('/v1/billing/checkout', {
    method: 'POST',
    body: JSON.stringify({ interval, returnUrl }),
  });
}

export async function createBillingPortal(returnUrl: string): Promise<{ url: string }> {
  return request('/v1/billing/portal', {
    method: 'POST',
    body: JSON.stringify({ returnUrl }),
  });
}

export function verifyApplePurchase(input: { transactionId: string; jwsRepresentation: string }): Promise<{ entitlement: BillingEntitlement }> {
  return request('/v1/billing/apple/verify', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createVoiceCheckout(packageId: VoiceCreditOffer['id'], returnUrl: string): Promise<{ url: string }> {
  return request('/v1/billing/voice/checkout', {
    method: 'POST',
    body: JSON.stringify({ packageId, returnUrl }),
  });
}

export function reconcileVoiceCheckout(sessionId: string): Promise<{
  reconciled: boolean;
  pending: boolean;
  voiceBalance: VoiceCreditBalance;
}> {
  return request('/v1/billing/voice/reconcile-checkout', {
    method: 'POST',
    body: JSON.stringify({ sessionId }),
  });
}

export function verifyAppleVoicePurchase(input: { transactionId: string; jwsRepresentation: string }): Promise<{ voiceBalance: VoiceCreditBalance }> {
  return request('/v1/billing/voice/apple/verify', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Se abrió un aviso inteligente: así el servidor aprende cuáles sirven. */
export const nudgeOpened = (id: string): Promise<unknown> => request('/v1/notifications/opened', { method: 'POST', body: JSON.stringify({ id }) });
export function registerPushDevice(input: { token: string; platform: 'ios' | 'ios_voip'; environment: 'sandbox' | 'production'; coach?: boolean; nudges?: number }): Promise<{ registered: true }> {
  return request('/v1/notifications/devices', {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      locale: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
}

export function removePushDevice(token: string): Promise<{ removed: true }> {
  return request('/v1/notifications/devices', { method: 'DELETE', body: JSON.stringify({ token }) });
}

export async function searchFoods(query: string, external = true): Promise<FoodCatalogItem[]> {
  const data = await request<{ items: FoodCatalogItem[] }>(`/v1/foods/search?q=${encodeURIComponent(query)}&external=${external}`);
  return data.items;
}

export async function findFoodByBarcode(barcode: string): Promise<FoodCatalogItem> {
  const data = await request<{ item: FoodCatalogItem }>(`/v1/foods/barcode/${encodeURIComponent(barcode)}`);
  return data.item;
}

export interface PhotoAnalysis {
  items: Array<{
    name: string;
    brand: string | null;
    barcode: string | null;
    estimatedPortionG: number;
    calories: number;
    proteinG: number;
    carbohydratesG: number;
    fatG: number;
    confidence: number;
    dataSource: 'vision' | 'vitamate' | 'usda' | 'open_food_facts';
    databaseMatchName: string | null;
    databaseMatchConfidence: number | null;
  }>;
  totals: {
    calories: number;
    proteinG: number;
    carbohydratesG: number;
    fatG: number;
  };
  overallConfidence: number;
  notes: string[];
  requiresConfirmation: true;
}

export async function analyzeFoodPhoto(imageDataUrl: string, locale: AppLocale): Promise<PhotoAnalysis> {
  const data = await request<{ analysis: PhotoAnalysis }>('/v1/foods/analyze-photo', { method: 'POST', body: JSON.stringify({ imageDataUrl, locale }) });
  return data.analysis;
}

export async function fetchExerciseGuides(): Promise<Record<string, string>> {
  const data = await request<{ guides: Record<string, string> }>('/v1/exercises/guides');
  return data.guides;
}

export async function fetchMealImages(): Promise<Record<string, string>> {
  const data = await request<{ images: Record<string, string> }>('/v1/nutrition/meal-images');
  return data.images;
}

export async function estimateGroceryCost(input: GroceryEstimateRequest): Promise<GroceryEstimate> {
  const data = await request<{ estimate: GroceryEstimate }>('/v1/nutrition/grocery-estimate', { method: 'POST', body: JSON.stringify(input) });
  return data.estimate;
}

/** Cuánto aporta un platillo y una versión que quepa mejor en el plan. No guarda nada. */
export const adviseDish = async (input: { locale: 'es-MX' | 'en-US'; name: string; place: string; recipe: string; photo?: string; mealType: MealType; aim: { calories: number; proteinG: number; carbohydratesG: number; fatG: number }; allergies: string[]; dislikes: string[]; dietaryPattern: string; cookingLevel: string; minutes: number; avoid: string[] }): Promise<DishProposal> =>
  (await request<{ proposal: DishProposal }>('/v1/nutrition/dish', { method: 'POST', body: JSON.stringify(input) })).proposal;

export interface CoachChatContext {
  /** Hábitos y, sólo con permiso, lo que quiere dejar. */
  care?: string[];
  /** Categorías que lleva un profesional: VITACOACH explica ese plan, pero no lo cambia. */
  professionalPlan?: Array<'nutrition' | 'training'>;
  locale: AppLocale;
  currentDateTime: string;
  timezone: string;
  profile: Pick<UserProfile, 'preferredName' | 'primaryGoal' | 'activityLevel' | 'weeklyTrainingDays' | 'trainingMinutes' | 'equipment' | 'dietaryPattern' | 'coachStyle' | 'safetyFlags' | 'favoriteFoods' | 'dislikedFoods' | 'allergies' | 'preferredCuisines' | 'mealsPerDay' | 'cookingLevel' | 'supplements' | 'trainingPreference' | 'preferredSport' | 'mealPreparationPreference' | 'mealPrepStructure' | 'mealPrepRotationDays' | 'weeklyFoodBudgetMxn' | 'weightKg' | 'measurement'>;
  nutritionTarget?: Pick<NutritionTarget, 'status' | 'calories' | 'proteinG' | 'carbohydratesG' | 'fatG'>;
  recentWorkouts: Array<Pick<WorkoutSession, 'workoutTitle' | 'durationMinutes' | 'perceivedEffort' | 'completedAt' | 'caloriesBurned' | 'source'>>;
  availableWorkouts: Array<{
    title: string;
    focus: string;
    durationMinutes: number;
    exercises: string[];
  }>;
  todayNutrition?: {
    calories: number;
    proteinG: number;
    carbohydratesG: number;
    fatG: number;
  };
  weeklyNutrition?: {
    assumedDays?: number;
    consumed: {
      calories: number;
      proteinG: number;
      carbohydratesG: number;
      fatG: number;
    };
    target: {
      calories: number;
      proteinG: number;
      carbohydratesG: number;
      fatG: number;
    };
    balance: {
      calories: number;
      proteinG: number;
      carbohydratesG: number;
      fatG: number;
    };
  };
  weeklyWorkout?: {
    sessions: number;
    targetSessions: number;
    minutes: number;
    targetMinutes: number;
    caloriesBurned: number;
    targetCalories: number;
    remainingMinutes: number;
    remainingCalories: number;
  };
  weightTrend?: { latestKg: number; previousKg: number | null };
  healthDocuments: Array<Pick<HealthDocumentSummary, 'filename' | 'uploadedAt' | 'summary'>>;
  healthSummary?: {
    stepsToday?: number;
    averageSteps7Days?: number;
    averageActiveCalories7Days?: number;
    extraFoodAllowanceKcalToday?: number;
    restingHeartRate?: number;
    activeCaloriesToday?: number;
    source: string;
  };
  sleepSummary?: {
    latestMinutes?: number;
    averageMinutes7Days?: number;
    recent: Array<Pick<SleepEntry, 'startedAt' | 'endedAt' | 'durationMinutes' | 'quality' | 'source'>>;
  };
  actionsVersion: number;
  records: {
    meals: Array<Pick<MealEntry, 'id' | 'name' | 'mealType' | 'occurredAt' | 'calories' | 'proteinG'>>;
    workouts: Array<{ id: string; title: string; completedAt: string; durationMinutes: number; editable: boolean }>;
    sleep: Array<Pick<SleepEntry, 'id' | 'endedAt' | 'durationMinutes'>>;
    weights: Array<Pick<WeightEntry, 'id' | 'weightKg' | 'recordedAt'>>;
  };
  pendingDrafts: Array<{ id: string; kind: string; name: string }>;
  minimumGoalWeightKg: number;
  reminders: Array<{ id: string; title: string; times: string[]; weekdays: number[]; enabled: boolean }>;
  goals: Array<{ id: string; kind: string; target: number; progress: number; deadline?: string; done: boolean }>;
  streak: { days: number; activeToday: boolean };
  routine: { trainingDays: number[]; trainingTime: string; mealTimes: string[] };
  mealPlanContext?: string;
  planChangeTarget?: {
    type: 'replace_meal' | 'replace_ingredient';
    slotId?: string;
    ingredient?: string;
  };
}

export interface ProfileChanges {
  primaryGoal?: UserProfile['primaryGoal'];
  activityLevel?: UserProfile['activityLevel'];
  trainingDays?: number[];
  trainingTime?: string;
  trainingMinutes?: number;
  trainingPreference?: UserProfile['trainingPreference'];
  dietaryPattern?: UserProfile['dietaryPattern'];
  mealsPerDay?: number;
  weeklyFoodBudgetMxn?: number;
  coachStyle?: UserProfile['coachStyle'];
  allergies?: string[];
  dislikedFoods?: string[];
  favoriteFoods?: string[];
}
export type CoachAction =
  | {
      type: 'log_meal';
      /** Registro o borrador que esta versión corrige. */
      replacesId?: string;
      meal: {
        name: string;
        mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
        occurredAt: string;
        calories: number;
        proteinG: number;
        carbohydratesG: number;
        fatG: number;
        components?: Array<{ name: string; amount: number; unit: string; grams: number | null; source: 'vitamate' | 'usda' | 'open_food_facts' | 'user' | 'estimate'; sourceId: string | null; confidence: 'HIGH' | 'MEDIUM' | 'LOW' }>;
        confidence?: 'HIGH' | 'MEDIUM' | 'LOW';
        dataSource?: string;
        sourceReference?: string | null;
        estimationNote?: string | null;
        entrySource?: 'chat' | 'photo';
      };
    }
  | {
      type: 'log_workout';
      replacesId?: string;
      workout: {
        title: string;
        activityType: 'strength' | 'cardio' | 'mobility' | 'sport' | 'other';
        occurredAt: string;
        durationMinutes: number;
        caloriesBurned: number;
        /** La persona corrigió las calorías: mandan sobre el cálculo del servidor. */
        caloriesByUser?: boolean;
        perceivedEffort: number;
      };
    }
  | {
      type: 'log_sleep';
      sleep: {
        startedAt: string;
        endedAt: string;
        durationMinutes: number;
        quality?: 1 | 2 | 3 | 4 | 5;
        note?: string;
      };
    }
  | { type: 'log_weight'; weight: { weightKg: number; recordedAt: string } }
  | { type: 'delete_entry'; entry: { kind: 'meal' | 'workout' | 'sleep' | 'weight' | 'reminder' | 'goal'; id: string } }
  | { type: 'set_reminder'; reminder: { id?: string; kind: 'water' | 'medication' | 'meal' | 'workout' | 'custom'; title: string; details: string; times: string[]; weekdays: number[] } }
  | { type: 'add_goal'; goal: { kind: 'sessions' | 'mealDays' | 'streak' | 'weight'; target: number; deadline?: string } }
  | { type: 'update_profile'; changes: ProfileChanges }
  | { type: 'propose_plan_change'; proposal: { kind: 'nutrition' | 'training'; title: string; detail: string } }
  | {
      type: 'replace_plan_meal';
      change: { slotId: string; option: MealPlanOption };
    }
  | {
      type: 'replace_plan_ingredient';
      change: {
        slotId?: string;
        ingredientToReplace: string;
        replacementIngredient: string;
      };
    };

export function recalculateCoachMeal(input: {
  description: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  occurredAt: string;
  timezone: string;
  locale: AppLocale;
}): Promise<{ meal: Extract<CoachAction, { type: 'log_meal' }>['meal']; source: string }> {
  return request('/v1/coach/recalculate-meal', { method: 'POST', body: JSON.stringify(input) });
}

export interface CoachReply {
  response: string;
  action: CoachAction | null;
  actions?: CoachAction[];
  quickReplies?: string[];
  /** Lugar en el almacén de las fotos que se mandaron. */
  photos?: string[];
  assistantMessage: CoachChatMessage;
  memoryUpdated: boolean;
  memoryUpdates: CoachMemoryUpdate[];
}

export interface ExecutedCoachAction {
  success: true;
  intent: string;
  entityType: 'meal' | 'workout' | 'sleep' | 'weight';
  entityId: string;
  idempotentReplay: boolean;
  record: Record<string, unknown>;
}

export function executeCoachAction(input: {
  action: Extract<CoachAction, { type: 'log_meal' | 'log_workout' | 'log_sleep' | 'log_weight' }>;
  source: 'TEXT' | 'CALL';
  sourceMessageId?: string;
  sourceCallTurnId?: string;
  callId?: string;
  temporary?: boolean;
}): Promise<ExecutedCoachAction> {
  return request('/v1/coach/actions/execute', { method: 'POST', body: JSON.stringify(input) });
}

/** La llamada: el servidor valida lo que pidió el modelo y lo devuelve listo para aplicar. */
export async function resolveCoachTool(name: string, rawArguments: string, timezone: string): Promise<CoachAction> {
  const { action } = await request<{ action: CoachAction }>('/v1/coach/actions/resolve', { method: 'POST', body: JSON.stringify({ name, arguments: JSON.parse(rawArguments || '{}'), timezone }) });
  return action;
}

export async function sendCoachMessage(context: CoachChatContext, history: CoachChatMessage[], message: string, attachment?: string[] | { filename: string; mimeType: 'application/pdf'; dataUrl: string }, clientMessage?: CoachChatMessage, memory: CoachMemory[] = [], temporary = false, device?: string): Promise<CoachReply> {
  return request<CoachReply>('/v1/coach/chat', {
    method: 'POST',
    body: JSON.stringify({
      ...context,
      recentWorkouts: context.recentWorkouts.map(({ workoutTitle, ...workout }) => ({ ...workout, title: workoutTitle })),
      temporary,
      device: temporary ? undefined : device,
      history: history.slice(-10).map(({ role, content }) => ({ role, content })),
      message,
      clientMessage: clientMessage
        ? {
            id: clientMessage.id,
            content: clientMessage.content,
            createdAt: clientMessage.createdAt,
            voice: temporary ? undefined : clientMessage.metadata?.voice,
          }
        : undefined,
      memory: (temporary ? [] : memory).slice(0, 12).map(({ key, category, content, importance, confidence, expiresAt, updatedAt }) => ({
        key,
        category,
        content,
        importance,
        confidence,
        expiresAt,
        updatedAt,
      })),
      images: Array.isArray(attachment) && attachment.length ? attachment : undefined,
      document: attachment && !Array.isArray(attachment) ? attachment : undefined,
    }),
  });
}

/** La respuesta que no alcanzó a llegar; nada si VITACOACH todavía escribe. */
export async function fetchCoachReply(messageId: string): Promise<CoachReply | null> {
  const { reply } = await request<{ reply: { assistantMessage: CoachChatMessage; actions: CoachAction[]; quickReplies: string[]; photos: string[] } | null }>(`/v1/coach/reply/${messageId}`);
  return reply && { ...reply, response: reply.assistantMessage.content, action: reply.actions[0] ?? null, memoryUpdated: false, memoryUpdates: [] };
}
export const checkAppVersion = (build: number): Promise<{ update: boolean; url: string }> => request(`/v1/app/version?build=${build}`);

/** Lo que dice una nota de voz ya subida. */
export const hearCoachVoice = async (clip: string, locale: 'es-MX' | 'en-US', temporary: boolean): Promise<string> => (await request<{ text: string }>('/v1/coach/voice', { method: 'POST', body: JSON.stringify({ clip, locale, temporary }) })).text;
export const coachVoiceLink = async (clip: string): Promise<string> => (await request<{ url: string }>('/v1/coach/voice/link', { method: 'POST', body: JSON.stringify({ clip }) })).url;

export const coachPhotoLinks = async (photos: string[]): Promise<(string | null)[]> => (await request<{ urls: (string | null)[] }>('/v1/coach/photos/links', { method: 'POST', body: JSON.stringify({ photos }) })).urls;

export interface CoachHistory { messages: CoachChatMessage[]; clearedAt?: string | null; forgottenAt?: string | null }

export async function fetchCoachHistory(limit = 100): Promise<CoachHistory> {
  if (!supabase) return { messages: [] };
  const session = (await supabase.auth.getSession()).data.session;
  if (!session) return { messages: [] };
  return request<CoachHistory>(`/v1/coach/history?limit=${Math.max(1, Math.min(100, limit))}`);
}

export const sendWeeklyReview = async (content: string, week: WeekStats): Promise<CoachChatMessage> => (await request<{ message: CoachChatMessage }>('/v1/coach/weekly', { method: 'POST', body: JSON.stringify({ content, week }) })).message;

export async function clearCoachMessages(forget: boolean): Promise<void> {
  await request(`/v1/coach/messages?forget=${forget}`, { method: 'DELETE' });
}

export interface RealtimeToken {
  value: string;
  expires_at?: number;
  session?: {
    model?: string;
    output_modalities?: string[];
    audio?: { output?: { voice?: string } };
  };
  callSessionId: string;
  maxDurationSeconds: number;
  voiceBalance: VoiceCreditBalance;
}

export interface RealtimeCallUsage {
  responses: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  inputTextTokens: number;
  inputAudioTokens: number;
  cachedTextTokens: number;
  cachedAudioTokens: number;
  outputTextTokens: number;
  outputAudioTokens: number;
}

export async function fetchRealtimeToken(context: CoachChatContext, voice: 'marin' | 'cedar'): Promise<RealtimeToken> {
  return request<RealtimeToken>('/v1/coach/realtime-token', {
    method: 'POST',
    body: JSON.stringify({
      ...context,
      voice,
      recentWorkouts: context.recentWorkouts.map(({ workoutTitle, ...workout }) => ({ ...workout, title: workoutTitle })),
    }),
  });
}

export function startCoachCall(callSessionId: string): Promise<{ started: true }> {
  return request('/v1/coach/calls/start', {
    method: 'POST',
    body: JSON.stringify({ callSessionId }),
  });
}

export function heartbeatCoachCall(callSessionId: string): Promise<{ active: boolean }> {
  return request('/v1/coach/calls/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ callSessionId }),
  });
}

export async function recordCoachCall(input: { callSessionId: string; locale: AppLocale; durationSeconds: number; startedAt: string; endedAt: string; transcript: CoachChatMessage[]; usage?: RealtimeCallUsage }): Promise<{ voiceBalance: VoiceCreditBalance; transcriptMessages: CoachChatMessage[] }> {
  return request<{ recorded: boolean; voiceBalance: VoiceCreditBalance; transcriptMessages: CoachChatMessage[] }>('/v1/coach/calls', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
