import assert from 'node:assert/strict';
import test from 'node:test';
import { clipLength, clipStart, songLink, songSearchLink } from '../src/index.js';

test('el tramo nunca se sale de la pista', () => {
  assert.equal(clipStart(58, 15, 60), 45);
  assert.equal(clipStart(-4, 15, 60), 0);
  assert.equal(clipStart(10, 90, 60), 0);
  assert.equal(clipLength(90, 60), 60);
  assert.equal(clipLength(0, 60), 1);
});
test('una canción escrita a mano se busca en Apple Music', () => {
  const link = songSearchLink('Ojitos & más', 'Quien sea');
  assert.equal(songLink(link), link);
  assert.equal(songLink('https://music.apple.com/mx/album/x/1?term=otro'), 'https://music.apple.com/mx/album/x/1');
});
