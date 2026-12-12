import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLD_START_BUDGET_MS,
  createCreateRoomRequestId,
  getHttpAttemptTimeoutMs,
  getRetryBackoffMs,
  HTTP_ENTRY_ATTEMPT_TIMEOUT_MS,
  isRetryableRoomEntryFailure,
  WAKING_NOTICE_DELAY_MS,
  WS_CONNECT_TIMEOUT_MS,
  WS_ENTRY_REPLY_TIMEOUT_MS,
} from './onlineConnect.ts';

test('cold-start budget accommodates ~60s Render wake-up and exceeds individual attempt timeouts', () => {
  assert.ok(COLD_START_BUDGET_MS >= 75_000);
  assert.ok(WS_CONNECT_TIMEOUT_MS >= 15_000);
  assert.ok(WS_ENTRY_REPLY_TIMEOUT_MS >= WS_CONNECT_TIMEOUT_MS);
  assert.ok(HTTP_ENTRY_ATTEMPT_TIMEOUT_MS > 20_000);
  assert.ok(WAKING_NOTICE_DELAY_MS >= 2_000 && WAKING_NOTICE_DELAY_MS < WS_CONNECT_TIMEOUT_MS);
});

test('retry backoff scales smoothly and caps at 8s within budget', () => {
  assert.equal(getRetryBackoffMs(0), 1_500);
  assert.equal(getRetryBackoffMs(1), 3_000);
  assert.equal(getRetryBackoffMs(2), 5_000);
  assert.equal(getRetryBackoffMs(3), 8_000);
  assert.equal(getRetryBackoffMs(10), 8_000);
  assert.equal(getHttpAttemptTimeoutMs(60_000), HTTP_ENTRY_ATTEMPT_TIMEOUT_MS);
  assert.equal(getHttpAttemptTimeoutMs(9_000), 9_000);
  assert.equal(getHttpAttemptTimeoutMs(0), 0);
});

test('retryable cold-start failure classifier distinguishes transient wake errors from real client/room errors', () => {
  assert.equal(isRetryableRoomEntryFailure({ isNetworkOrTimeoutError: true }), true);
  assert.equal(isRetryableRoomEntryFailure({ status: 502, isNetworkOrTimeoutError: false }), true);
  assert.equal(isRetryableRoomEntryFailure({ status: 503, isNetworkOrTimeoutError: false }), true);
  assert.equal(isRetryableRoomEntryFailure({ status: 504, isNetworkOrTimeoutError: false }), true);
  assert.equal(
    isRetryableRoomEntryFailure({ status: 404, hasStructuredRoomError: false, isNetworkOrTimeoutError: false }),
    true
  );

  // Structured server business errors must fail fast without retrying
  assert.equal(
    isRetryableRoomEntryFailure({ status: 404, hasStructuredRoomError: true, isNetworkOrTimeoutError: false }),
    false
  );
  assert.equal(
    isRetryableRoomEntryFailure({ status: 403, hasStructuredRoomError: true, isNetworkOrTimeoutError: false }),
    false
  );
  assert.equal(
    isRetryableRoomEntryFailure({ status: 429, hasStructuredRoomError: true, isNetworkOrTimeoutError: false }),
    false
  );
});

test('createCreateRoomRequestId generates unique non-empty idempotency keys', () => {
  const a = createCreateRoomRequestId();
  const b = createCreateRoomRequestId();
  assert.ok(a.length >= 8);
  assert.ok(b.length >= 8);
  assert.notEqual(a, b);
});
