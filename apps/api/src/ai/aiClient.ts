import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { outputOptions } from './modelOptions.js';
import { parseOpenAiUsage, type OpenAiTokenUsage } from '../services/openaiUsage.js';

export type AiTaskKind = 'chat' | 'reasoning' | 'summary';

export interface AiRequestResult<T = unknown> {
  data: T;
  model: string;
  provider: 'tokease' | 'openai-fallback';
  requestId: string;
  latencyMs: number;
  attempts: number;
  usage: OpenAiTokenUsage;
}

export class AiTransportError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_CONFIGURED' | 'TIMEOUT' | 'RATE_LIMITED' | 'UPSTREAM' | 'INVALID_RESPONSE',
    readonly statusCode: number,
    readonly requestId: string,
  ) {
    super(message);
    this.name = 'AiTransportError';
  }
}

function modelFor(task: AiTaskKind): string {
  if (task === 'reasoning') return config.AI_MODEL_REASONING;
  if (task === 'summary') return config.AI_MODEL_SUMMARY;
  return config.AI_MODEL_CHAT;
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function retryable(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

function safeUpstreamDetail(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: string; message?: string } };
    return [parsed.error?.code, parsed.error?.message].filter(Boolean).join(': ').slice(0, 240);
  } catch {
    return raw.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 240);
  }
}

/** One server-only transport for ordinary AI calls. It deliberately accepts an
 * OpenAI-compatible request body so provider migration does not leak into the
 * coach, nutrition or summary layers. */
export class AiClient {
  async responses<T = unknown>(input: {
    task: AiTaskKind;
    body: Record<string, unknown>;
    safetyIdentifier?: string;
    signal?: AbortSignal;
  }): Promise<AiRequestResult<T>> {
    const requestId = randomUUID();
    const primaryKey = config.AI_API_KEY;
    const model = modelFor(input.task);
    if (!primaryKey && !(config.AI_FALLBACK_ENABLED && config.OPENAI_API_KEY)) {
      throw new AiTransportError('El servicio de IA no está configurado.', 'NOT_CONFIGURED', 503, requestId);
    }

    const providers: Array<{ provider: AiRequestResult['provider']; baseUrl: string; apiKey: string; model: string }> = [];
    if (primaryKey) providers.push({ provider: 'tokease', baseUrl: config.AI_BASE_URL, apiKey: primaryKey, model });
    if (config.AI_FALLBACK_ENABLED && config.OPENAI_API_KEY) {
      const fallbackModel = input.task === 'summary'
        ? config.OPENAI_SUMMARY_MODEL
        : input.task === 'reasoning'
          ? config.OPENAI_COACH_COMPLEX_MODEL
          : config.OPENAI_COACH_MODEL;
      providers.push({ provider: 'openai-fallback', baseUrl: 'https://api.openai.com/v1', apiKey: config.OPENAI_API_KEY, model: fallbackModel });
    }

    const startedAt = Date.now();
    let attempts = 0;
    let lastError: AiTransportError | null = null;
    for (const [order, selected] of providers.entries()) {
      // El principal cede a tiempo para que el respaldo alcance a responder.
      const limit = order < providers.length - 1 ? Math.min(20_000, config.AI_REQUEST_TIMEOUT_MS) : config.AI_REQUEST_TIMEOUT_MS;
      for (let attempt = 0; attempt <= config.AI_MAX_RETRIES; attempt += 1) {
        attempts += 1;
        const timeoutController = new AbortController();
        const timeout = setTimeout(() => timeoutController.abort('timeout'), limit);
        const abort = () => timeoutController.abort(input.signal?.reason ?? 'aborted');
        input.signal?.addEventListener('abort', abort, { once: true });
        try {
          const response = await fetch(joinUrl(selected.baseUrl, 'responses'), {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${selected.apiKey}`,
              'Content-Type': 'application/json',
              'X-Request-Id': requestId,
              ...(input.safetyIdentifier && selected.provider === 'openai-fallback'
                ? { 'OpenAI-Safety-Identifier': input.safetyIdentifier }
                : {}),
            },
            body: JSON.stringify({ ...input.body, model: selected.model, ...(selected.provider === 'openai-fallback' ? outputOptions(selected.model, config.OPENAI_REASONING_EFFORT, Number(input.body.max_output_tokens ?? 1_000)) : {}) }),
            signal: timeoutController.signal,
          });
          if (response.ok) {
            const data = (await response.json()) as T & { usage?: unknown };
            return {
              data,
              model: selected.model,
              provider: selected.provider,
              requestId,
              latencyMs: Date.now() - startedAt,
              attempts,
              usage: parseOpenAiUsage(data.usage),
            };
          }
          const detail = safeUpstreamDetail(await response.text());
          const code = response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM';
          lastError = new AiTransportError(
            detail ? `El proveedor de IA respondió ${response.status}: ${detail}` : `El proveedor de IA respondió ${response.status}.`,
            code,
            response.status,
            requestId,
          );
          if (!retryable(response.status) || attempt === config.AI_MAX_RETRIES) break;
        } catch (error) {
          const timedOut = timeoutController.signal.aborted && !input.signal?.aborted;
          lastError = new AiTransportError(
            timedOut ? 'La solicitud de IA excedió el tiempo de espera.' : 'No fue posible conectar con el proveedor de IA.',
            timedOut ? 'TIMEOUT' : 'UPSTREAM',
            502,
            requestId,
          );
          if (input.signal?.aborted || timedOut || attempt === config.AI_MAX_RETRIES) break;
          void error;
        } finally {
          clearTimeout(timeout);
          input.signal?.removeEventListener('abort', abort);
        }
        await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt + Math.floor(Math.random() * 100)));
      }
    }
    throw lastError ?? new AiTransportError('El servicio de IA no respondió.', 'UPSTREAM', 502, requestId);
  }
}

export const aiClient = new AiClient();
