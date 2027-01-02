import { z } from 'zod';

const optionalPositiveInteger = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return undefined;

    const normalized = value.trim();
    return /^\d+$/.test(normalized) ? normalized : undefined;
  },
  z.coerce.number().int().positive().optional(),
);

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  TRUST_PROXY: z.enum(['true', 'false']).default(process.env.NODE_ENV === 'production' ? 'true' : 'false').transform((value) => value === 'true'),
  APP_ORIGIN: z.string().default('http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:5173,http://localhost:5173'),
  /** El sitio comercial: ahí se compran suscripciones y licencias. Se publica en www. */
  SITE_ORIGIN: z.string().default('https://www.vitamate.mx,https://vitamate.mx'),
  PRO_ORIGIN: z.string().default('https://pro.vitamate.mx'),
  NATIVE_APP_ORIGIN: z.string().default('capacitor://app.vitamate.mx'),
  PUBLIC_APP_URL: z.string().url().default('http://127.0.0.1:5173'),
  /** Dirección pública de esta API: la usan los enlaces de los correos. */
  PUBLIC_API_URL: z.string().url().default('https://api.vitamate.mx'),
  OPEN_FOOD_FACTS_BASE_URL: z.string().url().default('https://world.openfoodfacts.org'),
  OPEN_FOOD_FACTS_USER_AGENT: z.string().min(12).default('VITAMATE/1.0 (https://vitamate.mx; contacto@vitamate.mx)'),
  USDA_FDC_API_KEY: z.string().optional(),
  AI_BASE_URL: z.string().url().default('https://tokease.com/v1'),
  AI_API_KEY: z.string().optional(),
  AI_MODEL_CHAT: z.string().default('deepseek-v4-flash'),
  AI_MODEL_REASONING: z.string().default('deepseek-v4-pro'),
  AI_MODEL_SUMMARY: z.string().default('deepseek-v4-flash'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(120_000).default(30_000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  AI_FALLBACK_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_VISION_MODEL: z.string().default('gpt-6-luna'),
  OPENAI_COACH_MODEL: z.string().default('gpt-6-luna'),
  OPENAI_COACH_COMPLEX_MODEL: z.string().default('gpt-6-luna'),
  OPENAI_SUMMARY_MODEL: z.string().default('gpt-6-luna'),
  OPENAI_REASONING_EFFORT: z.enum(['none', 'low', 'medium', 'high']).default('low'),
  OPENAI_REALTIME_MODEL: z.string().default('gpt-realtime-2.1'),
  OPENAI_TRANSCRIPTION_MODEL: z.string().default('gpt-live-transcribe'),
  OPENAI_VOICE_NOTE_MODEL: z.string().default('gpt-transcribe'),
  FAL_KEY: z.string().optional(),
  FAL_IMAGE_MODEL: z.string().default('fal-ai/flux/dev'),
  FAL_MEAL_IMAGE_MODEL: z.string().default('fal-ai/flux/dev'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  /** 32 bytes en base64. Cifra los registros de VITACYCLE: si se pierde, esos registros no se pueden recuperar. */
  /** Sólo durante un cambio de llave: la anterior, para volver a cifrar lo guardado. Se quita al terminar. */
  HEALTH_DATA_KEY_PREVIOUS: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, 'Deben ser 32 bytes en base64').optional(),
  HEALTH_DATA_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, 'Deben ser 32 bytes en base64').optional(),
  ADMIN_BOOTSTRAP_TOKEN: z.string().min(20).optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_MONTHLY: z.string().optional(),
  STRIPE_PRICE_ANNUAL: z.string().optional(),
  PROMO_TRIAL_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  APPLE_BUNDLE_ID: z.string().default('mx.vitamate.app'),
  // Render can preserve empty values, quotes or deployment placeholders.
  // Ignore anything other than the numeric ID assigned by App Store Connect.
  APPLE_APP_ID: optionalPositiveInteger,
  APPLE_ROOT_CERTIFICATES_BASE64: z.string().optional(),
  APPLE_PRODUCT_MONTHLY: z.string().default('mx.vitamate.premium.monthly'),
  APPLE_PRODUCT_ANNUAL: z.string().default('mx.vitamate.premium.annual'),
  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_PRIVATE_KEY_BASE64: z.string().optional(),
  APNS_BUNDLE_ID: z.string().default('mx.vitamate.app'),
  /** Relevo para llamadas cuando dos redes no se pueden conectar directo. Sin esto sólo se usa STUN. */
  CLOUDFLARE_TURN_KEY_ID: z.string().optional(),
  CLOUDFLARE_TURN_API_TOKEN: z.string().optional(),
  /** Servidor de medios para transmisiones con mucho público (Cloudflare Realtime SFU). Sin esto van directo, con cupo. */
  CLOUDFLARE_SFU_APP_ID: z.string().optional(),
  CLOUDFLARE_SFU_APP_SECRET: z.string().optional(),
  /** Comisión de VITAMATE por venta con tarjeta, en porcentaje. */
  SHOP_FEE_PERCENT: z.coerce.number().min(0).max(40).default(10),
  /** Cuentas (id) que pueden probar pagos mientras Stripe está en modo de prueba. */
  SHOP_TEST_USERS: z.string().optional(),
  /** Con ella, sólo la tarea diaria de Vercel puede pedir el cierre de la tienda. */
  /** Segundo paso obligatorio para ver o cambiar datos de pacientes. Sólo se apaga en pruebas. */
  PRO_MFA_REQUIRED: z.enum(['true', 'false']).default('true'),
  // Ayuda para redactar del portal. Apagada hasta aprobar docs/pro/EVALUACION_ASISTENTE.md.
  PRO_DRAFTS_ENABLED: z.enum(['true', 'false']).default('false'),
  CRON_SECRET: z.string().min(16).optional(),
  BREVO_API_KEY: z.string().optional(),
  BREVO_SMTP_KEY: z.string().optional(),
  BREVO_SENDER_EMAIL: z.string().email().default('noreply@vitamate.mx'),
  BREVO_SENDER_NAME: z.string().default('VITAMATE'),
  PROFECO_QQP_SOURCE_URL: z.string().url().optional(),
  INEGI_API_TOKEN: z.string().optional(),
  INEGI_INPC_SOURCE: z.enum(['calculator', 'indicator_api']).optional(),
  INEGI_INPC_INDICATOR_ID: z.string().optional(),
  INEGI_INPC_CALCULATOR_URL: z.string().url().optional(),
  INEGI_INPC_CONFIG_URL: z.string().url().optional(),
  INEGI_INPC_DATA_BASE_URL: z.string().url().optional(),
});

export function parseConfig(environment: Record<string, string | undefined>) {
  // Empty optional values from hosting dashboards and templates mean absent.
  return schema.parse(Object.fromEntries(Object.entries(environment).filter(([, value]) => value !== undefined && value.trim() !== '')));
}

export const config = parseConfig(process.env);

const list = (value: string) => value.split(',').map((origin) => origin.trim()).filter(Boolean);
/** Páginas a las que se puede volver después de pagar. */
export const checkoutOrigins = new Set([...list(config.APP_ORIGIN), ...list(config.SITE_ORIGIN)]);
/** Páginas que pueden llamar a esta API desde el navegador. */
export const browserOrigins = new Set([...checkoutOrigins, ...list(config.PRO_ORIGIN)]);

export function isNativeAppOrigin(origin: string): boolean {
  return origin === config.NATIVE_APP_ORIGIN;
}

// Sólo se usa durante desarrollo local. Producción conserva una lista exacta
// en APP_ORIGIN y nunca acepta una red privada de manera implícita.
export function isLocalDevelopmentOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const hostname = url.hostname.toLocaleLowerCase('en-US');
    return hostname === 'localhost'
      || hostname === '127.0.0.1'
      || hostname === '::1'
      || /^10(?:\.\d{1,3}){3}$/.test(hostname)
      || /^192\.168(?:\.\d{1,3}){2}$/.test(hostname)
      || /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(hostname);
  } catch {
    return false;
  }
}
