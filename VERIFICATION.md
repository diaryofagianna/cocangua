# Verification report — v0.5.0

## Automated test suite

`npm test` (`node --import tsx --test src/game/rules.test.ts src/game/multiplayer.test.ts`) completed successfully: **21 tests passed, 0 failed**.

### Coverage

- **Game rules & geometry (`src/game/rules.test.ts` — 19 tests)**:
  - 52 distinct outer track cells and symmetric finish gates.
  - Two-dice deploy (1, 6, or doubles) and one-dice deploy (1 or 6) with bonus roll cap.
  - No-jumping rule, gate overshoot prevention, friendly-piece protection, opponent kicks, finish-lane climbing (`3..6`), and win detection.
  - `casual` and `smart` bot move selection and clockwise skipping of closed seats.
  - Web Audio adapter safe fallback and mute persistence.
  - `vn` / `en` / `ru` i18n key parity, log formatting, zodiac/classic character storage, and `PlayerProfile` persistence.
- **WebSocket multiplayer integration (`src/game/multiplayer.test.ts` — 2 tests, end-to-end)**:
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

## External deployment scope

- Live Railway service provisioning, `VITE_WS_URL` GitHub repository variable setup, and physical two-phone playtesting over the public internet remain external operational steps outside the local container.
