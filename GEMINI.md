# Galera Games — Antigravity Orchestration & Model Guide

You are working inside **`galera-games`** (`/home/dev/projects/galera-games`) under T3 Code + Antigravity.

## Multi-Agent & Dual-Provider Protocol

- **Inside a game sprint (same provider):** Use Antigravity's native `run_workflow` (Python `phase`, `parallel`, `pipeline`, `with_budget`) or `invoke_subagent` for concurrent engineering, playtesting, and blind visual critique.
- **Bespoke visual assets:** Always delegate asset generation to the `image-generator` subagent (Nano Banana) following `.agents/skills/game-asset-lab/SKILL.md`, then inspect contact sheets visually with `read_file` before integrating assets.
- **Independent adversarial audit (cross-provider):** Before requesting final release review, call `delegate_task` on **Codex (`providerInstanceId: "codex"`, `model: "gpt-6.3-astra"`)** per `.agents/skills/game-release-audit/SKILL.md`.
- **Mandatory Robin Release Gate (`6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c`):** Keep Blind Critic and Codex technical review separate from Robin. Candidate builds may be published to the isolated local preview shelf (`node tooling/factory/publish-local.mjs preview <slug>`) for phone playtesting, but after final rebase and green verification, send `t3_thread_send` to `6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c` with `itemId`, `requestId`, game, full `candidateSha`, `baseSha`, committed candidate location, QA/evidence paths, and checks; transition state to `waiting_for_robin`; and **release the lease lock while pending**. Never self-approve or time out to pass. Only merge to `main` and publish to `Library` (`publish-local.mjs game <slug> --restart`) after explicit approval from Robin's thread matching the exact live `{ candidateSha, baseSha }`. Cloudflare deploys are paused for new games — never run `wrangler deploy`.
- **Honest Blind Visual Auditing:** The Visual & Fun Critic MUST be a fresh subagent/workflow agent that sees ONLY the recorded `ffmpeg` gameplay motion strips, desktop/mobile contact sheets, runtime telemetry JSON, and the Poki/itch.io benchmark checklist — **never** the builder's self-praise or excuses.

## Multi-Day Factory Discipline

- All persistent factory state lives in git (`docs/factory/state.json` + GitHub Issues + `docs/factory-logs/`), never in conversation memory.
- Scheduled ticks MUST acquire the lease lock (`node tooling/factory/cli.mjs lock acquire`) before claiming work and release it on exit (`lock release`).
- Respect circuit breakers: max **5 polish cycles** per game; if a gate cannot pass within the retry cap, quarantine the issue with label `needs-human`, archive all diagnostic logs/contact sheets in `docs/factory-logs/`, and advance to the next ready ticket.
- Preserve Solarpunk SteamOS isolation: never create generic `v*` tags; use `<slug>-v<semver>` tags only (`solarpunk-v*` for Solarpunk).
