# Security & Reliability Audit — Cờ Cá Ngựa 3D

**Repository:** `diaryofagianna/cocangua`  
**Audit branch:** `security/audit-hardening-v3`  
**Base:** latest `main` including WebSocket Origin normalization and GitHub Pages boot/recovery changes.

## Executive summary

The main multiplayer risk was seat takeover: the room snapshot exposed `clientId`, and that same public value was sufficient to reclaim an occupied seat, including the host. The patched server now requires a separate cryptographically random 256-bit bearer token for an existing seat. It delivers the token only to that client in `room:joined`, rotates it on successful recovery, and never includes it in room snapshots.

The existing rules engine validates every submitted move against `getLegalMoves()` in `applyMove()`; this protection remains unchanged.

## Findings and changes

| Priority | Finding | Status |
|---|---|---|
| P0 | Public `clientId` could be replayed to reclaim another player's seat/host. | Fixed with a private resume token, constant-time comparison, and token rotation. |
| P1 | A replaced WebSocket's delayed `close` event could mark the new session disconnected. | Fixed by closing the prior socket and checking socket ownership before handling messages and close events. |
| P1 | A single connection could flood the message handler; room creation had no cap. | Added 40 messages/sec per connection and a 500 active-room cap. |
| P1 | Server-authoritative online dice used the shared `Math.random()` helper. | Online human/bot rolls and room codes now use Node.js `crypto.randomInt()`; local play is unchanged. |
| P1 | Upgrade paths other than `/ws` were not explicitly rejected. | Return 404 for other WebSocket upgrade paths while preserving latest `main` Origin normalization/allowlisting. |
| P2 | Existing-profile sync supplied a new `createdAt` on merge updates although Firestore rules preserve the existing value. | Fixed by omitting `createdAt` from the update. |
| P2 | CI's step labeled TypeScript check only ran the Vite build. | Added an explicit `npm run lint` before the production build. |
| P1 open | Verified users can still write their own public leaderboard statistics and create their own match records. | Documented as an architectural risk; requires trusted backend aggregation and deliberate migration. |

## Session design

- A room's invitation code is not authentication.
- The 32-byte random token is delivered only in the direct join response and stored in the current tab's `sessionStorage`.
- The token is not in `RoomSnapshot`; comparison uses `timingSafeEqual`.
- A successful reconnect rotates the bearer token and closes the previous socket.
- Explicit leave revokes the token; an unexpected disconnect preserves it for recovery.

## Firestore trust boundary

Firestore rules enforce ownership, verified email, allowed fields, bounds, and timestamps. They do not prove that a client-reported match result actually occurred. A verified user can therefore inflate their own leaderboard statistics or fabricate their own match history.

Do not treat the current leaderboard as cheat-resistant or suitable for prizes/ranked play. A trusted backend (e.g. Cloud Functions with Admin SDK) should derive outcomes from authoritative server events, own score aggregation, and remove client write access to competitive fields. This patch deliberately does not disable those writes because the current profile/history UI still depends on them.

## Verification boundary

- Regression tests cover public-ID impersonation, missing/incorrect token, valid host recovery, token rotation/replay, superseded socket closure, valid dice shape, and Origin restriction/reconnect coverage inherited from latest `main`.
- GitHub Actions passed on PR #3 head `71290842`: `npm run lint`, `npm run build`, and `npm test` (22/22 tests, including Origin allowlist and session takeover/replay regressions).
- Firebase Emulator adversarial rules tests and live Railway configuration/cross-device smoke tests have not been run.
- Set `WEBSOCKET_ALLOWED_ORIGINS=https://diaryofagianna.github.io` in Railway for the production GitHub Pages origin. The latest `main` implementation also rejects missing browser Origin when the allowlist is active.
