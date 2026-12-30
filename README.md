# Galera Games (`galera-games`)

A **pnpm** monorepo hosting web, mobile-first, and SteamOS games plus shared runtime packages, portal/API apps, Antigravity + Codex agent skills, and an autonomous perfectionist game-factory pipeline.

## Workspace Layout

```text
.
├── AGENTS.md                    # Shared agent rules (Antigravity + Codex)
├── GEMINI.md                    # Antigravity multi-agent & skill guide
├── .agents/skills/              # Game-factory, visual QA, audit & engine skills
├── games/
│   ├── alex/                    # Alex e as Meias-Verdades (Three.js + R3F + Rapier + Surfers)
│   └── brasil-solarpunk-2030/   # Brasil Solarpunk 2030 (Phaser 3 + React 19 + Worker/D1 + SteamOS AppImage)
├── packages/
│   ├── config/                  # Shared tsconfig, ESLint 10, Prettier presets
│   ├── game-kit/                # GameManifest, GameShell, window.__galeraQA contract
│   ├── audio/                   # WebAudio lookahead scheduler, BR grooves, iOS unlock, ?mute=1
│   ├── input/                   # Gamepad poller, swipe recognizer, keyboard controller, haptics
│   ├── save/                    # Versioned storage, legacy migration, calendar-safe dates, UTC daily seed
│   ├── share/                   # 2D Canvas score cards, Web Share -> WhatsApp / PNG fallback
│   ├── ui/                      # ErrorBoundary, safe-area CSS, ModalViewport
│   ├── analytics/               # Cookieless telemetry (?mute=1 & localhost opt-out)
│   └── qa/                      # Playwright SwiftShader + 45s gameplay bot + ffmpeg motion strips
├── apps/                        # Unified portal & shared Cloudflare Worker/D1 API (Phase 4)
├── tooling/
│   ├── scaffold-game/           # `pnpm new:game <slug> --engine=phaser|three`
│   └── factory/                 # Atomic lease lock, SHA-bound Robin gate, contract checks & workflow.py
├── docs/                        # Blueprints, audits, Top 10 study, factory backlog & logs
├── .github/workflows/           # Monorepo, Solarpunk, Alex & scoped SteamOS release workflows
├── pnpm-workspace.yaml          # Workspace globs: games/*, packages/*, apps/*
└── lefthook.yml                 # Scoped git hooks
```

## Quick Start

Requires **Node.js 22.13+** and **pnpm 11.3.0**:

```bash
pnpm install
pnpm run check:contracts
pnpm run build
pnpm run test
```

### Scaffold a New Game

```bash
pnpm run new:game <slug> --engine=phaser   # or --engine=three
```

### Flagship Game Commands

- **Alex e as Meias-Verdades:** `pnpm alex:dev`, `pnpm alex:lint`, `pnpm alex:format:check`, `pnpm alex:test`, `pnpm alex:build`, `pnpm alex:offline`
- **Brasil Solarpunk 2030:** `pnpm solarpunk:dev`, `pnpm solarpunk:lint`, `pnpm solarpunk:format:check`, `pnpm solarpunk:test`, `pnpm solarpunk:build`, `pnpm solarpunk:smoke`

## Releases & Quality Gates

- **Mandatory Robin Release Gate:** Every game and production deployment requires explicit approval from Robin (independent quality guardian, T3 thread `6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c`) bound to exact `{ itemId, requestId, candidateSha, baseSha }`.
- **Scoped Solarpunk SteamOS Releases:** Tag strictly with `solarpunk-v<semver>` or `brasil-solarpunk-2030-v<semver>` (never generic `v*`).

## License

- **Source Code:** [MIT License](LICENSE)
- **Brasil Solarpunk 2030 Art, Posters & Character Likeness:** [CC BY-NC-SA 4.0](LICENSE-ART.md)
