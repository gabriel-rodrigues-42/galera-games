---
name: game-spec
description: >-
  Creates a complete, build-ready Game Design & Benchmark Spec before writing game code.
  Use at Stage 0 of any new Galera Games title to define the core loop, Brazilian/Galera
  creative identity, Poki/itch.io reference benchmarks, controls, asset list, and QA contract.
---

# Game Spec & Reference Benchmark Skill (`galera-games`)

Never start coding a game from a one-line prompt. Produce `games/<slug>/DESIGN.md` with every section below concrete and testable.

## Required Sections in `games/<slug>/DESIGN.md`

1. **Identity & Hook (Galera / Brazilian Craft):**
   - Title, tagline (pt-BR primary, clean universal UI icons), target session length (1–5 min "one more run" loop).
   - How it expresses Galera/Brazilian identity (characters from Alex/Solarpunk OR a fresh Brazilian theme: street culture, biomes, food, music, architecture, humor) without feeling forced.
   - Chosen blessed engine (`phaser` for 2D, `three` for 3D) and why.
2. **Poki / itch.io Reference Benchmark Dossier:**
   - Name 1–2 top-performing reference titles in the genre (e.g. *Suika Game*, *Vampire Survivors*, *Subway Surfers*, *Balatro*, *Bloons TD*, *Geometry Dash*, *2048/Block Blast*, *Slither.io*, *Mini Golf*).
   - List the **exact 5 mechanics/feel pillars** that make the reference addictive, PLUS **2 signature upgrades** our version adds (e.g., daily seeded challenge, Brazilian groove escalating tempo, risk-reward combo fever, instant WhatsApp share card).
   - Define measurable visual & feel parity targets the Blind Critic will grade against.
3. **Core Loop & Progression (30-Second Rule):**
   - **Frame 0 (0s):** Animated live-world title screen (never a blank or plain solid-color menu) with prominent Play CTA and 1-tap Daily Challenge button.
   - **First 5 seconds:** Player understands the verb immediately via visual affordance/ghost cue — zero wall-of-text tutorials.
   - **Core loop:** Input → Action → Immediate juicy feedback (hitstop, particles, pitch-ramping SFX, haptics) → Escalating tension → Clear loss state → Instant `< 0.5s` restart + score/rank/share card.
4. **Controls & Viewport Budget:**
   - Exact mappings for **Mobile Portrait (`390x660`)**, **Mobile Landscape (`844x390`)**, **Desktop Keyboard/Mouse (`1440x900`)**, and **Gamepad**.
   - Explicit HUD element count limit (≤ 4 corner clusters; zero scrolling modals; safe-area insets respected).
5. **Bespoke Art & Audio Manifest:**
   - Exact list of Nano Banana assets to generate via `game-asset-lab` (hero, enemies/obstacles, collectibles, environment tiles/textures, title key art, portal card `16:9` + square icon `512x512`).
   - Procedural WebAudio BR groove spec (BPM, scale, genre — bossa/samba/baião/funk/choro — plus SFX event table) and whether optional Gemini TTS announcer lines fit this genre.
6. **Headless Simulation & `window.__galeraQA` Verification Plan:**
   - Pure TS sim invariants to unit-test in Vitest (scoring, collision, economy/difficulty curve, deterministic daily seed).
   - Exact scripted 45s+ Playwright bot behavior (what inputs prove steering, scoring, loss detection, and clean restart).
