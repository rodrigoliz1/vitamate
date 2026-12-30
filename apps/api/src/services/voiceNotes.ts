import { config } from '../config.js';

const failed = (cause?: unknown) => Object.assign(new Error('No pudimos escuchar tu nota de voz. Inténtalo de nuevo o escríbela.'), { statusCode: 503, code: 'VOICE_UNAVAILABLE', exposeMessage: true, cause });

/** Pasa la nota a texto. El audio sólo se manda para esto. */
export async function transcribeVoice(audio: Buffer, kind: 'm4a' | 'wav', locale: 'es-MX' | 'en-US'): Promise<string> {
  if (!config.OPENAI_API_KEY) throw failed();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audio)], { type: kind === 'wav' ? 'audio/wav' : 'audio/mp4' }), `nota.${kind}`);
  form.append('model', config.OPENAI_VOICE_NOTE_MODEL);
  for (const language of locale === 'en-US' ? ['en', 'es'] : ['es', 'en']) form.append('languages[]', language);
  form.append('prompt', 'Nota de voz para un coach de bienestar: comida, porciones, entrenamiento, sueño y hábitos.');
  let answer: Response;
  try {
    answer = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${config.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(45_000) });
  } catch (error) { throw failed(error); }
  if (!answer.ok) throw failed(new Error(`transcription ${answer.status}`));
  const text = String(((await answer.json()) as { text?: string }).text ?? '').trim();
  if (!text) throw Object.assign(new Error('No se oyó nada en tu nota. Acércate al micrófono e inténtalo de nuevo.'), { statusCode: 422, code: 'VOICE_EMPTY' });
  return text.slice(0, 3_000);
}
