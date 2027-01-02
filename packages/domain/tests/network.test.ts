import assert from 'node:assert/strict';
import test from 'node:test';
import { isSocialPath, replyTarget, splitMentions, threadComments, type SocialComment } from '../src/index.js';

test('menciones: respeta correos y conserva el texto', () => {
  const text = 'Vamos @anasofi, escribe a yo@correo.com';
  const parts = splitMentions(text);
  assert.equal(parts.map((part) => part.text).join(''), text);
  assert.deepEqual(parts.filter((part) => part.username).map((part) => part.username), ['anasofi']);
});

test('las respuestas quedan bajo su comentario', () => {
  const comment = (id: string, parentId?: string) => ({ id, parentId }) as unknown as SocialComment;
  const tree = threadComments([comment('a'), comment('b'), comment('c', 'a'), comment('d', 'borrado')]);
  assert.deepEqual(threadComments([comment('a'), comment('b'), { ...comment('c'), pinned: true }]).map(({ id }) => id), ['c', 'a', 'b']);
  assert.deepEqual(tree.map(({ id, replies }) => [id, replies.map((reply) => reply.id)]), [['a', ['c']], ['b', []]]);
});

test('hashtags: con acentos, sin números solos ni enlaces', () => {
  const text = '¡Listo! #Cardio y #nutrición, no #2026 ni https://x.com/a#ancla; @ana_m #día_1.';
  const parts = splitMentions(text);
  assert.equal(parts.map((part) => part.text).join(''), text);
  assert.deepEqual(parts.flatMap(({ tag }) => tag ?? []), ['cardio', 'nutrición', 'día_1']);
  assert.deepEqual(parts.flatMap(({ username }) => username ?? []), ['ana_m']);
});

test('sólo se contesta desde la notificación a una persona, y los avisos llevan a donde se responden', () => {
  const actor = { id: '11111111-1111-4111-8111-111111111111' };
  assert.deepEqual(replyTarget({ kind: 'message', extra: '', actor }), { chat: actor.id, temporary: false });
  assert.deepEqual(replyTarget({ kind: 'message', extra: '#temporary', actor }), { chat: actor.id, temporary: true });
  assert.equal(replyTarget({ kind: 'message', extra: '#request', actor }), null);
  assert.equal(replyTarget({ kind: 'like', extra: '', actor }), null);
  for (const path of ['/social/solicitudes', '/social/mensajes/solicitudes']) assert.ok(isSocialPath(path), path);
});
