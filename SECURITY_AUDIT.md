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
| P1 | Client writes could fabricate public leaderboard statistics. | Client SDK writes to the legacy leaderboard are denied; all client code paths that wrote it have been removed. Legacy rows remain unverified. |
| P1 | Client-created match history could be mistaken for verified results. | New personal-history writes are tagged `client_reported` and `rankedEligible: false`; they are excluded from ranked scoring. |
| P1 open | No trusted ranked result-verification or rating service exists yet. | Specified in `RANKED_MATCH_VERIFICATION.md`; Admin SDK persistence, replay verification, and atomic rating ledger remain unimplemented. |

## Session design

- A room's invitation code is not authentication.
- The 32-byte random token is delivered only in the direct join response and stored in the current tab's `sessionStorage`.
- The token is not in `RoomSnapshot`; comparison uses `timingSafeEqual`.
- A successful reconnect rotates the bearer token and closes the previous socket.
- Explicit leave revokes the token; an unexpected disconnect preserves it for recovery.

## Firestore trust boundary

The legacy `/leaderboard/{uid}` collection is now client-read-only. The login, preference-save, and match-completion client paths no longer write leaderboard documents. Existing rows may still contain self-reported values and are explicitly labelled unverified in the UI; they must not be used as ranked rating seeds.

Personal `/matches/{matchId}` history remains client-created for backward compatibility, but new documents must carry `integrity: client_reported` and `rankedEligible: false`. These records are not match evidence. Ranked-only collections (`rankedMatches`, event logs, `matchResults`, `ratingLedger`, and season entries) have no client write access. The trusted Admin SDK backend is not implemented in this change; see `RANKED_MATCH_VERIFICATION.md` for the target contract and release gates.

## Verification boundary

- Regression tests cover public-ID impersonation, missing/incorrect token, valid host recovery, token rotation/replay, superseded socket closure, valid dice shape, and Origin restriction/reconnect coverage inherited from latest `main`.
- Static client-write guards assert there is no `doc(db, 'leaderboard', ...)` write path, Firestore Rules deny client writes, and client-reported history is explicitly non-ranked.
- GitHub Actions passed on PR #3 head `986caae2`: `npm run lint`, `npm run build`, and `npm test` (25/25 tests, including three static leaderboard/ranked access regression guards). Run: https://github.com/diaryofagianna/cocangua/actions/runs/48779611248.
- Firebase Emulator adversarial rules tests and live Railway configuration/cross-device smoke tests have not been run. Static source guards do not replace emulator tests.
- Set `WEBSOCKET_ALLOWED_ORIGINS=https://diaryofagianna.github.io` in Railway for the production GitHub Pages origin. The latest `main` implementation also rejects missing browser Origin when the allowlist is active.


## Ranked release gate

Ranked beta remains disabled. The match verification, event log, Firebase identity ticket, replay validation, Elo-multi-v1 formula, and idempotent rating ledger are specified in `RANKED_MATCH_VERIFICATION.md`; their trusted backend implementation and deployment are still outstanding.
