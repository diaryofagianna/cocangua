# Changelog

## Unreleased — Security & Reliability Audit

- Added cryptographically random per-seat resume tokens; public `clientId` values no longer grant control of an occupied seat.
- Rotate private resume tokens after each successful recovery so a previously used token cannot be replayed.
- Switched online server dice rolls to Node.js `crypto.randomInt()` while keeping local/offline dice behavior unchanged.
- Close the previous WebSocket on valid seat recovery and ignore messages/close events from superseded sockets.
- Added optional exact-origin allowlisting through `WEBSOCKET_ALLOWED_ORIGINS`, a per-connection message-rate limit, a 500-room in-memory cap, and cryptographically generated room codes.
- Fixed existing-profile cloud synchronization so it no longer rewrites immutable `createdAt` during an update.
- Added a dedicated TypeScript check to CI before the production build.
- Added multiplayer session-security tests and documented the remaining leaderboard trust boundary.

## 0.5.0 — Real-time WebSocket Multiplayer, Two-Dice Rules & Split Deployment

- Added authoritative Express + WebSocket multiplayer backend (`server.ts`) supporting room creation, 6-character room codes, REST room lookup (`/api/rooms/:code`), health checks (`/api/health`), seat claiming, host reassignment, room chat, and 14-second disconnect/reconnect grace handling.
- Added full two-dice and one-dice Vietnamese Cờ Cá Ngựa rules (`src/game/rules.ts`): deploy on 1, 6, or doubles; no-jumping rule; exact finish-lane climbing (`slots 3..6`); bonus-roll cap; and `casual` / `smart` AI bots.
- Built full-viewport Three.js 3D board, toy horse & 12 zodiac figurine models, dice tray, capture FX, and cosmic victory celebration (`src/scene/`).
- Added Vietnamese (`vn`), English (`en`), and Russian (`ru`) localization (`src/i18n.ts`) and local player profile stats persistence (`src/game/playerProfile.ts`).
- Prepared split deployment for GitHub Pages + Railway:
  - Added `railway.json` (`npm run build` / `npm run start`, `/api/health` healthcheck).
  - Updated `.github/workflows/deploy-pages.yml` to inject `VITE_WS_URL` at build time.
  - Added `/api` CORS headers in `server.ts` and derived HTTP API base URL from `VITE_WS_URL` in `src/App.tsx` / `src/components/ScreenOverlays.tsx`, with same-origin `/ws` fallback when hosted together.
- Added automated two-client WebSocket integration test (`src/game/multiplayer.test.ts`) alongside 19 rules/audio/i18n/profile tests (`npm test`: 20/20 passing).

## 0.4.0 — Twelve Zodiac Character Collection

- Added all twelve individual zodiac character skins plus classic horse fallback.
- Connected each player's selected character skin to all four pieces on the 3D board and persisted selections in `localStorage`.

## 0.3.0 — Audio, capture FX & expressive mascots

- Added a Web Audio API sound layer with procedural dice roll/settle, selection, movement ticks, launch, capture impact, finish, victory fanfare, mascot chirp and UI feedback.
- Added a persistent sound on/off toggle to Home, gameplay and Victory screens.
- Added capture sequence FX and victory confetti/halo polish.

## 0.2.0 — Mascot screens & expressive racers

- Added dedicated Home and Victory mascot scenes, runtime head/eye animations, and screen flow: Home → Game → Victory.
