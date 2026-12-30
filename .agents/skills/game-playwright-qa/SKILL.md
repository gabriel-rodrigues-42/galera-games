---
name: game-playwright-qa
description: >-
  Deterministic Playwright + SwiftShader + ffmpeg QA harness for Galera Games.
  Use to run 45s+ gameplay bots, verify portrait/landscape/desktop exact zero-overflow UX,
  collect FPS/audio/haptics/share telemetry, and generate desktop+mobile motion strips.
---

# Game Playwright QA & Visual Capture Skill (`galera-games`)

Every game in `galera-games` MUST be verified through real headless Chromium execution via `@galera/qa` — never by reading code alone.

## Mandatory QA Matrix

1. **Viewports:**
   - `390x660` (mobile portrait, `hasTouch: true`)
   - `844x390` (mobile landscape, `hasTouch: true`)
   - `1440x900` (desktop, keyboard/mouse)
2. **Hard Structural Assertions (Zero Tolerance):**
   - `0` uncaught `pageerror`, `0` `console.error`, `0` failed `4xx`/`5xx` local asset requests.
   - **Exact zero horizontal overflow:** `document.documentElement.scrollWidth <= window.innerWidth`.
   - Every visible modal/dialog satisfies `scrollHeight - clientHeight <= 2` (zero internal scrollbars).
   - Canvas is non-blank (verified via pixel variance check on Frame 0 and active play).
3. **45-Second Real Gameplay Bot (Desktop + Mobile, via `window.__galeraQA` + real inputs):**
   - Boot title screen (`?mute=1`) → capture `01-title-desktop.png` and `02-title-mobile.png`.
   - Start run → actively drive real steering/action inputs for **≥ 45s** across both desktop and mobile viewports.
   - Verify **score increases**, **player acts/moves**, **average FPS ≥ 55** (with zero long-frame freezes > 250ms), **loss/game-over triggers cleanly**, and **restart resets score & entities cleanly**.
   - Run an **unmuted audio/haptics check** (without `?mute=1`, simulating a user gesture) verifying AudioContext resumes/unlocks without uncaught errors and haptics hooks invoke cleanly without throwing on unsupported devices.
   - Verify **save-reload persistence** (`localStorage` high score & UTC daily key survive reload cleanly) and **share card paths** (valid non-empty PNG blob, plus unit/mocked verification of user share cancellation, unsupported `navigator.share({ files })`, PNG generation failure, and WhatsApp fallback).
4. **FFmpeg Motion Strips & Contact Sheets (`@galera/qa`):**
   - Capture Playwright video (`recordVideo`) across the full 45s run on **both** `1440x900` desktop and `390x660` mobile portrait.
   - Run `ffmpeg` to produce:
     - `motion-strip-desktop.png` (sampled across the full 45s desktop run)
     - `motion-strip-mobile.png` (sampled across the full 45s mobile portrait run)
     - `contact-sheet.png` (side-by-side grid: Title Desktop, Title Mobile, Active Play Desktop, Active Play Mobile, Landscape HUD, Game Over & Share Card).
   - Save SHA-stamped `qa-report.json` (`candidateSha`, `baseSha`) + visual sheets under `docs/factory-logs/<slug>/cycle-<N>/`.
