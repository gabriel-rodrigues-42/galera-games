# Feira da Fruta! (`feira-da-fruta`) — Game Design & Benchmark Spec

> **Backlog ID:** `phase5-pilot-01` · **Tracking Issue:** [#66](https://github.com/gabriel-rodrigues-42/galera-games/issues/66) · **Engine:** `phaser` (Phaser 3 + React 19 + `@galera/game-kit`)

---

## 1. Identity & Hook (Galera / Brazilian Craft)

- **Title:** _Feira da Fruta!_
- **Tagline:** Solte e combine frutas tropicais no caixote da feira! Faça combos, sacuda a barraca e chegue à Jaca Gigante!
- **Target Session Length:** 2–5 minutes ("just one more drop" physics puzzle loop with `< 0.4s` instant restart).
- **Brazilian / Galera Identity:** Set inside a vibrant sunlit Brazilian street market (_feira livre_) under a classic striped red-and-cream _barraca_ awning, framed by warm wood-slatted _caixote de feira_ walls, handwritten chalk price-tag accents, and tropical palm sunlight. Every fruit in the 11-tier evolutionary ladder is an unmistakable, joyful Brazilian tropical fruit with warm expressive cartoon eyes and risograph-inspired tropical shading:
  1. **Jabuticaba** (deep glossy purple berry, r = 18)
  2. **Acerola** (glossy ruby cherry-berry, r = 24)
  3. **Caju** (amber-orange cashew apple with signature nut cap, r = 31)
  4. **Maracujá** (sunny golden passionfruit with subtle leaf stem, r = 39)
  5. **Goiaba** (emerald green outer skin with rosy pink blush, r = 47)
  6. **Manga** (vibrant crimson-to-gold gradient mango, r = 56)
  7. **Abacaxi** (golden diamond-textured pineapple with lively green crown, r = 66)
  8. **Mamão** (warm papaya orange-amber melon, r = 77)
  9. **Coco Verde** (lush tropical green coconut with striped straw highlight, r = 89)
  10. **Melancia** (striped emerald watermelon, r = 102)
  11. **Jaca Gigante** (legendary crowned spiky golden-green giant jackfruit — ultimate triumph!, r = 116)
- **Engine Choice (`phaser`):** Phaser 3 (`Phaser.AUTO` WebGL/Canvas) delivers crisp layered bespoke Nano Banana fruit sprites, dynamic squash-and-stretch tweens, juicy splash emitters, camera trauma shake, and floating combo callouts at locked 60 FPS even on SwiftShader, while our pure TypeScript deterministic circle-packing + impulse-physics simulation runs headlessly in Vitest with zero DOM/WebGL coupling.

---

## 2. Poki / itch.io Reference Benchmark Dossier

- **Reference Titles:** _Suika Game_ (Aladdin X / viral itch.io & web phenomenon) and _Watermelon Drop_ (Poki / CrazyGames top-10 casual retention leader).
- **Exact 5 Reference Mechanics & Feel Pillars:**
  1. **Zero-Explanation Drop Aiming:** A dangling next-fruit preview + soft vertical aim guide line teaches the entire core verb in under 2 seconds with zero text tutorials.
  2. **Readable Evolutionary Ladder:** Every tier has an immediately distinct silhouette, color, face expression, and size, paired with a compact visual fruit-evolution wheel/strip in the HUD so players always know what merges into what.
  3. **Tactile Rolling & Pop-Up Physics:** Iterative impulse-based circle collision with gentle restitution and subtle rolling momentum causes adjacent fruits to settle naturally and spark unexpected chain cascades.
  4. **Rising-Tide Overflow Dread Line:** An animated dashed rope/chalk line near the crate rim pulses crimson with a clear `2.5s` grace countdown whenever any settled fruit crosses above it.
  5. **Escalating Merge Catharsis:** Matching fruits trigger micro-hitstop (`35ms`), squash-and-stretch pop-in (`1.28x -> 1.0x`), juicy color-matched droplets, pitch-ramping marimba notes, subtle camera bump, and floating `+pts` / `COMBO x3!` bursts.
- **2 Signature Galera Upgrades:**
  1. **Sacudida da Barraca (Fever Multiplier + 1-Use Tactical Crate Shake):** Chaining 2+ merges inside a `2.8s` window fuels the _Feira Quente_ Fever combo multiplier (`1.5×` → `2×` → `3×`), while every run grants **1 tactical _Sacudir Caixote_ button (`S` / Shake button)** that physically jolts the crate sideways/upward with dramatic wood-rattle SFX & dust puffs to break stalemates and spark rescue merges!
  2. **Feira do Dia (UTC Daily Seed) + WhatsApp Share Card:** Deterministic UTC daily fruit queue (`@galera/save` `getDailySeed('galera-feira-da-fruta')`) so all friends get the exact same fruit sequence, paired with a custom 2D Canvas share card (`1080×1080`) featuring the highest fruit reached, max combo chain, daily code, and WhatsApp/Web Share fallback.
- **Measurable Blind Critic Parity Targets (≥ 90/100 bar):**
  - 11 bespoke Nano Banana fruit sprites (zero raw circles/primitives standing in for fruits or environment)
  - Textured wooden _caixote_ crate, striped _barraca_ awning, sunlit Brazilian market backdrop
  - Alive Frame 0 title screen showing gently tumbling fruits in the real crate behind a sleek tropical title overlay
  - Visible escalating gameplay across BOTH 45s desktop and 45s mobile motion strips (growing stacks, higher-tier fruits, merge splashes, fever banners)
  - ≥ 55 FPS average with zero freezes (`maxFrameMs <= 250ms`), 0px overflow on `390×660`, `844×390`, `1440×900`

---

## 3. Core Loop & Progression (30-Second Rule)

- **Frame 0 (0s):** Animated live-crate market scene with colorful tropical fruits bobbing/dropping in demo attract mode beneath the sunlit awning, crisp logo badge, prominent **Jogar** CTA, and 1-tap **Feira do Dia** button.
- **First 5 seconds:** Player drags pointer/finger horizontally (or presses `←/→`) and taps/releases (`Space` / tap) to drop a fruit along the glowing chalk drop line. Immediate drop pop + `+10` placement feedback + first merge within seconds!
- **Core Loop:** Aim → Drop (`0.38s` crisp reload cadence) → Bounce & Settle → Pair-Merge Cascade (hitstop, splash droplets, pitch-ramping marimba chord, haptic pulse) → Build _Feira Quente_ Fever Multiplier & use tactical _Sacudir_ jolt when stacked high → Overflow above chalk line for `2.5s` triggers dramatic Whistle & Game Over → `< 0.4s` instant **Jogar de Novo** + 1-tap **Compartilhar Card**.

---

## 4. Controls & Viewport Budget

- **Desktop (`1440×900`):** Mouse move/click anywhere on playfield to aim & drop; `←/→` or `A/D` steer aimer, `Space`/`Enter`/`↓` drop, `S`/`Shift` Sacudir Caixote, `M` mute, `R` instant restart, `P`/`Esc` pause.
- **Mobile Portrait (`390×660`):** Drag finger anywhere across the playfield to position aim guide, release (or quick tap) to drop; compact top HUD bar (Score + Best/Daily + Next Fruit pill + Mute/Shake buttons) with generous safe-area insets and zero scrolling.
- **Mobile Landscape (`844×390`):** Centered wooden crate sized cleanly to full height, sleek left cluster (Score, Best, Combo/Fever gauge, Sacudir button) and sleek right cluster (Next Fruit preview, compact Evolution Ladder strip, Mute/Pause) — exact `0px` horizontal overflow and zero HUD/crate overlap.
- **Gamepad:** Left stick / D-pad Left/Right aims, `A` (button 0) drops, `X`/`Y` (button 2/3) triggers Sacudir Caixote, `Start` pauses/restarts.
- **HUD Limit:** ≤ 4 compact visual clusters; modals strictly non-scrolling (`scrollHeight <= clientHeight`).

---

## 5. Bespoke Art & Audio Manifest

- **Art Direction Bible (`assets-manifest.json`):** Warm sunlit Brazilian tropical illustration — rich saturated fruit hues, soft painterly highlights, warm espresso-brown ink outlines (`#2a160c`), creamy chalk accents (`#fff8e7`), terracotta/crimson striped awning (`#d93829`), golden sunlit wood crate (`#c9833b`), leafy emerald market foliage (`#1f7a4c`).
- **Required Bespoke Nano Banana Assets (generated via `image-generator` + audited on contact sheet):**
  - `portal-card.png` (16:9 vibrant market key art)
  - `icon-512.png` (1:1 crisp app icon legible at 48×48)
  - `bg-feira.png` (warm sunlit Brazilian street market backdrop with striped awning & soft depth)
  - `crate-texture.png` (warm slatted wooden _caixote de feira_ plank texture)
  - 11 bespoke tropical fruit sprites (`fruit-0.png` .. `fruit-10.png`, crisp circular cutout sprites on transparent background, optimized to 256×256 PNGs so total bundle stays well under `< 2.5 MB`!)
- **Audio Spec (`@galera/audio`):**
  - Samba-Choro groove (`samba` pattern at `124 BPM`, scaling up to `136 BPM` during _Feira Quente_ Fever!)
  - Dynamic SFX: soft wooden drop thud, bubbly fruit bounce, ascending marimba pentatonic merge chord (pitch scales with tier + combo count), wooden crate rattle on _Sacudir_, high-stack heartbeat warning tick, joyful fanfare on new highest fruit, warm whistle on game over.
  - Strict `?mute=1` query guard + unmuted AudioContext unlock on first gesture.

---

## 6. Headless Simulation & `window.__galeraQA` Verification Plan

- **Pure Headless Simulation (`src/sim/feiraSim.ts`):**
  - Zero Phaser/DOM imports; deterministic fixed-substep (`dt <= 0.05`, 4 collision solver substeps per tick) circle-wall and circle-circle impulse physics.
  - Seeded drop queue (`createMulberry32`, dropping tiers `0..4` weighted nicely so early combos feel electric).
  - Merge resolver: touching same-tier fruits (`tier < 10`) merge at weighted midpoint into `tier + 1` with pop impulse, combo chain window (`2.8s`), Fever multiplier (`1x / 1.5x / 2x / 3x`), and score table (`+10` placement + tier merge bonus × fever). Merging two `Jaca Gigante` (`tier 10`) triggers a legendary _Super Safra!_ clear burst (+2500 pts!).
  - Single-use _Sacudir Caixote_ physical jolt per run + `2.5s` overflow grace timer above danger line.
  - Versioned `@galera/save` store (`galera.feira-da-fruta.v1`) rejecting impossible ISO dates via `isIsoDateKey`.
- **Vitest Unit Tests (`src/sim/feiraSim.test.ts`):**
  - Deterministic daily seed drop queue equality across instances.
  - Drop placement, gravity settling, crate wall containment, and same-tier merge upgrade + combo/Fever multiplier math.
  - Single-use Sacudir jolt enforcement & reset on restart.
  - Overflow grace timer triggering `gameover` cleanly and full state reset on restart.
  - Save sanitization clamping invalid numbers and rejecting impossible dates (`2026-02-31`).
  - Share card helper tests covering Web Share file/text, cancellation (`AbortError`), PNG failure fallback, and WhatsApp URL fallback.
- **Playwright QA Bot (`scripts/smoke.mjs` via `@galera/qa`):**
  - Runs across `1440×900`, `390×660`, `844×390` for **45s+ release mode** (`>=55 FPS`, zero freezes >250ms, 0 console/page/4xx errors, 0px overflow).
  - Real `Space`/`ArrowRight` (desktop) and touch tap (mobile) immediately drop a fruit and increment score (`score > 0`).
  - Sustained 45s sweeping drops produce real physics merges, rising combos, and visual escalation on both `motion-strip-desktop.png` and `motion-strip-mobile.png`.
  - Verifies `triggerGameOver`, `shareCard`, clean `restart`, `save-reload` persistence, and unmuted `AudioContext` unlock.
