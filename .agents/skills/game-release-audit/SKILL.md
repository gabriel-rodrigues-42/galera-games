---
name: game-release-audit
description: >-
  Pre-merge release audit combining 3 parallel read-only audit tracks with mandatory
  independent cross-provider adversarial verification via Codex (gpt-6.3-astra).
  Required before any unattended auto-merge to main and production Cloudflare deploy.
---

# Game Release Audit & Cross-Provider Gate (`galera-games`)

Because `galera-games` uses **unattended auto-merge to `main` and production deploy**, no game or shared-package change may merge without passing this SHA-bound gate.

## Step 1: Record Candidate & Base SHAs

Before starting any audit track, record:
- `candidateSha = git rev-parse HEAD` (in the candidate worktree)
- `baseSha = git rev-parse origin/main`

All evidence (`qa-report.json`, Blind Critic rubric, Track A–C reports, and Codex verdict) MUST explicitly stamp `{ candidateSha, baseSha }`. **If `HEAD` or `origin/main` changes after rebase, previous approvals are immediately invalidated** and must be re-verified against the new SHA before merge.

## Step 2: 3 Parallel Read-Only Tracks (Antigravity `run_workflow`)

Run three focused read-only reviewers in parallel:
1. **Track A — Gameplay, Physics & Determinism:** Verify headless simulation separation, clamped fixed timestep (`dt <= 0.05`), zero unwinnable/infinite-score exploits, clean restart state reset, and deterministic UTC daily seed behavior.
2. **Track B — Performance, Memory & Mobile UX:** Verify zero per-frame allocations/listener leaks, geometry/texture disposal, asset payload `< 4 MB`, `prefers-reduced-motion` respect, safe-area CSS, and gamepad/touch parity.
3. **Track C — Security, Save Safety & Monorepo Isolation:** Verify defensive `localStorage` sanitization/clamping (impossible calendar dates rejected, legacy keys preserved), no XSS/unsafe HTML injection, strict Cloudflare Worker validation/rate limits, and zero unintended modifications to `games/brasil-solarpunk-2030` or `solarpunk-v*` release tags.

## Step 3: Mandatory Independent Codex Adversarial Audit (`delegate_task`)

Dispatch a cross-provider review to **Codex (`providerInstanceId: "codex"`, `model: "gpt-6.3-astra"`)** with `{ candidateSha, baseSha }`, the git diff against `origin/main`, full verification results, and Track A–C findings:
- Codex must independently inspect changed files and emit one explicit, unambiguous verdict:
  - `VERDICT: APPROVED` (stamped with `candidateSha`) — zero blocking findings; eligible to merge & deploy.
  - `VERDICT: CHANGES_REQUESTED` — concrete `file:line` blocking defects that the Builder must fix and re-audit.
- **Missing, timed-out, errored, or ambiguous verdicts are strictly blocking** and treated as `CHANGES_REQUESTED`.

## Step 4: Mandatory Independent Robin Release Gate (`6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c`)

Keep Blind Critic (Step 0/quality-loop) and Codex technical review (Step 3) strictly separate from Robin's independent release verdict:
1. Perform final rebase onto `origin/main` and run the complete verification suite (`packages/*` build/test, candidate `format:check`, `lint`, `typecheck`, `test`, `build`, `smoke`, plus Solarpunk & Alex canaries whenever `packages/*` or `apps/*` changed).
2. Record the review request (`node tooling/factory/cli.mjs request-robin <item-id> --candidate-sha <sha> --base-sha <base> --branch <branch> --evidence <path>`) to generate a unique `requestId`, then send `t3_thread_send` to Robin (`6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c`) containing: `itemId`, `requestId`, game slug, full `candidateSha`, reviewed `baseSha`, committed candidate branch/location, QA/evidence paths (`docs/factory-logs/<slug>/cycle-<N>/`), and check outputs.
3. Transition state to `waiting_for_robin` and **release the factory lease lock while pending**.
4. **Fail closed:** Missing, rejected, expired (changed `candidateSha` or `baseSha`), or unavailable Robin approval blocks shipping. Never self-approve or time out to pass.

## Step 5: Promotion, Local Tailscale Hub Publish & Rollback-Safe Verification

1. Read the recipient factory thread via `t3_thread_read` (items ordered by `position`, filtering `createdBy === "agent"` and `senderThreadId === "6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c"`), save to `.git/galera-factory/robin-read.json` (outside git commits), and run pre-merge verification:
   `node tooling/factory/cli.mjs promote-check <item-id> --stage pre-merge --candidate-sha <sha> --base-sha <base> --robin-thread-read .git/galera-factory/robin-read.json`
2. After fast-forward merge, verify live `HEAD === candidateSha` before publishing:
   `node tooling/factory/cli.mjs promote-check <item-id> --stage pre-deploy --candidate-sha <sha> --base-sha <base> --robin-thread-read .git/galera-factory/robin-read.json`
3. Cloudflare deploys are paused for new games; do NOT invoke `wrangler deploy`. Preserve all existing Solarpunk live URLs, save keys, and `solarpunk-v*` tag prefixes.
4. Push `main` first (`git push origin main`) so local `Library` never diverges ahead of `origin/main`, then build and atomically publish into the local Tailscale Arcade Hub (`Library` shelf):
   `node tooling/factory/publish-local.mjs game <slug> --restart` (or `all --restart` for portal/server updates).
5. Run live HTTP + Playwright smoke checks against `http://127.0.0.1:5173/games/<slug>/` and `/api/catalog`.
6. On live smoke failure: roll back via `node tooling/factory/publish-local.mjs rollback games <slug> --restart`, verify rollback health, revert `main` so git and local production stay reconciled, label issue `needs-human`, and do not mark shipped.
