import assert from 'node:assert/strict';
import test from 'node:test';
import { noticePath, noticeText } from '@vitamate/domain';
import { assertSellable } from '../src/routes/shop.js';

test('un video que promociona sigue las reglas de la tienda', () => {
  assert.doesNotThrow(() => assertSellable('Mis ligas favoritas para pierna'));
  assert.throws(() => assertSellable('Esta creatina cura la diabetes'), { code: 'SHOP_CLAIM' });
  assert.throws(() => assertSellable('Te consigo clembuterol'), { code: 'SHOP_PROHIBITED' });
});

test('el aviso de comentario fijado se entiende y abre la publicación', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  assert.equal(noticeText({ kind: 'comment_pin', extra: 'Qué buena rutina' }, false), 'Fijó tu comentario: Qué buena rutina');
  assert.equal(noticePath({ kind: 'comment_pin', entity: id, actor: { id } }), `/social/publicacion/${id}`);
});
