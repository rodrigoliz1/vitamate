import assert from 'node:assert/strict';
import test from 'node:test';
import { isSocialPath, mergeMessages, noticePath, noticeText, splitMentions, threadComments, timeAgo, type ChatMessage, type SocialNotice } from '@vitamate/domain';
import { buildApp } from '../src/app.js';
import { cardSchema, meetSchema, musicSchema, storyMediaSchema, voiceSchema } from '../src/routes/network.js';
import { decodePhoto, withPhotos } from '../src/services/socialMedia.js';
import { readSongs } from '../src/services/songSearch.js';
import { phoneNotice } from '../src/services/socialNotices.js';

const id = '00000000-0000-4000-8000-000000000001';

test('perfiles, publicaciones, historias, mensajes y avisos exigen sesión', async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of [
    ['POST', '/v1/social/media'], ['GET', `/v1/social/people/${id}`], ['PUT', '/v1/social/profile'], ['GET', `/v1/social/people/${id}/followers`], ['PUT', `/v1/social/follows/${id}`], ['DELETE', `/v1/social/follows/${id}`], ['DELETE', `/v1/social/followers/${id}`], ['GET', '/v1/social/search?q=ana'],
    ['GET', '/v1/social/posts'], ['POST', '/v1/social/posts'], ['GET', `/v1/social/posts/${id}`], ['DELETE', `/v1/social/posts/${id}`], ['GET', `/v1/social/posts/${id}/likes`], ['PUT', `/v1/social/posts/${id}/like`], ['POST', `/v1/social/posts/${id}/comments`], ['DELETE', `/v1/social/comments/${id}`], ['PUT', `/v1/social/comments/${id}/like`], ['PUT', `/v1/social/comments/${id}/pin`], ['POST', `/v1/social/reels/${id}/product`], ['GET', `/v1/shop/products/${id}/reels`], ['PUT', `/v1/social/posts/${id}`], ['PUT', `/v1/social/posts/${id}/save`], ['GET', '/v1/social/saved'], ['POST', '/v1/social/media/video'], ['POST', `/v1/social/stories/${id}/answer`],
    ['GET', '/v1/social/search?q=ana'], ['POST', '/v1/social/people'], ['GET', '/v1/social/close'], ['PUT', '/v1/social/close'], ['POST', '/v1/social/verification'], ['POST', '/v1/social/media/video'],
    ['DELETE', `/v1/social/posts/${id}/tag`], ['GET', '/v1/social/mentionable?q=ana&tag=1'], ['GET', `/v1/social/stories/${id}`], ['PUT', `/v1/social/stories/${id}/people`], ['DELETE', `/v1/social/stories/${id}/mention`], ['GET', '/v1/app/version?build=44'], ['GET', `/v1/coach/reply/${id}`],
    ['GET', '/v1/social/tracks'], ['GET', '/v1/social/songs?q=ana'], ['GET', '/v1/social/stories'], ['POST', '/v1/social/stories'], ['DELETE', `/v1/social/stories/${id}`], ['POST', `/v1/social/stories/${id}/view`], ['GET', `/v1/social/stories/${id}/views`],
    ['GET', '/v1/social/chats'], ['GET', `/v1/social/chats/${id}`], ['POST', `/v1/social/chats/${id}/messages`], ['POST', `/v1/social/chats/${id}/read`], ['PUT', `/v1/social/chats/${id}`], ['PUT', `/v1/social/messages/${id}/reaction`], ['DELETE', `/v1/social/messages/${id}`],
    ['PUT', `/v1/social/messages/${id}`], ['POST', `/v1/social/messages/${id}/open`], ['POST', `/v1/social/messages/${id}/opened`], ['PUT', `/v1/social/chats/${id}/temporary`], ['POST', `/v1/social/chats/${id}/leave`], ['POST', '/v1/social/media/voice'],
    ['POST', '/v1/social/groups'], ['PUT', `/v1/social/groups/${id}`], ['POST', `/v1/social/groups/${id}/members`], ['DELETE', `/v1/social/groups/${id}/members/${id}`], ['PUT', `/v1/social/groups/${id}/members/${id}`],
    ['POST', '/v1/social/reels'], ['POST', `/v1/social/reels/${id}/seen`], ['POST', `/v1/social/hide/${id}`], ['GET', '/v1/social/meet'], ['PUT', '/v1/social/meet'], ['POST', '/v1/social/meet/people'],
    ['GET', '/v1/social/keys'], ['PUT', '/v1/social/keys'], ['GET', `/v1/social/chats/${id}/keys`], ['POST', '/v1/social/media/sealed'], ['GET', '/v1/social/messages/plain'], ['PUT', `/v1/social/messages/${id}/seal`],
    ['GET', '/v1/moderation'], ['GET', '/v1/moderation/items?list=open'], ['POST', '/v1/moderation/close'], ['POST', '/v1/moderation/suspend'], ['GET', '/v1/moderation/staff'], ['PUT', '/v1/moderation/staff'],
    ['POST', '/v1/coach/voice'], ['POST', '/v1/coach/voice/link'],
    ['GET', '/v1/social/notices'], ['POST', '/v1/social/notices/read'], ['POST', '/v1/social/notices/claim'], ['POST', '/v1/social/notices/shown'], ['POST', '/v1/social/inbox/shown'], ['POST', '/v1/social/inbox'], ['GET', '/v1/social/inbox'], ['DELETE', '/v1/social/inbox'], ['POST', '/v1/social/reports'], ['DELETE', '/v1/coach/messages'],
  ] as const) {
    const needsBody = method === 'POST' || method === 'PUT';
    const response = await app.inject({ method, url, ...(needsBody ? { payload: { on: true, body: 'x', author: id, kind: null, at: new Date().toISOString() } } : {}) });
    assert.equal(response.statusCode, 401, `${method} ${url}`);
  }
  await app.close();
});

test('la llave de avisos no sirve si no tiene su forma exacta', async () => {
  const app = await buildApp({ logger: false });
  assert.equal((await app.inject({ method: 'GET', url: '/v1/social/inbox', headers: { authorization: 'Inbox corta' } })).statusCode, 401);
  assert.equal((await app.inject({ method: 'GET', url: '/v1/social/inbox', headers: { authorization: `Bearer ${'a'.repeat(43)}` } })).statusCode, 401);
  await app.close();
});

test('sólo se aceptan fotos JPEG de verdad', () => {
  assert.throws(() => decodePhoto('data:image/svg+xml;base64,PHN2Zz4='));
  assert.throws(() => decodePhoto(`data:image/jpeg;base64,${Buffer.from('<script>'.repeat(40)).toString('base64')}`));
  assert.equal(decodePhoto(`data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]).toString('base64')}`).length, 203);
});

test('una ruta de foto con forma rara nunca sale al teléfono', async () => {
  assert.deepEqual(await withPhotos({ avatar: 'https://malo.example/x.png', nested: [{ photos: ['../../secreto'] }], body: 'x' }), { avatar: null, nested: [{ photos: [] }], body: 'x' });
});

test('una tarjeta no admite peso ni otros datos', () => {
  assert.equal(cardSchema.safeParse({ kind: 'weight', kg: 80 }).success, false);
  assert.deepEqual(cardSchema.parse({ kind: 'streak', days: 4, weightKg: 80 }), { kind: 'streak', days: 4 });
});

const notice = (kind: SocialNotice['kind'], extra: string | null = null): SocialNotice => ({ id, kind, extra, entity: id, actor: { id, name: 'Ana', username: 'ana' }, createdAt: '', read: false });

test('nadie puede hacer pasar su tarjeta por una guía oficial', () => {
  assert.equal(cardSchema.safeParse({ kind: 'guide', tone: 'lime', title: 'VITAMATE regala dinero' }).success, false);
  assert.equal(cardSchema.safeParse({ type: 'guide', kind: 'guide', title: 'x', en: {} }).success, false);
});

test('cada aviso dice qué pasó y abre su pantalla', () => {
  assert.deepEqual(phoneNotice(notice('message', '¿Entrenamos?'), false), { id, title: 'Ana', body: '¿Entrenamos?', path: `/social/mensajes/${id}`, thread: `chat.${id}`, chat: id, temporary: false });
  assert.equal(noticeText(notice('message', '#photo'), true), 'Sent you a photo');
  assert.equal(noticeText(notice('cheer', 'streak'), false), '¡No sueltes la racha!');
  for (const kind of ['request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined'] as const) assert.equal(isSocialPath(noticePath(notice(kind))), true, kind);
  assert.equal(isSocialPath('/social/mensajes/../../ajustes'), false);
  assert.equal(isSocialPath('https://malo.example'), false);
});

test('los mensajes se unen sin repetirse y en orden', () => {
  const message = (n: number, at: string): ChatMessage => ({ id: String(n), mine: true, createdAt: at, deleted: false });
  const merged = mergeMessages([message(2, '2026-01-01T00:02:00+00:00')], [message(1, '2026-01-01T00:01:00Z'), { ...message(2, '2026-01-01T00:02:00Z'), deleted: true }]);
  assert.deepEqual(merged.map(({ id: key, deleted }) => [key, deleted]), [['1', false], ['2', true]]);
  assert.equal(timeAgo(new Date(Date.now() - 3 * 3_600_000).toISOString(), false), '3 h');
});

test('una historia sólo usa archivos propios y elementos con forma conocida', () => {
  const schema = storyMediaSchema(id);
  const mine = `${id}/${id}`;
  const place = { x: .5, y: .5, scale: 1, rotation: 0 };
  assert.equal(schema.safeParse({ video: `${mine}.mp4`, overlay: `${mine}.png`, duration: 12, stickers: [{ type: 'poll', question: '¿Va?', options: ['Sí', 'No'], ...place }] }).success, true);
  assert.equal(schema.safeParse({ video: `${mine}.mp4` }).success, false, 'sin duración');
  assert.equal(schema.safeParse({ video: `20000000-0000-4000-8000-000000000001/${id}.mp4`, duration: 5 }).success, false, 'de otra persona');
  assert.equal(schema.safeParse({ video: `${mine}.jpg`, duration: 5 }).success, false);
  assert.equal(schema.safeParse({ stickers: [{ type: 'poll', question: '', options: ['Una'], ...place }] }).success, false);
  assert.equal(schema.safeParse({ stickers: [{ type: 'link', url: 'https://malo.example', ...place }] }).success, false);
});

test('las menciones se reconocen sin confundir correos', () => {
  assert.deepEqual(splitMentions('Hola @Ana_1, escribe a a@beto.mx y a @leo'), [{ text: 'Hola ' }, { text: '@Ana_1', username: 'ana_1' }, { text: ', escribe a a@beto.mx y a ' }, { text: '@leo', username: 'leo' }]);
  assert.deepEqual(splitMentions('sin nadie'), [{ text: 'sin nadie' }]);
});

test('las respuestas quedan bajo su comentario', () => {
  const comment = (key: string, parentId: string | null) => ({ id: key, parentId, author: { id, name: 'Ana', username: 'ana' }, body: key, createdAt: '' });
  assert.deepEqual(threadComments([comment('a', null), comment('b', null), comment('c', 'a'), comment('d', 'x')]).map(({ id: key, replies }) => [key, replies.map((reply) => reply.id)]), [['a', ['c']], ['b', []]]);
});

test('la música sólo enlaza a Apple Music y nunca trae audio de otra persona', () => {
  const song = { kind: 'song', title: 'Una', artist: 'Alguien', link: 'https://music.apple.com/mx/album/una/1?i=2&uo=4' };
  assert.deepEqual(musicSchema.parse({ ...song, audio: 'x.m4a' }), { ...song, link: 'https://music.apple.com/mx/album/una/1?i=2' });
  for (const link of ['https://music.apple.com.malo.mx/a', 'http://music.apple.com/a', 'https://a@music.apple.com/a', 'javascript:alert(1)']) assert.equal(musicSchema.safeParse({ ...song, link }).success, false, link);
  assert.deepEqual(musicSchema.parse({ kind: 'track', id: 'azotea', start: 3, seconds: 15, audio: 'otro.m4a', title: 'x' }), { kind: 'track', id: 'azotea', start: 3, seconds: 15 });
  assert.equal(musicSchema.safeParse({ kind: 'track', id: '../otro', start: 0, seconds: 15 }).success, false);
  const row = { trackName: 'Una', artistName: 'Alguien', trackViewUrl: song.link, previewUrl: 'https://x/p.m4a', artworkUrl100: 'https://x/a.jpg' };
  assert.deepEqual(readSongs({ results: [row, row, { trackName: 'Sin enlace', artistName: 'x' }, null] }), [{ title: 'Una', artist: 'Alguien', link: 'https://music.apple.com/mx/album/una/1?i=2' }]);
  assert.deepEqual(readSongs('no'), []);
});

test('para conocer gente sólo entran datos de las listas y la zona redondeada', () => {
  const base = { active: true, showAge: true, about: 'Hola', interests: ['running'], goals: [], looking: [], birthday: '1990-02-03' };
  assert.deepEqual(meetSchema.parse({ ...base, zone: { lat: 29.07293, lng: -110.95592 } }).zone, { lat: 29.1, lng: -111 });
  assert.equal(meetSchema.safeParse({ ...base, interests: ['pareja'] }).success, false);
  assert.equal(meetSchema.safeParse({ ...base, birthday: 'ayer' }).success, false);
  assert.equal('weight' in meetSchema.parse({ ...base, weight: 80 }), false);
});

test('una nota de voz sólo puede ser un archivo propio', () => {
  const file = `${id}/${id}.m4a`;
  const note = { clip: file, seconds: 4, peaks: [10, 90] };
  assert.equal(voiceSchema(id).safeParse(note).success, true);
  assert.equal(voiceSchema(id).safeParse({ ...note, clip: `00000000-0000-4000-8000-000000000002/${id}.m4a` }).success, false);
  assert.equal(voiceSchema(id).safeParse({ ...note, clip: `${id}/${id}.exe` }).success, false);
});

test('los avisos de un grupo dicen cuál es y abren su chat', () => {
  const group = { id: '00000000-0000-4000-8000-00000000000a', name: 'Domingueros' };
  assert.deepEqual(phoneNotice({ ...notice('message', '#voice'), group }, false), { id, title: 'Ana · Domingueros', body: 'Te mandó una nota de voz', path: `/social/mensajes/${group.id}`, thread: `chat.${group.id}` });
  assert.equal(isSocialPath(`/social/reels/${id}`), true);
  assert.equal(isSocialPath('/social/reels/x'), false);
});
