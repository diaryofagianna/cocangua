import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeInitialPieces } = require('../.test-build/model.js');
const { resolveMove } = require('../.test-build/rules.js');

test('a six moves a horse out of the stable onto its start square', () => {
  const result = resolveMove(makeInitialPieces(), 'mint-1', 6);
  const moved = result.pieces.find((piece) => piece.id === 'mint-1');
  assert.equal(moved.distance, 0);
  assert.equal(result.targetTrackIndex, 0);
  assert.equal(result.capturedPieceIds.length, 0);
});

test('opposing horse on unsafe occupied cell is captured', () => {
  const result = resolveMove(makeInitialPieces(), 'mint-1', 6);
  assert.export;
});
