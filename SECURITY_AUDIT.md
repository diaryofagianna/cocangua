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
| P1 | A replaced WebSocket's delayed `close` event could mark the new session disconnected; concurrent frames could overlap server writes. | Fixed by closing the prior socket, checking ownership, serializing each socket's inbound frame queue, and locking ranked room mutations while persistence/finalization is in flight. |
| P1 | A single connection could flood the message handler; room creation had no cap. | Added 40 messages/sec per connection and a 500 active-room cap. |
| P1 | Server-authoritative online dice used the shared `Math.random()` helper. | Online human/bot rolls and room codes now use Node.js `crypto.randomInt()`; local play is unchanged. |
| P1 | Upgrade paths other than `/ws` were not explicitly rejected. | Return 404 for other WebSocket upgrade paths while preserving latest `main` Origin normalization/allowlisting. |
| P2 | Existing-profile sync supplied a new `createdAt` on merge updates although Firestore rules preserve the existing value. | Fixed by omitting `createdAt` from the update. |
| P2 | CI's step labeled TypeScript check only ran the Vite build. | Added an explicit `npm run lint` before the production build. |
| P1 | Client writes could fabricate public leaderboard statistics. | Client SDK writes to the legacy leaderboard are denied; all client code paths that wrote it have been removed. Legacy rows remain unverified. |
| P1 | Client-created match history could be mistaken for verified results. | New personal-history writes are tagged `client_reported` and `rankedEligible: false`; they are excluded from ranked scoring. |
| P1 | Client could modify cloud profile career counters after profile creation, and a batched match write depended on profile/leaderboard updates. | Validated legacy counter values remain accepted on create for backward compatibility, then counters are frozen; new clients create zeroed counters. Casual totals remain local. Match history is written independently and marked non-ranked by new clients. |
| P1 | Ranked result verification and rating service were missing. | Added Firebase Admin token/App Check verification, one-use WebSocket tickets, server-persisted event logs, deterministic replay, and transactionally idempotent rating ledger. Production deployment and Emulator/staging validation remain release blockers. |

## Session design

- A room's invitation code is not authentication.
- The 32-byte random token is delivered only in the direct join response and stored in the current tab's `sessionStorage`.
- The token is not in `RoomSnapshot`; comparison uses `timingSafeEqual`.
- A successful reconnect rotates the bearer token and closes the previous socket.
- Explicit leave revokes the token; an unexpected disconnect preserves it for recovery.

## Firestore trust boundary

The legacy `/leaderboard/{uid}` collection is now client-read-only. The login, preference-save, and match-completion client paths no longer write leaderboard documents. Existing rows may still contain self-reported values and are explicitly labelled unverified in the UI; they must not be used as ranked rating seeds.

Personal `/matches/{matchId}` history remains client-created and untrusted. New clients attach `integrity: client_reported` and `rankedEligible: false`; Rules accept legacy records that omit both markers for backward compatibility. The `/matches` collection is never ranked evidence. Ranked-only collections (`rankedMatches`, event logs, `matchResults`, `ratingLedger`, and season entries) have no client write access. The trusted backend code is now present. Firebase Admin Auth/App Check verify identity while the Google Cloud Firestore Node client writes to the app's explicit named database using ADC. Ranked data collections remain inaccessible to client SDK writes. See `RANKED_MATCH_VERIFICATION.md` for the event/replay/ledger flow and remaining release gates.

## Verification boundary

- Regression tests cover public-ID impersonation, missing/incorrect token, valid host recovery, token rotation/replay, superseded socket closure, valid dice shape, and Origin restriction/reconnect coverage inherited from latest `main`.
- Static client-write guards assert there is no `doc(db, 'leaderboard', ...)` write path, Firestore Rules deny client writes, and client-reported history is explicitly non-ranked.
- GitHub Actions run #100 passed on PR code HEAD c708c57f: dependency installation, TypeScript check, production build, unit/game/multiplayer/security suite (35/35), Firestore Rules Emulator suite (7/7) and ranked backend Emulator integration test (1/1). See https://github.com/diaryofagianna/cocangua/actions/runs/48800678792.
- Firestore Emulator v1.22 does not support multiple databases. CI runs Rules tests against the (default) emulator database using the production firestore.rules source. `firebase.deploy.json` separately targets the named production database; live deployment is not performed by CI.
- The Rules text supplied from the Firebase Console has been compared with and reconciled into the PR source. The source preserves legacy profile-create and match-history compatibility; a direct API confirmation of the active named-database release/ruleset, live Firebase Rules deployment and production smoke tests have not been run.
- GitHub Pages does not host the WebSocket server. A future self-hosted Node.js backend must enforce `WEBSOCKET_ALLOWED_ORIGINS=https://diaryofagianna.github.io` for the production origin; the current static deployment keeps online rooms hidden because no WebSocket endpoint is configured.


## Ranked release gate

Ranked beta remains disabled. The backend implementation includes Firebase UID verification, one-use WebSocket tickets, event persistence, replay validation, Elo-multi-v1 and an atomic rating ledger. Remaining blockers are production Rules deployment, secure ADC/App Check configuration, selection of a trusted Node.js host and live two-device validation. The ticket registry and room state are in process memory, so ranked is not safe for multiple server processes.
