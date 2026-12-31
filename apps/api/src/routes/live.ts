import type { FastifyInstance, FastifyRequest } from 'fastify';
import { LIVE_COMMENT, LIVE_DIRECT_LIMIT, LIVE_PRODUCTS, LIVE_TITLE, type LiveCard, type LiveState, type LiveSummary, type ShopCard, type SocialPerson } from '@vitamate/domain';
import { z } from 'zod';
import { callSocial } from '../repositories/socialRepository.js';
import { callServers } from '../services/callServers.js';
import { answerLive, mediaNetwork, publishLive, watchLive, type Published } from '../services/liveMedia.js';
import { withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';
import { requireSupabase } from '../services/supabase.js';
import { callSignalSchema } from './calls.js';
import { id, socialMember } from './social.js';

const products = z.array(id).max(LIVE_PRODUCTS).refine((list) => new Set(list).size === list.length);
export const liveStartSchema = z.object({ id, title: z.string().trim().max(LIVE_TITLE), audience: z.enum(['everyone', 'followers', 'friends', 'close']), products: products.default([]) }).strict();
export const liveSignalsSchema = z.object({ to: id.nullable().default(null), signals: z.array(callSignalSchema).min(1).max(40) }).strict();
const sdp = z.string().min(1).max(60_000);
export const liveMediaSchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('publish'), sdp, tracks: z.array(z.object({ mid: z.string().min(1).max(16), kind: z.enum(['audio', 'video']) }).strict()).min(1).max(2) }).strict(),
  z.object({ step: z.literal('watch') }).strict(),
  z.object({ step: z.literal('answer'), sdp }).strict(),
]);
interface Media { host: boolean; media: Published | null; session: string | null }

/** Transmisiones en vivo. La API sólo coordina: el video va de quien transmite a quien ve, cifrado, y no se guarda. */
export async function liveRoutes(app: FastifyInstance) {
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);

  app.get('/v1/live', async (request) => {
    const user = await socialMember(request, 'live-list', 120);
    const { shop } = z.object({ shop: z.enum(['0', '1']).default('0') }).parse(request.query);
    const rooms = await callSocial<Array<LiveCard & { cover?: string | null }>>('live_now', { p_user: user, p_shop: shop === '1' });
    // La portada viaja como foto para recibir su enlace temporal.
    return withPhotos({ rooms: rooms.map(({ cover, ...room }) => ({ ...room, photo: cover ?? null })) });
  });
  app.post('/v1/live', async (request) => {
    const user = await socialMember(request, 'live-start', 20);
    const live = liveStartSchema.parse(request.body);
    const room = await callSocial<LiveCard>('live_start', { p_user: user, p_id: live.id, p_title: live.title, p_audience: live.audience, p_route: mediaNetwork() ? 'network' : 'direct', p_products: live.products });
    await notify(live.id).catch(() => undefined);
    return withPhotos(room);
  });
  app.get('/v1/live/servers', async (request) => { await socialMember(request, 'live-start', 60); return { servers: await callServers() }; });
  app.post('/v1/live/:id/join', async (request) => {
    const user = await socialMember(request, 'live-join', 60);
    const [room, servers] = await Promise.all([callSocial<LiveCard & { from: number }>('live_join', { p_user: user, p_id: param(request), p_limit: LIVE_DIRECT_LIMIT }), callServers()]);
    return { room: await withPhotos(room), servers };
  });
  app.get('/v1/live/:id', async (request) => {
    const user = await socialMember(request, 'live-check', 600);
    const { comments, signals } = z.object({ comments: z.coerce.number().int().min(0).default(0), signals: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    return withPhotos(await callSocial<LiveState>('live_state', { p_user: user, p_id: param(request), p_comments: comments, p_signals: signals }));
  });
  app.post('/v1/live/:id/signals', async (request) => {
    const user = await socialMember(request, 'live-check', 600);
    const { to, signals } = liveSignalsSchema.parse(request.body);
    await callSocial('live_send', { p_user: user, p_id: param(request), p_to: to, p_data: signals });
    return { sent: true };
  });
  app.post('/v1/live/:id/media', async (request) => {
    const user = await socialMember(request, 'live-join', 60);
    const room = param(request);
    const step = liveMediaSchema.parse(request.body);
    const { host, media, session } = await callSocial<Media>('live_media', { p_user: user, p_id: room });
    if (step.step === 'publish' && host) {
      const published = await publishLive(step.sdp, step.tracks);
      await callSocial('live_media', { p_user: user, p_id: room, p_media: published.media });
      return { answer: published.answer };
    }
    if (step.step === 'watch' && !host && media) {
      const watching = await watchLive(media);
      await callSocial('live_media', { p_user: user, p_id: room, p_session: watching.session });
      return { offer: watching.offer };
    }
    if (step.step === 'answer' && !host && session) { await answerLive(session, step.sdp); return { ready: true }; }
    throw Object.assign(new Error('La transmisión se está preparando.'), { statusCode: 409, code: 'LIVE_WAIT' });
  });
  app.post('/v1/live/:id/comments', async (request) => {
    const user = await socialMember(request, 'live-say', 240);
    const comment = z.object({ id, body: z.string().trim().min(1).max(LIVE_COMMENT) }).strict().parse(request.body);
    await callSocial('live_comment', { p_user: user, p_id: param(request), p_comment: comment.id, p_body: comment.body });
    return { sent: true };
  });
  app.delete('/v1/live/:id/comments/:comment', async (request) => {
    const user = await socialMember(request, 'live-say', 240);
    await callSocial('live_hide_comment', { p_user: user, p_id: param(request), p_comment: id.parse((request.params as { comment: string }).comment) });
    return { removed: true };
  });
  app.post('/v1/live/:id/hearts', async (request) => {
    const user = await socialMember(request, 'live-heart', 600);
    const { count } = z.object({ count: z.number().int().min(1).max(40) }).strict().parse(request.body);
    await callSocial('live_heart', { p_user: user, p_id: param(request), p_count: count });
    return { sent: true };
  });
  app.get('/v1/live/:id/products', async (request) => {
    const user = await socialMember(request, 'live-list', 120);
    return withPhotos({ products: await callSocial<ShopCard[]>('live_shelf', { p_user: user, p_id: param(request) }) });
  });
  app.put('/v1/live/:id/products', async (request) => {
    const user = await socialMember(request, 'live-say', 240);
    const list = z.object({ products }).strict().parse(request.body);
    await callSocial('live_set_products', { p_user: user, p_id: param(request), p_products: list.products });
    return withPhotos({ products: await callSocial<ShopCard[]>('live_shelf', { p_user: user, p_id: param(request) }) });
  });
  app.put('/v1/live/:id/pinned', async (request) => {
    const user = await socialMember(request, 'live-say', 240);
    const { product } = z.object({ product: id.nullable() }).strict().parse(request.body);
    await callSocial('live_pin', { p_user: user, p_id: param(request), p_product: product });
    return { saved: true };
  });
  app.post('/v1/live/:id/products/:product/open', async (request) => {
    const user = await socialMember(request, 'live-say', 240);
    await callSocial('live_open_product', { p_user: user, p_id: param(request), p_product: id.parse((request.params as { product: string }).product) });
    return { saved: true };
  });
  app.get('/v1/live/:id/people', async (request) => {
    const user = await socialMember(request, 'live-list', 120);
    return withPhotos({ people: await callSocial<SocialPerson[]>('live_people', { p_user: user, p_id: param(request) }) });
  });
  app.post('/v1/live/:id/remove', async (request) => {
    const user = await socialMember(request, 'live-say', 240);
    const { person } = z.object({ person: id }).strict().parse(request.body);
    await callSocial('live_remove', { p_user: user, p_id: param(request), p_person: person });
    return { removed: true };
  });
  app.post('/v1/live/:id/leave', async (request) => { const user = await socialMember(request, 'live-join', 60); await callSocial('live_leave', { p_user: user, p_id: param(request) }); return { left: true }; });
  app.post('/v1/live/:id/end', async (request): Promise<LiveSummary> => { const user = await socialMember(request, 'live-say', 240); return callSocial<LiveSummary>('live_end', { p_user: user, p_id: param(request) }); });
}

/** Avisa a quienes siguen a quien transmite. */
async function notify(room: string): Promise<void> {
  const { data } = await requireSupabase().from('social_notices').select('user_id').eq('kind', 'live').eq('entity', room).is('delivered_at', null).limit(1_000);
  await pushPending((data ?? []).map(({ user_id }: { user_id: string }) => user_id));
}
