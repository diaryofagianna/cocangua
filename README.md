# Cờ Cá Ngựa 3D

> *Vietnamese Ludo reimagined as a tactile 3D toy tabletop with 12 zodiac racers and real-time online rooms.*

<p align="center">
  <a href="https://diaryofagianna.github.io/cocangua/">
    <img src="public/og-cover.jpg" alt="Cờ Cá Ngựa 3D — Terracotta 3D tabletop, 4 team figurines, dice, and Sleepy Goat mascot" width="840" />
  </a>
</p>

<p align="center">
  <a href="https://diaryofagianna.github.io/cocangua/">
    <img src="https://img.shields.io/badge/Official_Live_Demo-Play_Now-F15F57?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Official Live Demo" />
  </a>
  <a href="https://cocangua-multiplayer-izu6.onrender.com/api/health">
    <img src="https://img.shields.io/badge/Multiplayer_Server-Online-34B37E?style=for-the-badge&logo=render&logoColor=white" alt="Multiplayer Server Status" />
  </a>
</p>

<p align="center">
  <strong>Official Live Demo:</strong> <a href="https://diaryofagianna.github.io/cocangua/">https://diaryofagianna.github.io/cocangua/</a>
  &nbsp;·&nbsp;
  <a href="#preview">Preview</a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#getting-started">Getting Started</a>
</p>

**Cờ Cá Ngựa 3D** brings Vietnam's classic four-color horse racing board game into a sunlit 3D WebGL tabletop designed for solo matches, couch pass-and-play, and browser multiplayer with friends. Built around tactile ceramic board geometry, traditional two-dice strategy, and 12 collectible zodiac figurines, it pairs quick local play with synchronized online rooms and cloud career records.

---

## Preview

<p align="center">
  <img src="public/assets/preview.gif" alt="Cờ Cá Ngựa 3D — Short motion preview showing 3D horse figurines and dice roll on the terracotta board" width="460" />
  <br />
  <em>Short gameplay motion preview: glossy 3D horse pieces and oversized dice settling onto the terracotta board.</em>
</p>

<p align="center">
  <img src="public/icon-512.png" alt="Cờ Cá Ngựa 3D — App icon showing coral 3D toy horse on the tabletop board" width="240" />
  &nbsp;&nbsp;
  <img src="public/assets/aistudio/Palette_Card_1x_f8f11b4d.png" alt="Cờ Cá Ngựa 3D — Brand Coral, Paper Cream, Reading Ink, and pastel palette card" width="480" />
  <br />
  <em>App icon (<code>public/icon-512.png</code>) and studio color specification (<code>Brand Coral #F15F57</code>, <code>Paper Cream #FAF0DC</code>, <code>Reading Ink #321E14</code>).</em>
</p>

> - **Social Preview (`1200×630`):** [`public/og-cover.jpg`](public/og-cover.jpg) powers OpenGraph (`og:image`), Twitter (`summary_large_image`), and can also be uploaded directly under **GitHub Repository Settings → General → Social preview**.
> - **Full Motion Clip:** [`public/assets/aistudio/C__C__NG_A_-_VIETNAMESE_LUDO_BOARD_GAME__--_Behance_83b66d20.mp4`](public/assets/aistudio/C__C__NG_A_-_VIETNAMESE_LUDO_BOARD_GAME__--_Behance_83b66d20.mp4)

---

## Overview

### The idea

Traditional **Cờ Cá Ngựa** thrives on tense table moments: rolling doubles to break out of the stable, blocking a rival without jumping over pieces, kicking an opponent back to base, and climbing the final `1 → 6` home staircase. This project translates that tactile wooden-and-ceramic tabletop feel directly into the browser without downloads, keeping the camera interactive, the rules faithful, and every roll legible at a glance.

### Who is it for?

- **Friends & families** wanting a shared pass-and-play or private online room across phones and desktops.
- **Solo players** looking for quick matches against `casual` or `smart` AI bots.
- **Vietnamese board-game fans** exploring traditional rules in Vietnamese (`vn`), English (`en`), or Russian (`ru`).

### What makes it different?

- **Authoritative rules engine & multiplayer sync:** All legal moves, no-jumping path checks, bonus-roll caps, and turn transitions run on a shared deterministic ruleset (`src/game/rules.ts`) enforced on both client and WebSocket server (`server.ts`).
- **Procedural 3D world with zero heavy asset packs:** The 52-cell board, dice tray, Sleepy Goat mascot, classic horse, and all 12 zodiac figurines are generated procedurally in Three.js (`src/scene/`).
- **Graceful offline-to-cloud progression:** Guest/local play keeps stats and history in `localStorage`. Signed-in, email-verified online participants receive server-verified cloud history and leaderboard totals; the client only reads its own history/profile and the public aggregate leaderboard.

---

## Features

### 1. Play Solo, Pass & Play, or Online Rooms

Switch seamlessly between single-player, local tabletop, and real-time multiplayer:

- **vs AI & Quick Match:** Face 3 AI opponents with selectable `casual` or `smart` decision heuristics.
- **Pass & Play (Local):** Configure 2–4 seats on a single device with `Human`, `Bot`, or `Off` per color.
- **Online Multiplayer:** Create a private room with an 8-character cryptographically random code, share a one-tap invite link, claim open seats, chat or send quick reactions in-room, and recover automatically from brief disconnects within a 60-second grace window; active room snapshots are persisted to Firestore and restored after backend restarts.

### 2. Traditional Two-Dice & One-Dice Rules

Every match enforces authentic Vietnamese Cờ Cá Ngựa mechanics:

- **Deploy:** Roll `1`, `6`, or any double (in 2-dice mode) to deploy a piece from the stable.
- **No jumping & exact home-gate entry:** Pieces cannot pass over occupied cells along the 52-tile loop and must land squarely on their Home Gate before entering the staircase.
- **Finish-lane climbing & bonus rolls:** Climb slots `1 → 6` in exact step order (win by filling slots `3, 4, 5, 6`), with up to 2 consecutive bonus turns on doubles, `1 & 6`, or `1` / `6` in single-die mode.

### 3. 12 Zodiac Figurines, Procedural Audio & Cloud Records

Customize each color team and track your career over time:

- **13 playable 3D skins:** Classic toy horse plus all 12 Vietnamese zodiac figurines (`Tý` through `Hợi`), mirrored in real time across the 3D board and UI avatar snapshots.
- **Synthesized Web Audio FX:** Procedural dice tumbles, piece hops, kick impacts, finish chimes, mascot chirps, and victory fanfare with a persistent mute toggle.
- **Profile, Match History & Leaderboard:** Track local/AI career records on the device. Sign in with Google to save profile preferences, read your own server-verified online match history, and view the verified global leaderboard.

---

## Design & Experience

### Visual direction

**Whimsical Cosmic 3D** pairs a deep starry cosmic backdrop (`#140F34`) and warm terracotta board (`#AA6048`) with crisp, high-contrast UI cards inspired by stationery paper cream and coral printmaking.

### Color & typography

| Role | Token / Font | Purpose |
| --- | --- | --- |
| Primary Accent | `#F15F57` (`Brand Coral`) | Primary CTAs, roll button, active highlights |
| Surface | `#FAF0DC` (`Paper Cream`) | Modal cards, overlays, soft reading surfaces |
| Ink & Borders | `#321E14` (`Reading Ink`) | Typography, 2px crisp comic borders, focus outlines |
| Highlight | `#FAD282` (`Daisy Butter`) | Badges, victory highlights, hover accents |
| Tabletop & Mint | `#AA6048` / `#C3DCCA` / `#E8EFCF` | Root board canvas & calm control pills |
| Display & Body type | `Be Vietnam Pro` | Vietnamese-complete geometric UI headings and labels |
| Numeric type | `JetBrains Mono` | Room codes, turn counters, and career KPI tables |

### Responsive experience & accessibility

- **Mobile-to-desktop viewport:** Responsive overlays adapt cleanly from `360px` mobile portrait screens (`100dvh` with `viewport-fit=cover` safe areas, two-row Home header, and 2×2 team character grid) to widescreen desktop layouts (4-column team selector and `max-w-3xl` lobby/mode dialogs).
- **iPhone Home Screen support:** Includes `180x180`, `167x167`, `152x152`, and `120x120` PNG `apple-touch-icon` assets and iOS web app metadata.
- **Keyboard & reduced motion:** Supports full keyboard shortcuts (`Space`, `R`, `P`, `M`, `Escape`, `Enter`), accessible dialog roles, and `@media (prefers-reduced-motion: reduce)` animation fallbacks.

---

## Tech Stack

| Area | Technology | Role |
| --- | --- | --- |
| Frontend | React 19, Three.js, Lucide Icons | Interactive 3D tabletop, HUD overlays, modals |
| Language | TypeScript | Strict types shared across client, rules engine, and server |
| Styling | Tailwind CSS v4 | Responsive layout, theme tokens, custom scrollbars |
| Multiplayer Server | Node.js 24+, Express 4, `ws` | Authoritative rooms, REST lookup, WebSocket state sync |
| Cloud Data & Auth | Firebase Auth, Cloud Firestore | Optional Google Sign-In, match history, leaderboard, durable online-room snapshots |
| Testing & Tooling | `node --test`, `tsx`, ESLint, Vite 8 | Unit/integration tests, type-check, rules audit, bundling |
| Deployment | GitHub Pages + Render Free | Split static frontend + Node.js WebSocket backend |

---

## Architecture

```text
cocangua/
├── .github/workflows/    # CI checks and GitHub Pages deployment workflow
├── public/               # App icons (apple-touch-icon, 192/512 PNGs), .nojekyll, reference art
├── src/
│   ├── assets/           # Bundled artwork assets
│   ├── components/       # BootScreen, CharacterSelector, DiceTray, RulesModal, RecordsModal, overlays
│   ├── game/             # Pure rules engine, board geometry, zodiac metadata, WS protocol, tests
│   ├── scene/            # Three.js board, dice, horses, 12 zodiacs, goat mascot, cosmic victory FX
│   ├── services/         # Firestore profile, match history, and leaderboard service
│   ├── utils/            # Procedural Web Audio synthesizer
│   ├── App.tsx           # Game flow, multiplayer client, keyboard controls, HUD orchestration
│   ├── firebase.ts       # Firebase app, Auth popup handling, and Firestore setup
│   └── i18n.ts           # Vietnamese, English, and Russian dictionaries
├── server.ts             # Express server, /api/health, /api/rooms/:code, and /ws multiplayer engine
├── src/server/roomStore.ts # Firestore snapshots, private resume tokens, expiry and room restore
├── firebase-blueprint.json & firestore.rules  # Firestore data schema and hardened security rules
├── render.yaml           # Render Free Web Service Blueprint for multiplayer
└── package.json          # Scripts, dependencies, and Node >=22.0.0 engine requirement
```

The browser client renders the 3D scene via Three.js and drives local/AI games directly through `src/game/rules.ts`. In online mode, player actions (`ROLL`, `MOVE`, `CHAT`) are sent over WebSocket to `server.ts`, which validates every move against the same `rules.ts` engine and broadcasts authoritative `RoomSnapshot` state back to connected clients. Local/AI play records stats in `localStorage`; online match outcomes are derived from the server's authoritative state and written by Firebase Admin to Firestore. Browser writes to `/matches`, `/matchResults`, and `/leaderboard` are denied by `firestore.rules`.

---

## Getting Started

### Prerequisites

- **Node.js `>= 22.0.0`** and **npm `>= 10`**.
- *(Optional)* A **Firebase** project configuration in `firebase-applet-config.json` if deploying your own cloud profile/leaderboard backend.

### Installation

```bash
# Clone the repository
git clone https://github.com/diaryofagianna/cocangua.git
cd cocangua

# Install dependencies
npm install
```

### Run locally

```bash
# Starts Express + WebSocket server with Vite middleware on port 3000
npm run dev
```

Open `http://localhost:3000`.

### Test & build

```bash
# Run unit rules, multiplayer recovery, and anti-abuse tests
npm test

# Run TypeScript type check
npm run lint

# Create a production build in dist/
npm run build
```

---

## Usage

1. Wait briefly on the **Boot Screen** (or press `Enter` / `Space` / **Enter Board**) to reveal the interactive 3D tabletop.
2. Tap the **Sleepy Goat (`Dê Ngủ`)** mascot, press `Space`, or click **Start Playing** / **Play With Friends** to start a solo match or open/join an 8-character online room.
3. Roll the dice, tap any highlighted piece (or die filter pill) to move, and race all 4 pieces into finish slots `3, 4, 5, 6`.

| Action | Control | Result |
| --- | --- | --- |
| Enter board from Boot / Home | Tap **Sleepy Goat**, or press `Enter` / `Space` | Wakes mascot / advances directly into the match |
| Roll dice on your turn | `Space` or click dice/button | Triggers 3D dice roll |
| Reset 3D camera angle | `R` | Smoothly returns camera to default framing |
| Pause / close open modal | `P` or `Escape` | Toggles pause menu or dismisses active dialog |
| Mute / unmute audio | `M` | Toggles synthesized sound effects |

---

## Configuration

Create a local `.env` file from `.env.example` when configuring custom hosts or split deployments:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_WS_URL` | Only for split hosting | Public WebSocket endpoint for the multiplayer server (e.g. `wss://cocangua-multiplayer-izu6.onrender.com/ws`). When served from `server.ts` (`BASE_URL === '/'`), the client probes `/api/health` and prefers the live same-origin `/ws` backend automatically, falling back cleanly if `VITE_WS_URL` is unreachable. |
| `WEBSOCKET_ALLOWED_ORIGINS` | Only for split hosting | Comma-separated allowed `Origin` values for cross-origin `/ws` upgrades (e.g. `https://diaryofagianna.github.io`). Same-origin browser requests are always allowed alongside listed origins; leave empty to allow all origins. |
| `CORS_ORIGIN` | No | Allowed origin(s) for `/api/*` endpoints when frontend and backend run on different domains (falls back to `WEBSOCKET_ALLOWED_ORIGINS` or `*`). |
| `PORT` | No | HTTP & WebSocket server port (defaults to `3000`; injected automatically by hosting platforms). |
| `GEMINI_API_KEY` | No | Optional server-side API key placeholder kept out of client bundles. |
| `ROOM_PERSISTENCE_ENABLED` | Optional | Set to `true` to persist room snapshots and private resume tokens in the named Firestore database. |
| `ROOM_PERSISTENCE_REQUIRED` | Optional | Set to `true` with persistence enabled so the backend fails closed instead of silently reverting to RAM-only rooms. |
| `FIREBASE_PROJECT_ID` / `FIRESTORE_DATABASE_ID` | For room persistence | Project and existing named Firestore database identifiers. |
| `GOOGLE_APPLICATION_CREDENTIALS` | For room persistence | Path to a Render Secret File containing a service-account key with Firestore data access. Never commit the key. |
| `FIRESTORE_ROOMS_COLLECTION` | No | Server-only collection for snapshots (`onlineRooms` by default). |

Keep private credentials out of version control and client-side `VITE_*` variables.

### Deploy Firestore rules to the application database

The web client and backend both use the named Firestore database `ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a` in Firebase project `ai-studio-applet-webapp-b8f8f`. `firebase.json` explicitly associates `firestore.rules` with this database so the deploy command cannot silently target only `(default)`.

After reviewing the Rules diff and confirming the Firebase CLI is authenticated to the intended account, run from the repository root:

```bash
firebase deploy --only firestore:rules --project ai-studio-applet-webapp-b8f8f
```

This deploys Rules only; it does not deploy Render or GitHub Pages. Verify the published Rules release under that named database in Firebase Console before deploying the matching backend.

### Enable durable room recovery on Render

The server stores each authoritative room snapshot and SHA-256 hashes of private seat-resume tokens in the existing named Firestore database. The browser client cannot read or write the `onlineRooms` collection; it remains protected by the default-deny Firestore Rules, while the trusted server uses Application Default Credentials.

1. In Google Cloud IAM for the Firebase project, create a dedicated service account and grant only Firestore data access (Cloud Datastore User / equivalent least-privilege data role).
2. Create a JSON key for that service account and upload it to the Render Web Service as a **Secret File** named `cocangua-firestore-service-account.json`. Do not commit it or paste its private key into chat.
3. In Render Environment, verify `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/cocangua-firestore-service-account.json`, then set `ROOM_PERSISTENCE_ENABLED=true` and `ROOM_PERSISTENCE_REQUIRED=true`.
4. Save and deploy. Check `/api/health`; it must report `roomPersistence: "firestore"`. If the credential file or database access is unavailable, the required mode deliberately fails closed rather than accepting RAM-only rooms.

Rooms are restored before the server begins listening. Their stored game state, lobby settings, chat and private resume tokens are reloaded; connected flags are reset and players receive a 60-second rejoin window before disconnected-turn automation resumes. Rooms expire after two hours without activity. Firestore server writes bypass client Rules, so never use the service-account key in the browser.

---

## Deployment

> **Render Free limitations & always-on upgrade path:** Free web services sleep after 15 minutes without inbound HTTP requests or WebSocket messages and take ~45–60 seconds to wake. The client automatically shows a **"Đang đánh thức máy chủ"** (*Waking up server*) status, retries transient wake-up failures with exponential backoff inside a 90-second startup budget, and tags `room:create` with an idempotent `requestId` so retries or WebSocket-to-HTTP fallbacks never create duplicate rooms. When Firestore room persistence is enabled, room state survives sleep/restarts while connected sockets reconnect. Once the game sees regular daily players, upgrade the Node.js backend to an always-on tier (e.g. Render Starter or Railway Hobby) to eliminate cold-start waits.


The project is structured for a **split deployment**: static frontend on **GitHub Pages** and Node.js WebSocket backend on **Render Free** (or single-service hosting via `npm run start`).

- **Live site:** `https://diaryofagianna.github.io/cocangua/`
- **Deployment workflow:** [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)
- **Frontend build command:** `GITHUB_PAGES=true npm run build` (sets Vite base path to `/cocangua/`)
- **Backend config (`render.yaml`):** Render Free Node.js Web Service in Singapore, `npm install --no-audit --no-fund` → `npm run start`, healthcheck at `/api/health`, one instance. Active room snapshots and hashed resume-token records are persisted in Firestore; eligible rooms are restored before the server starts accepting traffic.

To enable cross-device online multiplayer and Google Sign-In on GitHub Pages:

1. In GitHub **Settings → Pages → Source**, select **GitHub Actions**.
2. The Render Free Web Service is provisioned in Singapore at `https://cocangua-multiplayer-izu6.onrender.com` with `/api/health` health checks and the GitHub Pages origin allowlisted. The Pages workflow defaults `VITE_WS_URL` to `wss://cocangua-multiplayer-izu6.onrender.com/ws`; an Actions repository variable named `VITE_WS_URL` can override this default. Merge the deployment pull request to `main` to apply the Pages workflow change, then check the GitHub Pages workflow run.
3. Add `diaryofagianna.github.io` under **Firebase Console → Authentication → Settings → Authorized domains** if using Google Sign-In on the live site.

---

## Project Status

Active development — currently at **`v0.5.0`** (see [`CHANGELOG.md`](CHANGELOG.md) and [`VERIFICATION.md`](VERIFICATION.md)).

| Status | Milestone |
| --- | --- |
| Done | Core 3D tabletop, 12 zodiac skins, Sleepy Goat tap-to-enter, procedural audio, and traditional two-dice rules (`19` unit tests passing) |
| Done | Express + WebSocket multiplayer backend with 8-character room codes, cryptographic online dice (`crypto.randomInt()`), verified HTTP action/snapshot presence checks, idempotent `room:create` cold-start retry/deduplication (`src/game/onlineConnect.ts`), abuse protection, chat, origin controls, HTTP fallback, disconnect recovery, and durable room-recovery coverage (`4` abuse-protection + `4` cold-start connection + `9` multiplayer integration tests passing) |
| Done | Firebase Auth (Google Sign-In), owner-scoped profile/history reads, server-verified online leaderboard results, room lifecycle, and ranked Elo (`56/56` in `npm test`, `npm run lint:rules`, and Emulator Rules/Ranked CI via `firebase.emulator.json`; deploy updated `firestore.rules` to target DB) |
| Done | GitHub Pages frontend + Render Free Singapore WebSocket backend (`render.yaml` & `railway.json`), with `VITE_WS_URL` configured in the Pages workflow and origin allowlists |
| Done | Firestore durable room recovery enabled in the Render Blueprint; room snapshots and hashed resume tokens restored after server restart |

---

## Credits & Acknowledgements

- **diaryofagianna** — Game concept, visual direction, palette design, 3D tabletop aesthetic, and original prototype.
- **Open-source libraries** — Built with [React](https://react.dev/), [Three.js](https://threejs.org/), [Tailwind CSS](https://tailwindcss.com/), [Lucide](https://lucide.dev/), [Express](https://expressjs.com/), [ws](https://github.com/websockets/ws), and [Firebase](https://firebase.google.com/).
- **Typography** — [Be Vietnam Pro](https://fonts.google.com/specimen/Be+Vietnam+Pro) and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) via Google Fonts.

---

## License

No `LICENSE` file is currently included in this repository. All rights remain reserved by **diaryofagianna** unless an explicit license is added.

---

<p align="center">
  <em>Made with care by <strong>diaryofagianna</strong>.</em>
</p>
