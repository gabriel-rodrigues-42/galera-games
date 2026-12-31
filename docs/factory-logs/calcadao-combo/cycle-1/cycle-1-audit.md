# Calçadão Combo — Cycle 1 Blind Critic Audit (`78/100` — FAIL)

## Key Defects Identified by Fresh Blind Critic
1. **Overlapping/garbled floating combo callouts (`Desktop Frame 9`, `Mobile Frames 3 & 11`):** `ONDA PERFEITA ×2` collided directly with `SEQUÊNCIA 2x`; consecutive `SEQUÊNCIA` banners stacked on top of each other.
2. **Misplaced `BRISA DO MAR!` toast on mobile (`Mobile Frames 9–10`):** Text straddled the golden board bezel separating board and tray.
3. **7-frame frozen Game Over tail on `motion-strip-mobile.png` (`Frames 12–18`):** Mobile 45s capture ended on Game Over at ~28s without restarting (whereas desktop restarted smoothly and stayed active across all 18 frames).
4. **Unused hero key art on Title Screen + small Desktop HUD + minor wrapping:** `portal-card.png` not showcased on Frame 0 title screen; desktop top HUD pills undersized for `1440x900`; `Calçadão do Dia #261230` wrapped to 2 lines on desktop; `GALERA GAMES` wrapped `GAMES` alone on `390x660` portrait; Copacabana wave motif cropped off on portrait active play.
5. **Wave Sweep VFX upgrade:** Upgrade line-clear sweeps from muted tan/gold to vivid turquoise-cyan surf crests with white seafoam spray + golden rim flash.

## Cycle 2 Fix Plan
- Replace free-spawning callout banners with 3 strict non-overlapping semantic slots (`primary` board center, `secondary` 44px above, `tray` centered cleanly inside tray box) where each slot cleanly replaces prior text with a scale punch.
- Upgrade wave clear VFX to vibrant turquoise/cyan ocean sweep + white seafoam crest + golden board rim pulse on Onda Perfeita / Tabuleiro Limpo + cyan intersection telegraph.
- Showcase `assets/portal-card.png` hero banner inside Title Screen (desktop top, portrait compact top, landscape side-by-side) with zero-scroll verified across all 3 viewports; fix 1-line CTA & badge wrapping; scale up Desktop HUD cleanly; draw Copacabana black-and-white wave accent border directly onto the board plinth so portrait always retains Rio identity.
- Improve anti-brick dealer (avoid dual 3x3 heavy pieces when board > 38% full) and support clean Game Over quick-restart continuity so mobile 45s strip stays vibrant & dynamic across all 18 frames.
