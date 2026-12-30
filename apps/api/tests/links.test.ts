import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { friendRequestEmail, plainName } from '../src/services/friendRequestEmail.js';

test('el enlace de amistad abre la app y sólo acepta usernames válidos', async () => {
  const app = await buildApp({ logger: false });
  const get = (url: string, language = 'es-MX') => app.inject({ url, headers: { 'accept-language': language } });
  const page = await get('/amigo/ana_m');
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /mx\.vitamate:\/\/social\?amigo=ana_m/);
  assert.match((await get('/amigo/ana_m', 'en-US')).body, /Open VITAMATE/);
  const hostile = await get(`/amigo/${encodeURIComponent('"><script>alert(1)</script>')}`);
  assert.doesNotMatch(hostile.body, /alert\(1\)/);
  assert.match((await get('/amigos')).body, /mx\.vitamate:\/\/social"/);
  await app.close();
});

test('el correo no deja meter enlaces ni código en el nombre', () => {
  assert.equal(plainName('Ana Sofía', 'x'), 'Ana Sofía');
  assert.equal(plainName('GANA en premios.com', '@ana'), '@ana');
  assert.equal(plainName('<b>Ana</b>', '@ana'), '@ana');
  const email = friendRequestEmail({ recipientName: 'Beto', senderName: 'Ana', senderUsername: 'ana_m', english: false, openUrl: 'https://api.vitamate.mx/amigos' });
  assert.match(email.html, /Ana \(@ana_m\) te mandó/);
  assert.match(email.text, /Avisarme por correo/);
});
