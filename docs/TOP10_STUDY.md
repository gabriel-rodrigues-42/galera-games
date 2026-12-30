# Galera Games — Data-Backed Top 10 Web Games Study & Benchmark Dossiers

> **Backlog ID:** `phase5-top10-study` · **Tracking Issue:** [#65](https://github.com/gabriel-rodrigues-42/galera-games/issues/65)
> **Scope:** Rank 10 high-retention, viral web-game genres across **Poki**, **CrazyGames**, **itch.io**, and **NYT Games** with **zero mechanical overlap** against Galera's two flagship titles (`brasil-solarpunk-2030` and `alex`), plus build-ready benchmark dossiers and seeded GitHub Issues for Pilot #1 ([#66](https://github.com/gabriel-rodrigues-42/galera-games/issues/66)) and Games #2–#10 ([#71](https://github.com/gabriel-rodrigues-42/galera-games/issues/71)–[#79](https://github.com/gabriel-rodrigues-42/galera-games/issues/79)).

---

## 1. Market Evidence & Web-Game Retention Dynamics

Modern browser gaming is no longer a throwaway click-and-bounce medium. Platform telemetry across Poki, CrazyGames, itch.io, and NYT Games reveals four structural truths that guide Galera's Top 10 slate:

1. **Scale & Session Depth:** Poki now exceeds **100M monthly active players** (roughly 2.6× its closest portal competitor), while CrazyGames records hundreds of millions of annual gameplay hours with **~30-minute average sessions** (stretching to ~40 minutes off-peak) and **~37% of players returning multiple times per day**. Traffic runs ~22% higher mid-week around lunch/afternoon breaks—prime territory for 1–5 minute "one more run" loops.
2. **The Zero-Friction 5-Second Rule:** Unlike app-store titles (where global mobile medians hover near ~22% D1 / ~4% D7), web players arrive via a single link with zero install commitment. Top performers (_Block Blast!_, _Drift Boss_, _Level Devil_, _Suika Game_) communicate their core verb visually inside **3–5 seconds** with zero registration walls and **< 0.5s instant restart** after failure.
3. **The _Suika_ & _Balatro_ Dopamine Shift (itch.io → Mainstream Web):** Jam-born web hits proved that **physics drop-and-merge cascades** (_Suika_) and **exponential synergy deckbuilders** (_Balatro_) outperform content-heavy genres on retention-per-MB because emergent combos create endless replayability inside sub-4 MB bundles.
4. **The NYT Games / _Termo_ Daily Ritual Formula:** Synchronized UTC daily seeds convert single-session arcade visitors into multi-week habits through artificial scarcity, streak psychology, and **zero-spoiler WhatsApp/social share cards** (where every friend plays the exact same daily drop queue, tray, circuit, or board).

---

## 2. Zero-Overlap Portfolio Guardrails

Every candidate slot below is strictly disjoint from Galera's existing flagship library:

| Existing Flagship       | Engine   | Core Genre / Verb                                           | Excluded from Top 10 Slate                                      |
| ----------------------- | -------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| `brasil-solarpunk-2030` | `phaser` | 2D Survivors-like / auto-shooting bullet-heaven roguelite   | No horde-survival auto-shooters or twin-stick arena survivors   |
| `alex`                  | `three`  | 3D toy-diorama adventure + 3D 3-lane Surfers endless runner | No 3-lane on-foot subway/temple runners or mystery-diorama hubs |

---

## 3. Scoring Methodology & Ranked Top 10 Portfolio

Each genre slot is scored out of **100 points** across five weighted axes tailored to Galera Games' dual-engine monorepo (`Phaser 3` 2D / `Three.js + R3F + Rapier3D` 3D) and Maximum Perfectionist QA gate:

- **First-5-Sec Viral Hook (25 pts):** Immediate visual readability, streamer/WhatsApp shareability, zero-tutorial comprehension.
- **Habitual Retention & Daily Fit (25 pts):** Strength of the "one more run" loop + natural UTC daily-seed fairness.
- **Mobile + Desktop Ergonomics (20 pts):** Equal playability across `390×660` portrait, `844×390` landscape, `1440×900` desktop, and gamepad.
- **Bespoke Art & Juice Ceiling (15 pts):** Distinctiveness via Nano Banana bespoke sprites/PBR textures, Brazilian cultural craft, and WebAudio grooves.
- **Headless Sim & QA Determinism (15 pts):** Clean pure-TS simulation split, deterministic `window.__galeraQA` 45s+ bots, and SwiftShader ≥55 FPS reliability.

### Master Ranked Table (7 Phaser 3 · 3 Three.js + R3F + Rapier3D)

|   Rank | Backlog ID        | Issue                                                                 | Slug                   | Working Title (pt-BR)       | Genre                          | Engine   | Reference Benchmarks             | BR Audio Groove        |  Score |
| -----: | ----------------- | --------------------------------------------------------------------- | ---------------------- | --------------------------- | ------------------------------ | -------- | -------------------------------- | ---------------------- | -----: |
|  **1** | `phase5-pilot-01` | [#66](https://github.com/gabriel-rodrigues-42/galera-games/issues/66) | `feira-da-fruta`       | **Feira da Fruta!**         | Physics Drop & Merge Puzzle    | `phaser` | _Suika Game_, _Watermelon Drop_  | Samba-Choro Marimba    | **96** |
|  **2** | `phase6-game-02`  | [#71](https://github.com/gabriel-rodrigues-42/galera-games/issues/71) | `calcadao-combo`       | **Calçadão Combo**          | Grid Block-Placement Puzzle    | `phaser` | _Block Blast!_, _Woodoku_        | Bossa Nova Rhodes      | **94** |
|  **3** | `phase6-game-03`  | [#72](https://github.com/gabriel-rodrigues-42/galera-games/issues/72) | `truco-turbo`          | **Truco Turbo**             | Roguelike Card-Synergy Scorer  | `phaser` | _Balatro_, _Luck be a Landlord_  | Samba-Rock Slap Bass   | **93** |
|  **4** | `phase6-game-04`  | [#73](https://github.com/gabriel-rodrigues-42/galera-games/issues/73) | `serra-drift`          | **Serra do Rio Drift**      | 3D Precision Drift Time-Attack | `three`  | _Drift Boss_, _PolyTrack_        | Funk / MPB Synth       | **92** |
|  **5** | `phase6-game-05`  | [#74](https://github.com/gabriel-rodrigues-42/galera-games/issues/74) | `guardioes-do-cerrado` | **Guardiões do Cerrado**    | Tactical Path Tower Defense    | `phaser` | _Bloons TD_, _Kingdom Rush_      | Viola Caipira & Baião  | **90** |
|  **6** | `phase6-game-06`  | [#75](https://github.com/gabriel-rodrigues-42/galera-games/issues/75) | `pulo-do-gato`         | **Pulo do Gato**            | Precision Trick-Platformer     | `phaser` | _Level Devil_, _OvO_             | Frevo & Maracatu       | **89** |
|  **7** | `phase6-game-07`  | [#76](https://github.com/gabriel-rodrigues-42/galera-games/issues/76) | `mini-golfe-ipanema`   | **Mini-Golfe Ipanema**      | 3D Coastal Diorama Mini-Golf   | `three`  | _Golf Battle_, _Wonderputt_      | Bossa-Surf Guitar      | **88** |
|  **8** | `phase6-game-08`  | [#77](https://github.com/gabriel-rodrigues-42/galera-games/issues/77) | `conexoes-brasil`      | **Conexões Brasil**         | Daily 4×4 Word-Link + Blitz    | `phaser` | _NYT Connections_, _Termo_       | MPB Lo-Fi Keys         | **87** |
|  **9** | `phase6-game-09`  | [#78](https://github.com/gabriel-rodrigues-42/galera-games/issues/78) | `estilingue-festa`     | **Estilingue na Quermesse** | 3D Physics Slingshot Topple    | `three`  | _Ragdoll Archers_, _Angry Birds_ | Forró Pé-de-Serra      | **86** |
| **10** | `phase6-game-10`  | [#79](https://github.com/gabriel-rodrigues-42/galera-games/issues/79) | `pastel-express`       | **Pastel Express!**         | Street-Food Order Rush         | `phaser` | _Papa's Pizzeria_, _PlateUp!_    | Pagode & Samba de Roda | **85** |

### Breakdown by Scoring Axis

| Rank | Slug                   | Hook (25) | Retention (25) | Ergonomics (20) | Art/Juice (15) | QA/Sim (15) |  Total |
| ---: | ---------------------- | --------: | -------------: | --------------: | -------------: | ----------: | -----: |
|    1 | `feira-da-fruta`       |        24 |             24 |              20 |             14 |          14 | **96** |
|    2 | `calcadao-combo`       |        23 |             24 |              20 |             13 |          14 | **94** |
|    3 | `truco-turbo`          |        22 |             25 |              18 |             14 |          14 | **93** |
|    4 | `serra-drift`          |        24 |             23 |              18 |             14 |          13 | **92** |
|    5 | `guardioes-do-cerrado` |        21 |             24 |              18 |             14 |          13 | **90** |
|    6 | `pulo-do-gato`         |        24 |             22 |              17 |             13 |          13 | **89** |
|    7 | `mini-golfe-ipanema`   |        22 |             22 |              18 |             14 |          12 | **88** |
|    8 | `conexoes-brasil`      |        21 |             25 |              18 |             11 |          12 | **87** |
|    9 | `estilingue-festa`     |        22 |             20 |              18 |             14 |          12 | **86** |
|   10 | `pastel-express`       |        21 |             22 |              17 |             13 |          12 | **85** |

---

## 4. Detailed Benchmark Dossiers (Slots #1–#10)

### Slot #1 (Pilot #1): `feira-da-fruta` — _Feira da Fruta!_

- **Backlog ID:** `phase5-pilot-01` · **Issue:** [#66](https://github.com/gabriel-rodrigues-42/galera-games/issues/66) · **Engine:** `phaser` · **Session:** 2–5 min
- **Galera / Brazilian Creative Identity:** Set inside a vibrant sunlit Brazilian street market (_feira livre_), players drop hand-illustrated tropical fruits into a slatted wooden _caixote_ under a striped red-and-cream awning. The 11-tier merge ladder celebrates authentic Brazilian produce with expressive cartoon faces: `Jabuticaba → Acerola → Caju → Maracujá → Goiaba → Manga → Abacaxi → Mamão → Coco Verde → Melancia → Jaca Gigante`. Audio rides an escalating samba-choro marimba & pandeiro groove whose pitch climbs on chain merges.
- **Engine Rationale:** Phaser 3 renders crisp layered Nano Banana fruit sprites, juice splash emitters, and awning parallax at locked 60 FPS even under SwiftShader, while a pure-TS deterministic circle-collision + impulse-solver module drives reproducible headless tests and exact UTC daily queues.
- **Reference Benchmarks:** _Suika Game_ (Aladdin X / itch.io global breakout), _Watermelon Drop_ (Poki/CrazyGames perennial top-10 casual).
- **5 Reference Benchmark Pillars:**
  1. **Zero-explanation drop line:** Visible aim guide + dangling next-fruit silhouette teaches the entire verb in < 2 seconds.
  2. **Readable evolutionary ladder:** Distinct size, silhouette, and color per tier plus a compact wheel/bar showing the next merge outcome.
  3. **Tactile rolling & pop-up physics:** Slight elasticity and gentle roll create emergent chain cascades when two spheres touch.
  4. **Rising-tide dread line:** Animated dashed overflow line with pulsing warning + grace countdown (`2.5s`) builds heart-pounding endgame tension.
  5. **Escalating merge catharsis:** Hitstop micro-freeze, juicy squash-and-stretch pop, pitch-ramping chime, and floating combo multipliers.
- **2 Signature Galera Upgrades:**
  1. **Sacudida da Barraca (Fever + 1-Use Crate Shake):** Chaining 3+ merges charges a _Feira Quente_ Fever multiplier (1.5×–3×) and unlocks a tactical single-use _Sacudir Caixote_ jolt per run to unstick jammed fruit stacks.
  2. **Feira do Dia (UTC Daily Seed) + WhatsApp Share Card:** Everyone globally gets the identical deterministic fruit drop sequence; game over renders a vibrant Canvas share card showing highest fruit reached, combo chain, and daily rank.
- **Blind Critic Parity Targets:** 11 bespoke Nano Banana fruit sprites (zero raw circles), textured wood crate & striped market awning background, animated live-crate title screen, ≥55 FPS, zero HUD overlap on `390×660` / `844×390` / `1440×900`, unmuted marimba SFX.
- **Controls & QA Bot Contract:** Pointer/touch drag-and-release or `←/→ + Space` / Gamepad D-pad + A. Pure-TS unit tests verify circle merge pairing, score table, grace-timer overflow loss, and daily PRNG determinism. 45s+ Playwright bot sweeps aim across X, drops fruits, triggers merges, verifies score growth, forces overflow loss, and confirms clean `<0.5s` restart.

---

### Slot #2: `calcadao-combo` — _Calçadão Combo_

- **Backlog ID:** `phase6-game-02` · **Issue:** [#71](https://github.com/gabriel-rodrigues-42/galera-games/issues/71) · **Engine:** `phaser` · **Session:** 2–5 min
- **Galera / Brazilian Creative Identity:** Tactile 8×8 grid puzzle inspired by Rio's iconic _pedra portuguesa_ boardwalk mosaics (Copacabana black-and-white waves, Ipanema sunlit gold, Paulista geometric stones). Each placed polyomino snaps into place like carved stone with coastal breeze particles and warm bossa-nova Rhodes chords.
- **Engine Rationale:** Phaser 3 delivers ultra-crisp drag-offset previews (lifted above the finger on mobile touch), ceramic/stone shaders, and wave-clear animations with negligible bundle weight.
- **Reference Benchmarks:** _Block Blast!_ (Poki/CrazyGames #1 puzzle volume leader), _Woodoku_.
- **5 Reference Benchmark Pillars:**
  1. **3-piece tray cadence:** Always deal 3 pieces at once; no tray refill until all 3 are placed, creating crisp short-horizon planning.
  2. **Finger-offset ghost snap:** Touch drag offsets piece upward with crisp grid-cell highlight so thumbs never obscure placement.
  3. **Multi-line & cross-axis fireworks:** Clearing multiple rows/columns simultaneously triggers explosive multiplier callouts.
  4. **Streak preservation tension:** Clearing at least one line within 3 placements preserves an escalating combo streak multiplier.
  5. **Guaranteed-fair anti-brick dealer:** Smart tray generator checks solvability early while ramping space pressure naturally over time.
- **2 Signature Galera Upgrades:**
  1. **Onda Perfeita (Surf-Cross Multiplier):** Simultaneous row + column clears unleash a shimmering Copacabana wave sweep across the board for 2× bonus points and stone-dust sparkle bursts.
  2. **Calçadão do Dia (UTC Daily Seed):** Synchronized 3-piece tray sequence for all players plus a mosaic-emoji score share card.
- **Blind Critic Parity Targets:** Bespoke Nano Banana stone-tile textures in 5 Brazilian coastal palettes, sunlit boardwalk backdrop, animated demo placement on Frame 0, zero clipping in `844×390` landscape (side-by-side tray & board).
- **Controls & QA Bot Contract:** Drag-and-drop (mouse/touch) + keyboard grid cursor (`WASD/Arrows + 1/2/3 + Space`) + Gamepad. Pure-TS tests validate placement legality, line clear detection, streak decay, and no-valid-move game-over detection. 45s+ bot places valid pieces, clears lines, triggers combo score, and verifies loss + restart.

---

### Slot #3: `truco-turbo` — _Truco Turbo_

- **Backlog ID:** `phase6-game-03` · **Issue:** [#72](https://github.com/gabriel-rodrigues-42/galera-games/issues/72) · **Engine:** `phaser` · **Session:** 3–5 min
- **Galera / Brazilian Creative Identity:** High-energy Brazilian roguelike card-synergy scorer played on a sunlit green-baize _mesa de boteco_! Players form compact 3-card _Truco_ hands (_Manilha_, _Trio_, _Sequência_, _Flor_, _Par de Zap_) across escalating rounds (_Mão de 1_, _Mão de 3_, _Mão de 6_, _Mão de 12_), drafting outrageous _Cartas de Boteco_ jokers (_Zap Dourado_, _Cafezinho Quente_, _Pão de Queijo ×2_, _Cachorro Caramelo_, _Espetinho Flamejante_) between blinds. Samba-rock slap-bass and tambourine kick up every time multipliers chain.
- **Engine Rationale:** Phaser 3 excels at tactile card fanning, tilt/foil sheen tweens, sequential chip × mult count-up hitstop, and crisp legible typography across mobile and desktop viewports.
- **Reference Benchmarks:** _Balatro_ (breakout roguelike-poker phenomenon), _Luck be a Landlord_ / itch.io synergy builders.
- **5 Reference Benchmark Pillars:**
  1. **Sequential `Chips × Mult` fireworks:** Each scored card and joker pulses left-to-right with escalating pitch, screen shake, and flying numbers.
  2. **Explosive synergy discovery:** Modifiers stack multiplicatively (_+Chips_, _+Mult_, _×Mult_, re-triggers) so clever builds shatter score targets.
  3. **Tight hand/discard economy:** Limited plays and discards per blind create tense tactical decisions on every draw.
  4. **Readable 1-glance card craft:** Clear suit icons, rank numerals, and short tooltip badges with zero wall-of-text rules.
  5. **Escalating ante bosses:** Each 3-round ante culminates in a twist blind (_Sem Ouros_, _Mão Virada_, _Apenas Pares_) forcing adaptation.
- **2 Signature Galera Upgrades:**
  1. **Grito de TRUCO! Double-Down Mechanic:** Once per blind, slam the _TRUCO!_ button to raise the target score by 1.5× in exchange for 2.5× shop coins and a dramatic wooden table-slam hitstop.
  2. **Mesa do Dia (UTC Daily Seed):** Identical deck shuffle, shop jokers, and boss antes worldwide + "Maior Mão do Dia" WhatsApp share card.
- **Blind Critic Parity Targets:** Bespoke Nano Banana illustrated _Baralho Espanhol/Truco_ cards + 20+ unique _Cartas de Boteco_ joker portraits + warm wood/baize table art; crisp readability on `390×660` portrait without scrolling.
- **Controls & QA Bot Contract:** Tap/click cards to select + `Jogar` / `Descartar` / `TRUCO!` buttons + full keyboard shortcuts (`1–7`, `Enter`, `D`, `T`) + Gamepad. Pure-TS engine tests every hand rank, joker trigger order, shop economy, and seeded RNG. 45s+ bot selects cards, plays hands, buys jokers in shop, triggers a bust/win, and restarts cleanly.

---

### Slot #4: `serra-drift` — _Serra do Rio Drift_

- **Backlog ID:** `phase6-game-04` · **Issue:** [#73](https://github.com/gabriel-rodrigues-42/galera-games/issues/73) · **Engine:** `three` · **Session:** 1–3 min
- **Galera / Brazilian Creative Identity:** Chunky stylized low-poly 3D rally cars (unlockable vintage Brazilian _Fusquinha_, _Brasília_, _Kombi Turbo_, _Buggy Duna_) drifting down dramatic golden-hour suspended viaducts inspired by Santa Catarina's _Serra do Rio do Rastro_. Tire smoke ribbons, glowing apex sparks, lush Atlantic Forest cliffs below, and an energetic funk-carioca / MPB synthwave soundtrack.
- **Engine Rationale:** Three.js + React Three Fiber + Rapier3D (following `.agents/skills/three-r3f-rapier/SKILL.md` with instanced road segments, pooled tire-smoke particles, and zero per-frame allocations) delivers unmistakable 3D depth, dramatic camera banking, and rock-solid ≥55 FPS under SwiftShader.
- **Reference Benchmarks:** _Drift Boss_ (Poki top-5 perennial), _PolyTrack_ (Poki/CrazyGames breakout low-poly racer).
- **5 Reference Benchmark Pillars:**
  1. **One-touch / two-button drift mastery:** Hold/tap or steer left/right to throw the tail wide around 90° and 180° hairpins with forgiving grip recovery.
  2. **Readable upcoming turn sightlines:** Elevated camera angle + painted red/white apex curbs telegraph every bend 1.5s ahead.
  3. **Tactile drift feel:** Chassis roll, counter-steer wheel angle, skidmarks, and dynamic tire-screech WebAudio pitch curve.
  4. **Instant cliff-fall respawn (< 0.4s):** Flying off a hairpin triggers a comedic splash/tumble and snaps straight back to the starting line.
  5. **Ghost-car time-attack addiction:** Shaving 0.10s off a personal best against a translucent ghost car drives relentless retries.
- **2 Signature Galera Upgrades:**
  1. **Curva Perfeita Apex Boost:** Holding a drift within 0.6m of the inner guardrail showers golden sparks and charges a 1-tap _Turbo Etanol_ speed burst for straightaways.
  2. **Serra do Dia (UTC Daily Circuit):** Procedurally assembled deterministic 12-turn mountain descent with a daily Medal threshold (Bronze/Prata/Ouro/Ayrton) and millisecond share card.
- **Blind Critic Parity Targets:** Bespoke PBR road asphalt, terracotta cliff decals, sunset skybox, custom Nano Banana car livery textures & portal key art, zero hot-loop allocations, clean HUD with ≤3 clusters.
- **Controls & QA Bot Contract:** Touch left/right zones or single-thumb hold-to-drift mode, `A/D` or `←/→` + `Space` turbo, Gamepad stick/triggers. Pure-TS spline + drift-angle physics tests verify curve bounds, apex bonus, lap timing, and cliff fall. 45s+ bot follows track spline checkpoints, triggers drifts & boosts, tests off-track reset, and restarts cleanly.

---

### Slot #5: `guardioes-do-cerrado` — _Guardiões do Cerrado_

- **Backlog ID:** `phase6-game-05` · **Issue:** [#74](https://github.com/gabriel-rodrigues-42/galera-games/issues/74) · **Engine:** `phaser` · **Session:** 3–6 min
- **Galera / Brazilian Creative Identity:** Sun-warmed tactical path tower defense protecting crystalline Cerrado & Pantanal waterfalls from waves of noisy mechanical _drones garimpeiros_, _tratores de fuligem_, and _nuvens tóxicas_. Deploy charming illustrated Brazilian wildlife defenders—_Tamanduá-Bandeira_ (sticky tongue slow), _Arara-Azul_ (piercing sonic boomerang), _Onça-Pintada_ (crit ambush pounce), _Ipê-Amarelo_ (petal range/speed aura), and _Capivara Zen_ (river splash mortar)—scored to crisp viola caipira & baião percussion.
- **Engine Rationale:** Phaser 3 renders rich hand-painted biome maps, animated projectile trails, enemy health pips, and crisp upgrade radials at 60 FPS with tiny memory overhead.
- **Reference Benchmarks:** _Bloons TD_ (web tower-defense gold standard), _Kingdom Rush_ (Poki/CrazyGames evergreen top strategy).
- **5 Reference Benchmark Pillars:**
  1. **Crisp range preview & valid-pad highlights:** Placing or tapping any tower immediately shows its exact firing radius and upgrade tree.
  2. **Distinct role triangles:** Clear synergy between single-target burst, AoE splash, crowd-control slow, and economy/buff towers.
  3. **2-branch meaningful upgrades:** Each tower splits into two visually evolving paths (e.g., _Arara Trovão_ chain-lightning vs _Arara Vendaval_ knockback).
  4. **Pace control (`1×` / `2×` & Early Wave Call):** Players control tempo and earn bonus seeds for calling the next wave early.
  5. **Punchy pop & hit feedback:** Crisp enemy hit flashes, layered shield/armor breaks, and wave-clear fanfares.
- **2 Signature Galera Upgrades:**
  1. **Chuva de Verão Biome Synergy:** Placing complementary wildlife near each other activates golden _Sinergia do Cerrado_ links (e.g., _Ipê + Arara_ blooms extra range; _Tamanduá + Onça_ deals 1.5× slowed crit).
  2. **Blitz Diária de 10 Ondas (UTC Daily Seed):** Compact 4-minute daily challenge with a standardized map path and wave modifiers + stars-and-leaks WhatsApp share card.
- **Blind Critic Parity Targets:** Bespoke Nano Banana painted Cerrado trail map, 5 distinct wildlife tower sprites with upgrade visual states, 6 enemy sprites, zero overlapping HUD on `390×660` portrait and `844×390` landscape.
- **Controls & QA Bot Contract:** Tap/click build pads + radial menu, keyboard `1–5` tower hotkeys + `Space` wave start + `F` 2× toggle, Gamepad cursor. Pure-TS pathfinding/wave/targeting/damage simulation tested deterministically. 45s+ bot places towers, upgrades, toggles 2× speed, clears waves, and tests leak-loss + restart.

---

### Slot #6: `pulo-do-gato` — _Pulo do Gato_

- **Backlog ID:** `phase6-game-06` · **Issue:** [#75](https://github.com/gabriel-rodrigues-42/galera-games/issues/75) · **Engine:** `phaser` · **Session:** 1–4 min
- **Galera / Brazilian Creative Identity:** Sprint, wall-jump, and pounce as a charismatic _Gato Caramelo de Telhado_ darting across vibrant colonial Olinda and Paraty rooftops at sunset! Terracotta roof tiles crumble right behind your paws, laundry clotheslines launch you skyward, and cheeky pigeons drop surprise twists—scored to high-tempo frevo brass & maracatu drums.
- **Engine Rationale:** Phaser 3 Arcade Physics paired with a pure-TS coyote-time / jump-buffer / hazard-trigger state machine provides razor-sharp 60Hz platforming feel and sub-150ms zero-fade respawns.
- **Reference Benchmarks:** _Level Devil_ (Poki #1 viral streamer/TikTok platformer), _OvO_ (Poki precision speedrun favorite).
- **5 Reference Benchmark Pillars:**
  1. **Sub-150ms zero-friction respawn:** Death triggers a funny puff of fur + squeak and snaps you straight back to the room start with zero menu delay.
  2. **Fair-but-cheeky hazard twists:** Every surprise trap (sliding gap, falling tile, reverse clothesline) has a subtle visual tell so second attempts feel hilarious and conquerable.
  3. **Ultra-responsive movement feel:** 100ms coyote time, 110ms jump buffering, variable jump height, and crisp wall-slide friction.
  4. **Bite-sized 10-second rooms:** Single-screen stages make the golden goal door (_Tigela de Peixe_) constantly visible, fueling relentless "one more room" momentum.
  5. **Death counter & speedrun timer:** Visible live stopwatch + comedic paw-print death tally create natural streamer & friend rivalry.
- **2 Signature Galera Upgrades:**
  1. **9 Vidas Ghost Replay:** Your previous failed attempt plays back as a faint translucent ghost silhouette so you visibly beat your own mistake in real time.
  2. **Telhado do Dia (UTC Daily 5-Room Gauntlet):** Deterministic 5-room remix with a combined time + death count WhatsApp brag card.
- **Blind Critic Parity Targets:** Bespoke Nano Banana animated cat sprite sheet (idle, run, jump, wall-slide, startled splat), sunlit Olinda colonial facade parallax, tactile roof-tile & pigeon sprites, clean virtual thumb buttons on touch devices without covering the player.
- **Controls & QA Bot Contract:** On-screen Left/Right/Jump touch buttons (adaptive for portrait & landscape), `WASD`/`Arrows` + `Space`, Gamepad D-pad + A. Pure-TS kinematic/hazard unit tests verify coyote time, trigger determinism, and room completion. 45s+ bot runs, jumps, triggers traps/respawns, clears rooms, and verifies clean restart.

---

### Slot #7: `mini-golfe-ipanema` — _Mini-Golfe Ipanema_

- **Backlog ID:** `phase6-game-07` · **Issue:** [#76](https://github.com/gabriel-rodrigues-42/galera-games/issues/76) · **Engine:** `three` · **Session:** 2–5 min
- **Galera / Brazilian Creative Identity:** Toy-diorama 3D coastal mini-golf perched above Ipanema beach! Putt across miniature Brazilian landmarks—Sugarloaf cable-car ramps, Copacabana stone bumpers, Carnival _surdo_ drum bounce pads, tropical toucan windmills, and boardwalk bridges—accompanied by breezy bossa-surf guitar and warm ocean ambience.
- **Engine Rationale:** Three.js + React Three Fiber + Rapier3D provides silky 3D rigid-body ball rolling, realistic angled wall ricochets, ramp elevation arcs, and celebratory close-up hole-in-one camera sweeps.
- **Reference Benchmarks:** _Golf Battle / Mini Golf Club_ (Poki/CrazyGames top sports hits), _Wonderputt_ (beloved indie web diorama classic).
- **5 Reference Benchmark Pillars:**
  1. **Universal drag-back sling aiming:** Pull back anywhere to set power + direction with a dotted trajectory preview and color-coded power meter.
  2. **Predictable crisp bank physics:** Clean restitution off wooden bumpers makes multi-bank geometry shots deeply rewarding.
  3. **Escalating interactive obstacles:** Moving windmills, boost strips, sand traps, and ramps turn each par-3 hole into a miniature spatial puzzle.
  4. **Clear Par & stroke economy:** Instant _Hole-in-One!_, _Águia_, _Birdie_, and _Par_ callouts with juicy confetti and cup-rattle audio.
  5. **Zero-wait hole transitions:** Smooth 0.6s diorama camera pan straight to the next tee with no loading screens.
- **2 Signature Galera Upgrades:**
  1. **Bola de Efeito (Bank-Shot Combo Bonus):** Sinking a putt off 1+ bumpers triggers a slow-motion _Golaço de Tabela!_ zoom and doubles style points.
  2. **Circuito de 5 Buracos do Dia (UTC Daily Seed):** Synchronized 5-hole course permutation + wind/windmill phase seed with a classic golf-scorecard WhatsApp share image.
- **Blind Critic Parity Targets:** Bespoke PBR turf/wood/sand textures, Nano Banana landmark props & key art, crisp trajectory dots visible on `390×660` portrait and `844×390` landscape, ≥55 FPS SwiftShader, zero per-frame allocations.
- **Controls & QA Bot Contract:** Drag-back-release (mouse/touch) + keyboard aim (`←/→` rotate, hold `Space` power, release to putt) + Gamepad stick + A. Pure-TS par/scoring/hole-progression & deterministic bank tests. 45s+ bot aims, putts through multiple holes, tests out-of-bounds stroke penalty, completes scorecard, and restarts cleanly.

---

### Slot #8: `conexoes-brasil` — _Conexões Brasil_

- **Backlog ID:** `phase6-game-08` · **Issue:** [#77](https://github.com/gabriel-rodrigues-42/galera-games/issues/77) · **Engine:** `phaser` · **Session:** 2–4 min
- **Galera / Brazilian Creative Identity:** A richly tactile Brazilian daily puzzle combining _NYT Connections_ category deduction with the cultural warmth of _Termo_. Sixteen hand-painted Portuguese/Brazilian ceramic _azulejo_ tiles sit on a warm sunlit kitchen table; group them into 4 hidden quartets (Brazilian music, street food, cinema, biomes, football idioms, clever double-meanings) to reveal color-coded ceramic banners (`Amarelo Sol`, `Verde Mata`, `Azul Mar`, `Roxo Açaí`), scored to relaxed MPB lo-fi electric piano.
- **Engine Rationale:** Phaser 3 brings physical ceramic tile weight—shuffle arcs, wrong-guess rumble, "Falta só 1!" shimmer, and celebratory row-lock flips—making a word game feel unmistakably alive and tactile rather than a flat DOM form.
- **Reference Benchmarks:** _NYT Connections_ & _NYT Strands_ (global daily habit leaders), _Termo_ (Brazil's #1 viral daily web word ritual).
- **5 Reference Benchmark Pillars:**
  1. **Synchronized daily ritual:** One carefully curated UTC daily board shared by every player for immediate group-chat discussion.
  2. **4-tier difficulty color ladder:** Clear progression from straightforward category (`Amarelo`) to devious wordplay (`Roxo`).
  3. **Exact 4-mistake tension + "Falta 1!" tell:** Crisp remaining-attempt pips and the thrilling "Quase lá — 3 de 4!" feedback keep players hooked.
  4. **Zero-spoiler emoji-grid sharing:** One-tap WhatsApp share card displaying the colored guess history without spoiling the answers.
  5. **Shuffle & instant visual clarity:** Tactile board reshuffle button breaks fixation and resets mental grouping instantly.
- **2 Signature Galera Upgrades:**
  1. **Modo Relâmpago (Endless Curated Blitz):** Once players finish the 3-minute daily ritual, an optional timed Blitz mode chains 60+ curated Brazilian & universal puzzle boards with streak multipliers—solving the single-puzzle retention cliff.
  2. **Azulejo Share Card + Streak Flame:** Custom Canvas visual share card styled like a framed Brazilian tile mosaic showing streak count, mistake pips, and daily puzzle number.
- **Blind Critic Parity Targets:** Bespoke Nano Banana ceramic _azulejo_ tile textures, warm terracotta/linen table background, legible dynamic font-scaling inside all 16 tiles on `390×660` portrait and `844×390` landscape with zero text clipping or overflow.
- **Controls & QA Bot Contract:** Tap/click tiles + `Enviar` / `Embaralhar` / `Limpar` + keyboard grid navigation (`Arrows + Space + Enter`) + Gamepad. Pure-TS puzzle validator tests duplicate-guess rejection, "one away" detection, streak persistence, and daily puzzle indexing. 45s+ bot plays through daily/blitz selections, verifies correct & incorrect guess flows, triggers completion/loss, and restarts cleanly.

---

### Slot #9: `estilingue-festa` — _Estilingue na Quermesse_

- **Backlog ID:** `phase6-game-09` · **Issue:** [#78](https://github.com/gabriel-rodrigues-42/galera-games/issues/78) · **Engine:** `three` · **Session:** 2–4 min
- **Galera / Brazilian Creative Identity:** Step right up to a glowing _Festa Junina_ wooden carnival booth rendered in chunky, tactile 3D! Pull back a braided elastic slingshot to launch playful festival projectiles (_Espiga Pesada_, _Pipoca Tripla_, _Rojão Confete_) at precarious towers of painted tin cans, wooden crates, glowing paper lanterns, and piñatas strung beneath festive _bandeirinhas_ and lively _forró pé-de-serra_ accordion & triângulo.
- **Engine Rationale:** Three.js + R3F + Rapier3D delivers deeply satisfying 3D rigid-body toppling, cascading tin-can clatter, and confetti explosions with realistic angular momentum and pooled debris.
- **Reference Benchmarks:** _Ragdoll Archers_ (Poki/CrazyGames physics action smash), _Angry Birds / Knockdown Cans_ ballistic physics classics.
- **5 Reference Benchmark Pillars:**
  1. **Elastic pullback tension:** Stretching the slingshot visibly bends the bands, projects a crisp 3D dotted launch arc, and plays stretching-wood audio.
  2. **Chain-reaction domino architecture:** Weak wooden supports, explosive confetti barrels, and precarious balances reward smart aim over brute force.
  3. **Mid-flight special tap:** Tapping mid-air triggers projectile abilities (triple popcorn split, downward slam, radial confetti shockwave).
  4. **Tight shot-count star grading:** Clearing a booth in 1 shot awards 3 Golden Stars and fireworks; unused shots convert into bonus points.
  5. **Tactile collapse chaos:** Metallic tin-can clinks, wood splinters, slow-mo final-target impact, and zero-lag retry button.
- **2 Signature Galera Upgrades:**
  1. **Combo Quermesse (Bonus Piñata Cascade):** Knocking down all targets plus the swinging overhead piñata showers bonus carnival tickets and triggers a _Festa Completa!_ accordion riff.
  2. **Barraca do Dia (UTC Daily 5-Stage Booth):** Deterministic 5-tower architectural challenge with shots-remaining star share card.
- **Blind Critic Parity Targets:** Bespoke PBR wood/painted-tin textures, Nano Banana Festa Junina booth backdrop & hanging _bandeirinhas_, warm lantern lighting, zero per-frame allocations, ≥55 FPS SwiftShader.
- **Controls & QA Bot Contract:** Drag-back slingshot (mouse/touch) + tap mid-air for special; keyboard aim (`WASD/Arrows`) + hold/release `Space`; Gamepad stick + A. Pure-TS tower-blueprint & scoring tests verify deterministic layout seeding, target knockdown counting, and star calculation. 45s+ bot aims, launches projectiles, triggers topples & special splits, advances booths, and verifies loss + restart.

---

### Slot #10: `pastel-express` — _Pastel Express!_

- **Backlog ID:** `phase6-game-10` · **Issue:** [#79](https://github.com/gabriel-rodrigues-42/galera-games/issues/79) · **Engine:** `phaser` · **Session:** 2–5 min
- **Galera / Brazilian Creative Identity:** Command the busiest _Barraca de Pastel & Caldo de Cana_ at Sunday's street fair! Hungry, expressive neighborhood customers line up requesting custom pastel fillings (_Carne_, _Queijo_, _Pizza_, _Palmito_) plus ice-cold _Caldo de Cana com Limão_. Prep dough, drop into the sizzling copper fryer, pull at the exact golden sweet spot, serve hot orders in rhythm, and ride an accelerating pagode & samba-de-roda percussion groove.
- **Engine Rationale:** Phaser 3 renders expressive Nano Banana customer portraits, sizzling oil bubble emitters, golden-crust glow meters, and snappy drag-or-tap assembly stations at locked 60 FPS on mobile portrait and landscape alike.
- **Reference Benchmarks:** _Papa's Pizzeria / Freezeria_ (Poki/CrazyGames all-time top-10 retention juggernauts), _PlateUp! / Overcooked_ arcade kitchen rush.
- **5 Reference Benchmark Pillars:**
  1. **Visual order-bubble clarity:** Icon-only speech bubbles (filling + drink) let players parse 3 simultaneous orders in half a second—zero text walls.
  2. **Multi-tasking plate-spinning flow:** Staggering dough prep, fryer timers, and drink pours creates exhilarating flow-state choreography.
  3. **Tactile cooking audio-visual cues:** Fryer sizzle rises in pitch and bubbles glow gold when ready, warning before smoke/burning.
  4. **Customer patience escalation:** Animated mood meters shift from happy to impatient, rewarding prioritization and combo chains.
  5. **End-of-shift upgrade/grade payoff:** Crisp _Nota da Barraca_ (`S / A / B / C`) + tip earnings drive immediate "beat my shift record" replays.
- **2 Signature Galera Upgrades:**
  1. **Fritura Dourada Perfect-Timing Sweet Spot:** Pulling a pastel inside the glowing 0.8s golden window triggers a crisp crunch VFX, instant serve boost, and escalating _Gorjeta de Ouro_ combo multiplier.
  2. **Feira de Domingo (UTC Daily Shift):** Standardized 120-second rush-hour customer queue for every player worldwide + "Mestre do Pastel" WhatsApp share card.
- **Blind Critic Parity Targets:** Bespoke Nano Banana illustrated customers, sizzling fryer/sugarcane press station art, crisp food icons, animated bustling market title screen, zero HUD/station overlap on `390×660` portrait and `844×390` landscape.
- **Controls & QA Bot Contract:** Direct tap-to-queue OR drag-to-serve (mouse/touch), keyboard station hotkeys (`1–4` fillings, `F` fry/pull, `C` caldo de cana, `Space` serve), Gamepad. Pure-TS order-queue, fryer-timer, patience, and tip-multiplier unit tests. 45s+ bot preps orders, fries and pulls pastéis, pours caldo de cana, serves customers, verifies score/tips and shift end + restart.

---

## 5. Pilot #1 Calibration Strategy & Execution Order

**Why `feira-da-fruta` (#66) is the ideal Pilot #1 calibration title:**

1. **Highest Composite Score (96/100):** Combines universal <3-second comprehension (_Suika_ viral hook) with unmatched Brazilian charm (_Feira Livre_ tropical fruits).
2. **Maximum QA Signal Density:** Exercises every layer of the Galera Games Factory cleanly—Nano Banana 11-fruit sprite suite + wood crate/awning key art, pure-TS deterministic circle physics, Phaser 3 squash-and-stretch juice, WebAudio pitch-ramping samba-choro marimba, `@galera/qa` 45s+ desktop & mobile bots, Blind Critic visual comparison against _Suika Game_, Codex adversarial review, and Robin release approval.
3. **Zero Risk of Scope Bloat:** Tight 1-screen core loop allows all polish energy (minimum 2, up to 5 Blind Critic cycles) to go into **craft perfection**—frame-0 life, responsive juice, zero-overflow portrait/landscape layouts, and ≥55 FPS smoothness—setting the exact quality bar for Games #2–#10.

### Serial Execution & Governance Cadence

- Execute **strictly serially** (`phase5-top10-study` → `phase5-pilot-01` → `phase6-game-02` … `phase6-game-10`).
- Every game candidate publishes to the local Tailscale preview shelf (`http://10.88.0.10:5173/preview/<slug>/`) during QA/review and only promotes to `main` and local `Library` after passing:
  1. `@galera/qa` release mode (45s+ desktop & mobile, ≥55 FPS, 0px overflow on `390×660`, `844×390`, `1440×900`, unmuted AudioContext unlock, ffmpeg motion strips + contact sheet)
  2. Fresh Blind Critic ≥90/100 (min 2, max 5 polish cycles; zero Instant-FAIL)
  3. 3 parallel read-only audit tracks + independent cross-provider Codex (`gpt-6.3-astra`) adversarial audit
  4. Explicit structured Robin approval (`ROBIN_VERDICT: APPROVED` from thread `6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c`) verified via `promote-check --stage pre-merge` and `--stage pre-deploy`.
