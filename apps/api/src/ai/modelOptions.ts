export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high';

/** El razonamiento se descuenta del mismo límite que la respuesta: sin este
 * margen, una foto con varios alimentos llega cortada a media estructura. */
const REASONING_ROOM = 1_500;

/** Los modelos GPT-5 en adelante razonan; los anteriores rechazan el parámetro. */
export function outputOptions(model: string, effort: ReasoningEffort, maxOutputTokens: number): { reasoning?: { effort: ReasoningEffort }; max_output_tokens: number } {
  if (!/^(?:gpt-(?:[5-9]|\d{2})|o\d)/.test(model)) return { max_output_tokens: maxOutputTokens };
  return { reasoning: { effort }, max_output_tokens: maxOutputTokens + (effort === 'none' ? 0 : REASONING_ROOM) };
}
