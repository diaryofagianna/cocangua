# Firestore Security Specification (ranked-readiness)

## 1. Identity and profile invariants

1. `users/{userId}` is private to its authenticated owner. Client-writable fields are profile preferences and explicitly non-competitive casual counters only.
2. Public leaderboard reads are allowed for backward compatibility, but clients cannot create, update, or delete `leaderboard/{userId}`. These legacy values are unverified and cannot seed ranked ratings.
3. Personal `matches/{matchId}` history remains owner-scoped, client-reported, and immutable after create. Every new record must set `integrity: 'client_reported'` and `rankedEligible: false`. It is not evidence for ranked result verification.
4. Ranked collections are server-owned: `rankedMatches`, `rankedMatches/{matchId}/events`, `matchResults`, `ratingLedger`, and `rankedSeasons/{seasonId}/entries`. Client writes are denied. The rating ledger is not client-readable.
5. Admin SDK bypasses Firestore Security Rules. Backend IAM, verified Firebase identity, App Check policy, server validation, and secrets management are required independently.
6. Documents enforce strict keys, types, bounded strings/arrays, ownership, and timestamp invariants where applicable.

## 2. Ranked data access matrix

| Data path | Client read | Client write | Trust classification |
|---|---|---|---|
| `users/{uid}` | Owner only | Owner, constrained | Private profile + casual counters; not ranked input |
| `leaderboard/{uid}` | Public | Denied | Legacy, unverified |
| `matches/{matchId}` | Owner only | Create client-reported only; update denied | Personal history, not verified |
| `rankedSeasons/{seasonId}/entries/{uid}` | Public | Denied | Server-owned ranked rating |
| `rankedMatches/{matchId}` | Participant get | Denied | Server authoritative lifecycle |
| `rankedMatches/{matchId}/events/{seq}` | Denied | Denied | Private server event stream |
| `matchResults/{matchId}` | Participant get | Denied | Verified immutable result |
| `ratingLedger/{matchId}` | Denied | Denied | Private immutable idempotency ledger |

## 3. Rules and trust boundaries

- A verified email proves account control, not that a player won a match.
- Client-supplied UIDs, room codes, client IDs, names, winner values, counters, and timestamps are not authoritative.
- `leaderboard/{uid}` is client-read-only. No login, preference, or match-completion client service may write this collection.
- Client-created `matches/{matchId}` documents are constrained to `client_reported` / `rankedEligible: false`. Legacy records without these markers remain unverified by definition.
- Ranked results and ratings can only be written by the trusted Admin SDK service after deterministic event replay and the idempotent rating transaction described in `RANKED_MATCH_VERIFICATION.md`.

## 4. Multiplayer session security

- A room code is an invitation identifier, not proof of an existing player's identity.
- `clientId` is visible in room snapshots and is never sufficient to resume an occupied seat.
- Each occupied seat has a 256-bit cryptographically random bearer token. The server returns it only in the direct `room:joined` response, never in snapshots, and compares it in constant time.
- Successful recovery rotates the token and closes the prior WebSocket. Messages and delayed close events from superseded sockets cannot mutate the active session.
- Explicit leave revokes the resume token; unexpected disconnects preserve it for recovery.
- Production must configure `WEBSOCKET_ALLOWED_ORIGINS` with exact allowed origins. Missing browser Origin is rejected when the allowlist is active.
- Per-connection WebSocket messages are limited to 40/sec, active rooms are capped at 500, and payload size is capped at 16 KiB.

## 5. Ranked release security tests

- Attempt create/update/delete on `leaderboard/{uid}` with owner, another user, and unauthenticated clients: all must be denied.
- Attempt every client write to ranked collections: all must be denied.
- Verify public reads of ranked season entries and participant-only reads of match/result documents.
- Verify client history writes with absent/forged integrity flags are denied; only `client_reported` and `rankedEligible: false` are accepted.
- Emulator tests are required before live Rules deployment. Static source tests are regression guards, not a substitute for Rules runtime tests.


## 6. Ranked backend implementation boundary

The PR branch now contains the trusted backend path:

- Firebase Admin Auth verifies Firebase ID tokens with revocation checking and requires verified email.
- Optional App Check verification is supported; production enforcement remains off until the browser sends an App Check token.
- A short-lived one-use WebSocket ticket is consumed in the first WebSocket frame and binds the socket to its Firebase UID.
- Ranked room creation requires 2–4 distinct authenticated human UIDs and rejects bots/empty seats.
- Server-owned dice, validated actions, automatic no-move transitions and resulting-state hashes are stored as ordered events.
- The server replays the stream using the pinned shared rules engine before deriving the winner.
- A Firestore transaction creates the verified result and immutable rating ledger and updates all season entries atomically. Concurrent finalize attempts are designed to be idempotent.

The Firebase Admin SDK is used for Auth and App Check. Firestore persistence uses the stable Google Cloud Firestore Node client with Application Default Credentials and the app's explicit named database ID. Do not commit service-account credentials.

**Deployment constraints:** room state and WebSocket tickets are currently process-local. Ranked must use one active Railway replica; multi-instance scaling is blocked until shared room/ticket coordination exists. Ranked flags remain false until Emulator CI passes, the rules are deployed to the named production database, ADC/App Check configuration is verified and one-replica staging tests pass.
