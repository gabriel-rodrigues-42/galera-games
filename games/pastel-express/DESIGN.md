# Pastel Express! — Game Design & Reference Benchmark Spec

> **Backlog ID:** `phase6-game-10` · **Slot:** #10 · **Slug:** `pastel-express` · **Issue:** [#79](https://github.com/gabriel-rodrigues-42/galera-games/issues/79)  
> **Engine:** Phaser 3 (`phaser`) + React 19 + `@galera/game-kit`  
> **Target Session:** 1.5–4 min "one more shift" rush-hour loop

---

## 1. Identity & Hook (Galera / Brazilian Craft)

- **Title:** **Pastel Express!**
- **Tagline (pt-BR):** _Frite no ponto dourado, moa caldo de cana gelado e domine a fila da feira de domingo!_
- **Brazilian Creative Identity:** Set at a vibrant sunlit Sunday street-fair stall (_Barraca de Pastel & Caldo de Cana_) draped in terracotta-and-cream market stripes under warm morning sunbeams. Expressive neighborhood regulars line up at the wooden counter asking for crisp hand-crimped Brazilian pastéis (**Carne**, **Queijo**, **Pizza**, **Palmito**) paired with fresh-pressed ice-cold **Caldo de Cana com Limão**. Players juggle a 3-slot copper oil fryer (_tacho de cobre_), a gleaming sugarcane press (_moenda_), and a warm serving rack while riding an escalating **Pagode & Samba-de-Roda** percussion groove (`@galera/audio`).
- **Engine Rationale (`phaser`):** Phaser 3 delivers locked 60 FPS WebGL/Canvas rendering even under SwiftShader, with expressive customer portrait animations, crisp rising oil-bubble emitters, golden-crust glow halos, floating coin/combo popups, and responsive hitstop + camera punch across desktop, mobile portrait, and mobile landscape viewports.

---

## 2. Poki / itch.io Reference Benchmark Dossier

- **Primary Reference Titles:** _Papa's Pizzeria / Freezeria_ (Poki/CrazyGames evergreen top-10 time-management juggernauts) & _PlateUp! / Overcooked_ (arcade kitchen plate-spinning rush).
- **5 Reference Benchmark Pillars:**
  1. **Visual Order-Bubble Clarity:** Icon-only speech bubbles (filling badge + optional sugarcane cup icon) let players parse up to 3 simultaneous customer orders in `< 0.5s` with zero text walls.
  2. **Multi-Tasking Plate-Spinning Flow:** Staggering fryer drops, golden pull timing, sugarcane pressing, and counter service creates exhilarating flow-state choreography.
  3. **Tactile Cooking Audio-Visual Cues:** Fryer sizzle rises in pitch as each pastel turns from pale raw dough to glowing golden crust, with crisp warning smoke before burning.
  4. **Customer Patience Escalation:** Animated mood rings & expressions shift smoothly from cheerful green to golden warm to urgent coral bounce, rewarding smart prioritization and combo chains.
  5. **End-of-Shift Grade & Tip Payoff:** Crisp _Nota da Barraca_ (`S / A / B / C`) + tip breakdown + golden-fry tally drive immediate "beat my shift record" replays.
- **2 Signature Galera Upgrades:**
  1. **Fritura Dourada Perfect-Timing Sweet Spot + Febre da Feira:** Pulling a pastel inside the glowing `0.72–0.92` golden window triggers a crisp crunch VFX, `+50%` golden tip bonus, builds a Golden Streak, and ignites escalating **Febre da Feira** multipliers (`×1.5` → `×2.0` → `×2.5` → `×3.0`) with accelerating pagode tempo.
  2. **Feira de Domingo (UTC Daily Shift) + WhatsApp Share Card:** Synchronized deterministic 120-second Sunday rush-hour order queue shared by every player worldwide (`@galera/save` UTC daily seed), culminating in a vibrant 1080×1080 2D Canvas _Mestre do Pastel_ share card with Web Share + WhatsApp fallback (`@galera/share`).
- **Measurable Blind Critic Parity Targets:**
  - Zero crude placeholder geometry: bespoke Nano Banana sprites for 4 neighborhood customers, raw/golden/burnt pastéis, 4 distinct filling badges, sugarcane juice cup, copper fryer/market backdrop, `portal-card.png` (16:9), and `icon-512.png`.
  - Animated live-stall Frame 0 title screen (sizzling fryer bubbles, swaying awning banner, bobbing customers).
  - Escalating visual intensity across 45s+ desktop and mobile motion strips (rising combo flames, wave banners, multi-customer rush, golden bursts).
  - Exact zero overflow (`scrollWidth <= innerWidth`), zero modal scrollbars, and zero HUD/station overlap on `390×660`, `844×390`, and `1440×900`.
  - Sustained `>= 55 FPS` with zero frame freezes `> 250ms` and verified unmuted AudioContext unlock.

---

## 3. Core Loop & Progression (30-Second Rule)

- **Frame 0 (0s):** Animated live market stall renders behind a clean, compact title overlay with high-contrast **Abrir Barraca** (Normal Shift, 90s) and **Feira de Domingo** (UTC Daily Shift, 120s) CTAs plus daily badge & best score.
- **First 5 Seconds:** Shift starts with Customer #1 already at the counter AND Fryer Slot #1 sizzling right inside the glowing **Fritura Dourada** sweet spot with a pulsing golden ring cue! A single tap on the glowing fryer (or `Space`) pulls and serves the piping-hot opening pastel immediately (`+150 pts`, golden crunch, floating coins), teaching the entire loop visually in `< 2 seconds`.
- **Core Loop:**
  1. Read customer icon bubbles (Pastel filling `Carne` / `Queijo` / `Pizza` / `Palmito`, plus optional `Caldo de Cana`).
  2. Drop raw pastel into one of 3 Copper Fryer slots (`1–4` or tap filling tray).
  3. Watch the circular golden progress ring fill (`0% → 72%` frying, `72% → 92%` **DOURADO!**, `92% → 100%` done, `> 100%` burnt).
  4. Press **Caldo de Cana** (`C` or tap press) to chill up to 2 cups for combo orders.
  5. Tap glowing fryer slot (`F` or `Space`) to pull — auto-serves any matching customer immediately when their full order is satisfied, or stages on the 2-slot **Bandeja Quente** warming rack.
  6. Escalating Rush Waves:
     - **Onda 1 — Manhã Calma** (0–25s): Single pastéis, generous patience.
     - **Onda 2 — Movimento da Feira** (25–50s): Combo Pastel + Caldo de Cana orders enter, faster arrivals.
     - **Onda 3 — Hora do Pico** (50–75s): 3 simultaneous customers, tighter patience, higher golden rewards.
     - **Onda 4 — Feira Lotada!** (75s+): Rapid rush-hour cadence + high-value combo streaks.
  7. **Clear Loss / Shift End State:** Shift ends cleanly when the shift clock hits `0s` OR when **3 customers leave angry** (0/3 Reputation hearts remaining). End-of-shift card displays _Nota da Barraca_ (`S / A / B / C`), score, served count, golden fry count, max combo, WhatsApp/Web Share card button, and instant `< 0.5s` **Novo Turno** button.

---

## 4. Controls & Viewport Budget

- **Mobile Portrait (`390×660`, Touch):**
  - Top HUD strip (≤ 2 compact bars: Score/Combo/Wave left, Timer/Reputation/Pause/Audio right).
  - Upper playfield: 3 Customer counter slots with crisp icon speech bubbles & patience bars.
  - Mid playfield: 3 Copper Fryer slots + 2-slot Warming Tray + Caldo de Cana press (generous `>= 56px` tap targets).
  - Bottom dock: 4 colorful Filling buttons (`Carne`, `Queijo`, `Pizza`, `Palmito`) + Express Serve button.
- **Mobile Landscape (`844×390`, Touch):**
  - Compact top HUD strip (`<= 44px`).
  - Left-to-center: Customer counter (top row) + Fryer & Caldo de Cana stations (bottom row).
  - Right vertical dock: 4 Filling quick-tap buttons + Express action, guaranteeing zero overlap and `scrollWidth <= 844`.
- **Desktop (`1440×900`, Mouse + Keyboard):**
  - Full click/tap support on every station + crisp keyboard hotkeys: `1/2/3/4` drop filling, `F` pull/discard fryer, `C` pour Caldo de Cana, `Space` Express Smart Action (serve → pull golden/ready → pour needed drink → drop needed filling), `←/→` cycle customer focus, `P`/`Esc` pause.
- **Gamepad:** D-pad / Left Stick cycles focus, `A` Express Action, `B` Caldo de Cana, `X` Pull Fryer, `Y` Discard Burnt, `Start` Pause.
- **HUD Budget:** ≤ 4 corner clusters; zero scrolling modals (`scrollHeight - clientHeight <= 2`); `env(safe-area-inset-*)` respected via `@galera/ui/safe-area.css`.

---

## 5. Bespoke Art & Audio Manifest

- **Nano Banana Bespoke Assets (`games/pastel-express/public/assets/`):**
  1. `portal-card.png` (960×540, 16:9 vibrant key art for Galera Portal)
  2. `icon-512.png` (512×512 bold golden pastel + lime sugarcane icon)
  3. `bg-barraca.png` (1200×900 sunlit Sunday feira stall backdrop with striped awning & warm wood counter)
  4. `customer-cida.png`, `customer-ze.png`, `customer-bia.png`, `customer-tonho.png` (4 expressive Brazilian customer portraits on clean transparent cutouts)
  5. `pastel-raw.png`, `pastel-golden.png`, `pastel-burnt.png` (3 distinct tactile pastel states)
  6. `filling-carne.png`, `filling-queijo.png`, `filling-pizza.png`, `filling-palmito.png` (4 unmistakable filling icons)
  7. `caldo-cana.png` (frosty glass of green sugarcane juice with lime wedge)
  8. `tacho-cobre.png` (hammered copper fryer pot with bubbling golden oil)
- **WebAudio BR Groove (`@galera/audio`):**
  - Upbeat **Pagode & Samba-de-Roda** groove (`samba` base pattern dynamically tempo-scaled from `1.0×` in Wave 1 up to `1.22×` in Rush Fever), with custom WebAudio SFX for oil sizzle drop, golden chime crunch, sugarcane press fizz, coin cash-register clink, angry horn buzz, burnt hiss, and shift-end fanfare. Full `?mute=1` guard + haptics (`@galera/input`).

---

## 6. Headless Simulation & `window.__galeraQA` Verification Plan

- **Pure-TS Simulation (`src/sim/pastelSim.ts`):**
  - Zero Phaser/DOM imports; clamped timestep (`dt <= 0.05`); seeded `createMulberry32` PRNG for deterministic UTC Daily Shift (`Feira de Domingo`).
  - Pure CRDT monotonic persistence via `@galera/save` (`createVersionedStore`): `bestScore`, `bestCombo`, `bestServed`, `bestGolden`, `bestGradeRank`, and bounded `dailyBests` map (`YYYY-MM-DD` validated via `isIsoDateKey`), merged monotonically on every save so older dates can never overwrite newer dates and concurrent tabs never lose high scores.
  - Unit tests (`pastelSim.test.ts`): shift start & opening golden pastel, fryer progress states (raw → golden → done → burnt), Fritura Dourada bonus & combo multiplier escalation, Caldo de Cana combo matching, angry customer reputation loss, shift timer expiration, deterministic daily seed parity, CRDT monotonic save merge & invalid-date rejection, and clean restart state reset.
- **`window.__galeraQA` 45s+ Playwright Release Verification:**
  - Opening tap / `Space` serves the opening golden pastel immediately (`realInputResponded = true`).
  - 45s+ desktop (`1440×900`) and mobile portrait (`390×660`) + landscape (`844×390`) bot actively cycles fillings, pulls golden pastéis, pours Caldo de Cana, and serves rush-hour waves across Waves 1–3, validating score growth, `>= 55 FPS`, zero overflow, clean game over + share card PNG + restart + reload persistence + unmuted AudioContext unlock.
