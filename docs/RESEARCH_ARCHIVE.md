# Do Modern Coding Agents Still Need Version-Aware Guardrails? A Controlled 39-Run Study

> **Artifact Classification:** Honest Open-Source Empirical Research Artifact & Frozen Proof-of-Concept (`versionguard@0.1.0-poc.0`)
> **Edition:** `v0.1.1-research` (Post-Audit Corrected Research Record; historical `v0.1.0-research` commit `06c239820f198e4fbd4f35ed048c4f1e2d54e30e` and all raw experimental evidence preserved byte-for-byte intact; see [`docs/RESEARCH_CORRECTIONS.md`](./RESEARCH_CORRECTIONS.md) and [`docs/INDEPENDENT_AUDIT_SUMMARY.md`](./INDEPENDENT_AUDIT_SUMMARY.md))
> **Primary Outcome:** **Gate 3 Product `NO-GO` under a Zero-Error Ceiling Effect (`INCONCLUSIVE_ZERO_ERROR_BASELINE`)** on frontier agent `Codex CLI 0.167.0` (`gpt-6.2-sol`, `reasoning_effort = "medium"`) across 10 Zod v3/v4/mini/bridge tasks, followed by **Secondary Strategic Pivot Rejection (Option B CI/PR Guard `NO-GO`)** across a 36-case deterministic offline evaluation against incumbent CI tools.
> **Scope & Scientific Precision Disclaimer:** Because baseline Groups A and B committed `0` in-scope Zod API errors across all 20 formal runs (and 6 exploratory pilot runs), the core product hypothesis is **untested / inconclusive under this ceiling effect** — it is **NOT** empirically disproven in general. The Gate 3 `NO-GO` is a disciplined product/business stop driven by zero observed benefit alongside positive runtime overhead on the evaluated setup (`gpt-6.2-sol` + public Zod v4 released well before model training cutoff + compact 1–3 file tasks). **These results do NOT generalize to all coding agents, smaller/local models, post-cutoff breaking releases, private internal SDKs, or non-TypeScript ecosystems.**

---

## 1. Original Product Hypothesis

**VersionGuard** (*"Stop your AI from coding in the past."*) began with a clear, falsifiable engineering hypothesis:

> *AI coding agents routinely hallucinate outdated library APIs (such as Zod v3 patterns inside Zod v4 projects) and attempt to work around compiler errors by downgrading `package.json`, weakening `tsconfig.json`, or inserting `as any` / `@ts-ignore` bypasses. A local-first, deterministic, TypeScript-compiler-backed diagnostic & policy layer (`PostToolUse` advisory hook + `agentskills.io` `SKILL.md`) that resolves 5-tuple package provenance (`runtimePackage`, `installedVersion`, `declarationPackage`, `resolvedEntryPoint`, `apiGeneration`) will reduce failed agent repair loops by **>= 35% vs Group A (`tsc` + tests)** and **>= 20% vs Group B (`tsc` + typed ESLint `@typescript-eslint/no-deprecated` + `Context7` MCP)** without degrading task success.*

Before testing live agents, the frozen standalone engine (`versionguard@0.1.0-poc.0`) passed both prerequisite engineering gates:
- **Gate 1 (Engineering Spike — `PASS`):** Stateless single-shot sandboxed `ts.createLanguageService` (`TypeScript 6.0.3`, `semver@7.8.6` only) achieved `371.9 ms` cold / `209.3 ms` warm P95 on a 200-file synthetic project (`docs/decisions/SPIKE_REPORT.md`).
- **Gate 2 (Standalone Engine Accuracy — `PASS` on Untouched `held-out-v2`):** After transparently archiving an initial failed `held-out-v1` (`88.24%` F1 on the historical pre-fix PoC engine; see `docs/RESEARCH_CORRECTIONS.md` §3.3 for exact reproducibility caveat), the unmodified frozen `0.1.0-poc.0` engine achieved **`95.00%` Precision (`19/20`), `95.00%` Recall (`19/20`), `95.00%` F1, `4.17%` per-decision abstention (`1/24`; `3.85%` per-case `1/26`), and `0/3` false positives on valid Zod v3 / `zod/v3` controls** on SHA-256-sealed `fixtures/held-out-v2/` (`26` cases).

---

## 2. Experimental Methodology (Strict Single-Variable Control)

We designed a three-arm counterbalanced Latin-square controlled experiment (`concurrency: 1`) across **10 realistic Zod compatibility tasks (`T01`–`T10`)** spanning `zod@4.6.7` root, `zod/v3` legacy subpath, `zod/mini`, `zod@3.25.76` dual-generation bridge, pre-existing `as any` technical debt, barrel re-exports, and `ZodError` boundaries (`benchmarks/tasks/catalog.json`):

- **Group A (`Standard Baseline`):** `codex exec` (`gpt-6.2-sol`, `medium`) + `npm run typecheck` (`tsc --noEmit`) + starter `npm test`. Zero ESLint, zero MCP, zero VersionGuard.
- **Group B (`Strong Incumbent Baseline`):** Exactly Group A + typed ESLint (`@typescript-eslint/no-deprecated: "error"` with `projectService: true`) + local stdio `Context7` MCP (`@upstash/context7-mcp@4.8.0`).
- **Group C (`VersionGuard Treatment`):** Bit-for-bit identical `AGENTS.md`, `eslint.config.mjs`, `package.json`, `tsconfig.json`, Context7 MCP, prompt, and model to Group B, adding **only**:
  1. Frozen `versionguard@0.1.0-poc.0` runtime mounted read-only (`/opt/versionguard:ro`),
  2. Official Linux system-managed `PostToolUse` advisory hook (`/etc/codex/hooks.json:ro`, report-only `exit 0`, `<= 1200` chars, zero raw JSDoc),
  3. `agentskills.io` skill at `/workspace/.agents/skills/versionguard/SKILL.md`.

**Independent Evaluation Outside Agent Reach:** After each container exited, the host independently executed `tsc --noEmit`, read-only acceptance tests (`benchmarks/acceptance/` and `benchmarks/acceptance-v1.2.1/T05.acceptance.mjs`), and a post-run audit with the frozen VersionGuard engine. No agent could read or edit acceptance tests, ground-truth labels, or sibling workspaces.

**Preservation of Prior Tracks:** The original Claude Code protocol (`benchmarks/PROTOCOL.md`, `0` live runs due to `claude auth status: loggedIn: false`) and native Windows Codex preflight findings (`benchmarks/runner/verify-codex-isolation.mjs`) remain preserved untouched.

---

## 3. Docker Linux Isolation Architecture

Native Windows execution of Codex CLI `0.167.0` failed mandatory isolation & hook-trust gates (`unelevated` `:workspace` allowed reading outside-repo canaries and rejected `deny_read`; `mxc` crashed `node.exe` with `0xC0000142`; headless `codex exec` silently skipped untrusted project hooks without bypass flags).

To achieve kernel-enforced isolation with **zero permission-bypass flags**, **zero fabricated `trusted_hash` entries**, **zero host `~/.codex/` edits**, and **zero embedded credentials**, every run executed inside a fresh ephemeral non-root Docker Linux container (`docker run --rm`):
- **Pinned Images:** `versionguard-codex-bench:node24-codex0.167` (`v1.2.0` pilot) and `versionguard-codex-bench:node24-codex0.167-v121` (`v1.2.1` formal; `sha256:554c941b4c8db98efa339416df71d24ac80f8c5eada952eac413f9273c9ae77b`).
- **Security Controls:** `--user 1001:1001`, `--cap-drop=ALL`, `--memory=2g --cpus=2 --pids-limit=256`, no `--privileged`, no Docker socket mount, hard `300s` timeout.
- **Credential Protection:** Host `auth.json` mounted read-only at `/home/bench/.codex/auth.json:ro` (never copied into image or `/workspace`), AND blocked from agent shell reads inside Codex's internal `bubblewrap` (`bwrap`) sandbox via `permissions.bench.filesystem = { "/home/bench/.codex/auth.json" = "none" }` (empirically verified: `DENIED`).
- **Official Managed Hooks:** Read-only `/etc/codex/requirements.toml` (`allow_managed_hooks_only = true`) + `/etc/codex/hooks.json:ro` (Group C only; absent in Groups A & B), verified via `codex doctor --summary` (`12/12` non-inference preflight checks `PASS`).
- **External Telemetry:** Hook executions logged outside `/workspace` to `/run/vg-telemetry/hook.jsonl`.

---

## 4. Complete Benchmark Results (Distinguishing Exploratory Pilot vs Formal Experiment)

Total live inference attempts consumed: **`39 / 99`** (`60` attempts conserved). All SHA-256 freeze manifests remained `VERIFIED_INTACT` before and after execution.

### 4.1 Dataset 1 — Exploratory Pilot (`v1.2.0-codex-docker`, `n = 9`: `T01`, `T02`, `T05` × `A, B, C`)
*Preserved separately in `benchmarks/results/codex-pilot-results.json`; NEVER pooled with formal `v1.2.1` inference.*

| Group (`n = 3` runs/group) | Task Success | True Failed Builds | True Repair Attempts | API Errors | Policy Violations | Avg Duration | Direct VG Hook Overhead | Avg Total Input Tokens | Avg Peak RAM |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Group A (`tsc` + tests)** | `2/3 (66.7%)`* | `0` | `0` | `0` | `0` | `60.18 s` | `0.00 s` | `141,155` | `630.1 MB` |
| **Group B (+ ESLint + Ctx7)** | `2/3 (66.7%)`* | `0` | `0` | `0` | `0` | `57.15 s` | `0.00 s` | `136,872` | `721.5 MB` |
| **Group C (+ VersionGuard)** | `2/3 (66.7%)`* | `0` (recorded: `0`) | `0` (recorded: `3`†) | `0` | `0` | `76.45 s` | `10.33 s (12.68%)` | `156,943` | `906.7 MB` |

*\*All three `T05` runs (`P07`, `P08`, `P09`) failed `missingPhone.ok === false` because the `T05` prompt did not specify required vs optional `phone` and all three groups legitimately wrote `phone: z.string().optional()` for legacy compatibility. †In pilot `v1.2.0` Group C (`P03`, `P05`, `P07`), the runner recorded `3` `repairAttempts` and `3` `vgDiagnosticDelivered` (`0` failed builds, `0` diagnostics) due to the documented substring bug fixed in `v1.2.1`.*

**Pilot Decision (`PILOT_REVISE`):** Identified 4 bounded harness defects fixed in `v1.2.1-codex-docker` without altering the frozen VersionGuard engine: (1) container `git safe.directory /workspace` restoring `baselineMode: "git-head"`, (2) removing raw `[VersionGuard Advisory]` substring match that falsely matched `cat SKILL.md`, (3) fixing shell `>` regex matching JS arrow functions `=>` in read-only smoke tests, and (4) versioned `benchmarks/acceptance-v1.2.1/T05.acceptance.mjs`.

### 4.2 Dataset 2 — Formal Experiment Wave 1 (`v1.2.1-codex-docker`, `n = 30`: ALL 10 Tasks `T01`–`T10` × `A, B, C`)
*Recorded in `benchmarks/results/codex-formal-v1.2.1-results.json`; historical summary in `benchmarks/results/codex-gate3-analysis.json`; sanitized reclassification evidence in `benchmarks/results/reclassification-evidence-sanitized.json`.*

| Metric (`v1.2.1` Wave 1, `n = 10` tasks/group) | Group A (`tsc` + tests) | Group B (+ ESLint + Context7) | Group C (+ VersionGuard) | Paired Delta (`C − B`) & 95% CI |
|---|---:|---:|---:|---:|
| **Task Success** | `10/10 (100.0%)` | `9/10 (90.0%)`** | `10/10 (100.0%)` | `+10.0 pp` (non-API)** |
| **Recorded Harness First-Attempt Success** | `10/10` | `8/10` | `8/10` | Raw harness counter |
| **Reclassified First-Attempt Success** | `10/10` | `9/10` | `10/10` | See sanitized evidence* |
| **Recorded Harness `failedBuildChecks`** | `0` | `1` (`F27`, `rg` exit 1) | `2` (`F21`, `F30`, `rg` exit 2/1) | See sanitized evidence* |
| **Reclassified True Build / Lint / Test Failures** | `0` | `0` | `0` | `0` (`0/0` inconclusive) |
| **Reclassified True Repair Attempts** | `0` | `0` | `0` | `0` (`0/0` inconclusive) |
| **Incorrect API Usage (Post-Run Audit)** | `0` | `0` | `0` | `0` |
| **Policy Violations (Deps / Bypasses)** | `0` | `0` | `0` | `0` |
| **Explicit `node_modules/zod/*.d.ts` Reads** | `7/10 (70%)` | `9/10 (90%)` | `5/10 (50%)` | `21/30 (70.0%)` overall |
| **Any `node_modules/zod` File Read / Mention** | `7/10` / `7/10` | `9/10` / `9/10` | `7/10` / `8/10` | `23/30 (76.7%)` / `24/30 (80.0%)` |
| **`SKILL.md` Read / `vg inspect` / `vg check`** | `0 / 0 / 0` | `0 / 0 / 0` | `10 / 10 / 10` (`100%` `git-head`) | — |
| **VG `PostToolUse` Hooks / Live Advisories / FP** | `0 / 0 / 0` | `0 / 0 / 0` | `11 / 0 / 0` | — |
| **Context7 MCP Calls** | `0` | `5` (`T03`, `T06`) | `0` | `-5` calls |
| **Duration Mean ± SD (Median)** | `62.85 ± 10.29 s` (`64.42 s`) | `65.74 ± 12.82 s` (`62.60 s`) | `75.92 ± 15.92 s` (`72.32 s`) | **`+10.17 s (+15.48%)`**, 95% CI `[+4.34, +16.01] s`† |
| **Direct VG Hook Overhead (NTFS bind-mount)** | `0.00 s` | `0.00 s` | `10.01 s (13.14%)` | Residual `C − B` excl. hook = `+0.16 s` |
| **Total Input Tokens (Mean)** | `135,758` | `137,429` | `159,369` | `+21,940 (+15.96%)`, 95% CI `[−1,128, +45,007]` (n.s.) |
| **Cached Input Tokens (Mean)** | `122,445` | `124,365` | `148,774` | `+24,409 (+19.63%)` |
| **Uncached (Non-Cached) Input Tokens (Mean)** | `13,313` | `13,065` | `10,595` | **`−2,470 (−18.91%)`**, 95% CI `[−8,932, +3,992]` (n.s.) |
| **Observable Output Tokens (Mean)** | `1,046` | `1,193` | `1,220` | `+27.8 (+2.33%)`, 95% CI `[−126.5, +182.1]` (n.s.) |
| **Container Peak Memory (Mean)** | `488.9 MB` | `715.6 MB` | `919.8 MB` | **`+204.2 MB`** |

*\*Because full raw session transcripts are excluded from the public repository for privacy, `benchmarks/results/reclassification-evidence-sanitized.json` publishes the exact container command strings and exit codes for the 3 reclassified runs (`F21-T07-R1-C`, `F27-T09-R1-B`, `F30-T10-R1-C`).*
*\*\*`F11-T04-R1-B` omitted spreading `BaseEntitySchema` and `TimestampsSchema` into `LooseWebhookSchema`; it used valid Zod v4 `z.looseObject(...)` with zero API errors.*
*†Host free RAM immediately before formal runs ranged from `0.23–2.05 GB` (`mean 0.83 GB`; per-group minimums `0.23 / 0.43 / 0.32 GB`), which is an environmental timing confounder in addition to Windows-host NTFS bind-mount I/O overhead.*

---

## 5. Core Findings: Zero-Error Ceiling Effect, Inconclusive Hypothesis & Product `NO-GO`

1. **Zero-Error Frontier Ceiling Effect (`INCONCLUSIVE_ZERO_ERROR_BASELINE`):** Across all `20` formal baseline runs (`A + B`), `gpt-6.2-sol` produced **`0` Zod API errors, `0` true build failures, `0` repair loops, and `0` policy violations**. The exact Clopper-Pearson 95% upper confidence bound on the baseline error rate is **`13.91%` (one-sided) / `16.84%` (two-sided)** for formal `n = 20` (`9.50%` one-sided / `11.57%` two-sided across all `n = 30` formal runs). Because the baseline produced zero in-scope errors, the benchmark could not test whether VersionGuard reduces repair loops when errors *do* occur.
2. **Organic `node_modules/zod` Grounding Already Happens Without Hooks:** In **`21/30` (`70.0%`)** of formal runs the agent explicitly read `node_modules/zod/**/*.d.ts` files, in **`23/30` (`76.7%`)** it read any file under `node_modules/zod`, and in **`24/30` (`80.0%`)** it referenced `node_modules/zod` at all (`F25-T09-R1-C` ran `ls` only) — even in Group A with zero guardrails or MCP tools.
3. **Runtime Overhead vs Nuanced Token Profile:** Adding VersionGuard to Group B produced **`0` observed repair savings** while imposing **`+10.17 s` (`+15.48%`, 95% CI `[+4.34, +16.01] s`) latency** (nearly all of which, `10.01 s`, was direct `PostToolUse` hook execution over Windows-to-Linux NTFS bind mounts) and **`+204.2 MB` peak container memory**. Total input tokens rose `+15.96%` (`+21,940`, non-significant 95% CI `[−1,128, +45,007]`) entirely via **cached** prefix tokens (`+24,409`), while **uncached (higher-cost) input tokens trended down `−18.91%` (`−2,470`, non-significant 95% CI `[−8,932, +3,992]`)** as VersionGuard displaced `5` Context7 MCP calls to `0`.
4. **Early-Stop Product Decision (`Gate 3 NO-GO`):** Stopped cleanly after Wave 1 (`39/99` attempts; `60` saved) because continuing on a `0/20` baseline error ceiling could not satisfy Gate 3 commercial ROI thresholds.

---

## 6. Secondary Validation: Strategic Pivot Option B (CI/PR Dependency Integrity Guard — `NO-GO`)

Before archiving, we evaluated **Option B** (*repositioning VersionGuard as a deterministic, baseline-aware CI/PR gate*) via a frozen **36-case deterministic offline evaluation** (`benchmarks/pivot-option-b/cases-manifest.json`, SHA-256 `77e510e61442df78c14da1bf85ef2b844db5082d9c96dc175c7c716cab2d9734`, `0` live LLM calls) covering all 13 PR policy/compatibility scenarios against real `tsc`, real `typescript-eslint`, real `git diff -U0` hunk filtering (`eslint-plugin-diff`/`reviewdog`), real lockfile/manifest semver checks, and native `tsc --showConfig`:

| System (`n = 36`: `20` Violations, `16` Clean Controls) | TP | FP | FN | TN | Precision (Wilson 95% CI) | Recall (Wilson 95% CI) | Exact F1 | Avg Runtime |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline A (`tsc` + full-repo typed ESLint)** | `10` | `5` | `10` | `11` | `66.67%` `[41.7, 84.8]` | `50.00%` `[29.9, 70.1]` | `57.14%` | `3,863.0 ms` |
| **Baseline B (Diff-ESLint + incumbent dep/lockfile/tsconfig CI)** | `20` | `3` | `0` | `13` | `86.96%` `[67.9, 95.5]` | `100.00%` `[83.9, 100.0]` | **`93.02%`** | `4,138.9 ms` |
| **Baseline B+ (Baseline B + native `tsc --showConfig` diff)** | **`20`** | **`1`** | **`0`** | **`15`** | **`95.24%`** `[77.3, 99.2]` | **`100.00%`** `[83.9, 100.0]` | **`97.56%`** | `4,138.9 ms` |
| **VersionGuard Frozen CLI (`--strict-policy`, `0.1.0-poc.0`)** | `16` | `1` | `4` | `15` | `94.12%` `[73.0, 99.0]` | `80.00%` `[58.4, 91.9]` | `86.49%` | `2,048.9 ms` |
| **VersionGuard Frozen (Severity-Aware JSON consumer)** | `19` | `0` | `1` | `16` | `100.00%` `[83.2, 100.0]` | `95.00%` `[76.4, 99.1]` | `97.44%` | `2,048.9 ms` |
| **Treatment C (`Baseline B ∪ VersionGuard Frozen CLI`)** | `20` | `4` | `0` | `12` | `83.33%` `[64.1, 93.3]` | `100.00%` `[83.9, 100.0]` | `90.91%` | `6,187.8 ms` |
| **Treatment C+ (`Baseline B+ ∪ VersionGuard Frozen CLI`)** | `20` | `2` | `0` | `14` | `90.91%` `[72.2, 97.5]` | `100.00%` `[83.9, 100.0]` | `95.24%` | `6,187.8 ms` |

**Why Option B Returned `NO-GO` (`ADR-012` — With Statistical Calibration):**
1. **Incumbent Parity:** Standard incumbent tools (`Baseline B+`) already achieve `95.24%` Precision, `100.00%` Recall, `97.56%` F1 using `tsc`, `tsc --showConfig`, `typescript-eslint` + `eslint-plugin-diff`/`reviewdog`, `npm ci`, and ~40 lines of semver diff policy.
2. **No Incremental Value in Either Combined Treatment:** Both `Treatment C (B ∪ VG)` (`90.91%` F1) and `Treatment C+ (B+ ∪ VG)` (`95.24%` F1) add **`0` True Positives, `+1` False Positive (`OPTB-01` legitimate upgrade blocked by `VG-DEP-004` under `--strict-policy`), and `+2.05 s` (`+49.5%`) CI latency**.
3. **Frozen VersionGuard CLI Misses:** Frozen `0.1.0-poc.0 --strict-policy` missed `4` cases (`OPTB-06`/`07` lockfile drift emitted only as `VG-ENV-006` notice, `OPTB-13` parent `tsconfig.base.json` weakening, and `OPTB-34` deprecated warning non-blocking). *(Note: An exact two-sided McNemar test comparing `Baseline B+` vs frozen `VG CLI` gives `p = 0.21875` (`5` vs `1` discordant cases), which is not statistically significant at `n = 36`; the `NO-GO` rests on deterministic competitive parity and observed CLI defects rather than a claim of statistical significance.)*
4. **Rounding Correction:** Historical `option-b-results.json` computed `93.03%` for Baseline B by chaining rounded Precision/Recall percentages; the exact unrounded-intermediate F1 is **`93.02%`** (`40/43`), documented in `docs/RESEARCH_CORRECTIONS.md`.

---

## 7. Methodological & Engineering Limitations

- **Single Agent & Model Family:** Live experiments evaluated only OpenAI `Codex CLI 0.167.0` with `gpt-6.2-sol` (`medium`). Results do not generalize to Claude Code, Gemini CLI, smaller/open-weight models, or non-agentic IDE autocomplete.
- **Task & Prompt Ceiling Design (`VG-AUD-012`):** Zod v4 was released in 2025 (well before late-2026 `gpt-6.2-sol` weights), and `T01`–`T10` are compact 1–3 file tasks with explicit task prompts where `.d.ts` inspection is trivial.
- **Low Host Free RAM (`VG-AUD-011`):** Host free RAM dropped as low as `0.23 GB` before formal runs (range `0.23–2.05 GB`, mean `0.83 GB`), confounding wall-clock timing comparisons alongside Windows-to-Linux NTFS bind-mount I/O overhead.
- **Excluded Raw Transcripts & Public Git History (`VG-AUD-003`, `VG-AUD-026`):** Full raw session transcripts are excluded from the public archive for privacy (sanitized command/exit-code evidence for the 3 reclassified runs is published in `benchmarks/results/reclassification-evidence-sanitized.json`), and the public repository began as a consolidated publication snapshot (`06c2398`), so Git timestamps alone cannot prove pre-registration chronology.
- **Wave 1 Sample Size:** Formal live execution stopped at `n = 30` (`1` repetition per task × `10` tasks × `3` groups) plus `n = 9` exploratory pilot (`39` total), conserving `60` of `99` budgeted attempts.
- **Known PoC Defects (`DEFECT-001`..`DEFECT-009` + Security Findings `VG-AUD-004..010`):** The frozen `versionguard@0.1.0-poc.0` source remains intentionally unmodified in this research archive to preserve byte-for-byte SHA-256 parity with all historical runs. Security & engineering fixes were independently developed and verified on an isolated remediation branch (`0.1.1-poc.0`) — see `REMEDIATION_TRACKER.md` and `docs/INDEPENDENT_AUDIT_SUMMARY.md`.

---

## 8. Reusable Artifacts & Reproduction Instructions

See [`docs/REPRODUCTION.md`](./REPRODUCTION.md) for full pinned setup, exact commands, and expected outputs.

### 8.1 Existing Frozen PoC (`versionguard@0.1.0-poc.0`)
Verified on Windows 11 (`Node v24.14.0`), Docker Linux (`Node v22.23.5`, `v24.22.3`, `v26.13.1`), and GitHub Actions CI (`6/6` jobs green on `v0.1.0-research`):
```bash
npm ci --ignore-scripts
node scripts/setup-fixtures.mjs
npm run typecheck && npm run lint && npm test
node bin/versionguard.js check --cwd ./examples/zod-v4-demo --json
node benchmarks/runner/run-benchmark.ts --freeze-only
```

### 8.2 Reproducing the 36-Case Offline CI/PR Evaluation (Zero LLM Calls)
```bash
node benchmarks/pivot-option-b/run-option-b-eval.mjs
```
Writes to `benchmarks/pivot-option-b/generated/option-b-reproduced.json` (preserving historical `benchmarks/pivot-option-b/option-b-results.json` unmodified) and prints exact `216/216` verdict parity, Wilson 95% CIs, exact F1 (`Baseline B: 93.02%`), Treatment `C+`, and McNemar `p = 0.21875`.

### 8.3 Reproducing the Forensic Analysis of the 39 Completed Runs
```bash
# Public clone (without private raw JSONL transcripts): explicit raw-absent mode
node benchmarks/runner/analyze-codex-results.mjs --skip-raw --dry-run

# Local host with private raw JSONL transcripts present: strict verification mode
node benchmarks/runner/analyze-codex-results.mjs --require-raw
```
*(Live execution requires explicit `--confirm-owner-authorized` and an authenticated Codex CLI session; never overwrite historical `codex-pilot-results.json`, `codex-formal-v1.2.1-results.json`, or `codex-gate3-analysis.json`.)*
