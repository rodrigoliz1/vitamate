import type { ModerationItem, ShopCase, StaffPerson, StaffState } from '@vitamate/domain';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { callSocial as call } from '../repositories/socialRepository.js';
import { removePhotos, withPhotos } from '../services/socialMedia.js';
import { settleMoney, shopReadiness } from '../services/shopMoney.js';
import { pushPending } from '../services/socialNotices.js';
import { id, socialMember } from './social.js';

/** Lo revisan personas, no un programa. Los permisos y el registro de cada decisión viven en la base (migración 0033). */
export async function moderationRoutes(app: FastifyInstance) {
  const type = z.enum(['post', 'comment', 'story', 'moment', 'message', 'person', 'product', 'question', 'ad', 'live', 'username', 'run_segment', 'run_effort', 'run_club', 'run_event', 'run_note']);
  const before = z.string().datetime({ offset: true }).nullable().default(null);

  app.get('/v1/moderation', async (request) => ({ me: await call<StaffState | null>('social_staff_me', { p_user: await socialMember(request, 'read') }) }));
  app.get('/v1/moderation/items', async (request) => {
    const user = await socialMember(request, 'moderation', 60);
    const query = z.object({ list: z.enum(['open', 'closed', 'recent']), before }).parse(request.query);
    const items = await (query.list === 'recent' ? call<ModerationItem[]>('social_staff_recent', { p_user: user, p_before: query.before })
      : call<ModerationItem[]>('social_staff_reports', { p_user: user, p_closed: query.list === 'closed', p_before: query.before }));
    return { items: await withPhotos(items) };
  });
  app.get('/v1/moderation/orders', async (request) => ({ cases: await withPhotos(await call<ShopCase[]>('shop_staff_cases', { p_user: await socialMember(request, 'moderation', 60) })) }));
  app.post('/v1/moderation/orders/:id', async (request) => {
    const user = await socialMember(request, 'moderation', 60);
    const { refund } = z.object({ refund: z.boolean() }).parse(request.body);
    const people = await call<string[]>('shop_staff_resolve', { p_user: user, p_id: id.parse((request.params as { id: string }).id), p_refund: refund });
    await settleMoney().catch((error: unknown) => request.log.warn({ err: error }, 'shop money sweep failed'));
    await pushPending(people);
    return { saved: true };
  });
  app.get('/v1/moderation/payments', async (request) => {
    const me = await call<StaffState | null>('social_staff_me', { p_user: await socialMember(request, 'moderation', 60) });
    if (!me?.owner) throw Object.assign(new Error('Esta sección es sólo para quien administra.'), { statusCode: 403, code: 'STAFF_ONLY' });
    return { ready: await shopReadiness() };
  });
  app.post('/v1/moderation/close', async (request) => {
    const user = await socialMember(request, 'moderation', 60);
    const body = z.object({ type, id, remove: z.boolean() }).parse(request.body);
    await removePhotos(await call<string[]>('social_staff_close', { p_user: user, p_type: body.type, p_id: body.id, p_remove: body.remove }));
    return { closed: true };
  });
  app.post('/v1/moderation/suspend', async (request) => {
    const user = await socialMember(request, 'moderation', 60);
    const body = z.object({ person: id, days: z.number().int().min(0).max(365).nullable(), note: z.string().trim().max(300).default('') }).parse(request.body);
    await call('social_staff_suspend', { p_user: user, p_person: body.person, p_days: body.days, p_note: body.note });
    return { saved: true };
  });
  app.get('/v1/moderation/staff', async (request) => ({ people: await withPhotos(await call<StaffPerson[]>('social_staff_list', { p_user: await socialMember(request, 'moderation', 60) })) }));
  app.put('/v1/moderation/staff', async (request) => {
    const user = await socialMember(request, 'moderation', 60);
    const body = z.object({ username: z.string().trim().toLowerCase().max(40).transform((value) => value.replace(/^@/, '')), on: z.boolean() }).parse(request.body);
    await call('social_staff_set', { p_user: user, p_username: body.username, p_on: body.on });
    return { saved: true };
  });
}
