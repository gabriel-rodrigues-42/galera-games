---
name: game-quality-loop
description: >-
  Maximum Perfectionist visual & playability quality loop for Galera Games.
  Enforces a fresh Blind Critic seeing only motion strips, contact sheets, telemetry,
  and Poki/itch.io benchmark extract, requiring >=90/100, min 2 polish cycles, up to 5 cycles.
---

# Maximum Perfectionist Game Quality Loop (`galera-games`)

This skill prevents rubber-stamping and "AI demo" slop. The Builder NEVER grades its own work.

## Roles (Strict Information Firewall)

1. **Builder Agent:** Writes code, integrates Nano Banana assets from `game-asset-lab`, implements `@galera/audio`, `@galera/input`, `@galera/save`, `@galera/share`, and fixes defects from `cycle-N-audit.md`.
2. **QA Runner (`@galera/qa`):** Runs `game-playwright-qa` to produce SHA-stamped `qa-report.json`, `motion-strip-desktop.png`, `motion-strip-mobile.png`, and `contact-sheet.png`.
3. **Fresh Blind Visual & Fun Critic (Separate Subagent / Workflow Agent):**
   - **MUST NOT** receive builder explanations, commit messages, PR descriptions, or full narrative design prose.
   - **Receives ONLY:** the extracted **Poki/itch.io Reference Benchmark Checklist** (from `DESIGN.md` §2), `qa-report.json`, `motion-strip-desktop.png`, `motion-strip-mobile.png`, `contact-sheet.png`, and `assets-contact-sheet.png`.
   - Inspects every image with `read_file` and grades honestly against both the **100-Point Rubric** and the **Reference Benchmark Checklist**, stamping the verdict with `{ candidateSha, baseSha }`.

## 100-Point Honest Rubric (Pass Floor: ≥ 90 / 100)

| Category | Max | What 90%+ Requires |
|---|---|---|
| **1. First-Frame Hook & Visual Art Craft** | 25 | Cohesive bespoke Nano Banana art/textures, strong figure-ground contrast, animated Frame 0 title screen, zero crude geometric stand-ins, feels like a top itch.io/Poki release. |
| **2. Core Loop Feel, Motion & Juice** | 25 | Visible motion escalation across both desktop and mobile 45s motion strips, clear feedback (hitstop, particles, combos, camera/screen response), immediate 5-second clarity without text walls. |
| **3. Mobile-First Ergonomics & HUD Polish** | 20 | Crisp `impeccable`-grade HUD, ≥4.5:1 text contrast, thumb-friendly touch zones on `390x660` & `844x390`, exact zero overflow, zero scrolling modals, clean safe-area padding. |
| **4. Audio, Social & Replay Hooks** | 15 | Verified unmuted WebAudio BR groove + dynamic SFX + haptics + UTC daily challenge + clean shareable 2D Canvas score card (with cancel/WhatsApp fallback) + `<0.5s` instant restart. |
| **5. Technical & Benchmark Parity** | 15 | ≥55fps telemetry, 45s+ bot progression/loss/restart verified, 0 console/4xx errors, matches or exceeds the 5 reference pillars + 2 signature Galera upgrades. |

## Automatic Instant-FAIL Disqualifiers (Score Capped at 50)
- Blank, frozen, or unstyled Frame 0 / title screen
- Crude primitive boxes/circles used instead of cohesive game art
- Clipped, overlapping, overflowing (`scrollWidth > innerWidth`), or scrollable HUD/modal on `390x660` or `844x390`
- Either desktop or mobile 45s motion strip shows static/repetitive gameplay or no visual escalation
- Gameplay bot failed to score, die, or restart cleanly, or any console/page/4xx error occurred
- Missing unmuted audio unlock check, missing share card, or missing daily challenge

## Mandatory Iteration Policy
- **Minimum 2 critique-and-polish cycles** on every new game (Cycle 1 must identify the top 3 concrete craft/juice upgrades to elevate the game from "good" to "flagship" even if its initial score is ≥ 90).
- **Maximum 5 cycles** per game. Every failing cycle writes a defect-specific `docs/factory-logs/<slug>/cycle-<N>-audit.md` with exact visual/mechanical fixes.
- On the **5th failed cycle** (`cycle >= 5` and not approved), quarantine the ticket with label `needs-human`, attach all contact sheets and audit logs, and exit cleanly.
