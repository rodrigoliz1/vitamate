import type { CoachAttachment, CoachContext, CoachConversationMessage, CoachLongTermMemory, CoachReply } from '../providers/openaiCoach.js';
import { OpenAiCoachProvider } from '../providers/openaiCoach.js';
import { recalculateMealFromSources, tryDeterministicCoachBatch, tryDeterministicCoachReply } from './coachDeterministic.js';
import { estimateMealWithAi, type MealEstimator } from './mealEstimator.js';
import type { CoachActionType } from '../providers/coachActions.js';
import { classifyIntentHint, intentFromReply, type CoachIntent } from './coachIntent.js';

export interface CoachOrchestrationResult {
  intent: CoachIntent;
  reply: CoachReply;
  path: 'deterministic' | 'ai';
}

/** Una frase corta que sólo reporta algo, sin preguntas, horas, correcciones ni otros temas. */
export function isPlainRecord(message: string): boolean {
  const text = message.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/^¿?\s*(?:cuantas? calorias|cuanta proteina|que macros)\b/.test(text)) return text.length <= 80 && !/\b(?:me|debo|necesito|llevo|quedan?|faltan?|hoy|semana)\b/.test(text);
  return text.length <= 220
    && !/[?¿]/.test(text)
    && !/\b(?:no|casi|ayer|antier|anoche|yesterday|last night|a las? \d|hace \d|at \d|ago|pese|peso|kilos|weigh(?:ed)?|recuerd\w*|recordatorio|remind\w*|meta|goal|cambia\w*|corrige|corrigelo|borra\w*|elimina\w*|quita\w*|en vez|en lugar|instead|delete|remove|pero|but|quiero|puedes|ayudame|dime|que opinas)\b/.test(text);
}

/** Single entry point shared by text and future voice sideband turns. It owns
 * intent routing; providers are restricted to extraction/conversation and do
 * not receive database credentials or mutate domain state. */
export class CoachOrchestrator {
  constructor(private readonly provider = new OpenAiCoachProvider(), private readonly estimator: MealEstimator = estimateMealWithAi) {}

  async draft(input: {
    context: CoachContext;
    history: CoachConversationMessage[];
    message: string;
    attachment?: CoachAttachment;
    memories?: CoachLongTermMemory[];
    conversationSummary?: string;
    safetyIdentifier?: string;
    actionTypes?: CoachActionType[];
  }): Promise<CoachOrchestrationResult> {
    const hint = classifyIntentHint(input.message);
    // Lo directo sólo atiende frases simples; cualquier matiz lo lee el modelo.
    const direct = !input.attachment?.images?.length && !input.attachment?.document && isPlainRecord(input.message);
    const batch = !direct
      ? null
      : await tryDeterministicCoachBatch(
          input.message,
          input.context.currentDateTime,
          input.context.timezone,
          input.context.locale,
          input.context.profile.weightKg,
          this.estimator,
        );
    if (batch) return { intent: intentFromReply(batch), reply: batch, path: batch.model === 'none' ? 'deterministic' : 'ai' };
    const deterministic = !direct
      ? null
      : await tryDeterministicCoachReply(
          input.message,
          input.context.currentDateTime,
          input.context.timezone,
          input.context.locale,
          input.context.profile.weightKg,
          this.estimator,
        );
    if (deterministic) return { intent: intentFromReply(deterministic), reply: deterministic, path: deterministic.model === 'none' ? 'deterministic' : 'ai' };
    let reply = await this.provider.reply(
      input.context,
      input.history,
      input.message,
      input.attachment,
      input.memories,
      input.conversationSummary,
      input.safetyIdentifier,
      input.actionTypes,
    );
    // El modelo conversacional entiende de qué comida se habla ("regístralo"),
    // pero no calcula: las cifras salen del catálogo o del estimador validado.
    // Con foto se conservan las suyas, porque es el único que vio el plato.
    const english = input.context.locale === 'en-US';
    const actions = await Promise.all((reply.actions ?? []).map(async (action) => {
      if (action.type !== 'log_meal' || !action.meal) return action;
      const extracted = action.meal;
      const sourced = input.attachment?.images?.length ? null : await recalculateMealFromSources({
        description: extracted.name,
        mealType: extracted.mealType,
        occurredAt: extracted.occurredAt,
        timezone: input.context.timezone,
        locale: input.context.locale,
        estimator: this.estimator,
      });
      return { ...action, meal: sourced ?? {
        ...extracted,
        components: [{ name: extracted.name.slice(0, 160), amount: 1, unit: english ? 'serving' : 'porción', grams: null, source: 'estimate' as const, sourceId: null, confidence: 'LOW' as const }],
        confidence: 'LOW' as const,
        dataSource: 'estimate',
        sourceReference: null,
        estimationNote: english ? 'VITACOACH estimate; adjust the numbers if your portion was different.' : 'Estimación de VITACOACH; ajusta las cifras si tu porción fue distinta.',
      } };
    }));
    reply = { ...reply, action: actions[0] ?? null, actions };
    const intent = intentFromReply(reply);
    return { intent: intent === 'CHAT_ONLY' && hint !== 'CHAT_ONLY' ? hint : intent, reply, path: 'ai' };
  }
}
