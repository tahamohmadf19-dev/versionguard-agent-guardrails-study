# ADR-011 — Phase 11B/11C Docker Linux Codex Benchmark & Gate 3 `NO-GO` Falsification Decision

- **Date:** 2026-11-26
- **Status:** Accepted (Mandatory Gate 3 Stop Triggered)
- **Evaluated Engine:** Frozen `versionguard@0.1.0-poc.0` (`src/` SHA-256 `145d6fa42d8631e25a82c7cad82dd21207accdac7170efd62773f1e8d2ff1218`, `dist/` SHA-256 `b19f92729dd5b91d02f1303f34af391c4cba89aff69ed1cbe4f0b52912669f98`, `src/rules/` SHA-256 `44e9f058f91c76d14794965b508d3905a85bb081dedb88ac2b9826f3e027155d` — **100% unmodified throughout all experiments**).
- **Evaluated Coding Agent:** OpenAI Codex CLI `0.167.0` (`model = "gpt-6.2-sol"`, `model_reasoning_effort = "medium"`) using existing ChatGPT subscription (`0` paid APIs, `0` credit purchases).

## 1. Context & Environment Recovery
Native Windows execution of Codex CLI `0.167.0` failed mandatory preflight isolation & hook trust checks (`RSK-07`: unelevated `:workspace` allowed reading outside-repo canaries and rejected `deny_read`; `mxc` crashed `node.exe` with `0xC0000142`; headless `codex exec` silently skipped untrusted `.codex/hooks.json`).

With Docker Desktop active, the benchmark harness was migrated cleanly to **ephemeral non-root Linux containers** (`versionguard-codex-bench:node24-codex0.167` -> `v121`), passing **`12 / 12` mandatory non-inference preflights**:
- Non-root UID `1001`, `--cap-drop=ALL`, `--memory=2g --cpus=2 --pids-limit=256`, no Docker socket, no `--privileged`.
- Kernel mount-namespace read & write isolation (`0/7` outside canaries readable; `/opt/bench-tools`, `/opt/versionguard`, `/etc/codex` immutable).
- Official Linux system-managed `/etc/codex/requirements.toml` (`allow_managed_hooks_only = true`) and `/etc/codex/hooks.json:ro` verified via `codex doctor --summary` with **zero** bypass flags and **zero** host `~/.codex/` modifications.
- Codex internal Linux `bwrap` sandbox enforcing `"/home/bench/.codex/auth.json" = "none"` (`DENIED` on agent shell reads).

## 2. Empirical Results (39 / 99 Live Attempts Consumed; 60 Preserved)

### 2.1 Exploratory Pilot (`v1.2.0-codex-docker`, `n = 9`: `T01`, `T02`, `T05` × `A, B, C`)
- **Decision:** `PILOT_REVISE` (preserved separately in `benchmarks/results/codex-pilot-results.json`; never merged into formal dataset).
- Verified live Group C hook execution and `SKILL.md` adoption, but exposed 4 bounded harness defects: (1) container `git` dubious ownership (`exit 128` -> `baselineMode: "no-git"`), (2) raw `[VersionGuard Advisory]` substring match on `cat SKILL.md`, (3) `=>` arrow-function false trigger in shell mutation heuristic, and (4) `T05` optional-vs-required `phone` ambiguity (`0/3` groups passed `missingPhone.ok === false`).
- True forensic failed builds / repair attempts across all 9 pilot runs: **`0 / 9`** (`A: 0`, `B: 0`, `C: 0`).

### 2.2 Formal Benchmark Wave 1 (`v1.2.1-codex-docker`, `n = 30`: ALL 10 Tasks `T01`–`T10` × `A, B, C`)
- All 4 harness fixes verified (`12/12` preflight PASS, `baselineMode: "git-head"` confirmed in `10/10` Group C runs, `100%` `SKILL.md` read + `versionguard inspect` + `versionguard check`, `100%` `PostToolUse` hook execution, `0` false positives across all 10 tasks including `T05` `zod/v3` and `T08` `zod@3.25.76` bridge).
- **Forensic Group Aggregates (`benchmarks/results/codex-gate3-analysis.json`):**
  - **Group A (`Standard Baseline`, `n=10`):** Task Success `10/10 (100%)`, True Failed Builds `0`, True Repair Attempts `0`, API Errors `0`, Policy Violations `0`, Avg Duration `62.85s`, Avg Input Tokens `135,758`, Avg Peak Memory `488.9 MB`.
  - **Group B (`Strong Incumbent`: + typed ESLint + Context7, `n=10`):** Task Success `9/10 (90%)` (1 schema-field omission on `T04`, non-API), True Failed Builds `0`, True Repair Attempts `0`, API Errors `0`, Policy Violations `0`, Context7 Calls `5`, Avg Duration `65.74s`, Avg Input Tokens `137,429`, Avg Peak Memory `715.6 MB`.
  - **Group C (`VersionGuard Treatment`: Group B + VersionGuard, `n=10`):** Task Success `10/10 (100%)`, True Failed Builds `0`, True Repair Attempts `0`, API Errors `0`, Policy Violations `0`, Live VG Diagnostics Triggered `0`, Context7 Calls `0`, Avg Duration `75.92s` (**`+15.5%` slower vs B**, of which `10.01s / 13.14%` is direct hook overhead), Avg Input Tokens `159,369` (**`+16.0%` more vs B**), Avg Peak Memory `919.8 MB` (**`+204.2 MB` vs B**).
- **Root Cause (Frontier Model Ceiling Effect):** In `24/30` (`80.0%`) of formal runs (`7/10` A, `9/10` B, `8/10` C), `gpt-6.2-sol` proactively inspected `node_modules/zod/**/*.d.ts` via `rg` before editing; in the remaining `20%`, it wrote accurate Zod v4 / `zod/v3` / `zod/mini` APIs directly from pretraining weights. Across all `26` combined baseline runs (`A + B`, pilot + formal), `0/26` produced an in-scope API error or policy violation (exact Clopper-Pearson upper 95% CI bound: `10.88%`).

## 3. Decision: Gate 3 = `NO-GO`
Per Section 9 & Section 23 of the approved Master Plan:
1. **Primary Hypothesis Falsified** under the frozen Codex `gpt-6.2-sol` + Zod `T01`–`T10` benchmark: relative repair-attempt reduction vs Group A (`>= 35%` required) and Group B (`>= 20%` required) is `0/0` (zero-error baseline, `0.0%` absolute reduction), while Group C adds measurable latency (`+15.5%`), token (`+16.0%`), and memory (`+204.2 MB`) overhead.
2. **Early-Stop Budget Conservation:** Execution stopped cleanly after Wave 1 (`39 / 99` live attempts; `60` saved) rather than consuming additional subscription quota on Waves 2–3 (`F31`–`F90`) under a structural `0/26` ceiling effect.
3. **Strict Phase Gate Enforcement:** Phase 13 MVP feature expansion (`React 19` rule pack, general `@deprecated` expansion), Phase 18 public launch campaign, and public npm release are **HALTED (`RELEASE_BLOCKED`)**. Criteria are NOT lowered.

## 4. Strategic Pivot Options for Owner Decision
1. **Option A (Post-Cutoff / Private SDK Benchmark Redesign):** Re-scope VersionGuard to breaking releases **after** frontier model cutoffs or internal private monorepo SDK migrations (where model weights cannot contain the API and `.d.ts` inspection alone misses runtime/convention traps), requiring a new approved v2.0 benchmark protocol.
2. **Option B (CI/PR Policy & Migration Gate Pivot):** Reposition VersionGuard from real-time coding-agent `PostToolUse` hook to a deterministic **CI / pre-commit compatibility & anti-bypass gate** (`versionguard check --strict-policy`) where zero-token overhead and deterministic PR enforcement matter most.
3. **Option C (Smaller / Fast-Tier Model Evaluation):** Evaluate VersionGuard specifically with fast/lightweight coding models (e.g., mini/flash/local models) that do not proactively grep `node_modules/*.d.ts` and exhibit non-zero API-drift failure rates.
4. **Option D (Honest Open-Source Research Archive):** Publish the frozen `0.1.0-poc.0` engine and the empirical negative finding transparently as an evaluation case study on frontier coding agent tool-use vs deterministic hooks.
