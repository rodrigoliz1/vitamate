import assert from 'node:assert/strict';
import test from 'node:test';
import { adStatus, discount, isSocialPath, noticePath, noticeText, orderNumber, parsePesos, pesos, shopRefusal, trackingUrl, type AdCampaign } from '../src/index.ts';

test('los precios se leen y se escriben en centavos', () => {
  assert.equal(parsePesos('$1,250.50'), 125_050);
  assert.equal(parsePesos('99'), 9_900);
  for (const text of ['', '-5', '1.234', 'abc', '1e5']) assert.equal(parsePesos(text), null);
  assert.equal(pesos(125_050), '$1,250.50');
  assert.equal(pesos(9_900), '$99');
  assert.equal(discount(7_500, 10_000), 25);
  assert.equal(discount(7_500, null), 0);
  assert.equal(orderNumber({ number: 7 }), 'VS-00007');
});
test('lo prohibido no pasa y lo normal sí', () => {
  for (const text of ['Trembolona 100 mg', 'Clembuterol original', 'SARMs RAD-140', 'Ozempic sin receta', 'Testosterona']) assert.equal(shopRefusal(text), 'prohibited', text);
  for (const text of ['Té que cura la diabetes', 'Elimina el cáncer', 'Cures anxiety']) assert.equal(shopRefusal(text), 'claim', text);
  for (const text of ['Creatina monohidratada 300 g', 'Ligas para calentar', 'Playera para correr', 'Proteína sabor vainilla', 'Mancuernas de 5 kg', 'Procura descansar bien', 'Libro para entender la ansiedad']) assert.equal(shopRefusal(text), null, text);
});
test('los avisos de la tienda llevan a su pantalla', () => {
  const entity = '7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f001';
  const actor = { id: entity };
  assert.ok(isSocialPath(noticePath({ kind: 'shop_order', entity, actor })));
  assert.ok(isSocialPath(noticePath({ kind: 'shop_question', entity, actor })));
  assert.ok(isSocialPath(noticePath({ kind: 'message', entity, actor, extra: '#temporary' })));
  assert.match(noticeText({ kind: 'shop_order', extra: 'paid' } as never, false), /Pagó/);
});
test('un anuncio dice por qué no sale', () => {
  const ad = { hidden: false, product: {}, post: null, paid: 10_000, spent: 0, paused: false } as unknown as AdCampaign;
  assert.equal(adStatus(ad), 'active');
  assert.equal(adStatus({ ...ad, paid: 0 }), 'unpaid');
  assert.equal(adStatus({ ...ad, spent: 9_998 }), 'done');
  assert.equal(adStatus({ ...ad, paused: true }), 'paused');
  assert.equal(adStatus({ ...ad, product: null }), 'gone');
});

test('los avisos de la tienda dicen qué pasó y abren su pantalla', () => {
  const id = '7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f001';
  const say = (kind: 'shop_saved' | 'shop_order', extra: string, english = false) => noticeText({ kind, extra } as Parameters<typeof noticeText>[0], english);
  assert.equal(say('shop_saved', 'price:Liga: fuerte'), 'Bajó de precio: Liga: fuerte');
  assert.equal(say('shop_saved', 'stock:Playera', true), 'Back in stock: Playera');
  for (const step of ['settled', 'remind_accept', 'remind_ship', 'remind_receive']) for (const english of [false, true]) assert.notEqual(say('shop_order', step, english), say('shop_order', '¿?', english));
  const path = noticePath({ kind: 'shop_saved', entity: id, actor: { id } } as Parameters<typeof noticePath>[0]);
  assert.equal(path, `/social/tienda/p/${id}`);
  assert.ok(isSocialPath(path));
});
test('la guía sólo abre la página de una paquetería conocida y no deja meter otra dirección', () => {
  assert.equal(trackingUrl('DHL Express', '12 34&x=1'), 'https://www.dhl.com/mx-es/home/tracking.html?tracking-id=1234%26x%3D1');
  assert.match(trackingUrl('FedEx', '99')!, /^https:\/\/www\.fedex\.com\//);
  assert.equal(trackingUrl('Mi primo', '1'), null);
});
