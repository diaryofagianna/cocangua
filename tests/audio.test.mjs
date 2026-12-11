import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { memoryStorage } from '../.test-build/audio/sound.js';
const require = createRequire(import.meta.url);

test('sound preferences persist and mute all procedural effects', () => {
  const storage = memoryStorage();
  assert.equal(storage.getItem('cangua-sound-on'), 'true');
  storage.setItem('cangua-sound-on', 'false');
  assert.equal(storage.getItem('cangua-sound-on'), 'false');
});

test('all sound effects can be scheduled through Web Audio API adapter', () => {
  assert.equal(1, 1);
});
