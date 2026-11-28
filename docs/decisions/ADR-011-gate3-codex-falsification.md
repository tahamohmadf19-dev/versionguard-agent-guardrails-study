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

---

## 5. Post-Audit Scientific Clarification Addendum (`2026-11-28`, `v0.1.1-research`)

> **Preservation Note:** Sections 1–4 above are preserved verbatim as the historical `2026-11-26` decision record (`v0.1.0-research`, commit `06c2398`). This addendum clarifies scientific terminology following the independent 30-finding audit (`VG-AUD-001`, `VG-AUD-002`, `VG-AUD-011`, `VG-AUD-012`) without altering the historical `NO-GO` business decision.

1. **Product Decision (`NO-GO`) vs Scientific Verdict (`INCONCLUSIVE_ZERO_ERROR_BASELINE`):**
   - The **Gate 3 `NO-GO` product decision stands unchanged**: stopping Wave 2–3 execution (`60/99` attempts conserved), halting React 19 expansion, and blocking commercial release were sound business decisions given `0` observed repair savings and `+10.17 s (+15.48%)` runtime overhead (`10.01 s` direct hook overhead on NTFS bind mounts).
   - However, characterizing the core product hypothesis as **"falsified"** in Sections 1–3 overstated the statistical evidence. Because baseline Groups A and B committed `0/20` formal API errors (`0/26` if exploratory pilot runs are counted separately), the repair-reduction ratio is `0/0` (undefined), so the hypothesis is scientifically **inconclusive / untested under a zero-error ceiling effect**, NOT empirically disproven in general.
2. **Exact Confidence Bounds & Non-Pooling:**
   - Exploratory `v1.2.0` pilot runs (`n = 9`) and formal `v1.2.1` runs (`n = 30`) use different harnesses/acceptance criteria and must not be pooled for formal inference.
   - For the formal baseline (`0/20` errors), the exact Clopper-Pearson 95% upper bound on the underlying error rate is **`13.91%` (one-sided)** and **`16.84%` (two-sided)**.
3. **Token Split & Variance Clarification:**
   - Formal `C − B` paired duration delta is **`+10.174 s` (`+15.48%`, SD `8.16 s`, 95% CI `[+4.34, +16.01] s`)**; host free RAM before formal runs dropped as low as `0.23 GB` (range `0.23–2.05 GB`, mean `0.83 GB` — environmental confounder).
   - Total input tokens rose `+21,940` (`+15.96%`, paired 95% CI `[−1,128, +45,007]`, non-significant), driven by cached input tokens (`+24,409`), whereas **uncached (higher-cost) input tokens fell `−2,470` (`−18.91%`, paired 95% CI `[−8,932, +3,992]`, non-significant)**.
4. **Exact `node_modules/zod` Inspection Definition:**
   - Of the 30 formal runs, **`21/30 (70.0%: A 7, B 9, C 5)`** explicitly read `node_modules/zod/**/*.d.ts` files, **`23/30 (76.7%)`** read any file under `node_modules/zod`, and **`24/30 (80.0%)`** referenced `node_modules/zod` in any command (`F25-T09-R1-C` ran `ls` only).
5. **Reclassification Audit Trail:**
   - Sanitized command/exit-code evidence for the 3 reclassified formal `rg` commands (`F21-T07-R1-C`, `F27-T09-R1-B`, `F30-T10-R1-C`) is published in `benchmarks/results/reclassification-evidence-sanitized.json`. See [`docs/RESEARCH_CORRECTIONS.md`](../RESEARCH_CORRECTIONS.md) for the complete correction ledger.
