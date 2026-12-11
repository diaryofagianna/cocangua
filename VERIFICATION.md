# Verification report — security/audit-hardening-v3

**Branch:** security/audit-hardening-v3  
**Verified commit:** f4a43647e74d9d57d3718ef20a81372a7974ce4c  
**GitHub Actions:** [Run #69](https://github.com/diaryofagianna/cocangua/actions/runs/48786263373)  
**Release state:** Ranked remains disabled.

## CI result

Run #69 completed successfully:

- npm dependency installation — passed.
- TypeScript check — passed.
- Production build — passed.
- Unit/game/multiplayer/security tests — **33 passed, 0 failed**.
- Firestore Rules Emulator tests — **5 passed, 0 failed**.
- Ranked Admin backend Emulator integration — **1 passed, 0 failed**.

## What the Emulator tests exercise

The Rules suite tests the production firestore.rules source against the Firestore Emulator default database, with mocked authenticated and anonymous clients:
- public legacy leaderboard reads and denial of owner/other/anonymous client writes;
- public ranked season-entry reads and denial of client writes;
- participant-only reads of ranked match and result documents;
- private event and rating-ledger collections;
- client-created match history must carry integrity=client_reported and rankedEligible=false.

The Admin backend Emulator integration test creates a deterministic legal winning position, persists the event, validates command retry and payload-reuse rejection, races two concurrent finalizers, verifies exactly one rating update, checks zero-sum Elo and rejects tampered event hashes. It also checks retry of a roll command with a different server RNG result remains idempotent.

**Emulator limitation:** Firestore Emulator v1.22 does not support multiple databases. CI therefore tests the same Rules source on (default). firebase.deploy.json separately targets the app's named production database. A successful Emulator run does not mean the named production database has received these Rules.

## Remaining deployment / production gates

- [ ] Deploy rules to the named database using `firebase deploy --config firebase.deploy.json --project ai-studio-applet-webapp-b8f8f --only firestore`, and independently verify deployment.
- [ ] Configure Railway Application Default Credentials for Firebase Admin Auth/App Check and the named Firestore database. No service-account key is committed.
- [ ] Integrate browser App Check token retrieval before setting FIREBASE_APP_CHECK_REQUIRED=true.
- [ ] Keep one active Railway replica while room/ticket state remains process-local.
- [ ] Run staging tests with two real devices: authenticated ticket exchange, legal match, replay result, one immutable rating ledger, disconnect/abort, and retries.
- [ ] Confirm ranked flags remain false until all staging gates pass.

**Conclusion:** source, unit tests and Emulator tests pass on the verified commit. Ranked beta is not yet production-ready because named-database Rules deployment, Railway credentials/App Check and real staging validation remain outstanding.