import assert from 'node:assert/strict';
import test from 'node:test';
import { adSchema, orderSchema, paymentReturnPage, productSchema } from '../src/routes/shop.js';
import { callSignalSchema } from '../src/routes/calls.js';
import { usableServers } from '../src/services/callServers.js';

const user = '7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f001';
const other = '7f3c1b0e-3a53-4b6e-9a51-0c4cf3a4f002';
const product = { id: user, title: 'Ligas', category: 'equipment', condition: 'new', price: 10_000, photos: [`${user}/${other}.jpg`], options: [{ id: 'u', name: '', stock: 3 }], shipping: 5_000, pickup: false, days: 3 };
const address = { name: 'Ana López', phone: '662 123 4567', line: 'Calle 1 #20', city: 'Hermosillo', state: 'Sonora', zip: '83000' };
const order = { id: user, seller: other, pay: 'card', delivery: 'shipping', address, items: [{ product: user, option: 'u', count: 1, price: 10_000 }] };

test('un producto pide fotos propias, entrega y opciones distintas', () => {
  assert.ok(productSchema(user).safeParse(product).success);
  for (const change of [{ photos: [`${other}/${other}.jpg`] }, { shipping: null }, { price: 5 }, { before: 9_000 }, { options: [] }, { options: [{ id: 'a', name: 'S', stock: 1 }, { id: 'a', name: 'M', stock: 1 }] }, { options: [{ id: 'a', name: '', stock: 1 }, { id: 'b', name: 'M', stock: 1 }] }]) assert.ok(!productSchema(user).safeParse({ ...product, ...change }).success, JSON.stringify(change));
});
test('un envío necesita domicilio; recoger, no', () => {
  assert.ok(orderSchema.safeParse(order).success);
  assert.ok(!orderSchema.safeParse({ ...order, address: null }).success);
  assert.ok(orderSchema.safeParse({ ...order, delivery: 'pickup', address: null }).success);
  assert.ok(!orderSchema.safeParse({ ...order, address: { ...address, zip: '83' } }).success);
  assert.ok(!orderSchema.safeParse({ ...order, items: [{ ...order.items[0], count: 0 }] }).success);
});
test('un anuncio es de un producto o de una publicación', () => {
  const ad = { id: user, product: user, headline: 'Ligas', places: ['feed'], fresh: false, daily: 2_000 };
  assert.ok(adSchema.safeParse(ad).success);
  assert.ok(!adSchema.safeParse({ ...ad, post: other }).success);
  assert.ok(!adSchema.safeParse({ ...ad, product: null }).success);
  assert.ok(!adSchema.safeParse({ ...ad, places: ['feed', 'feed'] }).success);
  assert.ok(!adSchema.safeParse({ ...ad, daily: 100 }).success);
});
test('los recados de una llamada sólo llevan lo necesario', () => {
  assert.ok(callSignalSchema.safeParse({ sdp: { type: 'offer', sdp: 'v=0' } }).success);
  assert.ok(callSignalSchema.safeParse({ ice: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 } }).success);
  assert.ok(!callSignalSchema.safeParse({ sdp: { type: 'offer', sdp: 'v=0' }, extra: 1 }).success);
  assert.ok(!callSignalSchema.safeParse({ text: 'hola' }).success);
});
test('de los servidores de llamada se quitan los puertos que el navegador bloquea', () => {
  assert.deepEqual(usableServers([{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] }, { urls: 'turn:turn.cloudflare.com:53?transport=udp', username: 'a', credential: 'b' }, { urls: ['turns:turn.cloudflare.com:443?transport=tcp'], username: 'a', credential: 'b' }]), [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turns:turn.cloudflare.com:443?transport=tcp'], username: 'a', credential: 'b' }]);
});
test('la página de regreso no promete un cobro que no hubo', () => {
  assert.match(paymentReturnPage(false, false), /No se hizo ningún cobro/);
  assert.match(paymentReturnPage(true, true), /All set/);
});
