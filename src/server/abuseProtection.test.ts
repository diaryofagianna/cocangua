import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  consumeRateLimit,
  generateSecureRoomCode,
  rollCryptographicDice,
} from './abuseProtection.ts';

test('room codes are eight characters from the non-ambiguous alphabet', () => {
  for (let index = 0; index < 200; index += 1) {
    const code = generateSecureRoomCode();
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  }
});

test('fixed-window rate limits stop requests at the configured budget and reset at expiry', () => {
  const windows = new Map<string, { count: number; resetAt: number }>();
  assert.equal(consumeRateLimit(windows, 'ip', 2, 1000, 10_000), true);
  assert.equal(consumeRateLimit(windows, 'ip', 2, 1000, 10_100), true);
  assert.equal(consumeRateLimit(windows, 'ip', 2, 1000, 10_200), false);
  assert.equal(consumeRateLimit(windows, 'ip', 2, 1000, 11_000), true);
});

test('rollCryptographicDice yields valid 1..6 outcomes for both one-die and two-dice modes', () => {
  const seenFaces = new Set<number>();
  for (let i = 0; i < 200; i += 1) {
    const one = rollCryptographicDice('one');
    assert.equal(one.length, 1);
    assert.ok(Number.isInteger(one[0]) && one[0] >= 1 && one[0] <= 6);
    seenFaces.add(one[0]);

    const two = rollCryptographicDice('two');
    assert.equal(two.length, 2);
    for (const face of two) {
      assert.ok(Number.isInteger(face) && face >= 1 && face <= 6);
      seenFaces.add(face);
    }
  }
  assert.equal(seenFaces.size, 6);
});

test('multiplayer server uses crypto.randomInt dice and avoids Math.random', async () => {
  const [serverSource, abuseSource] = await Promise.all([
    readFile(new URL('../../server.ts', import.meta.url), 'utf8'),
    readFile(new URL('./abuseProtection.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(abuseSource, /randomInt\(1,\s*7\)/);
  // Either the live room state or a captured immutable state snapshot is valid.
  assert.match(serverSource, /rollCryptographicDice\((?:room\.gameState|gs)\.diceMode\)/);
  assert.doesNotMatch(serverSource, /\brollDiceValues\b/);
  assert.doesNotMatch(serverSource, /\bMath\.random\b/);
});
