# Truco Turbo — Game Design & Benchmark Spec

> **Backlog ID:** `phase6-game-03` · **Issue:** #72 · **Slug:** `truco-turbo`
> **Engine:** Phaser 3 + React 19 + `@galera/game-kit` · **Session Length:** 2–5 min ("one more run")

---

## 1. Identity & Hook (Galera / Brazilian Craft)

- **Title:** **Truco Turbo**
- **Tagline (pt-BR):** _Forme mãos de Truco, drafte Cartas de Boteco explosivas e grite TRUCO! para multiplicar seus pontos na Mesa do Dia._
- **Creative World:** A warm, sunlit Brazilian _mesa de boteco_ — rich emerald baize cloth framed in carved jacaranda wood, brass corner caps, warm golden afternoon light, and hand-illustrated _Baralho de Truco_ cards with bold rank numerals, tropical-ornate suit emblems, a glowing **Vira** indicator that crowns the round's **Manilhas** (`♦ < ♠ < ♥ < ♣ ZAP`), and hilarious illustrated _Cartas de Boteco_ jokers (_Zap Dourado_, _Cafezinho Quente_, _Pão de Queijo ×2_, _Cachorro Caramelo_, _Espetinho Flamejante_, _Copo Lagoinha_, _Pandeiro de Ouro_, _Chinelada Certeira_, _Bolinho de Bacalhau_, _Cavaquinho Veloz_).
- **Engine Choice (`phaser`):** Phaser 3 gives us razor-sharp 2D card fanning, elastic card lift & hover tilt, sequential left-to-right `Chips × Mult` pop animations, table-slam camera shake + hitstop, floating gold coin/spark particles, and locked 60 FPS under SwiftShader across mobile portrait (`390×660`), mobile landscape (`844×390`), and desktop (`1440×900`).

---

## 2. Poki / itch.io Reference Benchmark Dossier

- **Reference Benchmarks:**
  1. _**Balatro**_ — Breakout roguelike card-synergy scorer that made sequential `Chips × Mult` cascades universally addictive.
  2. _**Luck be a Landlord**_ (itch.io synergy builder hit) — Crisp compact rounds, joyful relic/joker drafting between turns, instant comprehension.

- **5 Reference Benchmark Pillars:**
  1. **Sequential `Chips × Mult` Fireworks:** Played cards and active _Cartas de Boteco_ trigger left-to-right with escalating musical pitch, glowing chip/mult badges, bounce hitstop, and flying score numbers.
  2. **Explosive Synergy Discovery:** Additive (`+Chips`, `+Mult`), multiplicative (`×Mult`), and scaling jokers stack across 4 active slots so smart drafts turn 80-point hands into 5,000+ point detonations.
  3. **Tight Hand & Discard Economy:** 4 Hands and 3 Discards per blind create tense tactical trade-offs on every draw from the authentic 40-card Truco deck (`4–7, Q, J, K, A, 2, 3`).
  4. **Readable 1-Glance Card Craft:** Oversized corner ranks, unmistakable suit glyphs, glowing gold Manilha crowns, and live hand-preview pill (`Flor · 60 × 4`) so players grasp every move in < 5 seconds without a text tutorial.
  5. **Escalating Boss Antes:** Every 3-blind _Mesa_ ends with a rule-twisting Boss Blind (_Mesa Sem Ouros_, _Mão Virada_, _Rei do Boteco_) that tests deck adaptability.

- **2 Signature Galera Upgrades:**
  1. **Grito de `TRUCO!` Double-Down:** Once per blind, slam the fiery `TRUCO!` button (with wooden table-slam hitstop, camera shake, and `"TRUCO, LADRÃO!"` banner) to raise the blind target by **1.5×** in exchange for **2.5× Boteco Coins (`Fichas`)** on clear and a **1.5× cumulative Run Score bonus** (plus huge synergy with _Chinelada Certeira_!).
  2. **Mesa do Dia (UTC Daily Seed) + WhatsApp Share Card:** Synchronized deterministic daily deck shuffles, Viras, Bosses, and Shop offers worldwide, culminating in a vibrant 1080×1080 _Cartão de Mesa de Boteco_ Canvas PNG share card with WhatsApp/Web Share fallback.

- **Measurable Blind Critic Parity Targets:**
  - Zero crude primitive rectangles standing in for cards, jokers, or table surfaces — all card backs, table felt, wood frame, portal art, icon, and all 10 _Cartas de Boteco_ portraits are bespoke Nano Banana illustrations audited via contact sheet.
  - Animated live-table Frame 0 title screen (floating fanned cards, shimmering Vira, warm table ambiance behind the compact glass title card).
  - Visible visual escalation across 45s+ desktop and mobile motion strips (card selection → sequential `Chips × Mult` fireworks → `TRUCO!` slam → Boteco Shop joker drafting → higher blinds).
  - Exact `0px` horizontal overflow (`scrollWidth <= innerWidth`), zero modal scrollbars, ≥ 4.5:1 HUD contrast, thumb-friendly touch targets on `390×660`, `844×390`, and `1440×900`, ≥ 55 FPS, zero console/page/4xx errors.

---

## 3. Core Loop & Progression (30-Second Rule)

- **Frame 0 (0s):** Live animated green-baize boteco table with gently fanning Truco cards and ambient golden motes visible behind a crisp non-scrolling Title Card featuring bespoke `portal-card.png` key art, prominent **Jogar Mesa** CTA, and 1-tap **Mesa do Dia** CTA.
- **First 5 Seconds:** On blind start, 7 cards fan in smoothly, the **Vira** flips to reveal the round's **Manilha** rank, and the strongest starter 1–3 card Truco hand is subtly pre-highlighted with a live preview pill (e.g., `Manilha + Par · 78 × 4`) so the player immediately understands selection + scoring on the very first tap or `Space` press.
- **Core Loop:**
  1. Toggle 1–3 cards (tap/click or `1–7` / `←→ + S`).
  2. Optional: tap `Descartar` (`D`) to cycle unwanted cards, or slam `TRUCO!` (`T`) to raise target `1.5×` for `2.5×` Fichas + score glory.
  3. Tap `Jogar Mão` (`Space`/`Enter`) → cards swoop to center baize → sequential `Chips × Mult` pop & Joker chain cascade → score bar fills with burst particles.
  4. Reaching target clears the blind → awards base + remaining-hands + Truco bonus `Fichas` → opens compact **Balcão do Boteco** Shop (draft up to 4 _Cartas de Boteco_ Jokers, reroll, or sell) → next blind/boss!
  5. Running out of hands below target triggers clean **Fim da Mesa** Game Over card with Final Score, Best Hand, Blinds Cleared, instant `<0.5s` **Jogar Novamente**, and 1-tap **Compartilhar** PNG card.

---

## 4. Controls & Viewport Budget

| Surface                          | Card Select                      | Play Hand                                | Discard         | TRUCO!       | Shop / Pause                                                   |
| -------------------------------- | -------------------------------- | ---------------------------------------- | --------------- | ------------ | -------------------------------------------------------------- |
| **Mobile Portrait (`390×660`)**  | Tap card in fanned arc           | Tap `Jogar` or center baize              | Tap `Descartar` | Tap `TRUCO!` | Tap Joker card / `Próxima` / Pause icon                        |
| **Mobile Landscape (`844×390`)** | Tap card in wide bottom arc      | Tap `Jogar` (right dock) or center baize | Tap `Descartar` | Tap `TRUCO!` | Compact horizontal 3-card shop strip (zero scroll)             |
| **Desktop (`1440×900`)**         | Click card or `1–7` / `←→` + `↑` | `Space` / `Enter` or Click `Jogar`       | `D` or Click    | `T` or Click | `1–3` buy, `R` reroll, `Enter` next, `P`/`Esc` pause, `M` mute |
| **Gamepad**                      | `D-Pad/Stick ←→` + `Y`/`LB`/`RB` | `A`                                      | `X`             | `B`          | `Start` pause                                                  |

- **Viewport & HUD Budget:** Maximum 3 compact top clusters (`Meta & Pontos` pill, `Mesa / Vira` pill, `Fichas + Som + Pausa` cluster), 4-slot Joker shelf cleanly below top bar, center scoring baize with `Chips × Mult` display, fanned 7-card hand arc + compact 3-button action bar at bottom. Respects `env(safe-area-inset-*)` and guarantees `scrollWidth <= innerWidth` and `dialog.scrollHeight <= dialog.clientHeight`.

---

## 5. Bespoke Art & Audio Manifest

- **Locked Art Direction Bible:** See `games/truco-turbo/assets-manifest.json`.
  - **Palette:** Emerald Baize `#145a3d`, Deep Boteco Felt `#0b3322`, Carved Jacaranda `#4a2511`, Sunlit Gold `#f5b82e`, Fiesta Crimson `#d93829`, Warm Cream Paper `#fbf3e0`, Crisp Espresso Ink `#1a120b`.
  - **Assets (`< 3.5 MB` optimized total):**
    - `portal-card.png` (16:9 key art)
    - `icon-512.png` (512×512 app icon)
    - `bg-table.png` (sunlit emerald baize & jacaranda wood boteco table)
    - `card-back.png` (ornate Brazilian Truco card back)
    - `card-face.png` (warm vintage linen playing-card face texture with subtle filigree)
    - 10 bespoke _Cartas de Boteco_ Joker portraits (`joker-zap.png`, `joker-cafe.png`, `joker-pao.png`, `joker-caramelo.png`, `joker-espetinho.png`, `joker-copo.png`, `joker-pandeiro.png`, `joker-chinelo.png`, `joker-bolinho.png`, `joker-cavaquinho.png`).
- **WebAudio BR Groove (`@galera/audio`):**
  - Upbeat **Samba-Rock Slap Bass & Pandeiro** (`samba` groove) whose tempo dynamically scales (`1.0×` → `1.14×`) when `TRUCO!` is active or high multiplier combos chain.
  - Procedural SFX table: card rustle/select tick, card swoop, ascending pitch `Chips` pop, brassy `Mult` hit, wooden table-slam + crowd cheer on `TRUCO!`, brass coin jingle on shop buy, boss blind fanfare, fail trombone on bust.

---

## 6. Headless Simulation & `window.__galeraQA` Verification Plan

- **Pure-TS Simulation (`src/sim/`):** Zero Phaser/DOM imports.
  - `cards.ts`: 40-card Truco deck, Vira → Manilha rank resolution, exact Truco suit hierarchy (`♦ < ♠ < ♥ < ♣`), deterministic seeded shuffle.
  - `hands.ts`: Complete hand evaluator (Carta Alta → Trinca de Manilha), card chip values, Manilha & Zap bonuses, Boss blind modifiers (`sem-ouros`, `mao-virada`, `rei-do-boteco`).
  - `jokers.ts`: All 10 _Cartas de Boteco_ definitions & pure sequential left-to-right trigger pipeline returning an exact animated `ScoreStep[]` breakdown.
  - `trucoSim.ts`: Full run state machine (`title` → `playing` → `shop` → `gameover` / `paused`), `TRUCO!` double-down math, coin economy, isolated UTC daily PRNG streams, versioned `@galera/save` persistence with defensive sanitization, and smart `stepInput()` for deterministic QA play.
- **Vitest Suite:** Tests every hand rank, Vira wrap-around (`3 → 4`), Boss Blind modifiers, sequential Joker stacking order, `TRUCO!` risk-reward math, Shop buy/sell/reroll economy, UTC daily determinism, corrupt/impossible-date save sanitization, and share card fallback paths.
- **45s+ Playwright QA Bot (`@galera/qa` release mode):**
  - Boots title (`?mute=1`), captures Title Desktop/Mobile/Landscape.
  - Starts run, verifies real `Space` / touch tap immediately plays the highlighted Truco hand and increases score.
  - Drives 45s+ of real + `stepInput` play across Desktop (`1440×900`) and Mobile (`390×660`), playing hands, triggering `TRUCO!`, drafting Jokers in the Shop, advancing blinds, verifying ≥ 55 FPS, zero freezes, zero overflow, unmuted AudioContext unlock, Share Card PNG, Game Over, clean Restart, and Save-Reload persistence.
