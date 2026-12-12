# Verification report — v0.5.0

## Automated test suites

- **`npm test`** (`node --import tsx --test src/game/rules.test.ts src/game/onlineConnect.test.ts src/server/abuseProtection.test.ts src/server/roomLifecycle.test.ts src/server/rankedService.test.ts src/services/leaderboardSecurity.test.ts src/game/multiplayer.test.ts`): **56 tests passed, 0 failed** (19 rules/audio/i18n/profile + 4 online cold-start/retry helpers + 4 abuse-protection/CSPRNG-dice + 7 room-lifecycle + 8 ranked-service/Elo + 5 leaderboard/rules-security + 9 multiplayer integration tests).
- **`npm run test:emulator:suite`** (`tests/firestore.rules.test.mjs` + `src/server/rankedService.emulator.test.ts`): **8 emulator tests** (7 Firestore Rules tests seeding server-only fixtures with `@google-cloud/firestore` and verifying client read/write rules + 1 ranked Admin transaction/replay test). In containers without a Java runtime, these skip cleanly unless `FIRESTORE_EMULATOR_HOST` is provided; `.github/workflows/ci.yml` installs Java 21 and executes them against `firebase.emulator.json` (`--only firestore`).

### Coverage

- **Game rules & geometry (`src/game/rules.test.ts` — 19 tests)**:
  - 52 distinct outer track cells and symmetric finish gates.
  - Two-dice deploy (1, 6, or doubles) and one-dice deploy (1 or 6) with bonus roll cap.
  - No-jumping rule, gate overshoot prevention, friendly-piece protection, opponent kicks, finish-lane climbing (`3..6`), and win detection.
  - `casual` and `smart` bot move selection and clockwise skipping of closed seats.
  - Web Audio adapter safe fallback and mute persistence.
  - `vn` / `en` / `ru` i18n key parity, log formatting, zodiac/classic character storage, and `PlayerProfile` persistence.
- **Abuse protection & server CSPRNG (`src/server/abuseProtection.test.ts` — 4 tests)**:
  - 8-character room codes generated from the non-ambiguous alphabet via `crypto.randomInt`.
  - Fixed-window rate limiting enforcement and expiry reset.
  - Cryptographic dice (`rollCryptographicDice`) using `crypto.randomInt(1, 7)` for server human/bot rolls and regression guard verifying zero `Math.random()` usage in `server.ts`.
- **Room lifecycle (`src/server/roomLifecycle.test.ts` — 7 tests)**:
  - Authenticated room creator ownership for closing rooms, active guest socket protection, unconfirmed `httpClients` exclusion, and abandoned-room quota release.
- **Ranked service & Elo (`src/server/rankedService.test.ts` — 8 tests)**:
  - Firebase ID token verification, email-verification gate, App Check enforcement, single-use rate-limited WS tickets, and zero-sum multiplayer Elo calculation.
- **Leaderboard & rules security (`src/services/leaderboardSecurity.test.ts` — 5 tests)**:
  - `leaderboard` read-only for clients, immutable `users/{uid}` career/verified counters, non-ranked client match history (`matches` with `integrity: 'client_reported'` and `rankedEligible: false` wired via `recordCloudMatchResult`), explicit `rankedSeasons` / `rankedMatches` / `matchResults` read gates, and deny-all client writes on server-only paths (`events`, `commands`, `ratingLedger`, `ratingEvents`, `onlineRooms`).
- **Cold-start timing, backoff & retry classification (`src/game/onlineConnect.test.ts` — 4 tests)**:
  - `90s` cold-start budget, `20s` WebSocket connect timeout, `25s` entry reply/HTTP attempt timeout, exponential backoff clamping, transient failure classification (`502`/`503`/`504`/`408`/network abort vs structured `room:error`), and unique `requestId` generation.
- **Multiplayer integration (`src/game/multiplayer.test.ts` — 9 end-to-end/integration tests)**:
  - Health endpoint (`GET /api/health`) and CORS header (`Access-Control-Allow-Origin`) check.
  - Two WebSocket clients connecting to `/ws`: Client A creates room, REST room lookup (`GET /api/rooms/:code`) returns active room metadata, Client B joins room.
  - Real-time room chat broadcast from Client A to Client B.
  - Host starts match, rolls dice, executes legal moves until deterministic turn transition to seat `0`, and Client B rolls on seat `0` with state synced to Client A.
  - Client B disconnects (`connected: false` reflected on seat) and reconnects with the same `clientId` and `resumeToken`, restoring seat ownership and active `gameState`.
  - `WEBSOCKET_ALLOWED_ORIGINS` enforcement alongside same-origin browser upgrades.
  - HTTP REST fallback (`/api/rooms`, `/api/rooms/:code/join`, `/start`, `/roll`, `/move`, `/chat`, `/leave`), mixed WS + HTTP sync, and rejection of unjoined/unauthenticated HTTP `/action` & `/snapshot` presence spoofing and unauthorized/no-op actions.
  - Multi-room durable persistence restore across server restarts (`1` and `2` independent rooms with private resume tokens) and staged reconnect failure recovery.
  - Idempotent `room:create` with `requestId` deduplicating duplicate HTTP retries (`201` -> `200`) and WS-to-HTTP fallback without creating extra rooms.
- **Firestore Emulator suites (`tests/firestore.rules.test.mjs`, `src/server/rankedService.emulator.test.ts`)**:
  - `tests/firestore.rules.test.mjs` uses `@google-cloud/firestore` Admin seeding (no client SDK admin bypass) to verify read/write boundaries across `leaderboard`, `users`, `matches`, `rankedSeasons`, `leaderboards`, `rankedMatches`, `matchResults`, `events`, `commands`, `ratingLedger`, `ratingEvents`, and `onlineRooms`.
  - `src/server/rankedService.emulator.test.ts` verifies atomic event append, replay digest verification, duplicate command handling, and idempotent match rating.

## Type-checking, Lint, Build & Browser Checks

- `npm run lint` (`tsc --noEmit`) & `npm run check`: **passed with 0 errors**.
- `npm run lint:rules` (`eslint firestore.rules`): **passed with 0 errors**.
- `npm run build` (`vite build`) & `GITHUB_PAGES=true npm run build`: **succeeded cleanly**.
- Local runtime & browser check (`http://localhost:3000` via Playwright CLI): verified desktop (`1440x900`) and mobile (`390x844`) boot, home, records modal (`Profile` / `History` / `Leaderboard`), and two-session online room creation, invite join, lobby sync, match start, chat, and roll/turn sync with zero console errors.

## Deployment & configuration

- **Frontend:** GitHub Pages workflow (`.github/workflows/deploy-pages.yml`) with `GITHUB_PAGES=true` and `VITE_WS_URL=wss://cocangua-multiplayer-izu6.onrender.com/ws`.
- **Backend:** Render Free Web Service Blueprint (`render.yaml`, Singapore, health check `/api/health`) and Railway config (`railway.json`, `npm run start`, `/api/health`).
- **Firestore rules (`firestore.rules`):** Lint-verified; deploy to Firebase (`ai-studio-applet-webapp-b8f8f`, database `ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a`) via `firebase deploy --only firestore:rules --project ai-studio-applet-webapp-b8f8f` if deploying outside this environment.

