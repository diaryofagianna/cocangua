# Firestore Security Specification (v0.5.0)

## 1. Data Invariants

1. **Identity Isolation**: A `users/{userId}` document is private to the verified owner (`request.auth.uid == userId`). No other user may read or list another user's private profile.
2. **PII Separation**: Public leaderboard entries live in `leaderboard/{userId}` and contain zero PII (no email, no photoUrl, no auth tokens). Only the verified owner can write their own `leaderboard/{userId}` document, and `wins <= gamesPlayed` must always hold.
3. **Immutable Match History**: A `matches/{matchId}` document can only be created by its verified owner (`ownerUid == request.auth.uid`) with `playedAt == request.time`, bounded `participantNames` (2 to 4 strings), valid `mode` and `diceMode`, and cannot be modified after creation (`update` denied). Owners may delete only their own records if needed.
4. **Strict Keys & Types**: Every write enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, string `.size()` limits, and `isValidId()` on path variables.

## 2. Multiplayer Session Security

- A room code is an invitation identifier, not proof of an existing player's identity.
- `clientId` remains visible in room snapshots for UI state, but it is never sufficient to resume an occupied seat.
- Each occupied seat has a 256-bit cryptographically random bearer token. The server returns it only in the direct `room:joined` response, does not include it in room snapshots, and compares it in constant time when a client attempts to resume that seat.
- On successful recovery, the server rotates the token and invalidates the previously supplied value to reduce token replay.
- A successful resume closes the previous WebSocket for that client ID. Messages from superseded sockets and their later close events cannot mutate the active seat connection.
- Explicitly leaving a room invalidates that seat's resume token. Unexpected disconnects retain it for the reconnect grace period.
- Set `WEBSOCKET_ALLOWED_ORIGINS` to a comma-separated exact-origin allowlist in production. If no allowlist is configured (or it contains `*`), any browser Origin is accepted. Missing Origin headers are permitted for native clients; Origin checks are defense in depth, not authentication.
- Per-connection WebSocket messages are limited to 40 per second; the in-memory server refuses creation after 500 active rooms. The existing 16 KiB WebSocket payload limit remains in effect.

## 3. The "Dirty Dozen" Adversarial Payloads

1. Unauthenticated read/write to `users/{uid}` -> `PERMISSION_DENIED`
2. Cross-user read (`get`) on `users/other_uid` -> `PERMISSION_DENIED`
3. Shadow field injection (`isAdmin: true`) on `users/{uid}` create -> `PERMISSION_DENIED`
4. Identity spoofing (`uid: "victim"`) when writing `users/attacker` -> `PERMISSION_DENIED`
5. `wins > gamesPlayed` or negative stats in `leaderboard/{uid}` -> `PERMISSION_DENIED`
6. Forged client timestamp (`updatedAt` != `request.time`) -> `PERMISSION_DENIED`
7. Oversized `displayName` (> 24 chars) or `photoUrl` (> 500 chars) -> `PERMISSION_DENIED`
8. Unauthenticated or non-owner write to `leaderboard/{other_uid}` -> `PERMISSION_DENIED`
9. Creating `matches/{id}` with `ownerUid != request.auth.uid` -> `PERMISSION_DENIED`
10. Updating an immutable `matches/{id}` document -> `PERMISSION_DENIED`
11. Unbounded or invalid `participantNames` array (`size() > 4` or `size() < 2`) -> `PERMISSION_DENIED`
12. Querying `matches` without `where('ownerUid', '==', uid)` -> `PERMISSION_DENIED`


## 4. Known Trust Boundaries & Follow-up

- The current client can write its own public `leaderboard/{uid}` statistics and create its own `matches` documents. Firestore rules enforce ownership, verified email, field shapes, and bounds, but they do not prove that a reported win or match actually happened. A verified user can therefore inflate their own leaderboard statistics or fabricate their own history.
- Do not treat the current public leaderboard as cheat-resistant or suitable for prizes or ranked competition. A trusted backend (for example, a Cloud Function/Admin SDK service) must validate authoritative match outcomes and aggregate scores; client writes to competitive score fields should then be removed. This needs a deliberate migration because the current client sync writes those fields.
- Online rooms remain guest-accessible by design: anyone who knows a room code may join an available seat or spectate. The resume token protects an existing seat; it is not a room password.
- Active rooms remain in process memory. A backend restart loses them, so the existing single-replica Railway deployment constraint still applies.
- This specification is a source review. Firebase emulator adversarial rules tests and live Railway origin configuration still need to be run in the deployment environment.
