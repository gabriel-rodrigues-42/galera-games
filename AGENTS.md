# Galera Games (`galera-games`) — Agent Engineering Rules

This repository is the **Galera Games** `pnpm` monorepo hosting web, mobile-first, and SteamOS games plus shared packages (`packages/*`), portal & backend apps (`apps/*`), and autonomous game-factory tooling (`tooling/*`).

## Monorepo Layout

- `games/brasil-solarpunk-2030/` — Flagship 2D roguelite (Phaser 3 + React 19 + Cloudflare Worker/D1 + Electron SteamOS AppImage). **Never break live URLs, D1 schema, save keys, or `solarpunk-v*` release scoping.**
- `games/alex/` — Flagship 3D diorama + Surfers runner (`@galera/alex`, Three.js + R3F + Rapier3D + offline HTML exporter).
- `games/<slug>/` — New Galera Games titles built on the blessed dual-engine stack (`Phaser 3` for 2D or `Three.js/R3F + Rapier` for 3D) wrapped in React 19 + `@galera/game-kit`.
- `packages/*` — Shared runtime & tooling libraries (`@galera/{config,audio,input,save,share,ui,analytics,game-kit,qa}`).
- `apps/portal/` & `apps/server/` — Local Tailscale Arcade Hub (Poki-style 16:9 thumbnail library dashboard + Node 24 / `node:sqlite` server on `0.0.0.0:4200` + `tailscale serve`, hosting `Library` for Robin-approved builds and `Em QA / Beta` for candidate playtesting).
- `tooling/scaffold-game/` — Deterministic generator (`pnpm new:game <slug> --engine=phaser|three`).
- `tooling/factory/` — Git-backed state machine, lease lock, DLQ, local atomic publisher (`publish-local.mjs`), and `run_workflow` pipeline scripts.

## Mandatory Architecture Invariants (Every Game)

1. **Pure Headless Simulation Split:** Core game state, scoring, collision/progression math, and seeded PRNG live in pure TypeScript modules outside Phaser scenes or React/Three components so `vitest` runs fast headless unit & balance tests without WebGL.
2. **Blessed Dual-Engine Stack:** New 2D games use **Phaser 3**; new 3D games use **Three.js + React Three Fiber + Rapier3D**. Both wrap in **React 19** + `@galera/game-kit`.
3. **Standardized `window.__galeraQA` Hook:** Every game registers `registerGaleraQA(...)` from `@galera/game-kit` exposing `state()`, `start()`, `restart()`, `stepInput()`, `triggerGameOver()`, `fps()`, and `seed()` so `@galera/qa` can deterministically run 45s+ gameplay bots and capture motion strips.
4. **Zero Crude Placeholder Art:** Every shipped game must use bespoke visual assets (spritesheets, key art, icons, backgrounds, or PBR textures) + game-feel juice (particles, hitstop, camera shake, crisp transitions). Plain colored boxes/circles standing in for characters or environments are an Instant-FAIL.
5. **Mandatory Audio, Mobile & Social Suite:** Every game ships with `@galera/audio` (BR groove soundtrack + dynamic SFX + `?mute=1` guard), `@galera/input` (touch + keyboard + gamepad + haptics), `@galera/save` (versioned schema + UTC daily seed), and `@galera/share` (2D Canvas share card + WhatsApp/Web Share fallback).
6. **Zero-Scroll & Zero-Overflow Mobile UX:** Every screen and modal must pass `390x660` portrait, `844x390` landscape, and `1440x900` desktop with `scrollWidth <= innerWidth` and zero clipped or overlapping HUD controls.
7. **Standard Workspace Scripts:** Every game and package implements `dev`, `build`, `typecheck`, `lint`, `format:check`, `test`, and `smoke`.

## Mandatory Release Gate (Robin Approval & Local-First Tailscale Deploy)

- **Active Deploy Target (No Cloudflare Blocker):** Build locally and publish atomically into the local Tailscale Arcade Hub (`node tooling/factory/publish-local.mjs`) running on `vm-dev` `:4200` (`galera-games.service`). Candidate builds may be published to the isolated **preview** shelf (`publish-local.mjs preview <slug>`) for immediate phone playtesting, but **NEVER** overwrite `Library` (`/games/<slug>/`) or merge to `main` without Robin approval.
- **Every game and production `Library` promotion MUST receive explicit approval from Robin (independent quality guardian, T3 thread `6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c`)** before merging to `main` or publishing to `Library`.
- Missing, rejected, expired (by changed `candidateSha` or `baseSha`), or unavailable Robin review **strictly blocks shipping**.
- Never self-approve, never time out to pass, and never run direct `wrangler deploy` commands (Cloudflare is paused for new titles; preserve Solarpunk's existing live URLs, save keys, and `solarpunk-v*` release tag prefixes untouched).

## Quality & Verification Commands

```bash
pnpm --filter './packages/*' --if-present run build
pnpm --filter <pkg> run typecheck
pnpm --filter <pkg> run lint
pnpm --filter <pkg> run test
pnpm --filter <pkg> run build
pnpm --filter <pkg> run smoke
```

## Repo Skills (`.agents/skills/`)

Read the matching `SKILL.md` before starting any specialized work:
- `game-factory-loop` — Continuous multi-day factory orchestrator (lease lock, state machine, DLQ, deploy/rollback)
- `game-spec` — Core loop spec + Poki/itch.io reference benchmark dossier
- `game-asset-lab` — Bespoke Nano Banana art & PBR texture pipeline + contact-sheet culling
- `game-playwright-qa` — 45s+ gameplay bot, viewport matrix, `ffmpeg` motion strips & contact sheets
- `game-quality-loop` — Maximum Perfectionist blind critic (≥90/100, min 2 polish rounds, up to 5 cycles)
- `game-release-audit` — 3 parallel audit tracks + independent Codex `gpt-6.3-astra` adversarial audit
- `phaser-core` & `phaser-arcade-physics` — Phaser 3 engineering guidance
- `three-r3f-rapier` — Three.js / React Three Fiber / Rapier3D 60fps toy-diorama guidance
