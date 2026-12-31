import type { FastifyInstance } from 'fastify';
import type { HashtagInfo, SocialConnection, SocialPost, ShopCard } from '@vitamate/domain';
import { z } from 'zod';
import { callSocial } from '../repositories/socialRepository.js';
import { networkRepository as network } from '../repositories/networkRepository.js';
import { withPhotos } from '../services/socialMedia.js';
import { socialMember } from './social.js';

const clean = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').trim();
const asked = z.string().max(80).transform(clean);
const hashtag = z.string().max(60).transform((value) => clean(value).replace(/^#/, '')).refine((value) => /^[\p{L}\p{N}_]{1,40}$/u.test(value) && /[^0-9_]/.test(value), 'Ese hashtag no es válido.');
const nothing = { people: [] as SocialConnection[], tags: [] as HashtagInfo[], posts: [] as SocialPost[], products: [] as ShopCard[] };

/** Buscador de Social: cuentas, publicaciones, reels, hashtags y productos. Cada quien encuentra sólo lo que ya podía ver. */
export async function discoverRoutes(app: FastifyInstance) {
  const posts = (user: string, q: string, tag: string, kind: string, recent: boolean, offset: number) => callSocial<SocialPost[]>('social_find', { p_user: user, p_query: q, p_tag: tag, p_kind: kind, p_new: recent, p_offset: offset });

  app.get('/v1/social/discover', async (request) => {
    const user = await socialMember(request, 'discover', 60);
    const text = asked.parse((request.query as { q?: string }).q ?? '');
    const q = text.replace(/^[@#]/, '');
    if (q.length < 2) return nothing;
    const [people, tags, found, products] = await Promise.all([
      text.startsWith('#') ? [] : network.search(user, q),
      text.startsWith('@') ? [] : callSocial<HashtagInfo[]>('social_tag_list', { p_user: user, p_query: q }),
      text.startsWith('@') ? [] : posts(user, text.startsWith('#') ? '' : q, text.startsWith('#') ? q : '', 'all', false, 0),
      /^[@#]/.test(text) || q.length < 3 ? [] : callSocial<ShopCard[]>('shop_find', { p_user: user, p_filter: { q }, p_offset: 0 }),
    ]);
    return withPhotos({ people, tags, posts: found, products: products.slice(0, 10) });
  });
  app.get('/v1/social/find', async (request) => {
    const user = await socialMember(request, 'discover', 60);
    const { q, tag, kind, recent, offset } = z.object({ q: asked.default(''), tag: hashtag.optional(), kind: z.enum(['all', 'reels', 'posts']).default('all'), recent: z.enum(['1']).optional(), offset: z.coerce.number().int().min(0).max(2_000).default(0) }).parse(request.query);
    if (!tag && q.length < 2) return { posts: [] };
    return { posts: await withPhotos(await posts(user, q, tag ?? '', kind, Boolean(recent), offset)) };
  });
  app.get('/v1/social/tags', async (request) => {
    const user = await socialMember(request, 'tags', 90);
    return { tags: await callSocial<HashtagInfo[]>('social_tag_list', { p_user: user, p_query: asked.parse((request.query as { q?: string }).q ?? '') }) };
  });
  app.get('/v1/social/tags/:tag', async (request) => {
    const user = await socialMember(request, 'tags', 90);
    return callSocial<HashtagInfo>('social_tag', { p_user: user, p_tag: hashtag.parse((request.params as { tag: string }).tag) });
  });
  app.post('/v1/social/explore', async (request) => {
    const user = await socialMember(request, 'discover', 60);
    const { skip } = z.object({ skip: z.array(z.string().uuid()).max(400).default([]) }).parse(request.body ?? {});
    return { posts: await withPhotos(await callSocial<SocialPost[]>('social_explore', { p_user: user, p_skip: skip })) };
  });
}
