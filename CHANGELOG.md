# Changelog

## Post-v0.5.0 — Render Hosting, Firestore Records & Security Hardening

- Activated the split production deployment: GitHub Pages frontend (`VITE_WS_URL=wss://cocangua-multiplayer-izu6.onrender.com/ws`) and Render Free Node.js WebSocket backend in Singapore (`render.yaml`), alongside `railway.json` for Railway deployments.
- Added Firestore-backed persistence for authoritative online-room snapshots and SHA-256 hashes of private seat-resume tokens; eligible rooms are restored before the backend begins listening.
- Enabled required Firestore persistence in both the live Render environment and `render.yaml`, preventing a future Blueprint sync from reverting the feature to RAM-only rooms.
- Set the current online-room reconnect grace window to 60 seconds and retained the two-hour inactive-room expiry policy.
- Added Google Sign-In profile sync, client-reported non-ranked match history (`/matches`), read-only public global leaderboard (`/leaderboard`), and hardened `firestore.rules` + `firebase-blueprint.json` with explicit read rules (`rankedSeasons`, `rankedMatches`, `matchResults`) and server-only locks.
- Unified all 56 unit, cold-start connection/backoff, rules-security, room-lifecycle, ranked Elo, abuse-protection (including Node.js `crypto.randomInt()` online dice & `randomUUID()` server IDs), HTTP presence/authorization verification, and multiplayer integration tests into `npm test`, added `npm run lint:rules` and `npm run test:emulator` (`firebase.emulator.json` with `@google-cloud/firestore` admin seeding in `tests/firestore.rules.test.mjs`), and wired both into `.github/workflows/ci.yml`.
- Aligned client WebSocket/HTTP cold-start timeouts (`90s` wake budget, `20s` WS connect, `25s` entry reply/attempt) with Render Free wake times, added an accessible **"Đang đánh thức máy chủ"** (`Waking up server`) status indicator and exponential backoff retries, and made `room:create` idempotent across retries and WS-to-HTTP fallbacks via `requestId` (`src/game/onlineConnect.ts`, `server.ts`).

## 0.5.0 — Real-time WebSocket Multiplayer, Two-Dice Rules & Split Deployment

- Added authoritative Express + WebSocket multiplayer backend (`server.ts`) supporting room creation, 8-character non-ambiguous room codes, REST room lookup (`/api/rooms/:code`), health checks (`/api/health`), seat claiming, host reassignment, room chat, and disconnect/reconnect grace handling.
- Added full two-dice and one-dice Vietnamese Cờ Cá Ngựa rules (`src/game/rules.ts`): deploy on 1, 6, or doubles; no-jumping rule; exact finish-lane climbing (`slots 3..6`); bonus-roll cap; and `casual` / `smart` AI bots.
- Built full-viewport Three.js 3D board, toy horse & 12 zodiac figurine models, dice tray, capture FX, and cosmic victory celebration (`src/scene/`).
- Added Vietnamese (`vn`), English (`en`), and Russian (`ru`) localization (`src/i18n.ts`) and local player profile stats persistence (`src/game/playerProfile.ts`).
- Prepared split deployment for GitHub Pages + Node.js hosting (`railway.json` & `render.yaml`):
  - Added `railway.json` (`npm run build` / `npm run start`, `/api/health` healthcheck) and `render.yaml` (`npm install --no-audit --no-fund` / `npm run start`, `/api/health`).
  - Updated `.github/workflows/deploy-pages.yml` to inject `VITE_WS_URL` at build time.
  - Added `/api` CORS headers in `server.ts` and derived HTTP API base URL from `VITE_WS_URL` in `src/App.tsx` / `src/components/ScreenOverlays.tsx`, with same-origin `/ws` fallback when hosted together.
- Added automated two-client WebSocket integration tests (`src/game/multiplayer.test.ts`), abuse protection tests (`src/server/abuseProtection.test.ts`), and 19 rules/audio/i18n/profile tests (`src/game/rules.test.ts`).

## 0.4.0 — Twelve Zodiac Character Collection

- Added all twelve individual zodiac character skins plus classic horse fallback.
- Connected each player's selected character skin to all four pieces on the 3D board and persisted selections in `localStorage`.

## 0.3.0 — Audio, capture FX & expressive mascots

- Added a Web Audio API sound layer with procedural dice roll/settle, selection, movement ticks, launch, capture impact, finish, victory fanfare, mascot chirp and UI feedback.
- Added a persistent sound on/off toggle to Home, gameplay and Victory screens.
- Added capture sequence FX and victory confetti/halo polish.

## 0.2.0 — Mascot screens & expressive racers

- Added dedicated Home and Victory mascot scenes, runtime head/eye animations, and screen flow: Home → Game → Victory.
