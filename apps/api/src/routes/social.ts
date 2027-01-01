import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isUsername, normalizeUsername } from '@vitamate/domain';
import { z } from 'zod';
import { socialRepository as social } from '../repositories/socialRepository.js';
import { requireUser } from '../services/auth.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { emailFriendRequest } from '../services/friendRequestEmail.js';
import { withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';

export const id = z.string().uuid();
const username = z.string().max(40).transform(normalizeUsername).refine(isUsername);
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => Number.isFinite(Date.parse(`${value}T00:00:00Z`)));
/** El día lo pone el teléfono (zona horaria), pero no puede alejarse del real. */
export const today = dayKey.refine((value) => Math.abs(Date.parse(`${value}T12:00:00Z`) - Date.now()) <= 36 * 3_600_000);
const count = (max: number) => z.number().int().min(0).max(max);

const activitySchema = z.object({
  from: dayKey, to: dayKey,
  streak: count(100_000), streakUntil: dayKey.nullable(),
  level: z.number().int().min(1).max(1_000), weeklyTarget: z.number().int().min(1).max(7),
  days: z.array(z.object({ day: dayKey, sessions: count(20), minutes: count(1_440), meals: count(100), active: z.boolean() })).max(46),
});

export const challengeSchema = z.object({
  mode: z.enum(['together', 'versus']),
  metric: z.enum(['plan', 'sessions', 'minutes', 'active_days', 'meal_days', 'run_km', 'run_days']),
  target: z.number().int().min(1).max(100_000).nullable(),
  days: z.union([z.literal(7), z.literal(14), z.literal(30)]),
  friendIds: z.array(id).min(1).max(9),
  today,
}).refine(({ mode, metric, target }) => mode === 'versus' || metric === 'plan' || target !== null);

export const tooMany = () => Object.assign(new Error('Vas muy rápido. Espera un momento e inténtalo de nuevo.'), { statusCode: 429, code: 'RATE_LIMITED' });

/** Quién llama, con límite por minuto y por tipo de acción. */
export async function socialMember(request: FastifyRequest, action: string, limit = 120): Promise<string> {
  const { userId } = await requireUser(request);
  if (!await allowPersistentRequest(`social:${action}:${userId}`, limit)) throw tooMany();
  return userId;
}

export async function socialRoutes(app: FastifyInstance) {
  const member = socialMember;
  const other = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);

  // Sin sesión: se elige antes de crear la cuenta. Sólo dice si está libre.
  app.get('/v1/social/username', async (request) => {
    if (!await allowPersistentRequest(`social:available:${request.ip}`, 40)) throw tooMany();
    const parsed = username.safeParse((request.query as { value?: string }).value ?? '');
    return { available: parsed.success && await social.available(parsed.data) };
  });
  app.put('/v1/social/username', async (request) => {
    const user = await member(request, 'username', 10);
    const body = z.object({ username }).parse(request.body);
    await social.setUsername(user, body.username);
    return { username: body.username };
  });

  app.get('/v1/social', async (request) => {
    const user = await member(request, 'read');
    return withPhotos(await social.overview(user, today.parse((request.query as { today?: string }).today)));
  });
  app.put('/v1/social/activity', async (request) => {
    const user = await member(request, 'activity', 30);
    await social.publish(user, activitySchema.parse(request.body));
    return { saved: true };
  });
  app.put('/v1/social/sharing', async (request) => {
    const user = await member(request, 'sharing', 20);
    const { sharing } = z.object({ sharing: z.boolean() }).parse(request.body);
    await social.setSharing(user, sharing);
    return { sharing };
  });
  app.put('/v1/social/email-notices', async (request) => {
    const user = await member(request, 'sharing', 20);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
    await social.setEmailNotices(user, enabled);
    return { enabled };
  });

  app.post('/v1/social/friends', async (request) => {
    const user = await member(request, 'request', 15);
    const body = z.object({ username }).parse(request.body);
    const { status, userId, isNew } = await social.request(user, body.username);
    if (isNew) await Promise.all([
      pushPending([userId]),
      status === 'pending' ? emailFriendRequest(user, userId) : undefined,
    ]);
    return { status };
  });
  app.get('/v1/social/requests/:id', async (request) => {
    const user = await member(request, 'read');
    return withPhotos(await social.requestCard(user, other(request), today.parse((request.query as { today?: string }).today)));
  });
  app.post('/v1/social/friends/:id/accept', async (request) => {
    const user = await member(request, 'friends');
    await social.accept(user, other(request));
    await pushPending([other(request)]);
    return { accepted: true };
  });
  app.delete('/v1/social/friends/:id', async (request) => {
    await social.remove(await member(request, 'friends'), other(request));
    return { removed: true };
  });
  app.post('/v1/social/blocks/:id', async (request) => {
    const user = await member(request, 'friends');
    const { reason } = z.object({ reason: z.enum(['username', 'harassment', 'other']).nullable().default(null) }).parse(request.body ?? {});
    await social.block(user, other(request), reason);
    return { blocked: true };
  });
  app.delete('/v1/social/blocks/:id', async (request) => {
    await social.unblock(await member(request, 'friends'), other(request));
    return { blocked: false };
  });

  app.post('/v1/social/friends/:id/cheers', async (request) => {
    const user = await member(request, 'cheer', 20);
    const { kind } = z.object({ kind: z.enum(['great', 'streak', 'train', 'steady', 'congrats', 'rest']) }).parse(request.body);
    await social.cheer(user, other(request), kind);
    await pushPending([other(request)]);
    return { sent: true };
  });
  app.post('/v1/social/cheers/read', async (request) => {
    await social.readCheers(await member(request, 'read'));
    return { read: true };
  });

  app.post('/v1/social/challenges', async (request) => {
    const user = await member(request, 'challenge', 10);
    const { today: day, ...challenge } = challengeSchema.parse(request.body);
    const challengeId = await social.createChallenge(user, challenge, day);
    await pushPending(challenge.friendIds);
    return { id: challengeId };
  });
  app.post('/v1/social/challenges/:id/join', async (request) => {
    const user = await member(request, 'challenge-answer', 20);
    await social.joinChallenge(user, other(request), today.parse((request.body as { today?: string } | undefined)?.today));
    const { creator } = z.object({ creator: id.optional() }).parse(request.body ?? {});
    if (creator) await pushPending([creator]);
    return { joined: true };
  });
  app.delete('/v1/social/challenges/:id/membership', async (request) => {
    await social.leaveChallenge(await member(request, 'challenge-answer', 20), other(request));
    return { left: true };
  });
}
