"""
Galera Games — Multi-Agent Perfectionist Audit Workflow (Antigravity run_workflow)

Runs 3 parallel read-only audit tracks plus an isolated Blind Visual & Fun Critic
against SHA-stamped Playwright telemetry and ffmpeg motion strips / contact sheets.

Usage via Antigravity `run_workflow`:
  ScriptPath="/home/dev/projects/galera-games/tooling/factory/workflow.py"
  Args={"slug": "<game-slug>", "cycle": 1, "candidateSha": "<sha>", "baseSha": "<base>", "benchmarkExtract": "..."}
"""

slug = args["slug"]
cycle = int(args.get("cycle", 1))
candidate_sha = args["candidateSha"]
base_sha = args["baseSha"]
benchmark_extract = args.get("benchmarkExtract", "")
evidence_dir = f"/home/dev/projects/galera-games/docs/factory-logs/{slug}/cycle-{cycle}"

phase(f"Blind Visual & Fun Audit ({slug} cycle {cycle})")

blind_schema = {
    "type": "object",
    "properties": {
        "candidateSha": {"type": "string"},
        "baseSha": {"type": "string"},
        "score": {"type": "integer"},
        "instantFail": {"type": "boolean"},
        "instantFailReasons": {"type": "array", "items": {"type": "string"}},
        "benchmarkMet": {"type": "boolean"},
        "topUpgrades": {"type": "array", "items": {"type": "string"}},
        "verdict": {"type": "string", "enum": ["PASS", "POLISH_REQUIRED", "FAIL"]},
    },
    "required": [
        "candidateSha",
        "baseSha",
        "score",
        "instantFail",
        "benchmarkMet",
        "topUpgrades",
        "verdict",
    ],
}

track_schema = {
    "type": "object",
    "properties": {
        "track": {"type": "string"},
        "passed": {"type": "boolean"},
        "blockers": {"type": "array", "items": {"type": "string"}},
        "notes": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["track", "passed", "blockers", "notes"],
}

blind_prompt = f"""You are a FRESH BLIND VISUAL & FUN CRITIC for Galera Games.
Read `.agents/skills/game-quality-loop/SKILL.md` first.
You MUST ONLY inspect:
- `{evidence_dir}/qa-report.json`
- `{evidence_dir}/contact-sheet.png`
- `{evidence_dir}/motion-strip-desktop.png`
- `{evidence_dir}/motion-strip-mobile.png`
- `games/{slug}/public/assets/assets-contact-sheet.png` (if present)

Do NOT read builder code comments, git commit messages, or design prose.
Benchmark extract to grade against:
{benchmark_extract}

Stamp candidateSha="{candidate_sha}" and baseSha="{base_sha}".
Cycle={cycle} (remember: Cycle 1 ALWAYS requires top 3 concrete polish upgrades; pass requires score >= 90, zero instantFail, benchmarkMet=true, and cycle >= 2).
Return honest JSON matching the schema."""

tracks = [
    (
        "Track A — Gameplay & Determinism",
        f"Read `.agents/skills/game-release-audit/SKILL.md`. Audit `games/{slug}/src` for headless sim separation, clamped fixed timestep (dt <= 0.05), deterministic UTC daily seed, clean restart reset, and score/exploit integrity.",
    ),
    (
        "Track B — Performance & Mobile UX",
        f"Read `.agents/skills/game-release-audit/SKILL.md`. Audit `games/{slug}/src` and `{evidence_dir}/qa-report.json` for zero hot-loop allocations, asset disposal, payload < 4MB, safe-area CSS, reduced-motion, touch & gamepad parity.",
    ),
    (
        "Track C — Security, Save & Isolation",
        f"Read `.agents/skills/game-release-audit/SKILL.md`. Audit `games/{slug}` and git diff vs `origin/main` for defensive save sanitization (impossible dates rejected, legacy keys safe), XSS safety, and zero unintended edits to Solarpunk or release tags.",
    ),
]


async def run_all(scope):
    blind_task = agent(
        blind_prompt,
        schema=blind_schema,
        role=f"Blind Critic ({slug} c{cycle})",
        type_name="research",
    )
    track_task = parallel(
        tracks,
        lambda t: agent(t[1], schema=track_schema, role=t[0], type_name="research"),
    )
    blind_res, track_res = await parallel([blind_task, track_task], lambda x: x)
    log("Workflow tokens:", tokens_used(scope)["total_tokens"])
    return {"blind": blind_res, "tracks": track_res}


result = await with_budget(run_all, max_agents=5, max_seconds=600)
log("Blind score:", result["blind"]["score"], "verdict:", result["blind"]["verdict"])
result
