# Calçadão Combo — Game Design & Reference Benchmark Spec

> **Backlog ID:** `phase6-game-02` · **Slot:** #2 · **Issue:** #71 · **Slug:** `calcadao-combo`
> **Engine:** Phaser 3 (`phaser`) + React 19 + `@galera/game-kit` · **Target Session:** 2–5 min ("one more run")

---

## 1. Identity & Hook (Galera / Brazilian Craft)

- **Title:** **Calçadão Combo**
- **Tagline (pt-BR):** _Encaixe pedras portuguesas no mosaico de Copacabana! Feche linhas e colunas, dispare a Onda Perfeita e bata o Calçadão do Dia._
- **Creative Identity:** Sunlit Rio de Janeiro beachfront promenade (_Calçadão de Copacabana & Ipanema_). Every piece is carved from glazed Portuguese ceramic and honed basalt (_pedra portuguesa_): **Ouro de Ipanema**, **Azul Azulejo**, **Coral do Arpoador**, **Verde Tijuca**, **Roxo Açaí**, and the gleaming black-and-white **Pedra Onda** bonus mosaic stone. Placing pieces feels weighty and architectural—crisp bevel snaps, warm limestone dust bursts, shimmering turquoise coastal waves sweeping across cleared rows/columns, and a warm Bossa Nova Rhodes electric-piano + brush-shaker groove whose harmonic extensions brighten as your combo streak climbs.
- **Engine Rationale (`phaser`):** Phaser 3 delivers locked 60 FPS under SwiftShader with silky finger-offset drag previews (lifted above touch thumbs), real-time ghost-snap line-clear previews (highlighting rows/columns that _will_ clear before you drop!), cascading wave-sweep particle VFX, and a compact `< 2 MB` bespoke asset footprint. A pure TypeScript headless simulation (`src/sim/calcadaoSim.ts`) isolates all 8×8 grid math, solvable tray dealing, scoring, streak decay, and UTC daily seeding for fast deterministic Vitest coverage.

---

## 2. Poki / itch.io Reference Benchmark Dossier

- **Reference Benchmarks:** _**Block Blast!**_ (Poki / CrazyGames #1 grid-puzzle volume leader) & _**Woodoku**_ (tactile natural-material 8×8/9×9 craft benchmark).
- **5 Exact Reference Benchmark Pillars:**
  1. **3-Piece Tray Cadence:** Always deal 3 polyomino pieces simultaneously; the tray refills only once all 3 are placed, creating crisp 3-move spatial planning without choice overload.
  2. **Finger-Offset Ghost Snap + Clear Telegraph:** Dragging a piece smoothly lifts it above the touch finger (`-72px` on touch), snaps a translucent ghost silhouette onto the nearest valid 8×8 grid slot, and pre-glows any row or column that placement would complete!
  3. **Multi-Line & Cross-Axis Fireworks:** Clearing 2, 3, or 4+ lines in one drop triggers escalating visual/audio fireworks, micro-hitstop (`35–65ms`), camera punch, and floating score popups (`DUPLA!`, `TRIPLA!`, `ONDA PERFEITA!`).
  4. **Streak Preservation Tension:** Clearing at least one line within every 3 placements keeps the **Sequência (Streak)** multiplier alive (`×1.5`, `×2`, `×2.5`, `×3`...), visibly tracked by a 3-pip coastal breeze meter so every non-clearing move builds palpable suspense.
  5. **Guaranteed-Fair Anti-Brick Dealer:** Early and mid-run trays always guarantee at least one solvable placement sequence on the current board (while ramping piece complexity naturally as score rises), ensuring losses feel fair and self-inflicted rather than RNG-unfair.
- **2 Signature Galera Upgrades:**
  1. **Onda Perfeita (Dual-Axis Surf Multiplier + Pedra Onda):** Clearing at least one row AND at least one column simultaneously triggers an **Onda Perfeita!** — a luminous turquoise-gold Copacabana wave sweeps along both axes, awards **2× cross-axis bonus points**, stamps a glowing **Pedra Onda** bonus charge, and charges the single-use tactical **Brisa do Mar** (1× per run tray refresh / stone-swap when cornered, rechargeable every 10 cleared lines, max 2 charges).
  2. **Calçadão do Dia (UTC Daily Seed) + Mosaic Share Card:** Synchronized deterministic UTC daily seed (`YYYY-MM-DD`) so every player worldwide gets the exact same 3-piece tray sequence; Game Over renders a crisp 2D Canvas share card featuring a color-coded Copacabana wave score mosaic, peak streak, Onda Perfeita count, and WhatsApp / Web Share API fallback.
- **Measurable Blind Critic Parity Targets:**
  - Zero raw untextured color rectangles: all 6 tile palettes (`tile-gold`, `tile-cobalt`, `tile-coral`, `tile-emerald`, `tile-acai`, `tile-onda`), recessed board sockets (`cell-empty`), sunlit Copacabana backdrop (`bg-calcadao`), portal card (`portal-card`), and icon (`icon-512`) are bespoke Nano Banana assets.
  - Animated live-board Frame 0 demo on the title screen (tiles gently snapping & clearing waves behind the compact title card).
  - Side-by-side board + tray layout in `844×390` landscape so the 8×8 board stays large and playable with `0px` overflow.
  - ≥55 FPS sustained across 45s+ desktop & mobile SwiftShader runs, zero console/4xx errors, unmuted AudioContext verified.

---

## 3. Core Loop & Progression (30-Second Rule)

- **Frame 0 (0s):** Sunlit Copacabana terrace backdrop with a live animated 8×8 stone mosaic demo smoothly placing and clearing glowing wave combos beneath a refined floating title overlay with **Jogar** CTA and 1-tap **Calçadão do Dia** button.
- **First 5 seconds:** Three tactile ceramic pieces wait in the tray below (portrait/desktop) or right (landscape). Hovering or touching immediately lifts the piece with a bright ghost shadow on the board; an understated animated drag-hint shimmer fades away automatically after the first placement.
- **Core Loop:** Drag (or keyboard-select) piece → Ghost-snap preview highlights valid cells & impending line clears → Drop snaps with stone clack + dust puff + placement points → Completed rows/columns shatter in a directional wave sweep with Bossa Rhodes chord chime, hitstop, camera punch, and floating combo callout → After 3 placements, fresh tray glides in with soft maraca brush → When no remaining tray piece can legally fit anywhere on the 8×8 board, highlight blocked tray slots briefly (`0.9s` dramatic pause) → Crisp Game Over card with `< 0.4s` instant restart + Share Card.

---

## 4. Controls & Viewport Budget

- **Mobile Portrait (`390×660`, touch):** Top compact HUD bar (Score + Best, Streak & Onda badge, Pause/Audio); centered large 8×8 board; bottom 3-slot tray + compact `Brisa` swap button. Drag-to-place lifts piece `68px` above touch point; tap-piece + tap-board also supported as an ergonomic secondary mode!
- **Mobile Landscape (`844×390`, touch):** Left compact score/streak column or top slim header + centered 8×8 board on left-center; vertical 3-slot tray + `Brisa` button cleanly docked on the right side. Zero vertical scroll, `scrollWidth <= innerWidth`, every target ≥44px.
- **Desktop (`1440×900`, mouse + keyboard):** Direct drag-and-drop OR click-select + click-place; full keyboard support: `1`/`2`/`3` select tray piece, `Arrows`/`WASD` move ghost cursor across 8×8 grid, `Space`/`Enter` place piece, `B`/`Shift` trigger `Brisa do Mar` tray refresh, `P`/`Esc` pause, `R` quick restart on Game Over, `M` mute.
- **Gamepad:** Left stick / D-pad moves grid cursor, `LB`/`RB` cycles tray piece `1–3`, `A` places piece, `X`/`Y` uses `Brisa do Mar`, `Start` pauses.
- **HUD Cluster Limit:** ≤ 3 clean clusters (Top-left Score/Best, Top-center Streak/Mode pill, Top-right Audio/Pause icons), zero scrolling modals (`scrollHeight - clientHeight <= 2`), safe-area insets respected.

---

## 5. Bespoke Art & Audio Manifest

- **Bespoke Nano Banana Assets (`games/calcadao-combo/assets-manifest.json`):**
  - `portal-card.png` (960×540, 16:9 portal key art)
  - `icon-512.png` (512×512, 1:1 app icon)
  - `bg-calcadao.png` (1280×720, sunlit Copacabana boardwalk backdrop)
  - `cell-empty.png` (128×128, recessed basalt board socket)
  - `tile-gold.png`, `tile-cobalt.png`, `tile-coral.png`, `tile-emerald.png`, `tile-acai.png`, `tile-onda.png` (128×128 each, top-down beveled glazed Brazilian ceramic/stone tiles)
- **WebAudio Bossa Nova Rhodes Suite (`src/audio/calcadaoAudio.ts`):**
  - Warm 112 BPM Bossa Nova electric-piano (`Cmaj9 → A7b13 → Dm9 → G13`) + soft filtered-noise cabasa/brush groove via `@galera/audio` (`?mute=1` guarded).
  - Dynamic SFX: ceramic pickup click, crisp stone snap clack, invalid thud, ascending pentatonic/major-9th wave-clear arpeggio (pitch climbs with streak), lush ocean-chord flourish for **Onda Perfeita!**, tray-refill brush swish, `Brisa do Mar` coastal chime, and gentle descending cadence on Game Over.

---

## 6. Headless Simulation & `window.__galeraQA` Verification Plan

- **Pure TS Simulation (`src/sim/calcadaoSim.ts` + `src/sim/pieces.ts`):**
  - Deterministic Mulberry32 PRNG seeded from UTC daily key (`dailySeed('calcadao-combo')`) or run seed.
  - Vitest suite (`src/sim/calcadaoSim.test.ts`): validates placement bounds & collision checks, simultaneous row + column detection (**Onda Perfeita**), streak preservation & 3-move decay, anti-brick solvable tray dealing, `Brisa do Mar` charge cap & deterministic refresh, no-valid-move Game Over detection, UTC daily determinism, and save clamping/sanitization.
- **`window.__galeraQA` Contract & 45s+ Playwright Bot:**
  - Registers `registerGaleraQA` exposing `state()`, `start(mode)`, `restart()`, `stepInput(input)`, `triggerGameOver()`, `fps()`, `seed()`, `audioState()`, and `shareCard()`.
  - `stepInput` supports real cursor steering (`dx`/`dy`) and placement (`action: 'place' | 'drop' | 'auto'` — when called by `@galera/qa`'s generic gameplay bot with `{ dx, dy, action }`, moves cursor and smart-snaps or places the currently selected valid tray piece cleanly so the 45s+ bot actively places pieces, completes rows/columns, escalates score/streak, survives long dynamic play, and triggers clean Game Over & `<0.5s` restart!).
