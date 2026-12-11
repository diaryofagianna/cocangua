# Verification report — security/audit-hardening-v3

Branch: security/audit-hardening-v3
Verified HEAD: 92df68ade1dae56468e94ac2aaa4fdf505e290ca
GitHub Actions: https://github.com/diaryofagianna/cocangua/actions/runs/48796119198
Release state: Ranked remains disabled.

## CI result

Run #90 completed successfully on the current PR HEAD:
- npm dependency installation — passed.
- TypeScript check — passed.
- Production build — passed.
- Unit/game/multiplayer/security tests — 35 passed, 0 failed.
- Firestore Rules Emulator tests — 7 passed, 0 failed.
- Ranked Admin backend Emulator integration — 1 passed, 0 failed.

## Emulator coverage

The Rules suite tests the current firestore.rules source against the Firestore Emulator default database, using mocked authenticated and anonymous clients:
- public legacy leaderboard queries are bounded to 25 documents and client writes are denied;
- cloud profile counters must be zero at creation and immutable afterwards;
- the existing plural seasonal leaderboard remains read-only;
- public ranked season-entry reads and denial of client writes;
- participant-only reads of ranked match and result documents;
- private event and rating-ledger collections;
- new client-created match history carries `integrity=client_reported` and `rankedEligible=false`; legacy history without these markers remains accepted for compatibility, but `/matches` is never used as ranked evidence.

The Admin backend Emulator integration test creates a deterministic legal winning position, persists the event, validates command retry and payload-reuse rejection, races two concurrent finalizers, verifies exactly one rating update, checks zero-sum Elo and rejects tampered event hashes. It also checks that retrying a roll command with a different server RNG draw remains idempotent.

**Emulator limitation:** Firestore Emulator v1.22 supports a single database per instance in this CI setup. CI tests the same production Rules source against (default). firebase.deploy.json targets the app's named production database; successful Emulator tests do not mean the named production database has received these Rules.

## Code-level safety additions covered by final CI

- Inbound frames on each WebSocket are processed sequentially, while the 40/sec message cap is checked before queueing.
- Ranked room operations are locked during event persistence and finalization to prevent overlapping sequence writes or cross-socket state mutation.
- Event and command receipts are committed transactionally; duplicate command intent is idempotent.
- Finalization is race-safe and produces one immutable result/ledger plus one rating update per player.
- Pending verified matches are recovered after restart; unfinished in-progress matches are aborted because room state is process-local.

## Remaining deployment / production gates

**Rollout order is required:** current `main` still contains the older client that writes leaderboard documents and updates cloud career counters in a batch. The PR client removes those writes. New clients attach optional non-ranked match-history markers; older records remain accepted without them, and no `/matches` document is ranked evidence. Merge/publish the frontend first; then deploy the named-database Rules and verify the release.


- [x] Compared the Rules text supplied from the Firebase Console with the PR source. The source has been reconciled for immutable profile counters, non-ranked client history, and read-only legacy collection paths. A direct API read of the active production release/ruleset is still pending.
- [ ] Read the active named-database release `projects/ai-studio-applet-webapp-b8f8f/releases/cloud.firestore/ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a` and confirm it still matches the text supplied from the Console before deployment. If approved, deploy rules only with: `firebase deploy --config firebase.deploy.json --project ai-studio-applet-webapp-b8f8f --only firestore:ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a:rules`. Independently verify the new release.
- [ ] Only if ranked is resumed: choose a trusted Node.js backend host and configure Application Default Credentials for Firebase Admin Auth/App Check and the named Firestore database. No service-account key is committed.
- [ ] Integrate browser App Check token retrieval before setting FIREBASE_APP_CHECK_REQUIRED=true.
- [ ] Keep one active Node.js server process while room/ticket state remains process-local.
- [ ] Run staging tests with two real devices: authenticated ticket exchange, legal match, replay result, one immutable rating ledger, disconnect/abort and retries.
- [ ] Keep ranked feature flags false until all staging gates pass.

**Conclusion:** source, unit tests and Emulator tests pass on the final PR HEAD. The GitHub Pages + Firebase Client SDK deployment does not include a WebSocket or Admin backend. Ranked beta remains disabled; any future ranked release needs a selected trusted Node.js host, named-database Rules deployment, secure ADC/App Check and real staging validation.