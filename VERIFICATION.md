# Verification report — security/audit-hardening-v3

**Branch:** security/audit-hardening-v3  
**Current implementation:** Firebase identity/ticket backend, durable ranked event log, deterministic match replay and atomic rating ledger are present in source.  
**Release state:** Ranked remains disabled.

## Latest verified CI evidence

GitHub Actions run #59 passed:
- npm dependency installation
- TypeScript check
- Production build
- Unit, game, multiplayer and static leaderboard security tests: **25 passed, 0 failed**

Run #59 failed in the Firestore Emulator stage because the test harness used the wrong fixture context and targeted the default database rather than the app's named database. Those issues have since been addressed in source:
- Emulator runs a single (default) database because Firestore Emulator v1.22 does not support multiple databases.
- Rules tests use Firebase client SDKs with Emulator mock auth tokens and load the production firestore.rules source into that emulator.
- firebase.deploy.json separately targets the named production database; no production rules deployment is implied by Emulator CI.
- The ranked backend Emulator integration test uses the emulator's default database and tests concurrent duplicate-finalization, duplicate roll intent and tamper rejection.

**The current branch head has not yet completed CI. Do not treat the latest Rules Emulator suite as passed until a new run succeeds.**

## Current automated test coverage

- Firebase ID-token revocation check, verified-email gate, optional App Check verification, single-use 60-second WebSocket ticket and per-UID ticket rate limit.
- Multiplayer Elo v1 zero-sum behavior for 2–4 players.
- Legacy leaderboard client writes denied; legacy history must be marked client_reported and non-ranked.
- Rules Emulator cases cover public legacy reads, denied leaderboard writes, public season entries, participant-only match/result reads, private event/ledger access and client history integrity.
- Ranked backend Emulator case covers a winning legal move, persisted event, command retry and payload-reuse rejection, deterministic replay, concurrent finalizers and exactly-once rating increments.

## Not yet verified / not deployed

- Current-head GitHub Actions run including both Emulator suites.
- Deployment of firestore.rules to the app's actual named production database.
- Railway Application Default Credentials, WebSocket Origin and Firebase project/database binding.
- Firebase App Check client token integration (backend enforcement remains disabled).
- One-replica Railway staging and real two-device ranked match, disconnect/abort and retry testing.
- Ranked feature flags remain false; no production ranked matches or rating updates should be accepted yet.
