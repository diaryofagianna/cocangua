import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeRateLimit, generateSecureRoomCode } from './abuseProtection.ts';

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
