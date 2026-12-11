# Verification report — v0.4.0

## Automated test suite

`npm test` completed successfully: **16 tests passed, 0 failed**.

Coverage:
- Four players, sixteen pieces and 52 unique shared-route spaces.
- Stable exit on six, legal movement and exact finish.
- Safe start squares, capture and victory condition.
- Audio preference persistence and procedural sound scheduling.
- Twelve unique zodiac character IDs, classic-horse defaults and asset presence.
- Zodiac ring showcase, single die, double-die model and cosmic art reference.

## Uploaded asset audit

- `12_con_giap_tung_con.zip` contains twelve separate GLB models.
- Individual model dimensions are approximately 0.025–0.050 m high before runtime scaling; all twelve assets have no embedded animation clips. Runtime bob/tilt is therefore procedural.
- `12_con_giap_vong_tron.glb` is copied to `public/models/zodiac/` and used as a slow rotating Home-stage showcase.
- The uploaded `xuc_sac.glb` and `xuc_sac_cap_doi.glb` have the same SHA-256 hashes as the copies already in the project; they are retained as-is.
- The supplied cosmic Earth/flying-horses image is stored under `public/art-reference/` as a design reference, not used as a flat gameplay background.

## Build / browser limitation

A full Vite production build and visual browser QA are **not verified** in the prior build environment because `node_modules` was absent and the TypeScript project references `vite/client`, which is installed through the npm dependency tree. The code changes and runtime appearance still need a local `npm install`, `npm run build`, and browser test.
