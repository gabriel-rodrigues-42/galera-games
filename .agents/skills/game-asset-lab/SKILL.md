---
name: game-asset-lab
description: >-
  Bespoke visual asset generation pipeline using Antigravity's image-generator (Nano Banana)
  plus automated contact-sheet review and culling. Use whenever creating sprites, icons,
  backgrounds, PBR textures, or portal key art for a game in galera-games.
---

# Game Asset Lab (`galera-games`)

Galera Games has a **Zero Crude Placeholder Art** rule. Every game must have cohesive, hand-crafted-feeling visual assets generated and visually audited before integration.

## Workflow

### 1. Define a Locked Art Direction Bible (`games/<slug>/assets-manifest.json`)
Before generating any image, lock:
- **Palette (5–6 hex colors):** primary, secondary, accent/pickup, danger/hazard, ground/backdrop, high-contrast ink.
- **Lighting & Material Style:** e.g., warm sunlit Brazilian Solarpunk illustration, tactile painted clay/toy-diorama PBR, or bold Risograph/tropical arcade cel-shading.
- **Perspective Lock:** exact camera angle (`top-down 3/4`, `orthographic side-view`, `seamless tileable PBR texture`, or `16:9 key art`) so every sprite fits the same world.

### 2. Batch Generation via `image-generator` (Nano Banana)
Invoke the `image-generator` subagent with crisp, consistent prompts containing the locked style + palette + solid magenta/green chroma or clean transparent-ready background where cutout is needed:
- **Required minimum pack per game:**
  1. `portal-card.png` (16:9 vibrant key art for `apps/portal` catalog)
  2. `icon-512.png` (bold readable 1:1 app/PWA icon, legible at 48×48)
  3. Hero character / player avatar sprites or 3D albedo textures
  4. 3–5 distinct obstacle/enemy/object sprites or textures with unmistakable silhouettes
  5. Collectible / power-up / VFX particle sprites
  6. Seamless environment ground/backdrop tile or skybox plate

### 3. Post-Process & Contact-Sheet Visual Audit (Mandatory)
1. Optimize PNG/WebP sizes so total game asset payload stays mobile-friendly (`< 4 MB` initial download; resize sprites cleanly with `ffmpeg` or Node/Sharp/Canvas scripts, never ship raw 4K PNGs as 64px sprites).
2. Build a single visual **Asset Contact Sheet** using `ffmpeg` (or `@galera/qa` sheet helper) placing all generated assets on both dark and light checkerboards.
3. Inspect the contact sheet with `read_file`! Reject and re-roll any asset that has:
   - Text artifacts / gibberish letters baked into sprites
   - Mismatched perspective or inconsistent line weight/palette vs the rest of the pack
   - Messy halo fringes on cutout sprites
   - Weak silhouette contrast against the gameplay background
4. Record accepted assets and dimensions in `games/<slug>/public/assets/manifest.json`.
