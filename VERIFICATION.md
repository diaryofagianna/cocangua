# Verification report — v0.5.0

## Automated test suite

`npm test` (`node --import tsx --test src/game/rules.test.ts src/game/multiplayer.test.ts`) completed successfully: **24 tests passed, 0 failed** (19 rules tests + 5 multiplayer integration tests).

### Coverage

- **Game rules & geometry (`src/game/rules.test.ts` — 19 tests)**:
  - 52 distinct outer track cells and symmetric finish gates.
  - Two-dice deploy (1, 6, or doubles) and one-dice deploy (1 or 6) with bonus roll cap.
  - No-jumping rule, gate overshoot prevention, friendly-piece protection, opponent kicks, finish-lane climbing (`3..6`), and win detection.
  - `casual` and `smart` bot move selection and clockwise skipping of closed seats.
  - Web Audio adapter safe fallback and mute persistence.
  - `vn` / `en` / `ru` i18n key parity, log formatting, zodiac/classic character storage, and `PlayerProfile` persistence.
- **Multiplayer integration (`src/game/multiplayer.test.ts` — 5 end-to-end/integration tests)**:
  - Health endpoint (`GET /api/health`) and CORS header (`Access-Control-Allow-Origin`) check.
  - Two WebSocket clients connecting to `/ws`: Client A creates room, REST room lookup (`GET /api/rooms/:code`) returns active room metadata, Client B joins room.
  - Real-time room chat broadcast from Client A to Client B.
  - Host starts match, rolls dice, and executes a legal move with state broadcast to Client B.
  - Client B disconnects (`connected: false` reflected on seat) and reconnects with the same `clientId`, restoring seat ownership and active `gameState`.
  - Origin allowlist (`WEBSOCKET_ALLOWED_ORIGINS`) enforcement alongside same-origin browser upgrades.

## Type-checking, Build & Server Smoke Check

- `npm run lint` (`tsc --noEmit`): **passed with 0 errors**.
- `npx eslint firestore.rules`: **passed with 0 errors**.
- `npm run build` (`vite build`): **succeeded cleanly**.
- Local server check (`tsx server.ts` on `0.0.0.0:3000`):
  - `GET /api/health` returned `200 OK` with `{"ok":true,"activeRooms":0}` and CORS headers.
  - `GET /` returned `200 OK`.

## Live deployment verification

- **Frontend:** GitHub Pages — `https://diaryofagianna.github.io/cocangua/`.
- **Backend:** Render Free Web Service in Singapore — `https://cocangua-multiplayer-izu6.onrender.com`, branch `main`, health check `/api/health`.
- **Durable storage:** Firestore persistence is required and enabled through the Render environment; the repository Blueprint now carries the same enabled values so a later Blueprint sync does not disable recovery.
- **CI:** GitHub Actions run #124 passed for the deployed merge commit (type-check, production build, and `npm test`).
- **Manual restart smoke test:** the project owner confirmed that both test rooms were recoverable after the live Render redeploy. The corresponding startup log reported one restored room; this count discrepancy is kept visible rather than silently treated as a confirmed two-room backend count.
- **Multi-room regression test:** the multiplayer suite now explicitly creates two independent rooms, restarts the server, and verifies both room codes and seat-resume tokens can be restored from the durable store.

