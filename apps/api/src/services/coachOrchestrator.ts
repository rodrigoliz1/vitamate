import type { CoachAttachment, CoachContext, CoachConversationMessage, CoachLongTermMemory, CoachReply } from '../providers/openaiCoach.js';
import { OpenAiCoachProvider } from '../providers/openaiCoach.js';
import { recalculateMealFromSources, tryDeterministicCoachBatch, tryDeterministicCoachReply } from './coachDeterministic.js';
import { estimateMealWithAi, type MealEstimator } from './mealEstimator.js';
import { classifyIntentHint, intentFromReply, type CoachIntent } from './coachIntent.js';

export interface CoachOrchestrationResult {
  intent: CoachIntent;
  reply: CoachReply;
  path: 'deterministic' | 'ai';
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
  }): Promise<CoachOrchestrationResult> {
    const hint = classifyIntentHint(input.message);
    const batch = input.attachment?.imageDataUrl || input.attachment?.document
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
    const deterministic = input.attachment?.imageDataUrl || input.attachment?.document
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
    );
    // El modelo conversacional entiende de qué comida se habla ("regístralo"),
    // pero no calcula: las cifras salen del catálogo o del estimador validado.
    // Con foto se conservan las suyas, porque es el único que vio el plato.
    if (reply.action?.type === 'log_meal' && reply.action.meal) {
      const extracted = reply.action.meal;
      const english = input.context.locale === 'en-US';
      const sourced = input.attachment?.imageDataUrl ? null : await recalculateMealFromSources({
        description: extracted.name,
        mealType: extracted.mealType,
        occurredAt: extracted.occurredAt,
        timezone: input.context.timezone,
        locale: input.context.locale,
        estimator: this.estimator,
      });
      const meal = sourced ?? {
        ...extracted,
        components: [{ name: extracted.name.slice(0, 160), amount: 1, unit: english ? 'serving' : 'porción', grams: null, source: 'estimate' as const, sourceId: null, confidence: 'LOW' as const }],
        confidence: 'LOW' as const,
        dataSource: 'estimate',
        sourceReference: null,
        estimationNote: english ? 'VITACOACH estimate; adjust the numbers if your portion was different.' : 'Estimación de VITACOACH; ajusta las cifras si tu porción fue distinta.',
      };
      reply = {
        ...reply,
        action: { type: 'log_meal', meal },
        message: sourced
          ? (english
              ? `${meal.name}: about ${meal.calories} kcal and ${meal.proteinG} g of protein. Check it and confirm to save it.`
              : `${meal.name}: unas ${meal.calories} kcal y ${meal.proteinG} g de proteína. Revísalo y confirma para guardarlo.`)
          : reply.message,
      };
    }
    const intent = intentFromReply(reply);
    return { intent: intent === 'CHAT_ONLY' && hint !== 'CHAT_ONLY' ? hint : intent, reply, path: 'ai' };
  }
}
