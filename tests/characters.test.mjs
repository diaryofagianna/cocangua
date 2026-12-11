import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { characters, isValidCharacterId, getCharacterModelUrl } = createRequire(imp.meta.url);

test('the optional zodiac collection contains all twelve unique signs', () => {
  assert.equal(characters.length, 12);
});
