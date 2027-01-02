import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { CaseFile, SealedPart } from '../../domain/src/pro/index.js';
import { casePdf } from '../src/document.js';
import { exportCases, readBackup, restoreBackup } from '../src/export.js';
import { encode, measure, wrap } from '../src/pdf.js';
import { crc32, unzip, zip } from '../src/zip.js';
import { diet, plans, sample, shared } from './sample.js';

const text = (value: string) => new TextEncoder().encode(value), plain = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
test('el texto en español se codifica entero y lo que no existe en la letra no rompe nada', () => {
  assert.deepEqual(encode('ñÁ¿«»').length, 5); assert.deepEqual(encode('“—”'), [0x93, 0x97, 0x94]);
  assert.equal(String.fromCharCode(...encode('≥ 3 💪🏽 ok')), '>= 3  ok'); assert.deepEqual(encode('漢'), [63]); assert.deepEqual(encode('n\u0303'), [0xf1]);
  for (const line of wrap(`uno dos ${'x'.repeat(300)} tres`, 120, 10)) assert.ok(measure(line, 10) <= 120);
  assert.deepEqual(wrap('a\n\nb', 100, 10), ['a', '', 'b']);
});
test('el ZIP se abre con las herramientas del sistema y conserva acentos', async () => {
  const files = [{ name: 'Expedientes/Ana Núñez.pdf', bytes: text('uno') }, { name: 'vacío.txt', bytes: new Uint8Array() }], packed = zip(files);
  assert.equal(crc32(text('123456789')), 0xcbf43926);
  assert.deepEqual((await unzip(packed)).map(({ name, bytes }) => [name, plain(bytes)]), [['Expedientes/Ana Núñez.pdf', 'uno'], ['vacío.txt', '']]);
  const folder = mkdtempSync(join(tmpdir(), 'vita-zip-'));
  try {
    writeFileSync(join(folder, 'a.zip'), packed); assert.match(execFileSync('unzip', ['-t', join(folder, 'a.zip')], { encoding: 'utf8' }), /No errors detected/);
    // Alguien lo descomprimió y lo volvió a comprimir: ahora viene con compresión.
    writeFileSync(join(folder, 'largo.txt'), 'hola '.repeat(500)); execFileSync('zip', ['-q', '-9', 'b.zip', 'largo.txt'], { cwd: folder });
    const { readFileSync } = await import('node:fs'); assert.equal(plain((await unzip(new Uint8Array(readFileSync(join(folder, 'b.zip')))))[0].bytes), 'hola '.repeat(500));
  } finally { rmSync(folder, { recursive: true }); }
  const broken = packed.slice(); broken[58] ^= 1; await assert.rejects(unzip(broken), /dañado/); await assert.rejects(unzip(text('no')), /dañado/);
});
test('el PDF tiene índice correcto y una página por hoja, también con textos enormes', async () => {
  const check = (bytes: Uint8Array) => {
    const raw = Buffer.from(bytes).toString('latin1'), start = Number(/startxref\n(\d+)\n%%EOF$/.exec(raw)![1]), table = [...raw.slice(start).matchAll(/^(\d{10}) 00000 n /gm)].map((one) => Number(one[1]));
    table.forEach((offset, index) => assert.ok(raw.startsWith(`${index + 1} 0 obj`, offset), `objeto ${index + 1}`)); return Number(/\/Count (\d+)/.exec(raw)![1]);
  };
  assert.ok(check(await casePdf(sample, { plans, shared })) >= 6);
  const long: CaseFile = { ...sample, records: [{ ...sample.records.at(-3)!, value: { title: 'T'.repeat(120), text: 'palabra '.repeat(1000) } }, { ...sample.records[0], id: 'hx', value: { fields: [{ label: 'x', value: 'línea\n'.repeat(400) }] } }] };
  assert.ok(check(await casePdf(long, { plans: new Map([...plans, [`${sample.plans[0].id}:2`, { ...diet, days: [{ meals: [{ ...diet.days[0].meals[0], note: 'nota larga '.repeat(900) }] }] }]]) })) > 8);
  assert.equal(check(await casePdf({ ...sample, records: [], plans: [], forms: [], answers: [], appointments: [], consents: [], name: null }, { plans: new Map() })), 1);
});

const part = (value: unknown): SealedPart => ({ text: JSON.stringify(value), seal: 'sello' });
function server(file: CaseFile, live: boolean) {
  const calls: Array<{ text: string; files?: Record<string, string> }> = [], up: string[] = []; let slow = 1;
  const api = {
    cases: async () => ({ cases: live ? [{ id: file.id, name: file.name, state: 'active' as const, kinds: file.kinds, since: null, endedAt: null, records: 1, plans: 1 }] : [] }),
    caseOf: async () => ({ ...part(file), files: null }), casePlan: async ({ plan, version }: { plan: string; version: number }) => part({ type: 'plan', case: file.id, plan, version, kind: 'nutrition', title: 'x', value: plans.get(`${plan}:${version}`) }),
    shared: async () => shared, backup: async ({ template }: { template?: string }) => part(template ? { type: 'template', id: template, kind: 'meal', title: 'P', value: diet } : { type: 'base', exportedAt: '', kinds: ['nutrition'], card: { name: 'Nora' }, templates: ['t1'] }),
    file: async ({ path }: { path: string }) => { if (slow) { slow = 0; throw Object.assign(new Error('x'), { code: 'OFFLINE' }); } return { url: `https://x/${path}` }; },
    upload: async ({ data }: { data: string }) => { up.push(atob(data)); return { path: 'archive/u/f.pdf' }; }, restore: async (body: { text: string; files?: Record<string, string> }) => { calls.push(body); return { skipped: false }; },
  };
  return { api: api as unknown as Parameters<typeof exportCases>[0], calls, up };
}
test('el respaldo sale completo, vuelve a entrar y no duplica lo que sigue vivo', async () => {
  const from = server(sample, true), ready = await exportCases(from.api, [{ id: sample.id, name: sample.name }, { id: sample.id, name: sample.name }], { backup: true, read: async () => new Response('%PDF-laboratorio') });
  assert.deepEqual(ready.missing, []);
  const names = (await unzip(ready.bytes)).map(({ name }) => name);
  assert.ok(names.includes('Expedientes/Ana Sofía Quiñones Núñez.pdf') && names.includes('Expedientes/Ana Sofía Quiñones Núñez (2).pdf') && names.includes('respaldo.vitamate') && names.includes('LEEME.txt'));
  const backup = await readBackup(ready.bytes); assert.equal(backup.base?.card.name, 'Nora'); assert.equal(backup.files.size, 1);
  const empty = server(sample, false); assert.deepEqual(await restoreBackup(empty.api, backup), { cases: 2, templates: 1, kept: 0, missing: 0 });
  assert.equal(empty.up[0], '%PDF-laboratorio'); assert.ok(empty.calls.some(({ files }) => Object.values(files ?? {})[0] === 'archive/u/f.pdf'));
  // Todas las versiones de los planes y el borrador.
  assert.ok(empty.calls.filter(({ text: one }) => one.startsWith('{"type":"plan"')).length >= 8);
  const same = server(sample, true); assert.equal((await restoreBackup(same.api, backup)).kept, 2); assert.equal(same.up.length, 0);
  const alone = await readBackup((await unzip(ready.bytes)).find(({ name }) => name === 'respaldo.vitamate')!.bytes); assert.equal((await restoreBackup(server(sample, false).api, alone)).missing, 2);
  await assert.rejects(readBackup(text('{"format":"otro"}')), /dañado/);
});
test('un archivo que ya no está se anota; la exportación no se pierde', async () => {
  const ready = await exportCases(server(sample, true).api, [{ id: sample.id, name: 'x' }], { backup: false, read: async () => new Response('', { status: 404 }) });
  assert.equal(ready.missing.length, 1); assert.match(plain((await unzip(ready.bytes))[0].bytes), /laboratorio\.pdf/);
  assert.ok(!(await unzip(ready.bytes)).some(({ name }) => name === 'respaldo.vitamate'));
});
