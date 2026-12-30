import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('todos los avisos usan el mismo sonido y el archivo va dentro de la app', () => {
  const name = /NOTICE_SOUND = '([^']+)'/.exec(read('src/services/reminders.ts'))?.[1];
  assert.ok(name && existsSync(new URL(`../ios/App/App/${name}`, import.meta.url)));
  assert.ok(read('ios/App/App.xcodeproj/project.pbxproj').includes(`${name} in Resources`));
  assert.ok(read('ios/App/App/WorkoutRemote.swift').includes(`"${name}"`));
  assert.ok(read('../api/src/services/apns.ts').includes(`sound: '${name}'`));
  for (const file of ['SocialInboxPlugin', 'WorkoutActivityPlugin', 'WorkoutRemote']) assert.ok(!read(`ios/App/App/${file}.swift`).includes('sound = .default'));
});

test('el proyecto de Xcode no repite identificadores', () => {
  const ids = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/^\t\t([0-9A-F]{24}) (?:\/\*.*?\*\/ )?= \{/gm)].map((match) => match[1]);
  assert.ok(ids.length > 50);
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), []);
});
