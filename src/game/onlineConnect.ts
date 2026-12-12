export const COLD_START_BUDGET_MS = 90_000;
export const WS_CONNECT_TIMEOUT_MS = 20_000;
export const WS_ENTRY_REPLY_TIMEOUT_MS = 25_000;
export const HTTP_ENTRY_ATTEMPT_TIMEOUT_MS = 25_000;
export const WAKING_NOTICE_DELAY_MS = 3_500;

const RETRY_BACKOFF_SCHEDULE_MS = [1_500, 3_000, 5_000, 8_000] as const;

export function createCreateRoomRequestId(): string {
  if (typeof globalThis !== 'undefined' && typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getRetryBackoffMs(attemptIndex: number): number {
  if (attemptIndex < 0) return RETRY_BACKOFF_SCHEDULE_MS[0];
  return RETRY_BACKOFF_SCHEDULE_MS[
    Math.min(attemptIndex, RETRY_BACKOFF_SCHEDULE_MS.length - 1)
  ];
}

export function getHttpAttemptTimeoutMs(remainingBudgetMs: number): number {
  if (remainingBudgetMs <= 0) return 0;
  return Math.min(HTTP_ENTRY_ATTEMPT_TIMEOUT_MS, remainingBudgetMs);
}

export function isRetryableRoomEntryFailure(params: {
  status?: number;
  hasStructuredRoomError?: boolean;
  isNetworkOrTimeoutError: boolean;
}): boolean {
  if (params.isNetworkOrTimeoutError) {
    return true;
  }
  const status = params.status;
  if (typeof status !== 'number') {
    return false;
  }
  if (status === 408 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (status === 404 && !params.hasStructuredRoomError) {
    return true;
  }
  return false;
}
