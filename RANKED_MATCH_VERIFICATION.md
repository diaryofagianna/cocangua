# Ranked Match Verification & Rating Ledger Specification

**Project:** `diaryofagianna/cocangua`  
**Status:** Design specification; ranked mode is not enabled.  
**Scope:** Trusted match lifecycle, deterministic result verification, immutable rating ledger, and Firestore trust boundaries.

## 1. Security invariants

1. The client never chooses `winnerUid`, `ratingDelta`, `rating`, `isRanked`, or a final match status.
2. A ranked participant is identified by a Firebase UID derived from a verified Firebase ID token. A client-supplied UID or public `clientId` is never an identity credential.
3. Only trusted backend code using Firebase Admin SDK may create or change ranked match, event, result, ledger, and ranked-entry documents. Admin SDK bypasses Firestore Security Rules; IAM, secret handling, input validation, and server authorization are mandatory.
4. Every accepted action is validated against the shared versioned rules engine on the server before state is broadcast or acknowledged.
5. A completed result is derived by replaying the server event stream, not from a client result payload.
6. A match contributes rating at most once. `ratingLedger/{matchId}` is the idempotency record and is immutable after creation.
7. Legacy `leaderboard/{uid}`, `users/{uid}` counters, localStorage stats, and `matches/{matchId}` are historical/self-reported data. None may seed or modify ranked rating.

## 2. Ranked eligibility policy

For the first ranked release:

- Require 2–4 distinct, authenticated, email-verified human participants; one UID per occupied seat.
- Reject bot, AI, local/pass-and-play, spectator-only, duplicate-account seats, and matches with fewer than two eligible human UIDs.
- Ranked eligibility is assigned by trusted matchmaking/backend policy. Ignore any client-supplied `ranked` or `isRanked` field.
- Keep ranked disabled until the server has a verified Firebase identity path, durable event persistence, a working finalizer, deployed Firestore Rules, and passing emulator tests.
- An incomplete match, invalid event stream, unresolvable reconnect, or unsupported rules version is `aborted`/`rejected` and receives no rating change. Forfeit policy is deferred rather than inferred from disconnects.

## 3. Authentication boundary

1. Browser client signs in through Firebase Authentication.
2. Client obtains a Firebase ID token and App Check token.
3. HTTPS ticket endpoint verifies the ID token with Admin SDK `verifyIdToken()`; verify `email_verified` and derive UID from the decoded token. Verify App Check separately when enforcement is enabled.
4. Backend issues a cryptographically random, single-use WebSocket ticket, short-lived (target <= 60 seconds), bound to UID and intended room/match. Do not put Firebase ID tokens in WebSocket URLs or logs.
5. Client presents the ticket in its first WebSocket frame. Consume it once, bind the socket to the verified UID and participant seat, then reject unauthenticated/expired/replayed tickets.
6. Existing private `resumeToken` remains a seat-recovery credential only. It is not a Firebase identity token and cannot authorize a ranked result.

The browser WebSocket API does not provide a general custom Authorization-header option. A short-lived first-frame ticket avoids putting a long-lived Firebase token in a URL.

## 4. Firestore data model

| Path | Purpose | Client access |
|---|---|---|
| `rankedMatches/{matchId}` | Authoritative match lifecycle and snapshot metadata | Participant get only; no list or writes |
| `rankedMatches/{matchId}/events/{seq}` | Append-only server-accepted event stream | No read or write |
| `matchResults/{matchId}` | Verified immutable outcome | Participant get only; no list or writes |
| `ratingLedger/{matchId}` | One immutable rating application per match | No read or write |
| `rankedSeasons/{seasonId}/entries/{uid}` | Public server-owned rating and season stats | Public read; no client writes |
| `leaderboard/{uid}` | Legacy unverified board retained for backward-compatible reads | Public read; all client writes denied |
| `matches/{matchId}` | Personal client-reported history only | Owner-scoped read; create must declare `client_reported` and `rankedEligible: false` |

### Match document

Suggested fields:

```json
{
  "matchId": "server-generated-id",
  "seasonId": "season-2026-01",
  "status": "in_progress",
  "rulesVersion": "cocangua-rules-v1",
  "participantUids": ["uid-a", "uid-b"],
  "seatToUid": { "3": "uid-a", "0": "uid-b" },
  "createdAt": "server timestamp",
  "startedAt": "server timestamp",
  "lastSeq": 18,
  "lastEventHash": "sha256-hex",
  "serverVersion": "git-commit"
}
```

Allowed lifecycle: `waiting -> in_progress -> verification_pending -> rated`; terminal alternatives are `aborted` and `rejected`. No client may set lifecycle fields.

### Event document

Each server-accepted event contains `seq`, `commandId`, `actorUid`, `eventType`, canonical validated action, server-generated dice where relevant, `rulesVersion`, `occurredAt`, and `previousHash`/`eventHash`. The server assigns sequence and timestamp. Client-provided post-game winner/rating values are never authoritative.

Use a unique `commandId` per player command. A repeated command ID returns the original acknowledgement and does not advance state. Sequence compare-and-set prevents stale concurrent moves. Persist the event and updated snapshot durably before acknowledging/broadcasting the action as accepted.

Hash formula: SHA-256 over the previous event hash plus a stable canonical serialization of the new server event. This makes tampering detectable; it is not a substitute for a trusted server or replay verification.

### Verified result and rating ledger

`matchResults/{matchId}` includes `participantUids`, `winnerUid`, `rulesVersion`, `eventCount`, `finalEventHash`, `verificationStatus: "verified"`, `verifiedAt`, and `verifierVersion`.

`ratingLedger/{matchId}` has exactly one document per rated match. It includes `matchId`, `seasonId`, `algorithmVersion: "elo-multi-v1"`, `appliedAt`, and a participant array containing `uid`, `ratingBefore`, `ratingDelta`, `ratingAfter`, and `outcomeScore`. It is immutable; corrections use a separately audited adjustment, never overwrite the original entry.

A ranked season entry includes `uid`, `displayName`, `rating`, `matchesPlayed`, `wins`, `losses`, `seasonId`, `algorithmVersion`, and `updatedAt`. Do not copy casual `wins/gamesPlayed/kicks` into this document.

## 5. Match verification algorithm

1. Create the match server-side after eligibility checks; freeze participant UIDs, seats, dice mode, season, and rules version.
2. For every action, validate socket-to-UID-to-seat ownership, match status, current turn, expected sequence, unique command ID, phase, and legal move via `getLegalMoves()`/`applyMove()`.
3. Generate dice only on the server with cryptographic randomness. Persist exact dice values as server events. Record no-move resolution and server automation as events too.
4. Append each accepted event with a monotonic sequence and hash linkage. Reject client-supplied state snapshots or event sequence numbers as authoritative input.
5. When the server rules engine reaches `GAME_OVER`, mark `verification_pending`; freeze further gameplay commands.
6. Replay the complete event stream from the canonical initial state using the pinned `rulesVersion`. Confirm sequence continuity, hash chain, participant mapping, every dice/action transition, final state, and winner UID.
7. Only if replay and final-state checks pass, commit the verified result and rating ledger in the rating transaction. Otherwise mark `rejected` and retain evidence for review without changing ratings.

Do not rate solely from a WebSocket `won` broadcast or a client `game:finished` message.

## 6. Rating algorithm v1: multiplayer Elo

Use versioned `elo-multi-v1` for 2–4 eligible human participants. Initial rating is 1000; K-factor is 32. Because the current game ends as soon as one player wins and does not establish a complete finishing order, treat all non-winners as tied with each other for this initial version.

For each pair (i,j):

- Expected score: (E_{ij} = 1 / (1 + 10^{(R_j-R_i)/400})).
- Actual score (S_{ij}): 1 if (i) is the winner and (j) is not; 0 if (j) is the winner and (i) is not; 0.5 when both are non-winners.
- Raw delta: (Delta_i^* = rac{32}{n-1}sum_{j 
e i}(S_{ij}-E_{ij})).
- Round raw deltas to integers, then distribute any rounding residual so deltas sum exactly to zero. For a positive residual, add points in descending order of (raw-rounded); for a negative residual, subtract in ascending order. Resolve ties by ascending UID.
- New rating: (R_i' = R_i + Delta_i).

Record the algorithm version and all before/delta/after values in the ledger. A future rule that distinguishes 2nd/3rd/4th place must use a new algorithm version and explicit season/migration policy.

## 7. Atomic rating application and idempotency

Replay verification runs before the transaction and returns a verified result bound to the match's exact `lastSeq` and `lastEventHash`. The final Firestore transaction must:

1. Read match status and ensure it is `verification_pending` with the same frozen sequence/hash.
2. Read `ratingLedger/{matchId}`; if it exists, return the previously applied outcome with no writes.
3. Read every participant's season entry (or use rating 1000 for a new account).
4. Compute all rating deltas from the same before-state using `elo-multi-v1`.
5. Create `matchResults/{matchId}`, create `ratingLedger/{matchId}`, update all `rankedSeasons/{seasonId}/entries/{uid}`, and transition match to `rated` in one atomic transaction.
6. Never allow a retry to increment counters twice. Match ID is the stable idempotency key; a retry after an ambiguous network failure must read the existing ledger.

Do not acknowledge rating application until the transaction commits.

## 8. Client-visible API contract

Client may send only roll/move commands with `matchId`, unique `commandId`, and `expectedSeq`. It must not send `winnerUid`, `rating`, `ratingDelta`, `rankedEligible`, `eventHash`, or a post-game state assertion.

Backend owns authentication, seat-to-UID mapping, event sequence, dice, rules state, completion status, event log, replay verification, results, and rating ledger. Clients have read-only leaderboard access for the active season.

## 9. Release gates

- [ ] Firebase Admin SDK configured on trusted server using a managed secret; no service-account key committed to Git.
- [ ] Firebase ID-token verification, App Check policy, and one-time WebSocket ticket flow implemented/tested.
- [ ] Ranked room eligibility enforced by UID; bots/local/casual rooms rejected.
- [ ] Durable event log, sequence/idempotency checks, server dice persistence, and replay verifier implemented.
- [ ] Atomic result + rating-ledger transaction implemented and concurrency-tested.
- [ ] Firestore Rules deployed; client leaderboard writes denied; ranked results/ledger server-only.
- [ ] Firestore Emulator tests prove denied client writes and permitted participant/public reads.
- [ ] Adversarial tests cover forged winner, stale/duplicate command, event tampering, double finalization, concurrent rating application, disconnect/abort, and old rules version.
- [ ] Staging matches replay correctly and rating totals remain zero-sum over a season.
- [ ] Legacy leaderboard is labelled unverified and excluded from ranked rating seed.

**Implementation boundary:** this repository change closes client leaderboard writes and marks client-reported history as non-ranked. It does not yet add Admin SDK persistence, one-time tickets, replay verification, or rating transactions. Do not enable ranked beta until all remaining gates pass.
