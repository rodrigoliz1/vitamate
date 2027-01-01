import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { deactivateNotificationDevice, notificationDevicesForUser, removeNotificationDevice, upsertNotificationDevice } from '../repositories/notificationRepository.js';
import { apnsConfigured, sendApplePush } from '../services/apns.js';
import { requireUser } from '../services/auth.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { sendNudges } from '../services/nudgePush.js';
import { remindPro } from '../services/proNotices.js';
import { requireSupabase } from '../services/supabase.js';

const deviceSchema = z.object({
  token: z.string().trim().min(32).max(512),
  platform: z.enum(['ios', 'web', 'ios_voip']),
  environment: z.enum(['sandbox', 'production']).default('production'),
  locale: z.string().max(40).optional(),
  timezone: z.string().max(100).optional(),
  /** Si acepta que VITACOACH le escriba para dar seguimiento. */
  coach: z.boolean().optional(),
  /** Ritmo de los avisos inteligentes: 0 apagados, 1 suave, 2 activo, 3 constante. */
  nudges: z.number().int().min(0).max(3).optional(),
});

export async function notificationRoutes(app: FastifyInstance) {
  app.post('/v1/notifications/devices', async (request) => {
    const { userId } = await requireUser(request);
    const body = deviceSchema.parse(request.body);
    await upsertNotificationDevice({ userId, ...body });
    return { registered: true };
  });

  // Al cerrar sesión, este teléfono deja de recibir lo de esa cuenta.
  app.delete('/v1/notifications/devices', async (request) => {
    const { userId } = await requireUser(request);
    const { token } = deviceSchema.pick({ token: true }).parse(request.body);
    await removeNotificationDevice(userId, token);
    return { removed: true };
  });

  /** Cada hora la llama la base, con su propia llave. */
  app.get('/v1/notifications/tick', async (request, reply) => {
    const key = request.headers['x-nudge-key'];
    const { data } = typeof key === 'string' && key.length === 64 ? await requireSupabase().rpc('nudge_key_ok', { p_key: key }) : { data: false };
    if (data !== true) return reply.code(401).send({ code: 'UNAUTHORIZED' });
    const [sent, told] = await Promise.all([sendNudges(), remindPro().catch((error: Error) => { request.log.warn({ error }, 'No salieron los recordatorios de citas.'); return 0; })]);
    return { sent, told };
  });

  app.post('/v1/notifications/opened', async (request) => {
    const { userId } = await requireUser(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.body);
    if (await allowPersistentRequest(`nudge-open:${userId}`, 30)) await requireSupabase().rpc('nudge_opened', { p_user: userId, p_id: id });
    return { saved: true };
  });

  app.post('/v1/notifications/test', async (request, reply) => {
    const { userId } = await requireUser(request);
    if (!await allowPersistentRequest(`push-test:${userId}`, 3)) return reply.code(429).send({ code: 'RATE_LIMITED', message: 'Espera un momento antes de enviar otra prueba.' });
    if (!apnsConfigured()) return reply.code(503).send({ code: 'APNS_NOT_CONFIGURED', message: 'Falta configurar la llave APNs en el servidor.' });
    const devices = await notificationDevicesForUser(userId);
    const results = await Promise.all(devices.map(async (device) => {
      const result = await sendApplePush({ token: device.token, environment: device.environment, title: 'VITAMATE está listo', body: 'Tus recordatorios y VITACOACH pueden acompañarte durante el día.', path: '/recordatorios' });
      if (result.status === 410 || result.reason === 'BadDeviceToken' || result.reason === 'Unregistered') await deactivateNotificationDevice(device.id);
      return result;
    }));
    return { sent: results.filter((result) => result.status === 200).length, attempted: results.length };
  });
}

