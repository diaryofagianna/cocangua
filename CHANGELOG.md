# Changelog

## 0.5.0 — Boot screen refinement

- Removed the Home screen controls from the initial boot layer to prevent duplicated logos, language switchers and buttons.
- Reworked the boot layout into a compact branded header and a high-contrast loading/action panel while keeping the 3D scene visible.
- Replaced timer-based percentage animation with an indeterminate loading indicator until the 3D scene reports readiness.
- Improved responsive spacing, safe-area handling, keyboard access and reduced-motion behavior.

## 0.3.0 — Audio, capture FX & expressive mascots

- Added a Web Audio API sound layer with procedural dice roll/settle, selection, movement ticks, launch, capture impact, finish, victory fanfare, mascot chirp and UI feedback.
- Added a persistent sound on/off toggle to Home, gameplay and Victory screens. Sound defaults to on; preferences are stored in localStorage.
- Added a capture sequence: opposing horses perform a short upward spin/fall before returning to their stable; a glowing ring and particle burst mark the capture cell.
- Added victory polish: CSS confetti, winner-coloured 3D halo, rotating orbit rings and a longer celebratory horse parade.
- Made both goat mascots interactive: pointer hover draws their attention; click/tap triggers a wake-up or celebration reaction, animated ear/head/eye pivots and a short chirp.
- Updated README, test suite and verification record.

## 0.2.0 — Mascot screens & expressive racers

- Added a dedicated Home Screen with the supplied `goat_sleepy.glb`, a warm spotlight, a terracotta plinth and a Play CTA.
- Added a Victory Screen with the supplied `goat_nervous.glb`, a procedural star field, stylized planet, floating horse GLBs, winner identity and replay/home actions.
- Added runtime head pivots for each horse model and paired eye pivots around the provided static meshes.
- Added procedural blinking, pupil glances, head tilt/nod, idle sway and bounce reactions; mint, coral, orange and purple each have a distinct signature gesture.
- Added app screen flow: Home → Local Game → Victory; replay resets the game, and Home returns to the landing screen.

## Verification

- `npm test`: 12/12 passed, including 10 game model/rules tests and 2 Web Audio API adapter tests using a mocked AudioContext.
- TypeScript/TSX syntax transpilation: checked separately; see `VERIFICATION.md`.
- Full Vite build/browser rendering remains unverified because the environment cannot resolve `registry.npmjs.org` (EAI_AGAIN), so dependencies cannot be installed here.

## v0.4.0 — Twelve Zodiac Character Collection

- Added all twelve individual zodiac GLB models plus the combined zodiac ring model.
- Added a collapsible Home Screen picker with four player tabs and classic-horse fallback.
- Connected each player's selected zodiac skin to all four of that player's pieces in the 3D board.
- Added model normalization, player-colour base rings, idle bob/tilt and legal/selected movement feedback for zodiac pieces.
- Added the combined rotating zodiac wheel to the Home mascot stage.
- Persisted per-player character selections in localStorage.
- Saved the newly supplied cosmic Earth/flying-horses image as an art-direction reference.
- Confirmed the newly uploaded single and double dice GLBs are byte-identical to the versions already in the project; no duplicate replacement was needed.
- Added automated tests for the twelve-character catalogue and asset file presence.
