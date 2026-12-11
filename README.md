# Cờ Cá Ngựa 3D

> *Vietnamese Ludo reimagined as a tactile 3D toy tabletop with 12 zodiac racers and real-time online rooms.*

<p align="center">
  <a href="https://diaryofagianna.github.io/cocangua/"><strong>✦ Open Live Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="#preview">Preview</a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#getting-started">Getting Started</a>
</p>

**Cờ Cá Ngựa 3D** brings Vietnam's classic four-color horse racing board game into a sunlit 3D WebGL tabletop designed for solo matches, couch pass-and-play, and optional browser multiplayer when a separate WebSocket server is configured. Built around tactile ceramic board geometry, traditional two-dice strategy, and 12 collectible zodiac figurines, it pairs quick local play with synchronized online rooms and cloud career records.

---

## Preview

<p align="center">
  <img src="public/icon-512.png" alt="Cờ Cá Ngựa 3D — App icon showing coral 3D toy horse on the tabletop board" width="320" />
  <br />
  <em>Terracotta tabletop tile geometry and toy horse figurine used across the 3D scene and iOS Home Screen icon.</em>
</p>

<p align="center">
  <img src="public/assets/aistudio/Palette_Card_1x_f8f11b4d.png" alt="Cờ Cá Ngựa 3D — Brand Coral, Paper Cream, Reading Ink, and pastel palette card" width="760" />
  <br />
  <em>Studio color specification (<code>Brand Coral #F15F57</code>, <code>Paper Cream #FAF0DC</code>, <code>Reading Ink #321E14</code>, and pastel accents).</em>
</p>

> A promotional board motion clip is also stored in [`public/assets/aistudio/`](public/assets/aistudio/C__C__NG_A_-_VIETNAMESE_LUDO_BOARD_GAME__--_Behance_83b66d20.mp4).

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
- **Graceful offline-to-cloud progression:** Guest players keep stats and match history in `localStorage`, while optional Google Sign-In syncs profile preferences and personal match history. The legacy global leaderboard is read-only and unverified. Ranked backend code is implemented but the feature remains disabled pending Emulator Rules tests, named production Rules deployment and one-replica staging verification.

---

## Features

### 1. Play Solo, Pass & Play, or Online Rooms

Switch seamlessly between single-player, local tabletop, and real-time multiplayer:

- **vs AI & Quick Match:** Face 3 AI opponents with selectable `casual` or `smart` decision heuristics.
- **Pass & Play (Local):** Configure 2–4 seats on a single device with `Human`, `Bot`, or `Off` per color.
- **Online Multiplayer (optional self-hosted backend):** The WebSocket room server supports private room codes, chat and reconnect recovery. It is not part of the static GitHub Pages deployment, so this option stays hidden until a separate trusted WebSocket server is configured.

### 2. Traditional Two-Dice & One-Dice Rules

Every match enforces authentic Vietnamese Cờ Cá Ngựa mechanics:

- **Deploy:** Roll `1`, `6`, or any double (in 2-dice mode) to deploy a piece from the stable.
- **No jumping & exact home-gate entry:** Pieces cannot pass over occupied cells along the 52-tile loop and must land squarely on their Home Gate before entering the staircase.
- **Finish-lane climbing & bonus rolls:** Climb slots `1 → 6` in exact step order (win by filling slots `3, 4, 5, 6`), with up to 2 consecutive bonus turns on doubles, `1 & 6`, or `1` / `6` in single-die mode.

### 3. 12 Zodiac Figurines, Procedural Audio & Cloud Records

Customize each color team and track your career over time:

- **13 playable 3D skins:** Classic toy horse plus all 12 Vietnamese zodiac figurines (`Tý` through `Hợi`), mirrored in real time across the 3D board and UI avatar snapshots.
- **Synthesized Web Audio FX:** Procedural dice tumbles, piece hops, kick impacts, finish chimes, mascot chirps, and victory fanfare with a persistent mute toggle.
- **Profile, Match History & Leaderboard:** Track casual stats locally and sync preferences/personal history with Google Sign-In. The legacy leaderboard is labelled unverified; ranked matches remain disabled until backend deployment and staging verification.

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

- **Mobile-to-desktop viewport:** Responsive overlays adapt cleanly from `375px` mobile portrait screens (`100dvh` with `viewport-fit=cover` safe areas) to widescreen desktop layouts.
- **iPhone Home Screen support:** Includes `180x180`, `167x167`, `152x152`, and `120x120` PNG `apple-touch-icon` assets and iOS web app metadata.
- **Keyboard & reduced motion:** Supports full keyboard shortcuts (`Space`, `R`, `P`, `M`, `Escape`, `Enter`), accessible dialog roles, and `@media (prefers-reduced-motion: reduce)` animation fallbacks.

---

## Tech Stack

| Area | Technology | Role |
| --- | --- | --- |
| Frontend | React 19, Three.js, Lucide Icons | Interactive 3D tabletop, HUD overlays, modals |
| Language | TypeScript | Strict types shared across client, rules engine, and server |
| Styling | Tailwind CSS v4 | Responsive layout, theme tokens, custom scrollbars |
| Multiplayer Server | Node.js 24+, Express 4, `ws` | Authoritative rooms, Firebase UID ticket auth, ranked event replay and WebSocket state sync |
| Cloud Data & Auth | Firebase Auth, Cloud Firestore | Optional Google Sign-In, profile preferences, personal history, read-only legacy leaderboard |
| Testing & Tooling | `node --test`, `tsx`, ESLint, Vite 8 | Unit/integration tests, type-check, rules audit, bundling |
| Deployment | GitHub Pages + Firebase | Static frontend, client-side authentication and personal cloud records |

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
│   ├── services/         # Firestore profile, personal history, and read-only legacy leaderboard
│   ├── utils/            # Procedural Web Audio synthesizer
│   ├── App.tsx           # Game flow, multiplayer client, keyboard controls, HUD orchestration
│   ├── firebase.ts       # Firebase app, Auth popup handling, and Firestore setup
│   └── i18n.ts           # Vietnamese, English, and Russian dictionaries
├── server.ts             # Optional Express + WebSocket server for local/self-hosted multiplayer
├── firebase-blueprint.json & firestore.rules  # Firestore schema and client-deny ranked security rules
├── RANKED_MATCH_VERIFICATION.md                 # Match replay, verified results, Elo rating ledger, release gates
└── package.json          # Scripts, dependencies, and Node >=22.18 engine requirement
```

The browser client renders the 3D scene via Three.js and drives local/AI games directly through `src/game/rules.ts`. GitHub Pages serves only static assets: local/AI and pass-and-play work without a server, while Firebase Client SDK provides optional Google Sign-In, owner-scoped profiles and personal history. Cross-device rooms and chat require the optional Node.js WebSocket server in `server.ts`; because no separate WebSocket host is configured for the Pages deployment, online rooms are hidden there. Signed-in clients can save personal history marked `client_reported`; they cannot write the legacy leaderboard or ranked collections. Ranked Admin code remains disabled and is not run by GitHub Pages.

---

## Getting Started

### Prerequisites

- **Node.js `>= 24.12.0`** (required for native TypeScript stripping in `npm run start`) and **npm `>= 10`**.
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
# Run unit rules and two-client WebSocket multiplayer tests (20 tests)
npm test

# Run TypeScript type check
npm run lint

# Create a production build in dist/
npm run build
```

---

## Usage

1. Wait briefly on the **Boot Screen** (or press `Enter` / `Space` / **Enter Board**) to reveal the interactive 3D tabletop.
2. Pick **Play vs AI**, **Quick Match**, **Pass & Play**, or **Play With Friends** to create or join a 6-character online room.
3. Roll the dice, tap any highlighted piece (or die filter pill) to move, and race all 4 pieces into finish slots `3, 4, 5, 6`.

| Action | Control | Result |
| --- | --- | --- |
| Enter board from Boot / Home | `Enter` or `Space` | Advances into the match |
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
| `VITE_WS_URL` | Optional | Public WebSocket endpoint for a separately hosted Node.js multiplayer server (e.g. `wss://your-websocket-host.example/ws`). Leave empty on GitHub Pages to hide online rooms. |
| `WEBSOCKET_ALLOWED_ORIGINS` | Recommended for public deployment | Comma-separated exact browser origins allowed to open `/ws` (e.g. `https://diaryofagianna.github.io`). The server normalizes URLs and rejects missing/disallowed Origin headers when the list is configured. |
| `CORS_ORIGIN` | No | Allowed origin(s) for `/api/*` endpoints when frontend and backend run on different domains (falls back to `WEBSOCKET_ALLOWED_ORIGINS` or `*`). |
| `PORT` | No | HTTP & WebSocket server port (defaults to `3000`; injected automatically by hosting platforms). |
| `GEMINI_API_KEY` | No | Optional server-side API key placeholder kept out of client bundles. |

Keep private credentials out of version control and client-side `VITE_*` variables.

---

## Deployment

The published app uses **GitHub Pages + Firebase Client SDK**. GitHub Pages serves the static frontend; it does not run Express, WebSocket processes or Firebase Admin code.

- **Live site:** `https://diaryofagianna.github.io/cocangua/`
- **Deployment workflow:** [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)
- **Frontend build:** `npm run build` with `GITHUB_PAGES=true` (Vite uses the `/cocangua/` base path)
- **Google Sign-In:** add `diaryofagianna.github.io` under **Firebase Console → Authentication → Settings → Authorized domains**.
- **Firestore:** the browser uses the app's Firebase client configuration and Security Rules. The Pages workflow does not deploy Firestore Rules; review the target database's existing Rules before deploying any change with the Firebase CLI.

**What works on the static site:** solo vs AI, pass-and-play on one device, local profile/history, and optional Google Sign-In/cloud personal records.

**What is not enabled on the static site:** cross-device rooms, room chat and ranked play. Online rooms require a separately operated trusted Node.js WebSocket server and a deliberate `VITE_WS_URL` configuration. Ranked additionally requires a trusted Admin backend and production verification; it remains disabled. No Railway project, service or credential is part of this deployment.

## Project Status

Active development — currently at **`v0.5.0`** (see [`CHANGELOG.md`](CHANGELOG.md), [`VERIFICATION.md`](VERIFICATION.md), and [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md)).

| Status | Milestone |
| --- | --- |
| Done | Core 3D tabletop, 12 zodiac skins, procedural audio, and traditional two-dice rules (`19` unit tests passing) |
| Implemented (optional server) | Express + WebSocket multiplayer backend with room codes, chat, and reconnect recovery; not deployed with GitHub Pages |
| Done | Firebase Auth (Google Sign-In), profile sync, and personal match history; legacy leaderboard is client-read-only and marked unverified |
| Parked | Ranked release: requires a separately operated trusted backend and production verification; ranked mode remains disabled |
| In progress | Firebase production setup: confirm Authorized Domain and review/deploy Firestore Rules separately from the Pages workflow |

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
