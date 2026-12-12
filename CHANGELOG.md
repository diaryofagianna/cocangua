# Changelog

## Post-v0.5.0 — Render Hosting & Durable Online Rooms

- Activated the split production deployment: GitHub Pages frontend and Render Free Node.js WebSocket backend in Singapore.
- Added Firestore-backed persistence for authoritative online-room snapshots and SHA-256 hashes of private seat-resume tokens; eligible rooms are restored before the backend begins listening.
- Enabled required Firestore persistence in both the live Render environment and `render.yaml`, preventing a future Blueprint sync from reverting the feature to RAM-only rooms.
- Set the current online-room reconnect grace window to 60 seconds and retained the two-hour inactive-room expiry policy.
- Added a multi-room restart regression test covering two independent rooms and their private seat-resume credentials.
- Live restart smoke test: the project owner confirmed both test rooms recovered after a Render redeploy.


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
