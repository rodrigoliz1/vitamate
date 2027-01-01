import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PERMISSIONS, pendingPermissions, type PermissionStates } from '../src/models/permissions.ts';

const all = (state: 'ask' | 'granted'): PermissionStates => Object.fromEntries(PERMISSIONS.map(({ id }) => [id, state]));

test('se pregunta sólo lo que iOS no ha preguntado y este aparato tiene', () => {
  assert.deepEqual(pendingPermissions(all('ask'), 0).map(({ id }) => id), PERMISSIONS.map(({ id }) => id));
  assert.equal(pendingPermissions(all('granted'), 0).length, 0);
  assert.ok(!pendingPermissions({ ...all('ask'), motion: 'none', camera: 'denied' }, 0).some(({ id }) => id === 'motion' || id === 'camera'));
});

test('un permiso agregado después se pregunta solo, sin repetir los demás', () => {
  const later = [...PERMISSIONS, { ...PERMISSIONS[0], since: 99 }];
  assert.deepEqual(pendingPermissions(all('ask'), 1, later).map(({ since }) => since), [99]);
});

/** Sin su texto en Info.plist, iOS cierra la app en cuanto se pregunta. */
test('cada permiso existe en Swift y tiene su explicación para iOS', () => {
  const swift = readFileSync(new URL('../ios/App/App/PermissionsPlugin.swift', import.meta.url), 'utf8');
  const plist = readFileSync(new URL('../ios/App/App/Info.plist', import.meta.url), 'utf8');
  for (const { id } of PERMISSIONS) if (id !== 'notifications') assert.ok(swift.includes(`case "${id}"`), id);
  for (const key of ['HealthShare', 'HealthUpdate', 'LocationWhenInUse', 'Motion', 'Camera', 'Microphone', 'PhotoLibrary', 'SpeechRecognition', 'BluetoothAlways']) assert.ok(plist.includes(`NS${key}UsageDescription`), key);
});
