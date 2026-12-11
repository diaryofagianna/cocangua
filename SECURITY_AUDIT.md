# Security & Reliability Audit — Cờ Cá Ngựa 3D

**Repository:** `diaryofagianna/cocangua`  
**Audit branch:** `security/audit-hardening-v2`  
**Scope:** source review of multiplayer identity, server message handling, game move validation, Firestore rules/client writes, profile synchronization, and CI configuration.

## Executive summary

The highest-risk issue was multiplayer seat takeover: a room snapshot exposed the same `clientId` used as the sole reconnect credential. Anyone already in a room could copy another player's ID and reconnect as that player, including the host. The implementation now requires a separate cryptographically random 256-bit resume token for every occupied seat.

The game rules already contained an important server-side control: `applyMove()` matches the submitted move against `getLegalMoves()` before applying it. That protection was retained.

## Findings and changes

| Priority | Finding | Status |
|---|---|---|
| P0 | Public `clientId` was sufficient to resume an occupied seat and impersonate its owner/host. | Fixed with private resume tokens. |
| P1 | A replaced WebSocket's delayed `close` event could delete the new socket mapping and mark the active player disconnected. | Fixed by checking socket ownership before processing messages or close events; valid resume also closes the old socket. |
| P1 | WebSocket upgrade handling did not restrict configured browser origins and left non-`/ws` upgrades unhandled. | Added optional exact-origin allowlisting via `WEBSOCKET_ALLOWED_ORIGINS`; invalid paths return 404. The allowlist is defense in depth and must be configured in production. |
| P1 | A single connection could flood the message handler, and room creation had no in-memory cap. | Added a 40-message/second per-connection limit and a 500 active-room cap. Existing 16 KiB payload cap retained. |
| P1 | Online dice used the shared `Math.random()` helper. | Server-side online dice now use Node.js `crypto.randomInt()`; local/offline rolls are unchanged. |
| P1 | Public leaderboard statistics and personal match records are still client-writable by their verified owner. | **Open architectural risk.** Current Firestore rules enforce ownership and bounds, not match authenticity; a user can inflate their own scores or create fabricated records. |
| P2 | Existing-profile sync included a new `createdAt: serverTimestamp()` value even though Firestore rules require `createdAt` to remain unchanged on updates. | Fixed by omitting `createdAt` from the merge update. |
| P2 | CI's step described as a TypeScript check only ran `npm run build`, which is a Vite build and does not execute the dedicated TypeScript check. | Fixed by running `npm run lint` before the production build. |

## Multiplayer session design after the patch

- The server generates a 32-byte random bearer token for each seated client.
- The token is returned only in the direct `room:joined` message. It is not part of `RoomSnapshot` and is not broadcast to other players.
- Clients keep the token in the current browser tab's `sessionStorage` and present it only when restoring the same seat.
- The server compares token bytes with `timingSafeEqual`.
- A successful resume rotates the token and invalidates the previous value, reducing replay risk.
- A valid reconnect replaces and closes the old socket. Delayed events from the old socket no longer modify room state.
- Explicit leave revokes the token; unexpected disconnect preserves it so the existing reconnect flow can work.

Room codes remain shareable invitations. They do not authenticate a player or prevent a new person with the code from taking an available seat or spectating.

## Recommended follow-up before competitive play

Move score aggregation and match-record creation to a trusted backend (such as a Cloud Function using the Admin SDK). The backend should derive outcomes from authoritative server-side game events and own the competitive score fields. After migration, clients should read leaderboard data but should not write wins, games played, kicks, or verified match outcomes.

Because the current client writes those fields, changing the rules to deny them immediately would break cloud profile and history synchronization. That change was deliberately not made in this patch.

## Verification boundary

- Added a regression test for public-ID impersonation, invalid/missing resume tokens, valid host recovery, and superseded-socket closure.
- Updated the existing reconnect integration test to present its private token.
- Added CI execution of the TypeScript check, build, and existing test suite.
- The source was reviewed through GitHub. Local npm execution and Firebase Emulator adversarial tests were not run in this environment; the GitHub Actions result for the pull request should be checked before merge.
- The live Railway configuration and the production value of `WEBSOCKET_ALLOWED_ORIGINS` were not inspected.
