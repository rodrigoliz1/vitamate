import { createHash, createPublicKey, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { GROUP_LIMIT, HIGHLIGHT_TITLE, MEET_GOALS, MEET_INTERESTS, MEET_LOOKING, REEL_PRODUCTS, REEL_SECONDS, shopRefusal, songLink, STORY_SECONDS, TAG_LIMIT, VOICE_SECONDS, type MeetGoal, type MeetInterest, type MeetLooking } from '@vitamate/domain';
import { z } from 'zod';
import { networkRepository as network } from '../repositories/networkRepository.js';
import { socialError } from '../repositories/socialRepository.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { confirmSealed, confirmVideo, fileLink, readFile, removePhotos, storePhoto, sealedTicket, sweepUnused, videoTicket, voiceTicket, withPhotos } from '../services/socialMedia.js';
import { searchSongs } from '../services/songSearch.js';
import { phoneNotice, pushPending, receiptOwner } from '../services/socialNotices.js';
import { assertRunCard, runCardSchema } from '../services/runShare.js';
import { assertSellable } from './shop.js';
import { id, socialMember, today, tooMany } from './social.js';

const text = (max: number) => z.string().transform((value) => value.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()).pipe(z.string().max(max));
const audience = z.enum(['followers', 'friends', 'close']);
const postAudience = z.enum(['everyone', 'followers', 'friends', 'close']);
const moment = z.string().datetime({ offset: true }).nullable().default(null);
const small = (max: number) => z.number().int().min(0).max(max);

export const cardSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('streak'), days: small(100_000) }),
  z.object({ kind: z.literal('week'), sessions: small(50), target: z.number().int().min(1).max(7) }),
  z.object({ kind: z.literal('workout'), title: z.string().trim().min(1).max(80), minutes: small(1_440), exercises: small(60) }),
  z.object({ kind: z.literal('trophy'), title: z.string().trim().min(1).max(80), detail: z.string().trim().max(120), icon: z.string().regex(/^[a-z_-]{1,30}$/i), tier: small(12) }),
  runCardSchema,
]);

const near = (limit: number) => z.number().finite().min(-limit).max(limit);
const placement = { x: near(3), y: near(3), scale: z.number().min(.05).max(12), rotation: near(3_600) };
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
export const stickerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mention'), userId: id, username: z.string().max(20), ...placement }),
  z.object({ type: z.literal('poll'), question: text(80).default(''), options: z.array(text(28).refine(Boolean)).min(2).max(4), ...placement }),
  z.object({ type: z.literal('question'), question: text(80).refine(Boolean), ...placement }),
  z.object({ type: z.literal('story'), storyId: id, open: z.enum(['full', 'author']).default('full'), width: z.number().min(50).max(1_080), height: z.number().min(50).max(1_920), ...placement }),
  z.object({ type: z.literal('post'), postId: id, width: z.number().min(50).max(1_080), height: z.number().min(50).max(1_920), ...placement }),
]);
const part = z.number().finite().min(0).max(1);
/** Una persona aparece una sola vez en toda la publicación. */
export const tagsSchema = z.array(z.object({ id, slot: z.number().int().min(0).max(3), x: part, y: part })).max(TAG_LIMIT).refine((tags) => new Set(tags.map((tag) => tag.id)).size === tags.length);
export const storyPeopleSchema = z.array(z.object({ id, hidden: z.boolean().default(true) })).max(TAG_LIMIT).refine((people) => new Set(people.map((person) => person.id)).size === people.length);
export const musicSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('track'), id: z.string().regex(/^[a-z0-9-]{2,60}$/), start: z.number().min(0).max(900), seconds: z.number().min(.3).max(REEL_SECONDS + 1) }),
  z.object({ kind: z.literal('song'), title: text(120).refine(Boolean), artist: text(120).refine(Boolean), link: z.string().max(400).transform((value, context) => songLink(value) ?? (context.addIssue({ code: 'custom', message: 'link' }), z.NEVER)) }),
]);
export const storyMediaSchema = (user: string) => {
  const file = (extension: string) => z.string().regex(new RegExp(`^${user}/[0-9a-f-]{36}\\.${extension}$`)).nullable().optional();
  return z.object({
    video: file('mp4'), overlay: file('png'), duration: z.number().min(.3).max(STORY_SECONDS + 1).optional(), start: z.number().min(0).max(600).optional(),
    muted: z.boolean().optional(), flip: z.boolean().optional(), filter: z.string().regex(/^[a-z]{1,20}$/).optional(),
    frame: z.object(placement).optional(), colors: z.tuple([color, color]).optional(), stickers: z.array(stickerSchema).max(7).optional(), music: musicSchema.nullable().optional(),
  }).refine(({ video, duration }) => !video || duration);
};

/** Sobre cerrado en el teléfono. Aquí sólo se revisa su forma: no hay con qué abrirlo. */
const base64 = (max: number) => z.string().max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const keyId = z.string().regex(/^[0-9a-f]{32}$/);
const ONCE_LINK_SECONDS = 600;
export const sealedSchema = z.object({
  v: z.literal(1), s: keyId, n: base64(64), i: base64(24), c: base64(40_000),
  w: z.record(keyId, z.object({ i: base64(24), k: base64(80) }).strict()).refine((copies) => { const { length } = Object.keys(copies); return length > 0 && length <= GROUP_LIMIT; }),
}).strict();
export const messageSchema = (user: string) => z.object({
  id, sealed: sealedSchema.nullable().default(null), files: z.array(z.string().regex(new RegExp(`^${user}/[0-9a-f-]{36}\\.bin$`))).max(11).default([]),
  once: z.boolean().default(false), temporary: z.boolean().default(false), replyTo: id.nullable().default(null),
  ref: z.object({ type: z.enum(['post', 'story']), id }).nullable().default(null),
}).refine(({ sealed, ref, files }) => sealed || (ref && !files.length));
/** Las versiones anteriores mandan el texto legible: se rechaza sin guardarlo y se les pide actualizar. */
function refusePlain(body: unknown): void {
  const { body: words, photo, voice } = (body ?? {}) as { body?: unknown; photo?: unknown; voice?: unknown };
  if (words || photo || voice) throw socialError({ message: 'SEAL_REQUIRED' });
}
/** La llave pública es un punto de P-256 y su nombre sale de ella: no se puede anunciar una con el nombre de otra. */
export const keySchema = z.object({
  id: keyId, public: base64(100), replace: z.boolean().default(false),
  backup: z.object({ v: z.literal(1), n: base64(64), i: base64(24), c: base64(600) }).strict(),
}).refine(({ id: name, public: value }) => {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length !== 65 || bytes[0] !== 4 || createHash('sha256').update(bytes).digest('hex').slice(0, 32) !== name) return false;
  try { createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: bytes.subarray(1, 33).toString('base64url'), y: bytes.subarray(33).toString('base64url') }, format: 'jwk' }); return true; } catch { return false; }
});

/** Nota de voz que subió la misma persona. */
export const voiceSchema = (user: string) => z.object({
  clip: z.string().regex(new RegExp(`^${user}/[0-9a-f-]{36}\\.(?:m4a|wav)$`)), seconds: z.number().min(.3).max(VOICE_SECONDS + 2), peaks: z.array(z.number().int().min(0).max(100)).min(1).max(80),
});
const oneOf = <T extends string>(values: Record<T, string>, max: number) => z.array(z.enum(Object.keys(values) as [T, ...T[]])).max(max).transform((items) => [...new Set(items)]);
export const meetSchema = z.object({
  birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value))).optional(),
  active: z.boolean(), showAge: z.boolean(), about: text(200),
  interests: oneOf<MeetInterest>(MEET_INTERESTS, 12), goals: oneOf<MeetGoal>(MEET_GOALS, 6), looking: oneOf<MeetLooking>(MEET_LOOKING, 5),
  // Se vuelve a redondear aquí: lo exacto nunca se guarda.
  zone: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).transform(({ lat, lng }) => ({ lat: Math.round(lat * 10) / 10, lng: Math.round(lng * 10) / 10 })).nullable().optional(),
});

export async function networkRoutes(app: FastifyInstance) {
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);
  /** Sólo se pueden usar fotos que subió la misma persona. */
  const own = (user: string) => z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/).refine((path) => path.startsWith(`${user}/`));

  /** Push para quien acaba de ser mencionado o etiquetado. Nunca hace fallar lo que ya se publicó. */
  const tell = async (user: string, entity: string) => pushPending(await network.told(user, entity).catch(() => []));

  const ownVideo = (user: string) => z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.mp4$/).refine((path) => path.startsWith(`${user}/`));

  app.post('/v1/social/media', { bodyLimit: 5_000_000 }, async (request) => {
    const user = await socialMember(request, 'media', 20);
    const { photo } = z.object({ photo: z.string().max(4_800_000) }).parse(request.body);
    return { path: await storePhoto(user, photo) };
  });
  app.post('/v1/social/media/video', { bodyLimit: 4_000_000 }, async (request) => {
    const user = await socialMember(request, 'video', 6);
    if (!await allowPersistentRequest(`social:video-day:${user}`, 30, 86_400_000)) throw Object.assign(new Error('Ya subiste muchos videos hoy. Inténtalo mañana.'), { statusCode: 429, code: 'RATE_LIMITED' });
    return videoTicket(user);
  });

  // Perfiles
  app.get('/v1/social/people/:id', async (request) => {
    const user = await socialMember(request, 'read');
    return withPhotos(await network.profile(user, param(request), today.parse((request.query as { today?: string }).today)));
  });
  app.put('/v1/social/profile', async (request) => {
    const user = await socialMember(request, 'profile', 20);
    const changes = z.object({ bio: text(160), avatar: own(user).nullable(), isOpen: z.boolean(), searchable: z.boolean(), quiet: z.array(z.enum(['messages', 'posts', 'challenges', 'people', 'shop', 'games'])).max(6), keepStories: z.boolean(), tagsFrom: z.enum(['everyone', 'known', 'nobody']), messagesFrom: z.enum(['everyone', 'known', 'nobody']) }).partial().parse(request.body);
    await removePhotos([await network.updateProfile(user, changes)]);
    return { saved: true };
  });
  app.get('/v1/social/people/:id/:kind', async (request) => {
    const user = await socialMember(request, 'read');
    const { kind } = z.object({ kind: z.enum(['followers', 'following']) }).parse(request.params);
    const { offset } = z.object({ offset: z.coerce.number().int().min(0).max(100_000).default(0) }).parse(request.query);
    return { people: await withPhotos(await network.connections(user, param(request), kind, offset)) };
  });
  app.put('/v1/social/follows/:id', async (request) => {
    const user = await socialMember(request, 'follow', 30);
    await network.follow(user, param(request), true);
    await pushPending([param(request)]);
    return { following: true };
  });
  app.delete('/v1/social/follows/:id', async (request) => {
    await network.follow(await socialMember(request, 'follow', 30), param(request), false);
    return { following: false };
  });
  app.delete('/v1/social/followers/:id', async (request) => {
    await network.removeFollower(await socialMember(request, 'follow', 30), param(request));
    return { removed: true };
  });
  app.get('/v1/social/search', async (request) => {
    const user = await socialMember(request, 'search', 40);
    const query = z.string().max(60).parse((request.query as { q?: string }).q ?? '').normalize('NFC').replace(/^@/, '').replace(/\s+/g, ' ').trim();
    if (!query) return { people: await withPhotos(await network.suggestions(user)) };
    return { people: query.length > 1 ? await withPhotos(await network.search(user, query)) : [] };
  });
  // Perfiles ya vistos, con sus datos de hoy.
  app.post('/v1/social/people', async (request) => {
    const user = await socialMember(request, 'search', 40);
    const { ids } = z.object({ ids: z.array(id).max(30) }).parse(request.body);
    return { people: ids.length ? await withPhotos(await network.people(user, ids)) : [] };
  });
  app.get('/v1/social/close', async (request) => ({ ids: await network.closeFriends(await socialMember(request, 'read')) }));
  app.put('/v1/social/close', async (request) => {
    const user = await socialMember(request, 'profile', 20);
    const { ids } = z.object({ ids: z.array(id).max(100) }).parse(request.body);
    await network.setCloseFriends(user, ids);
    return { saved: true };
  });
  app.post('/v1/social/verification', async (request) => {
    const user = await socialMember(request, 'verification', 5);
    const { reason, link } = z.object({ reason: text(500).refine((value) => value.length >= 20), link: z.string().url().max(300).regex(/^https?:/).nullable().default(null) }).parse(request.body);
    await network.requestVerification(user, reason, link);
    return { requested: true };
  });

  // Música
  app.get('/v1/social/tracks', async (request) => { await socialMember(request, 'read'); return { tracks: await withPhotos(await network.tracks()) }; });
  app.get('/v1/social/songs', async (request) => {
    await socialMember(request, 'songs', 30);
    const { q } = z.object({ q: text(80).refine((value) => value.length >= 2) }).parse(request.query);
    // Apple permite unas 20 consultas por minuto en total.
    return { songs: await searchSongs(q, () => allowPersistentRequest('songs:all', 18)) };
  });

  // Publicaciones
  app.get('/v1/social/posts', async (request) => {
    const user = await socialMember(request, 'read');
    const { author, before } = z.object({ author: id.nullable().default(null), before: moment }).parse(request.query);
    return { posts: await withPhotos(await network.feed(user, author, before)) };
  });
  app.post('/v1/social/posts', async (request) => {
    const user = await socialMember(request, 'post', 10);
    const post = z.object({ body: text(1_000).default(''), photos: z.array(own(user)).max(4).default([]), card: cardSchema.nullable().default(null), audience: postAudience, ratio: z.number().min(.5).max(2).nullable().default(null), video: ownVideo(user).nullable().default(null), videoSeconds: z.number().min(.3).max(REEL_SECONDS + 1).optional(), music: musicSchema.nullable().default(null), products: z.array(id).max(REEL_PRODUCTS).default([]).transform((items) => [...new Set(items)]), paidPromo: z.boolean().default(false), people: tagsSchema.default([]) })
      .refine(({ body, photos, card }) => body || photos.length || card)
      // El video siempre trae su portada y su duración, y nada más.
      .refine(({ video, photos, videoSeconds }) => !video || (photos.length === 1 && videoSeconds))
      .refine(({ people, photos }) => people.every(({ slot }) => slot < photos.length))
      .refine(({ products, video }) => !products.length || video).parse(request.body);
    post.card = assertRunCard(user, post.card);
    // Lo que promociona un producto sigue las mismas reglas que la tienda.
    if (post.products.length) assertSellable(post.body);
    if (post.video) await confirmVideo(post.video);
    const created = await network.createPost(user, post);
    await sweepUnused(user).catch(() => undefined);
    await tell(user, created.id);
    return withPhotos(created);
  });
  app.get('/v1/social/posts/:id', async (request) => withPhotos(await network.post(await socialMember(request, 'read'), param(request))));
  app.delete('/v1/social/posts/:id', async (request) => {
    await removePhotos(await network.deletePost(await socialMember(request, 'post', 20), param(request)));
    return { deleted: true };
  });
  app.put('/v1/social/posts/:id', async (request) => {
    const user = await socialMember(request, 'post', 20);
    const changes = z.object({ body: text(1_000), audience: postAudience, people: tagsSchema.nullable().default(null) }).parse(request.body);
    if (shopRefusal(changes.body) && (await network.post(user, param(request))).products) assertSellable(changes.body);
    const edited = await network.editPost(user, param(request), changes.body, changes.audience, changes.people);
    await tell(user, edited.id);
    return withPhotos(edited);
  });
  app.delete('/v1/social/posts/:id/tag', async (request) => {
    await network.untagPost(await socialMember(request, 'like', 90), param(request));
    return { removed: true };
  });
  app.get('/v1/social/mentionable', async (request) => {
    const user = await socialMember(request, 'mentionable', 90);
    const { q, tag } = z.object({ q: z.string().max(60).default(''), tag: z.enum(['0', '1']).default('0') }).parse(request.query);
    return { people: await withPhotos(await network.mentionable(user, q.normalize('NFC').replace(/^@/, '').trim(), tag === '1')) };
  });
  app.put('/v1/social/posts/:id/save', async (request) => {
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await network.savePost(await socialMember(request, 'like', 90), param(request), on);
    return { saved: on };
  });
  app.get('/v1/social/saved', async (request) => ({ posts: await withPhotos(await network.savedPosts(await socialMember(request, 'read'))) }));
  app.get('/v1/social/posts/:id/likes', async (request) => ({ people: await withPhotos(await network.likers(await socialMember(request, 'read'), param(request))) }));
  app.put('/v1/social/posts/:id/like', async (request) => {
    const { on, author } = z.object({ on: z.boolean(), author: id.optional() }).parse(request.body);
    await network.like(await socialMember(request, 'like', 90), param(request), on);
    if (on && author) await pushPending([author]);
    return { liked: on };
  });
  app.post('/v1/social/posts/:id/comments', async (request) => {
    const user = await socialMember(request, 'comment', 20);
    const { body, author, parentId, replyTo } = z.object({ body: text(500).refine(Boolean), author: id.optional(), parentId: id.nullable().default(null), replyTo: id.optional() }).parse(request.body);
    const comment = await network.comment(user, param(request), body, parentId);
    await pushPending([author, replyTo, ...await network.told(user, param(request)).catch(() => [])].filter((person): person is string => Boolean(person)));
    return withPhotos(comment);
  });
  app.delete('/v1/social/comments/:id', async (request) => {
    await network.deleteComment(await socialMember(request, 'comment', 30), param(request));
    return { deleted: true };
  });

  app.put('/v1/social/comments/:id/pin', async (request) => {
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    const author = await network.pinComment(await socialMember(request, 'comment', 30), param(request), on);
    if (author) await pushPending([author]);
    return { pinned: on };
  });
  app.put('/v1/social/comments/:id/like', async (request) => {
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    const author = await network.likeComment(await socialMember(request, 'like', 90), param(request), on);
    if (author) await pushPending([author]);
    return { liked: on };
  });

  // Historias
  app.get('/v1/social/stories', async (request) => ({ groups: await withPhotos(await network.stories(await socialMember(request, 'read'))) }));
  app.post('/v1/social/stories', async (request) => {
    const user = await socialMember(request, 'post', 10);
    const story = z.object({ photo: own(user).nullable().default(null), body: text(200).default(''), tone: small(5).default(0), audience, media: storyMediaSchema(user).nullable().default(null), people: storyPeopleSchema.default([]) }).refine(({ photo, body, media }) => photo || (body && !media)).parse(request.body);
    if (story.media?.video) await confirmVideo(story.media.video);
    const storyId = await network.createStory(user, story);
    await network.purgeStories(user).then(removePhotos).catch(() => undefined);
    await sweepUnused(user).catch(() => undefined);
    await tell(user, storyId);
    return { id: storyId };
  });
  app.get('/v1/social/stories/:id', async (request) => ({ group: await withPhotos(await network.story(await socialMember(request, 'read'), param(request))) }));
  app.put('/v1/social/stories/:id/people', async (request) => {
    const user = await socialMember(request, 'post', 20);
    const { people } = z.object({ people: storyPeopleSchema }).parse(request.body);
    const story = await network.mentionInStory(user, param(request), people);
    await tell(user, param(request));
    return { story: await withPhotos(story) };
  });
  app.delete('/v1/social/stories/:id/mention', async (request) => {
    await network.unmentionStory(await socialMember(request, 'like', 90), param(request));
    return { removed: true };
  });
  app.delete('/v1/social/stories/:id', async (request) => {
    await removePhotos(await network.deleteStory(await socialMember(request, 'post', 20), param(request)));
    return { deleted: true };
  });
  app.post('/v1/social/stories/:id/view', async (request) => {
    const user = await socialMember(request, 'story-view', 200);
    const { liked, author } = z.object({ liked: z.boolean().nullable().default(null), author: id.optional() }).parse(request.body ?? {});
    await network.seeStory(user, param(request), liked);
    if (liked && author) await pushPending([author]);
    return { seen: true };
  });
  app.post('/v1/social/stories/:id/answer', async (request) => {
    const user = await socialMember(request, 'message', 60);
    const answer = z.object({ sticker: small(9), choice: small(3).nullable().default(null), body: text(200).nullable().default(null), author: id }).parse(request.body);
    const results = await network.answerStory(user, param(request), answer.sticker, answer.choice, answer.body);
    await pushPending([answer.author]);
    return { results };
  });
  app.get('/v1/social/stories/:id/views', async (request) => ({ people: await withPhotos(await network.storyViewers(await socialMember(request, 'read'), param(request))) }));

  // Historias destacadas
  app.get('/v1/social/people/:id/highlights', async (request) => ({ items: await withPhotos(await network.highlights(await socialMember(request, 'read'), param(request))) }));
  app.get('/v1/social/highlights/:id', async (request) => withPhotos(await network.highlight(await socialMember(request, 'read'), param(request))));
  const highlightSchema = z.object({ title: text(HIGHLIGHT_TITLE).pipe(z.string().min(1)), stories: z.array(id).min(1).max(100).transform((items) => [...new Set(items)]), cover: id.nullable().default(null) });
  app.post('/v1/social/highlights', async (request) => {
    const user = await socialMember(request, 'post', 30);
    return { id: await network.saveHighlight(user, null, highlightSchema.parse(request.body)) };
  });
  app.put('/v1/social/highlights/:id', async (request) => {
    const user = await socialMember(request, 'post', 30);
    return { id: await network.saveHighlight(user, param(request), highlightSchema.parse(request.body)) };
  });
  app.delete('/v1/social/highlights/:id', async (request) => { await network.deleteHighlight(await socialMember(request, 'post', 30), param(request)); return { deleted: true }; });

  // Archivo: sólo lo ve quien lo hizo
  const archiveKind = z.enum(['stories', 'posts', 'moments']);
  app.put('/v1/social/posts/:id/archive', async (request) => {
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await network.archivePost(await socialMember(request, 'post', 30), param(request), on);
    return { archived: on };
  });
  app.put('/v1/social/stories/:id/archive', async (request) => {
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await network.archiveStory(await socialMember(request, 'post', 30), param(request), on);
    return { archived: on };
  });
  app.get('/v1/social/archive/:kind', async (request) => {
    const user = await socialMember(request, 'read');
    const { before } = z.object({ before: moment }).parse(request.query);
    return { items: await withPhotos(await network.archive(user, archiveKind.parse((request.params as { kind: string }).kind), before)) };
  });
  /** Sin `ids`, borra todo lo de ese apartado. */
  app.post('/v1/social/archive/:kind/delete', async (request) => {
    const user = await socialMember(request, 'archive-clear', 20);
    const { ids } = z.object({ ids: z.array(id).min(1).max(200).nullable() }).parse(request.body);
    const kind = archiveKind.parse((request.params as { kind: string }).kind);
    for (let turn = 0; turn < 10; turn += 1) {
      const { files, more } = await network.clearArchive(user, kind, ids);
      await removePhotos(files);
      if (!more) return { more: false };
    }
    return { more: true };
  });

  // Momentos del día
  app.get('/v1/social/moments', async (request) => withPhotos(await network.moments(await socialMember(request, 'read'), today.parse((request.query as { today?: string }).today))));
  app.post('/v1/social/moments', async (request) => {
    const user = await socialMember(request, 'post', 10);
    const created = z.object({ day: today, photo: own(user), front: own(user).nullable().default(null), body: text(140).default(''), audience: z.enum(['friends', 'close']).default('friends'), late: small(1_440).nullable().default(null) }).parse(request.body);
    return withPhotos(await network.createMoment(user, created));
  });
  app.delete('/v1/social/moments/:id', async (request) => {
    await removePhotos(await network.deleteMoment(await socialMember(request, 'post', 20), param(request)));
    return { deleted: true };
  });
  app.put('/v1/social/moments/:id/reaction', async (request) => {
    const { kind } = z.object({ kind: z.enum(['heart', 'strong', 'fire', 'like', 'happy']).nullable() }).parse(request.body);
    const author = await network.reactMoment(await socialMember(request, 'like', 90), param(request), kind);
    if (author) await pushPending([author]);
    return { saved: true };
  });

  // Llaves de los chats. La privada nunca llega: sólo la pública y una copia cerrada con el código de la persona.
  app.get('/v1/social/keys', async (request) => ({ key: await network.myKey(await socialMember(request, 'read')) }));
  app.put('/v1/social/keys', async (request) => {
    const user = await socialMember(request, 'keys', 6);
    const { id: name, public: value, backup, replace } = keySchema.parse(request.body);
    if (replace && !await allowPersistentRequest(`social:keys-day:${user}`, 5, 86_400_000)) throw tooMany();
    return { key: await network.setKey(user, name, value, backup, replace) };
  });
  app.get('/v1/social/chats/:id/keys', async (request) => ({ keys: await network.chatKeys(await socialMember(request, 'chat', 120), param(request)) }));
  app.post('/v1/social/media/sealed', async (request) => {
    const user = await socialMember(request, 'sealed', 60);
    if (!await allowPersistentRequest(`social:sealed-day:${user}`, 600, 86_400_000)) throw tooMany();
    if (Math.random() < .05) await sweepUnused(user).catch(() => undefined);
    return sealedTicket(user);
  });
  // Lo escrito antes del cifrado, para que el teléfono de su autor lo cierre.
  app.get('/v1/social/messages/plain', async (request) => ({ messages: await withPhotos(await network.plainMessages(await socialMember(request, 'chat', 120))) }));
  app.put('/v1/social/messages/:id/seal', async (request) => {
    const user = await socialMember(request, 'seal', 90);
    const { sealed, files } = z.object({ sealed: sealedSchema, files: z.array(z.string().regex(new RegExp(`^${user}/[0-9a-f-]{36}\\.bin$`))).max(11) }).parse(request.body);
    if (files.length) await confirmSealed(files);
    await removePhotos(await network.sealMessage(user, param(request), sealed, files));
    return { sealed: true };
  });

  // Mensajes
  app.get('/v1/social/chats', async (request) => {
    const user = await socialMember(request, 'read');
    const [chats] = await Promise.all([network.chats(user), network.receive(user), network.purgeTemporary().then(removePhotos).catch(() => undefined)]);
    return { chats: await withPhotos(chats) };
  });
  // Mensajes de quien todavía no es amigo: se leen sin que se entere y se aceptan o se rechazan.
  app.get('/v1/social/chats/requests', async (request) => ({ chats: await withPhotos(await network.chats(await socialMember(request, 'read'), true)) }));
  app.put('/v1/social/chats/:id/request', async (request) => {
    const user = await socialMember(request, 'chat', 120);
    const { accept } = z.object({ accept: z.boolean() }).parse(request.body);
    await network.answerChat(user, param(request), accept);
    return { accepted: accept };
  });
  app.get('/v1/social/chats/:id', async (request) => {
    const user = await socialMember(request, 'chat', 120);
    const { before } = z.object({ before: moment }).parse(request.query);
    return withPhotos(await network.chat(user, param(request), before));
  });
  app.post('/v1/social/chats/:id/messages', async (request) => {
    const user = await socialMember(request, 'message', 60);
    refusePlain(request.body);
    const message = messageSchema(user).parse(request.body);
    if (message.files.length) await confirmSealed(message.files);
    const other = param(request);
    const sent = await network.send(user, other, message);
    await pushPending(await network.chatPeople(user, other));
    return withPhotos(sent);
  });
  app.put('/v1/social/messages/:id', async (request) => {
    const user = await socialMember(request, 'message', 60);
    refusePlain(request.body);
    const { sealed } = z.object({ sealed: sealedSchema }).parse(request.body);
    return withPhotos(await network.editMessage(user, param(request), sealed));
  });
  // La foto viaja en la respuesta y el archivo se borra: no queda un enlace que se pueda volver a abrir.
  app.post('/v1/social/messages/:id/open', async (request) => {
    const user = await socialMember(request, 'message', 60);
    const { link } = z.object({ link: z.boolean().default(false) }).parse(request.body ?? {});
    const path = await network.openOnce(user, param(request));
    // Un video no cabe en la respuesta: va por un enlace que vence en minutos, a un archivo cerrado que se borra en cuanto llega.
    if (link) return { url: await fileLink(path, ONCE_LINK_SECONDS).catch(() => fileLink(path, ONCE_LINK_SECONDS)), path };
    // Ya quedó marcada como abierta: un tropiezo del almacén no debe costarle la foto.
    const bytes = await readFile(path).catch(() => readFile(path));
    await removePhotos([path]);
    return { file: bytes.toString('base64') };
  });
  // Ya lo tiene en su teléfono. Sólo se borra lo que ningún mensaje usa; si este aviso no llega, lo recoge la limpieza diaria.
  app.post('/v1/social/messages/:id/opened', async (request) => {
    await socialMember(request, 'message', 60);
    const { path } = z.object({ path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.bin$/) }).parse(request.body);
    await removePhotos(await network.unusedFiles(path.split('/')[0], [path]));
    return { removed: true };
  });
  // Espacio temporal: aparte del chat normal, 24 horas, y cada persona vacía lo suyo.
  app.get('/v1/social/chats/:id/temporary', async (request) => withPhotos(await network.temporaryChat(await socialMember(request, 'chat', 120), param(request))));
  app.post('/v1/social/chats/:id/temporary/read', async (request) => {
    const { at } = z.object({ at: z.string().datetime({ offset: true }) }).parse(request.body);
    await network.readTemporary(await socialMember(request, 'chat', 120), param(request), at);
    return { read: true };
  });
  app.delete('/v1/social/chats/:id/temporary', async (request) => {
    await removePhotos(await network.clearTemporary(await socialMember(request, 'chat', 120), param(request)));
    return { cleared: true };
  });
  // Estas dos sólo existen para versiones anteriores de la app; en la base ya no hacen nada.
  app.put('/v1/social/chats/:id/temporary', async (request) => {
    const user = await socialMember(request, 'chat', 120);
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await network.setTemporary(user, param(request), on);
    if (!on) await removePhotos(await network.leaveChat(user, param(request)));
    return { temporary: on };
  });
  app.post('/v1/social/chats/:id/leave', async (request) => {
    await removePhotos(await network.leaveChat(await socialMember(request, 'chat', 120), param(request)));
    return { left: true };
  });
  app.post('/v1/social/media/voice', async (request) => {
    const user = await socialMember(request, 'voice', 30);
    // Quien sólo conversa también deja archivos sueltos; se revisan de vez en cuando.
    if (Math.random() < .05) await sweepUnused(user).catch(() => undefined);
    return voiceTicket(user, z.object({ kind: z.enum(['m4a', 'wav']) }).parse(request.body).kind);
  });

  // Grupos
  const groupName = text(50).refine(Boolean);
  const people = z.array(id).min(1).max(GROUP_LIMIT - 1);
  app.post('/v1/social/groups', async (request) => {
    const user = await socialMember(request, 'group', 10);
    const group = z.object({ name: groupName, photo: own(user).nullable().default(null), people }).parse(request.body);
    return { id: await network.createGroup(user, group.name, group.photo, group.people) };
  });
  app.put('/v1/social/groups/:id', async (request) => {
    const user = await socialMember(request, 'group', 10);
    const changes = z.object({ name: groupName, photo: own(user).nullable() }).partial().parse(request.body);
    await removePhotos([await network.editGroup(user, param(request), changes)]);
    return { saved: true };
  });
  app.post('/v1/social/groups/:id/members', async (request) => {
    const user = await socialMember(request, 'group', 10);
    await network.addToGroup(user, param(request), z.object({ people }).parse(request.body).people);
    return { added: true };
  });
  const member = (request: FastifyRequest) => id.parse((request.params as { person: string }).person);
  app.delete('/v1/social/groups/:id/members/:person', async (request) => { await network.removeFromGroup(await socialMember(request, 'chat', 120), param(request), member(request)); return { removed: true }; });
  app.put('/v1/social/groups/:id/members/:person', async (request) => { await network.makeAdmin(await socialMember(request, 'chat', 120), param(request), member(request)); return { admin: true }; });

  // Reels
  app.post('/v1/social/reels', async (request) => {
    const user = await socialMember(request, 'read');
    const { skip, first } = z.object({ skip: z.array(id).max(300).default([]), first: id.nullable().default(null) }).parse(request.body ?? {});
    return { posts: await withPhotos(await network.reels(user, skip, first)) };
  });
  app.post('/v1/social/reels/:id/seen', async (request) => {
    const user = await socialMember(request, 'story-view', 200);
    const { seconds } = z.object({ seconds: z.number().min(0).max(3_600) }).parse(request.body);
    await network.reelSeen(user, param(request), seconds);
    return { seen: true };
  });
  app.post('/v1/social/reels/:id/product', async (request) => {
    const user = await socialMember(request, 'story-view', 200);
    const { product } = z.object({ product: id }).parse(request.body);
    await network.openProduct(user, param(request), product);
    return { opened: true };
  });
  app.post('/v1/social/hide/:id', async (request) => { await network.hide(await socialMember(request, 'like', 90), param(request)); return { hidden: true }; });

  // Conocer gente
  app.get('/v1/social/meet', async (request) => ({ profile: await network.meetMe(await socialMember(request, 'read')) }));
  app.put('/v1/social/meet', async (request) => {
    const user = await socialMember(request, 'profile', 20);
    const changes = meetSchema.parse(request.body);
    const profile = await network.saveMeet(user, changes);
    if (!profile) throw socialError({ message: 'MEET_ADULTS' });
    return { profile };
  });
  app.post('/v1/social/meet/people', async (request) => {
    const user = await socialMember(request, 'search', 40);
    const age = z.number().int().min(18).max(110).optional();
    const filters = z.object({ from: age, to: age, near: z.boolean().optional(), interest: z.enum(Object.keys(MEET_INTERESTS) as [MeetInterest, ...MeetInterest[]]).optional() }).parse(request.body ?? {});
    return { people: await withPhotos(await network.meetPeople(user, filters)) };
  });

  app.post('/v1/social/chats/:id/read', async (request) => {
    const { at } = z.object({ at: z.string().datetime({ offset: true }) }).parse(request.body);
    await network.readChat(await socialMember(request, 'chat', 120), param(request), at);
    return { read: true };
  });
  app.put('/v1/social/chats/:id', async (request) => {
    const options = z.object({ muted: z.boolean().optional(), clear: z.boolean().optional() }).parse(request.body);
    await network.chatOptions(await socialMember(request, 'chat', 120), param(request), options);
    return { saved: true };
  });
  app.put('/v1/social/messages/:id/reaction', async (request) => {
    const { kind } = z.object({ kind: z.enum(['heart', 'strong', 'fire', 'like', 'happy']).nullable() }).parse(request.body);
    await network.react(await socialMember(request, 'message', 60), param(request), kind);
    return { kind };
  });
  app.delete('/v1/social/messages/:id', async (request) => {
    await removePhotos(await network.deleteMessage(await socialMember(request, 'message', 60), param(request)));
    return { deleted: true };
  });
  // Sólo para quien lo pide: la otra persona lo conserva.
  app.post('/v1/social/messages/:id/hide', async (request) => {
    await network.hideMessage(await socialMember(request, 'message', 60), param(request));
    return { hidden: true };
  });
  // Lo avisa el iPhone al recibir la notificación, con la app cerrada y sin sesión a la mano.
  app.post('/v1/social/received', async (request) => {
    const { message } = z.object({ message: id }).parse(request.body);
    const owner = receiptOwner(request.headers['x-message-key'], message);
    if (!owner) throw Object.assign(new Error('Inicia sesión para continuar.'), { statusCode: 401, code: 'AUTH_REQUIRED' });
    if (!await allowPersistentRequest(`social:received:${owner}`, 120)) throw tooMany();
    await network.receiveMessage(owner, message);
    return { received: true };
  });

  // Avisos
  app.get('/v1/social/notices', async (request) => ({ notices: await withPhotos(await network.notices(await socialMember(request, 'read'))) }));
  app.post('/v1/social/notices/read', async (request) => { await network.readNotices(await socialMember(request, 'read')); return { read: true }; });
  app.delete('/v1/social/notices/:id', async (request) => { await network.deleteNotices(await socialMember(request, 'notices', 120), param(request), null); return { deleted: true }; });
  // Vaciar: hasta el más nuevo que la persona tenía a la vista.
  app.delete('/v1/social/notices', async (request) => {
    const { until } = z.object({ until: z.string().datetime({ offset: true }) }).parse(request.query);
    await network.deleteNotices(await socialMember(request, 'notices', 120), null, until);
    return { deleted: true };
  });
  app.post('/v1/social/notices/claim', async (request) => {
    const user = await socialMember(request, 'claim', 60);
    const [notices, counts] = await Promise.all([network.claimNotices(user, z.object({ lease: z.boolean().default(false) }).parse(request.body ?? {}).lease), network.counts(user), network.receive(user)]);
    return { notices: await withPhotos(notices), counts };
  });

  const shown = (request: FastifyRequest) => z.object({ ids: z.array(id).max(200) }).parse(request.body).ids;
  app.post('/v1/social/notices/shown', async (request) => { await network.shownNotices(await socialMember(request, 'claim', 60), shown(request)); return { shown: true }; });

  // El teléfono revisa la bandeja en segundo plano con una llave que sólo sirve para esto.
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const inboxHash = (request: FastifyRequest) => {
    const token = /^Inbox ([A-Za-z0-9_-]{43})$/.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw Object.assign(new Error('Inicia sesión para continuar.'), { statusCode: 401, code: 'AUTH_REQUIRED' });
    return hash(token);
  };
  app.post('/v1/social/inbox', async (request) => {
    const user = await socialMember(request, 'inbox-key', 10);
    const { english } = z.object({ english: z.boolean().default(false) }).parse(request.body ?? {});
    const token = randomBytes(32).toString('base64url');
    await network.registerInbox(user, hash(token), english);
    return { token };
  });
  app.get('/v1/social/inbox', async (request) => {
    const key = inboxHash(request);
    if (!await allowPersistentRequest(`social:inbox:${key.slice(0, 32)}`, 20)) throw tooMany();
    const owner = await network.inboxUser(key);
    if (!owner) throw Object.assign(new Error('Inicia sesión para continuar.'), { statusCode: 401, code: 'AUTH_REQUIRED' });
    const [notices, counts] = await Promise.all([network.claimNotices(owner.userId, request.headers['x-vitamate-confirm'] === '1'), network.counts(owner.userId), network.receive(owner.userId)]);
    return { notices: notices.map((notice) => phoneNotice(notice, owner.english)), badge: counts.notices + counts.chats };
  });
  app.post('/v1/social/inbox/shown', async (request) => {
    const key = inboxHash(request);
    if (!await allowPersistentRequest(`social:inbox:${key.slice(0, 32)}`, 20)) throw tooMany();
    const owner = await network.inboxUser(key);
    if (!owner) throw Object.assign(new Error('Inicia sesión para continuar.'), { statusCode: 401, code: 'AUTH_REQUIRED' });
    await network.shownNotices(owner.userId, shown(request));
    return { shown: true };
  });
  // Contestar desde la notificación, con la app cerrada. El mensaje ya viene cifrado: esta llave no alcanza para leer nada.
  const replier = async (request: FastifyRequest) => {
    const key = inboxHash(request);
    if (!await allowPersistentRequest(`social:reply:${key.slice(0, 32)}`, 30)) throw tooMany();
    const owner = await network.inboxUser(key);
    if (!owner) throw Object.assign(new Error('Inicia sesión para continuar.'), { statusCode: 401, code: 'AUTH_REQUIRED' });
    return owner.userId;
  };
  app.get('/v1/social/inbox/chats/:id/keys', async (request) => ({ keys: await network.chatKeys(await replier(request), param(request)) }));
  app.post('/v1/social/inbox/chats/:id/messages', async (request) => {
    const user = await replier(request), other = param(request);
    const { id: message, sealed, temporary } = z.object({ id, sealed: sealedSchema, temporary: z.boolean().default(false) }).strict().parse(request.body);
    const sent = await network.send(user, other, { id: message, sealed, files: [], once: false, temporary, replyTo: null, ref: null });
    // Quien contesta ya lo leyó.
    await (temporary ? network.readTemporary : network.readChat)(user, other, sent.createdAt).catch(() => undefined);
    await pushPending(await network.chatPeople(user, other));
    const counts = await network.counts(user);
    return { badge: counts.notices + counts.chats };
  });
  // Con la llave se borra sólo ésa; con la sesión, las de todos sus teléfonos.
  app.delete('/v1/social/inbox', async (request) => {
    if (request.headers.authorization?.startsWith('Inbox ')) await network.revokeInbox(inboxHash(request));
    else await network.revokeInboxes(await socialMember(request, 'inbox-key', 10));
    return { revoked: true };
  });

  app.post('/v1/social/reports', async (request) => {
    const user = await socialMember(request, 'report', 20);
    const { type, id: content, reason, evidence } = z.object({ type: z.enum(['post', 'comment', 'story', 'message', 'person', 'moment', 'live', 'run_segment', 'run_effort', 'run_club', 'run_event', 'run_note']), id, reason: z.enum(['harassment', 'spam', 'sexual', 'violence', 'self_harm', 'other']),
      evidence: z.object({ text: text(2_000).default(''), photos: z.array(own(user)).max(10).default([]) }).nullable().default(null) }).parse(request.body);
    await network.report(user, type, content, reason, type === 'message' ? evidence : null);
    return { reported: true };
  });
}
