/** Una falla del programa no es un mensaje para la persona: en su lugar va la explicación de la pantalla. */
const INTERNAL = new Set(['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'InvalidStateError', 'DataCloneError']);
export const errorText = (reason: unknown, fallback = 'No se pudo. Inténtalo de nuevo.'): string =>
  reason instanceof Error && reason.message && !INTERNAL.has(reason.name) ? reason.message : fallback;
