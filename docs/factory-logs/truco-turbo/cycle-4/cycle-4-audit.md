# Truco Turbo — Cycle 4 Blind Visual, Tracks A–C & Codex Adversarial Audit

- **Backlog Item:** `phase6-game-03` (`truco-turbo`, Issue #72)
- **Audited Code SHA:** `3bad9bd2b1dd4f8890c4daabadb382ac266798f3`
- **Base SHA (`origin/main`):** `23bdca305320971c18fb74f2adedcbe3ac0ede08`
- **Blind Critic Verdict:** **PASS — 95 / 100** (zero instant-fail disqualifiers, Poki/itch.io benchmark parity met, Cycle 4 >= min 2)
- **Release Audit Tracks A–C:** **PASS** (0 blockers across Gameplay/Determinism, Performance/Mobile UX, and Security/Save/Isolation)
- **Independent Codex Adversarial Audit (`gpt-6.3-astra`):** **`VERDICT: APPROVED`** (0 blocking findings; independently verified 11.69px minimum portrait deal clearance on seed 8 card 7, exact 1.12× Joker portrait pulse with 5.84px portrait / 5.19px landscape / 4.36px desktop stationary badge clearance, byte-identical build, 26/26 tests, and independent 45s Chromium runs at ~60 FPS on all 3 viewports)

## Release Telemetry (`qa-report.json`, 45s+ SwiftShader)

- **Desktop (`1440×900`):** 60.0 FPS avg (`maxFrameMs: 33.3`), `0px` overflow, `scorePeak: 560,121`, `realInputResponded: true`, 0 errors
- **Mobile Portrait (`390×660`):** 60.0 FPS avg (`maxFrameMs: 16.8`), `0px` overflow, `scorePeak: 311,250`, `realInputResponded: true`, 0 errors
- **Mobile Landscape (`844×390`):** 60.0 FPS avg (`maxFrameMs: 16.8`), `0px` overflow, `scorePeak: 23,532`, `realInputResponded: true`, 0 errors
- **Verified Runtime Suites:** `gameOverVerified: true`, `restartVerified: true`, `unmutedAudioVerified: true` (`audioContextState: "running"`), `saveReloadVerified: true`, `shareCardVerified: true`

## Robin Cycle 3 Blockers & Polish Resolved in Cycle 4

- **Portrait Horizontal Margin (`390×660`):** Tightened `handSpanX` (`0.72 * W`) and `handCardW` (`70`) + switched deal tween to non-overshooting `Cubic.Out` — all 7 rotated, selected, outlined cards maintain `>= 11.69px` clearance across the entire deal animation and `>= 13.8px` at rest.
- **Desktop Vertical & `MANILHA` Separation (`1440×900`):** Separated `scoreBannerY` (`0.312`), `playZoneY` (`0.486`), and `handCenterY` (`0.785`), scaled play/hand cards to `68×95`, and shifted Deck/Vira to `deckX=0.095, viraX=0.195, y=0.45` — zero overlap between banner, peak-bounced played cards/play mat, lifted hand cards, and `MANILHA` pill.
- **Landscape Clearance & Joker Pulse (`844×390`):** Pulsed only the Joker portrait `artImg` (`1.12× Quad.Out`) so badge pills remain stationary (`>= 4.36px` clearance across all 3 viewports), widened badge pill padding (`PAR×1.75`), and verified `>= 5px` clearance between play mat, lifted hand cards, and 55% touch tap point.
- **Bundled Visual & Code Polish:** Single unobstructed `★M`/`⚡Z` Manilha seal per card, brightened disabled `TRUCADO!` button, opaque Shop modal backdrop/cards, muted SFX guards, mutually exclusive gamepad branches, audio resume on unpause, and 26/26 passing unit tests (including rotated-AABB and animation-extrema suites).
