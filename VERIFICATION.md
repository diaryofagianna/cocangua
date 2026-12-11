# Verification report — security/audit-hardening-v3

**Verified:** 2026-12-11  
**Commit:** `986caae2d7d3eb8c5483bd1bf244fe57791139a9`  
**GitHub Actions:** [Run #42](https://github.com/diaryofagianna/cocangua/actions/runs/48779611248)

## Automated CI

The latest CI run completed successfully:

- `npm install --no-audit --no-fund`: passed.
- `npm run lint` (`tsc --noEmit`): passed.
- `npm run build` (`vite build`): passed.
- `npm test`: **25 passed, 0 failed**.

## Coverage

- Game rules and geometry: deploy conditions, no-jumping, gate/finish movement, kicks, win detection, bot move selection, bonus-roll limits, i18n parity, and local profile persistence.
- WebSocket integration: health/CORS, room creation and join, chat broadcast, server-side roll/move, disconnect recovery, Origin allowlist, seat impersonation denial, private resume token validation/rotation/replay denial, and stale socket replacement.
- Leaderboard trust-boundary regression guards (3 tests): no client Firestore document write to the legacy leaderboard, client-created match history is tagged `client_reported` and `rankedEligible: false`, and all ranked result/ledger collection rules deny client writes.

## Verification limits

- The leaderboard regression tests are static source checks. They do **not** compile or execute Firestore Security Rules against the Firebase Emulator.
- Firebase Emulator adversarial Rules tests and deployment of the updated `firestore.rules` to the live Firebase project have not been completed.
- Live Railway Origin configuration and cross-device production reconnect tests have not been completed.
- Firebase Admin SDK authentication, durable ranked event persistence, deterministic replay verification, match finalization, and atomic rating-ledger updates are specified but not implemented. Ranked mode must remain disabled until those items pass the release gates in `RANKED_MATCH_VERIFICATION.md`.
