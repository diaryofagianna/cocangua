import { randomInt } from 'node:crypto';

export interface RateLimitWindow {
  count: number;
  resetAt: number;
}

/** Fixed-window limiter; stale keys are pruned opportunistically to bound memory. */
export function consumeRateLimit(
  windows: Map<string, RateLimitWindow>,
  key: string,
  maximum: number,
  windowMs: number,
  now = Date.now()
): boolean {
  if (windows.size > 5000) {
    for (const [entryKey, entry] of windows.entries()) {
      if (entry.resetAt <= now) windows.delete(entryKey);
    }
  }
  const existing = windows.get(key);
  if (!existing || now >= existing.resetAt) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maximum) return false;
  existing.count += 1;
  return true;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Eight characters from a 32-symbol alphabet; each position uses crypto.randomInt. */
export function generateSecureRoomCode(): string {
  return Array.from(
    { length: 8 },
    () => ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)]
  ).join('');
}
