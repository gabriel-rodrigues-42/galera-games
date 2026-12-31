# Estilingue na Quermesse — Game Design & Benchmark Spec

> **Backlog ID:** `phase6-game-09` · **Issue:** #78 · **Slug:** `estilingue-festa` · **Engine:** `three` (Three.js + React Three Fiber + Rapier3D)

---

## 1. Identity & Hook (Galera / Brazilian Craft)

- **Title:** **Estilingue na Quermesse**
- **Tagline (pt-BR):** _Puxe o estilingue, derrube as torres da barraca junina e estoure a piñata no Combo Quermesse!_
- **Target Session Length:** 2–4 minutes per 5-booth run (instant `< 0.4s` booth retry and one-tap replay).
- **Galera / Brazilian Cultural Identity:** Set inside an inviting twilight _Festa Junina_ carnival booth (_quermesse_) glowing with warm bonfire amber, paper lanterns, and strings of fluttering triangular _bandeirinhas_. Players wield a carved cedar-wood slingshot launching three distinct festival projectiles:
  1. **Espiga Pesada** (Heavy Corn Cob) — dense mass; mid-air tap triggers a **Mergulho de Espiga** downward slam for crushing lower timber supports.
  2. **Pipoca Tripla** (Triple Popcorn Bundle) — agile arc; mid-air tap bursts into **3 spreading popcorn kernels** to sweep wide tin-can shelves and hanging lanterns.
  3. **Rojão Confete** (Confetti Firecracker) — medium mass; mid-air tap (or impact) unleashes a **radial confetti shockwave** that topples nearby towers and detonates explosive _Barris de Confete_.
- **Engine Rationale (`three`):** Three.js + React Three Fiber + Rapier3D renders chunky toy-diorama 3D towers with authentic depth parallax, elastic slingshot band tension, glowing lantern lighting, pooled `InstancedMesh` confetti & wood splinters, and rigid-body debris cascades at locked 60 FPS (including SwiftShader software WebGL), while a pure-TypeScript deterministic physics & scoring core (`src/sim/`) enables fast headless Vitest coverage and exact UTC daily reproducibility.

---

## 2. Poki / itch.io Reference Benchmark Dossier

- **Reference Benchmarks:** _Angry Birds / Knockdown Cans_ (ballistic slingshot topple gold standard) and _Ragdoll Archers_ (Poki/CrazyGames viral 3D physics-launch hit).
- **5 Exact Reference Mechanics & Feel Pillars:**
  1. **Elastic pullback tension:** Pulling back visibly stretches braided rubber bands, tilts the wooden Y-fork, renders a crisp 3D dotted parabolic trajectory arc, and plays rising rubber-stretch audio.
  2. **Chain-reaction domino architecture:** Precarious wooden beams, balanced tin-can stacks, fragile paper lanterns, and explosive _Barris de Confete_ reward smart structural aim over brute force.
  3. **Mid-flight special tap:** Tapping or pressing `Space` while a projectile is airborne activates its signature ability (_Mergulho de Espiga_, _Pipoca Tripla_ 3-way split, or _Rojão Confete_ radial shockwave) with crisp hitstop and VFX.
  4. **Tight shot-count star grading:** Clearing a booth with shots to spare awards 1–3 Golden Stars (`★★★`), converts unused projectiles into `+500` bonus points each, and plays celebratory fireworks.
  5. **Tactile collapse chaos:** Metallic tin-can clatter, wooden crate crunches, hitstop micro-freeze on heavy impacts, dynamic camera punch, slow-mo final-target flourish, and instant zero-lag retry.
- **2 Signature Galera Upgrades:**
  1. **Combo Quermesse (Overhead Swinging Piñata Cascade):** Every booth suspends a colorful swinging _Piñata Estrela_ overhead on a carnival rope. Popping the piñata showers bonus carnival tickets (`+750`), drops a confetti rain bonus impulse onto the tower below, and triggers a _Festa Completa!_ accordion fanfare when combined with clearing all targets.
  2. **Barraca do Dia (UTC Daily 5-Booth Challenge) + WhatsApp Share Card:** Deterministic UTC daily seed (`getDailySeed('galera-estilingue-festa')`) generates the identical 5-stage permutation, breeze vector, and piñata swing phase worldwide, culminating in a vibrant 1080×1080 Festa Junina Canvas share card.
- **Measurable Blind Critic Parity Targets:**
  - Zero crude untextured primitive stand-ins: bespoke Nano Banana PBR textures on booth wood planks, painted tin cans, crates, straw counter, piñata, twilight backdrop, plus portal card & 512px icon.
  - Animated Frame 0 live 3D booth title screen (swaying piñata, fluttering _bandeirinhas_, warm flickering lanterns, live tower preview — never a static dark screen).
  - Visible motion escalation across both `1440×900` desktop and `390×660` mobile 45s motion strips (aiming, trajectories, mid-air splits, collapsing towers, confetti bursts, booth transitions).
  - ≥ 55 FPS average with `maxFrameMs <= 250`, exact `0px` horizontal overflow across `390×660`, `844×390`, and `1440×900`, zero scrolling modals, verified unmuted WebAudio unlock, and valid PNG share card.

---

## 3. Core Loop & Progression (30-Second Rule)

- **Frame 0 (0s):** Full-bleed live 3D _Quermesse_ booth at twilight — twinkling paper lanterns, swinging star piñata, colorful stacked tin cans, and gently idling slingshot — framed cleanly behind a compact title crest with prominent **JOGAR** CTA and 1-tap **BARRACA DO DIA** button.
- **First 5 Seconds:** An animated pulsing elastic pullback cue on the slingshot + dotted golden arc immediately demonstrates "pull/aim & release" (and quick-tap / `Space` fast-launch) with zero wall-of-text tutorials.
- **5 Escalating Booth Stages (Normal & Daily Remix):**
  1. **Barraca 1 — Torre das Latas:** Classic painted tin-can pyramid atop cedar crates + overhead piñata.
  2. **Barraca 2 — Arco da Fogueira:** Twin wooden pillars supporting a central _Barril de Confete_ bridge & lantern targets.
  3. **Barraca 3 — Castelo de Paçoca:** Two-tier fortress with armored side crates protecting a glowing core barrel.
  4. **Barraca 4 — Ponte das Lanternas:** Wide horizontal carnival shelf ideal for _Pipoca Tripla_ splits and chain topples.
  5. **Barraca 5 — Grande Quermesse:** Grand 3-column finale with dual explosive barrels, upper tin pyramids, and fast-swinging piñata.
- **Win / Loss & Instant Restart:** Clearing all primary targets (cans & lanterns) advances to the next booth with unused-shot bonuses and star rating; running out of shots before all targets fall ends the run with a crisp summary card, score/stars/piñatas breakdown, WhatsApp/Web Share card button, and `< 0.4s` instant restart.

---

## 4. Controls & Viewport Budget

- **Mobile Portrait (`390×660`, `hasTouch: true`):**
  - Touch drag anywhere on the stage pulls back the slingshot (aim yaw/pitch + power); release fires.
  - Quick tap on the stage while aiming fires a crisp aimed shot toward the current crosshair; tap mid-flight triggers the active projectile's special ability.
  - Compact top HUD (`≤ 3` clusters: Stage/Score pill, Shots/Stars pill, Audio/Pause icon buttons) + slim bottom ammo/hint bar with safe-area padding. Zero scroll, zero overlap.
- **Mobile Landscape (`844×390`, `hasTouch: true`):**
  - Wider camera framing keeps the entire slingshot + tower + piñata comfortably framed; compact single-row top bar and sleek corner controls with `0px` horizontal or modal overflow.
- **Desktop (`1440×900`):**
  - Mouse drag-back-and-release OR keyboard (`A/D` or `←/→` yaw, `W/S` or `↑/↓` elevation/power, `Space`/`Enter` launch or mid-air special, `R` restart, `P`/`Esc` pause, `M` mute).
- **Gamepad (`@galera/input`):**
  - Left stick / D-pad aims yaw & pitch; `A` launches / triggers mid-flight special; `Start` pauses; `Y` restarts.

---

## 5. Bespoke Art & Audio Manifest

- **Bespoke Visual Assets (`games/estilingue-festa/public/assets/`):**
  - `portal-card.png` (`1024×576`, 16:9 portal key art)
  - `icon-512.png` (`512×512`, PWA/catalog icon)
  - `booth-backdrop.png` (`1024×576`, twilight Festa Junina sky & bonfire horizon plate)
  - `wood-planks.png` (`512×512`, seamless cedar booth plank albedo)
  - `painted-tin.png` (`512×512`, seamless painted carnival tin-can albedo)
  - `crate-wood.png` (`512×512`, seamless wooden crate albedo)
  - `straw-ground.png` (`512×512`, seamless woven straw & terracotta counter albedo)
  - `pinata-texture.png` (`512×512`, seamless festive ruffled paper piñata albedo)
- **Procedural WebAudio (_Forró Pé-de-Serra_ via `@galera/audio`):**
  - `baiao` groove at 124 BPM (escalating to 136 BPM on combo fever) with warm accordion reed tones, zabumba bass thump, and shimmering triângulo accents.
  - Dynamic SFX table: elastic stretch pitch-bend, slingshot twang, tin-can metallic clink (pitch-varied by impact energy), wood crunch, confetti barrel boom, triple-popcorn burst, espiga heavy slam, piñata pop fanfare, star chime, stage-clear accordion riff, and game-over cadencia.
  - Strict `?mute=1` compliance and clean unmuted `AudioContext` unlock on user gesture.

---

## 6. Headless Simulation & `window.__galeraQA` Verification Plan

- **Pure-TS Simulation Modules (`src/sim/`):**
  - `stages.ts` — 5 authored booths + deterministic UTC daily 5-stage generator (`createStageLayout`).
  - `physics.ts` — Deterministic 3D ballistic trajectory, sphere-vs-box/cylinder collision, structural support toppling, explosive confetti barrel blast propagation, swinging piñata hit detection, and 3 mid-air projectile specials (`slam`, `split`, `burst`).
  - `save.ts` — Clean `@galera/save` `createVersionedStore` with strict `isIsoDateKey`, monotonic UTC date guard (older UTC dates never clobber newer `dailyDate`), clamped integers, and separate normal vs daily best records.
  - `gameSim.ts` — Full state machine, scoring, star calculation, anti-exploit guard (duplicate hits/out-of-bounds shots cannot farm score; targets only score once upon knockdown), and `step(dt, input)` clamped to `dt <= 0.05`.
- **Vitest Unit Suite (`src/sim/*.test.ts`, `src/share/*.test.ts`):**
  - Deterministic trajectory & knockdown scoring, triple-popcorn split & radial barrel chain detonation, piñata bonus, booth progression & loss state, UTC daily seed determinism, save sanitization/impossible-date rejection/monotonic date guard, and share-card Web Share / cancellation / WhatsApp fallback tests.
- **45s+ Playwright QA Bot (`scripts/smoke.mjs` via `@galera/qa`):**
  - Verifies real keyboard (`Space` + `ArrowRight`) and touch (`tap`) inputs trigger genuine aimed slingshot launches and target knockdowns, drives active 45s+ multi-booth gameplay on `1440×900` and `390×660` (plus `844×390` landscape), confirms `fpsAvg >= 55`, `maxFrameMs <= 250`, `0px` overflow, non-blank WebGL canvas, game-over, share card PNG generation, clean `< 0.5s` restart, reload best-score persistence, and unmuted `AudioContext` running state.
