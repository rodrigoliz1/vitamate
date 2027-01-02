import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import type { Sealed } from '@vitamate/domain';
import { newIdentity, openMessage } from '../src/seal/crypto.ts';

const has = (() => { try { execFileSync('xcrun', ['--find', 'swiftc'], { stdio: 'ignore' }); return process.platform === 'darwin'; } catch { return false; } })();

/** Lo que se contesta desde la notificación lo cifra Swift y lo abre la app de la otra persona. */
test('la respuesta escrita en la notificación abre en los dos teléfonos', { skip: has ? false : 'sin Xcode' }, async () => {
  const [ana, beto, otro] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  const folder = mkdtempSync(join(tmpdir(), 'vitamate-reply-'));
  try {
    writeFileSync(join(folder, 'main.swift'), `import Foundation
struct Input: Decodable { let text: String; let temporary: Bool; let me: SealedReply.Identity; let keys: [SealedReply.Key] }
let input = try JSONDecoder().decode(Input.self, from: FileHandle.standardInput.readDataToEndOfFile())
do { FileHandle.standardOutput.write(try JSONEncoder().encode(SealedReply.seal(input.text, message: "m1", chat: "beto", temporary: input.temporary, me: input.me, keys: input.keys))) } catch { print("NO") }`);
    const program = join(folder, 'reply');
    execFileSync('xcrun', ['swiftc', '-o', program, fileURLToPath(new URL('../ios/App/App/SealedReply.swift', import.meta.url)), join(folder, 'main.swift')], { stdio: 'pipe' });
    const me = { user: 'ana', id: ana.id, secret: ana.private };
    const keys = [{ user: 'ana', id: ana.id, public: ana.public }, { user: 'beto', id: beto.id, public: beto.public }];
    const seal = (input: object) => execFileSync(program, { input: JSON.stringify({ text: 'x', temporary: false, me, keys, ...input }), encoding: 'utf8' });
    for (const text of ['Hola 💚 ñ "comillas"\notra línea', 'a'.repeat(149), 'a'.repeat(2_000)]) for (const temporary of [false, true]) {
      const sealed = { ...JSON.parse(seal({ text, temporary })) as Sealed, p: ana.public };
      const place = { id: 'm1', from: 'ana', to: 'beto', temporary };
      assert.deepEqual(await openMessage(sealed, place, [beto]), { body: text });
      assert.deepEqual(await openMessage(sealed, place, [ana]), { body: text });
      await assert.rejects(openMessage(sealed, { ...place, temporary: !temporary }, [beto]));
      await assert.rejects(openMessage(sealed, place, [otro]));
    }
    const no = (input: object) => assert.equal(seal(input).trim(), 'NO');
    no({ keys: [...keys, { user: 'otro', id: otro.id, public: otro.public }] });
    no({ keys: [keys[0], { ...keys[1], public: otro.public }] });
    no({ keys: [keys[1]] });
    no({ keys: [{ user: 'ana', id: otro.id, public: otro.public }, keys[1]] });
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
