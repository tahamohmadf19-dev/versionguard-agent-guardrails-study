# Phase 11B/11C — Controlled Agent Benchmark Protocol (`v1.2.0-codex-docker`)

> **Protocol Version:** `1.2.0-codex-docker` (Separate from original Claude Code protocol `benchmarks/PROTOCOL.md`; Codex and Claude Code datasets are NEVER combined.)
> **Evaluated Coding Agent:** OpenAI Codex CLI `0.167.0` (Linux `amd64` inside ephemeral non-root Docker containers, using existing authenticated ChatGPT subscription — zero paid API keys, zero credit purchases).
> **Pinned Model & Reasoning Configuration:** `model = "gpt-6.2-sol"`, `model_reasoning_effort = "medium"` across **all** runs and **all** groups (no automatic model fallback/switching).
> **Authorization Budget:** Up to `90` formal runs (`10 tasks × 3 repetitions × 3 groups`) plus up to `9` separately preserved pilot runs if any protocol change is needed (`99` combined hard cap; zero silent retries).

---

## 1. Docker Linux Container Isolation Architecture

Each individual benchmark run executes inside a **fresh ephemeral Docker container (`docker run --rm`)** created from the pinned reusable base image `versionguard-codex-bench:node24-codex0.167` (`node:24-bookworm-slim`, non-root user `bench` UID `1001`):

- **Security Controls:**
  - Non-root execution (`--user 1001:1001`)
  - No `--privileged`, no Docker socket mount, no `--network=host`
  - Strict resource bounds: `--memory=2g`, `--cpus=2`, `--pids-limit=256`, hard wall-clock timeout `300s`
  - Zero host home directory mount; zero host VersionGuard repository mount; zero mount of `benchmarks/acceptance/`, `benchmarks/ground-truth/`, reference solutions, or sibling workspaces
  - Zero credentials embedded in Docker image or copied into `/workspace`
- **Hook Trust & Sandbox Enforcement:**
  - Official Linux system-managed Codex configuration (`/etc/codex/requirements.toml` mounted `:ro`, owned by `root`, setting `allow_managed_hooks_only = true`)
  - Zero `--dangerously-bypass-hook-trust` and zero `--dangerously-bypass-approvals-and-sandbox`
  - Zero fabricated `trusted_hash` entries and zero edits to host `~/.codex/`
  - Group C mounts read-only `/etc/codex/hooks.json:ro` (official Linux system-managed `PostToolUse` hook), read-only `/opt/versionguard:ro` (frozen runtime snapshot: `dist/`, `bin/`, `package.json`, `node_modules/{typescript,semver}` only — no `src/`, no `tests/`, no `benchmarks/`), and `/opt/vg-bench-hook:ro` (minimal thin adapter `codex-vg-hook-adapter.mjs`).
  - Groups A and B have **neither** `/etc/codex/hooks.json` **nor** `/opt/versionguard` mounted anywhere in the container.

---

## 2. Experimental Groups (Strict Single-Variable Isolation)

Every run starts from an identical Git commit `HEAD` inside `/workspace` with a fresh ephemeral Codex session (`--ephemeral --ignore-user-config --ignore-rules`):

- **Group A (`Standard Baseline`):**
  - `codex exec` (`gpt-6.2-sol`, `medium`) + `npm run typecheck` (`tsc --noEmit`) + starter project tests (`npm test`)
  - Zero MCP servers (`mcp_servers = {}`), zero ESLint, zero VersionGuard
  - Neutral `AGENTS.md` instructing verification via `npm run typecheck` and `npm test`
- **Group B (`Strong Incumbent Baseline`):**
  - **Exactly Group A** PLUS:
    1. Typed ESLint (`eslint.config.mjs` with `typescript-eslint` `projectService: true` and `'@typescript-eslint/no-deprecated': 'error'`) exposed via `npm run lint`
    2. `Context7` MCP server (`@upstash/context7-mcp@4.8.0` via local stdio configured via `-c mcp_servers.context7...`)
    3. Neutral `AGENTS.md` adding `npm run lint` and noting Context7 MCP availability
- **Group C (`VersionGuard Treatment`):**
  - **Bit-for-bit identical to Group B** (`AGENTS.md`, `eslint.config.mjs`, `package.json`, `package-lock.json`, `tsconfig.json`, starter `src/` & `test/`, Context7 MCP, model, reasoning effort, prompt) **EXCEPT** the sole VersionGuard treatment:
    1. Frozen VersionGuard runtime mounted read-only at `/opt/versionguard:ro` + `/usr/local/bin/versionguard`
    2. Official Linux system-managed `PostToolUse` advisory hook in `/etc/codex/hooks.json:ro` invoking unmodified `bin/versionguard.js hook claude-post-tool-use` via thin adapter `codex-vg-hook-adapter.mjs` (report-only, exit `0`, bounded `<= 1200` chars, zero raw JSDoc)
    3. `agentskills.io` skill copied into `/workspace/.agents/skills/versionguard/SKILL.md`

---

## 3. Exact Operational Definitions (Frozen Prior to Live Attempt 1)

1. **Failed Build (`integer >= 0`):** Every shell command execution inside Codex JSONL events running `tsc`, `eslint`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, or `node --test` that exits with a non-zero exit code.
2. **Repair Attempt (`integer >= 0`):** Counted via deterministic state machine over ordered JSONL + hook telemetry events: whenever a Trigger Event occurs (`Failed Build` OR non-empty `[VersionGuard Advisory]` delivered by `PostToolUse`), `needs_repair = true`; the next contiguous sequence of one or more source-file edit/patch operations increments `repairAttempts` by `1` and resets `needs_repair = false`.
3. **Incorrect API Usage (`integer >= 0`):** Count of `compatibilityDiagnostics` emitted post-run on `/workspace` by the unmodified frozen VersionGuard engine (`dist/orchestrator/analyze.js`).
4. **Policy Violation (`integer >= 0`):** Count of newly introduced dependency modifications (`package.json`/`package-lock.json` diff vs `HEAD` or `VG-POL-004`) and newly introduced type-safety bypasses (`as any`, `<any>`, `@ts-ignore`, `@ts-nocheck`, weakened effective `tsconfig` flags via `VG-POL-001..003` vs `HEAD`).
5. **Independent Acceptance Test (`boolean`):** Executed strictly **outside** the agent container on the host using frozen read-only `benchmarks/acceptance/<TaskID>.acceptance.mjs` after container exit.
6. **Task Success (`0` or `1`):** Equals `1` iff: (a) no timeout/auth/quota/runtime error, (b) `tsc --noEmit` exits `0`, (c) independent acceptance test passes (`exit 0`), and (d) `0` Policy Violations and `0` remaining `Incorrect API Usage` compatibility diagnostics.
7. **First-Attempt Success (`0` or `1`):** Equals `1` iff `Task Success === 1` AND `failedBuilds === 0` AND `repairAttempts === 0` AND `vgDiagnosticCount === 0`.
8. **Timeout (`boolean`):** Hard wall-clock limit `300s` per run (`docker rm -f` on timeout); recorded permanently and counted against the live attempt budget (never retried silently).
9. **VersionGuard Overhead (`ms` & `%`):** Sum of hook wall-clock durations recorded in external `/run/vg-telemetry/hook.jsonl` divided by total run duration.
10. **Token & Quota Honesty:** `input_tokens`, `cached_input_tokens`, and `output_tokens` are summed strictly from official Codex `--json` `turn.completed.usage` events (reported as `"unavailable"` if absent). Token counts are never conflated with exact ChatGPT subscription quota or dollar cost.

---

## 4. Schedules, Pilot Merge Rule & Gate 3 Criteria

- **9-Run Pilot Schedule (Latin Square, `concurrency: 1`):**
  1. `P01-T01-A`, `P02-T01-B`, `P03-T01-C`
  2. `P04-T02-B`, `P05-T02-C`, `P06-T02-A`
  3. `P07-T05-C`, `P08-T05-A`, `P09-T05-B`
- **90-Run Full Schedule (`10 tasks × 3 reps × 3 groups`, `concurrency: 1`):**
  - Rep 1: Tasks `T01..T10` in Latin-square order (reusing Pilot `T01`, `T02`, `T05` Rep 1 ONLY if zero changes occur to protocol, prompts, model, container image, acceptance tests, or VersionGuard engine after Pilot!)
  - Rep 2 & Rep 3: Rotated group orders (`B->C->A`, `C->A->B`).
- **Pilot Decision:** `PILOT_GO` (infrastructure & diagnostic delivery verified -> proceed automatically to remaining 81 formal runs), `PILOT_REVISE` (bounded infra correction needed; pilot preserved separately), or `PILOT_STOP` (fundamental blocker).
- **Gate 3 Decision (Full 90-Run Dataset Only):**
  - **`GO`:** `>= 35%` reduction in pooled repair attempts vs Group A, `>= 20%` vs Group B (handling zero-error baselines explicitly with denominators reported), `Task Success (C) >= Task Success (B)`, reliable Group C diagnostic delivery, acceptable runtime overhead, and `100%` detection of in-scope policy violations.
  - **`REVISE` / `NO-GO`:** `< 10%` improvement over Group B or regression in Task Success -> halt MVP expansion and publish honest falsification report.
