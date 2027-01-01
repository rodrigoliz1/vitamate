import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NEWEST_IOS_BUILD } from '../src/routes/release.js';
import { followUpText } from '../src/services/coachFollowUp.js';
import { coachExcerpt } from '../src/services/coachPush.js';

test('el seguimiento cambia si la persona sigue entrando, y en su idioma', () => {
  const text = (step: number, away: number, locale: string | null = 'es-MX', name: string | null = null) => followUpText({ step, away, locale, name });
  const every = ['es-MX', 'en-US'].flatMap((locale) => [0, 9].flatMap((away) => [1, 2, 3, 4].map((step) => text(step, away, locale))));
  assert.equal(new Set(every).size, 16);
  assert.match(text(1, 9), /no te veo/);
  assert.doesNotMatch(text(1, 0), /no te veo/);
  assert.match(text(4, 20), /último/);
  assert.match(text(1, 0, 'es-MX', 'Ana'), /^Hola, Ana\. /);
  assert.match(text(1, 0, 'en-US', 'Ana'), /^Hi, Ana\. /);
  assert.equal(text(9, 0), text(4, 0));
  for (const item of every) assert.ok(item.length < 200);
});

test('el aviso de la respuesta llega sin signos de formato y cabe', () => {
  assert.equal(coachExcerpt('## Plan\n- **Avena** con fruta\n- [Huevo](https://a.b)'), 'Plan Avena con fruta Huevo');
  const long = coachExcerpt('palabra '.repeat(90));
  assert.ok(long.length <= 220 && long.endsWith('palabra…'));
});

/** Si se olvida subirlo, las versiones anteriores nunca avisarían que hay otra. */
test('la compilación más nueva es la del proyecto de Xcode', () => {
  const project = readFileSync(new URL('../../app/ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
  const builds = new Set([...project.matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map(([, build]) => Number(build)));
  assert.deepEqual([...builds], [NEWEST_IOS_BUILD]);
});
