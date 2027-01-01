import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ resolve(name, context, next) { try { return next(name, context); } catch (reason) { if (name.startsWith('.')) return next(name.endsWith('.js') ? name.replace(/js$/, 'ts') : `${name}.ts`, context); throw reason; } } });

test('everything a lesson can say is prepared before it is touched', async () => {
  const { lingoUnits } = await import('@vitamate/domain/lingo');
  const { lessonVoices, wordsOf } = await import('../src/vitalingo/audio.ts');
  assert.deepEqual(wordsOf('Hello, how are you?'), ['Hello', 'how', 'are', 'you']);
  const unit = lingoUnits('es-en')[0];
  const exercises = [
    { type: 'picture', item: unit.words[0].id, prompt: 'hola', options: ['hello', 'goodbye'], answer: 0 },
    { type: 'listen', item: unit.words[1].id, prompt: '', say: 'goodbye', chips: ['good', 'bye'], accept: ['goodbye'], toTarget: true },
    { type: 'match', item: unit.words[2].id, items: [], left: ['gracias'], right: ['thank you'] },
  ] as Parameters<typeof lessonVoices>[1];
  const { texts, slow } = lessonVoices('es-en', exercises);
  for (const text of ['hello', 'goodbye', 'good', 'bye', 'thank you']) assert.ok(texts.includes(text), text);
  assert.ok(!texts.includes('gracias') && !texts.includes('hola'));
  assert.deepEqual(slow, ['goodbye']);
});
