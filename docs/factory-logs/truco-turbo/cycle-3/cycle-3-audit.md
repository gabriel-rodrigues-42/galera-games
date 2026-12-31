# Truco Turbo — Cycle 3 Blind Visual, Tracks A–C & Codex Adversarial Audit

- **Backlog Item:** `phase6-game-03` (`truco-turbo`, Issue #72)
- **Audited Code SHA:** `47cdc45fd7c42d74c0b9432c2d05c18eb8bae92a`
- **Base SHA (`origin/main`):** `23bdca305320971c18fb74f2adedcbe3ac0ede08`
- **Blind Critic Verdict:** **PASS — 94 / 100** (zero instant-fail disqualifiers, Poki/itch.io benchmark parity met, Cycle 3 >= min 2)
- **Release Audit Tracks A–C:** **PASS** (0 blockers across Gameplay/Determinism, Performance/Mobile UX, and Security/Save/Isolation)
- **Independent Codex Adversarial Audit (`gpt-6.3-astra`):** **`VERDICT: APPROVED`** (0 blocking findings; exhaustively verified all 17,505 unmet target displays, 200ms landscape taps, non-interactive flying deal cards, `galera-game.json` catalog metadata, 23/23 tests, audio/save/restart/PNG share)

## Release Telemetry (`qa-report.json`, 45s+ SwiftShader)

- **Desktop (`1440×900`):** 60.0 FPS avg (`maxFrameMs: 33.3`), `0px` overflow, `scorePeak: 237,536`, `realInputResponded: true`, 0 errors
- **Mobile Portrait (`390×660`):** 60.0 FPS avg (`maxFrameMs: 16.8`), `0px` overflow, `scorePeak: 179,979`, `realInputResponded: true`, 0 errors
- **Mobile Landscape (`844×390`):** 60.0 FPS avg (`maxFrameMs: 16.8`), `0px` overflow, `scorePeak: 13,266`, `realInputResponded: true`, 0 errors
- **Verified Runtime Suites:** `gameOverVerified: true`, `restartVerified: true`, `unmutedAudioVerified: true` (`audioContextState: "running"`), `saveReloadVerified: true`, `shareCardVerified: true`

## Verification & Adversarial Checks

- **Workspace Quality:** `check:contracts`, `format:check`, `lint`, `typecheck`, `test` (23/23 across `trucoSim.test.ts`, `layoutMath.test.ts`, `trucoShare.test.ts`, `trucoAudio.test.ts`), and `build` all PASS.
- **Bespoke Art Pack (`2.61 MiB` `< 4 MB`):** 15 Nano Banana assets audited via `docs/factory-logs/truco-turbo/assets-contact-sheet.png` (`portal-card.png`, `icon-512.png`, `bg-table.png`, `card-back.png`, `card-face.png`, and 10 unique *Cartas de Boteco* joker medallions) + `public/galera-game.json`.
- **Tracks A–C & Codex Hardening:** Pure-TS headless simulation split, clamped `dt <= 0.05`, deterministic UTC daily seed with isolated `deckRng`/`shopRng`, exact `1.5×` cumulative run-score `TRUCO!` bonus, preserved winning/busting hand scoring cascades with input locking and deferred Caramelo badge update, strict 3-column `390×660` portrait HUD grid with `computeTargetProgressPct` (reserving 100% strictly for completion) and exact deficit display (`-17`), left-flank landscape boss ribbon, non-interactive mid-flight deal cards, mutually exclusive `resolveShopGamepadAction` across offers/owned-jokers/reroll/next, async audio disposal & React `<StrictMode>` remount safety, wrapped 1080×1080 share-card joker lines, defensive `@galera/save` validation, zero XSS sinks, and strict monorepo isolation.
