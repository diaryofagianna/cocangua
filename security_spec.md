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
