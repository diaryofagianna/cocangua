<h1 align="center">Cờ Cá Ngựa 3D</h1>

<p align="center">Vietnamese Ludo-inspired 3D tabletop board game built with React, Three.js, Express, and WebSockets.</p>

## Features

- **3D Tabletop & Cosmic Victory Stage**: Built directly with Three.js (`src/scene/ThreeBoardCanvas.tsx`) featuring a 52-cell outer loop, finish staircases, 3D dice tray, capture FX, and cosmic victory celebration.
- **Classic Horse + 12 Zodiac Skins**: Choose between the classic toy horse and 12 procedural 3D zodiac figurines (`src/scene/zodiacModels.ts`), persisted in `localStorage`.
- **Traditional & Quick Rules**: Supports both 2-dice traditional rules (deploy on 1, 6, or doubles; no-jumping rule; exact finish-lane climbing) and 1-dice mode (`src/game/rules.ts`).
- **Play Modes**:
  - Single-player vs AI (`casual` and `smart` difficulty).
  - Local pass-and-play (2–4 configurable human/bot/off seats).
  - Real-time online multiplayer via Express + WebSocket (`server.ts`) with 6-character room codes, seat claiming, room chat, and 14-second disconnect/reconnect recovery.
- **Multilingual & Audio**: Vietnamese (`vn`), English (`en`), and Russian (`ru`) UI (`src/i18n.ts`), plus procedural Web Audio API sound effects (`src/utils/sound.ts`).

## Stack

- React 19 + TypeScript + Tailwind CSS v4
- Three.js (`three`) + Lucide icons
- Express 4 + WebSocket (`ws`) on Node.js 22+
- Vite 8

## Run locally

Requirements: Node.js >= 22.12 and npm >= 10.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Run automated tests (rules + two-client WebSocket multiplayer integration):

```bash
npm test
```

Type-check and production build:

```bash
npm run lint
npm run build
```

## Split Deployment (Railway Backend + GitHub Pages Frontend)

GitHub Pages serves static files only and cannot run `server.ts`. To enable online multiplayer across devices:

1. **Deploy backend to Railway** (`railway.json` is preconfigured):
   - Build Command: `npm run build`
   - Start Command: `npm run start`
   - Healthcheck Path: `/api/health`
   - Keep **1 replica** (active rooms are currently stored in-memory via `Map`; restarting clears active rooms).
   - Optional env var: `CORS_ORIGIN` (defaults to `*`, or set to your GitHub Pages origin such as `https://diaryofagianna.github.io`).
   - Recommended browser-origin restriction: set Railway variable `WEBSOCKET_ALLOWED_ORIGINS=https://diaryofagianna.github.io` (comma-separated exact origins are supported). When unset, WebSocket accepts any Origin; non-browser clients without an Origin header remain allowed.
   - Player seat recovery uses a private cryptographic token returned only to that player's connection and stored in that browser tab's `sessionStorage`. The public `clientId` shown in room snapshots is not sufficient to reclaim an occupied seat.
2. **Connect GitHub Pages**:
   - Generate a public domain in Railway (e.g. `https://cocangua-production.up.railway.app`).
   - Add GitHub Repository Variable `VITE_WS_URL=wss://cocangua-production.up.railway.app/ws`.
   - `.github/workflows/deploy-pages.yml` injects `VITE_WS_URL` during `npm run build` and automatically routes room lookups (`/api/rooms/:code`) and WebSocket connections (`/ws`) to the Railway backend.
3. **Verify**:
   - Check `GET https://<your-railway-domain>/api/health` returns `{"ok":true,"activeRooms":0}`.

## Project Notes

See [CHANGELOG.md](./CHANGELOG.md) and [VERIFICATION.md](./VERIFICATION.md).
