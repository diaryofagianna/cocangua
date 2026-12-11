<h1 align="center">Cờ Cá Ngựa 3D</h1>

<p align="center">A Vietnamese Ludo-inspired 3D board game prototype built with React, Three.js and React Three Fiber.</p>

## Features

- 3D four-colour board with 16 character pieces and a 52-space shared route.
- Classic horse pieces by default, with an optional collection of 12 zodiac GLB character skins.
- Single-die demo rules, selectable legal pieces, movement, captures, safe start squares and exact-finish victory.
- GLB dice and character assets, Home/Victory mascot scenes, procedural Web Audio effects and expressive character animation.
- Local four-player hot-seat prototype.

## Stack

- React 19 + TypeScript
- Three.js + React Three Fiber 9 + Drei
- Zustand-style client state architecture (see source)
- Vite
- Web Audio API

## Run locally

Requirements: Node.js >= 22.12 and npm >= 10.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

Run tests:

```bash
npm test
```

Production build:

```bash
npm run build
```

## Current prototype rules

The current interactive demo uses one die and a six to leave the stable. A piece must land exactly on its final step. This is an implementation baseline, not a claim that all Vietnamese Cờ Cá Ngựa variants use the same rules. Rule variants should be configured in `src/game/rules.ts`.

## Assets

All supplied GLB models are in `public/models/`; visual references are in `public/art-reference/`. Classic horses remain the default. Zodiac models are optional skins. The original source assets were supplied for this project; review any third-party rights before redistributing or commercializing them.

## Project notes

See [CHANGELOG.md](./CHANGELOG.md) and [VERIFICATION.md](./VERIFICATION.md).

## Status

Prototype source and assets are committed. Multiplayer networking and production/browser QA remain future work.
