import type { CoachAttachment, CoachContext, CoachConversationMessage, CoachLongTermMemory, CoachReply } from '../providers/openaiCoach.js';
import { OpenAiCoachProvider } from '../providers/openaiCoach.js';
import { recalculateMealFromSources, tryDeterministicCoachBatch, tryDeterministicCoachReply } from './coachDeterministic.js';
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
  constructor(private readonly provider = new OpenAiCoachProvider()) {}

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
        );
    if (batch) return { intent: intentFromReply(batch), reply: batch, path: 'deterministic' };
    const deterministic = input.attachment?.imageDataUrl || input.attachment?.document
      ? null
      : await tryDeterministicCoachReply(
          input.message,
          input.context.currentDateTime,
          input.context.timezone,
          input.context.locale,
          input.context.profile.weightKg,
        );
    if (deterministic) return { intent: intentFromReply(deterministic), reply: deterministic, path: 'deterministic' };
    let reply = await this.provider.reply(
      input.context,
      input.history,
      input.message,
      input.attachment,
      input.memories,
      input.conversationSummary,
      input.safetyIdentifier,
    );
    // El modelo puede extraer la descripción, pero nunca se acepta como
    // calculadora nutricional. Antes de mostrar el borrador, el motor vuelve a
    // resolver cada componente contra VITAMATE/USDA y sustituye sus cifras.
    if (reply.action?.type === 'log_meal' && reply.action.meal) {
      const extractedMeal = reply.action.meal;
      const sourced = await recalculateMealFromSources({
        description: extractedMeal.name,
        mealType: extractedMeal.mealType,
        occurredAt: extractedMeal.occurredAt,
        timezone: input.context.timezone,
        locale: input.context.locale,
      });
      if (sourced) {
        reply = { ...reply, action: { type: 'log_meal', meal: sourced } };
      } else {
        reply = {
          ...reply,
          message: input.context.locale === 'en-US'
            ? 'I understood the meal, but I could not validate its ingredients against the food sources. Add amounts or edit the foods before saving.'
            : 'Entendí la comida, pero no pude validar sus ingredientes con las fuentes alimentarias. Agrega cantidades o corrige los alimentos antes de guardarla.',
          action: null,
        };
      }
    }
    const intent = intentFromReply(reply);
    return { intent: intent === 'CHAT_ONLY' && hint !== 'CHAT_ONLY' ? hint : intent, reply, path: 'ai' };
  }
}
