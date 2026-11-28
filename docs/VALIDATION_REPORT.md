# VersionGuard — Empirical Validation & Benchmark Report

> **Post-Audit Edition (`v0.1.1-research`):** Historical measurements and frozen `versionguard@0.1.0-poc.0` artifacts remain byte-for-byte preserved from `v0.1.0-research` (`06c2398`). Scientific interpretations, confidence intervals, exact F1 calculations, and defect statuses have been corrected following an independent 30-finding audit — see [`docs/RESEARCH_CORRECTIONS.md`](./RESEARCH_CORRECTIONS.md) and [`REMEDIATION_TRACKER.md`](../REMEDIATION_TRACKER.md).
>
> All metrics below are observed from reproducible local executions on Windows 11 Pro (`10.0.26300`, 13th Gen Intel Core i7-13700H, 15.65 GB RAM), Node `v24.14.0`, TypeScript `6.0.3`, Git `2.51.1.windows.1`, Docker Desktop (`linux/amd64`, `node:22/24/26-bookworm-slim`), and GitHub Actions CI (`ubuntu-latest` + `windows-latest`, Node `22/24/26`). Zero numbers are estimated or fabricated.

## 1. Gate 1 — Phase 1 Engineering Spike (`PASS`)
- Full report: `docs/decisions/SPIKE_REPORT.md`
- 200-file synthetic TypeScript benchmark (`Free RAM: 2.32 GB`):
  - `ts.createProgram` (stateless): Cold `554.7 ms`, Warm P50 `347.4 ms`, Warm P95 `435.6 ms`, Peak RSS `418.2 MB`.
  - `ts.createIncrementalProgram` (`.tsbuildinfo`): Cold `1131.6 ms`, Warm P50 `1130.9 ms`, Warm P95 `1460.5 ms`, Peak RSS `468.9 MB`, Cache Invalidation: `true`.
  - `ts.createLanguageService` (stateless single-shot / in-process): **Cold `371.9 ms`, Warm P50 `174.1 ms`, Warm P95 `209.3 ms`, Peak RSS `491.4 MB`, `TS6385` + `TS6387` verified**.
- Real Zod provenance probe verified exact `.d.ts` layouts across `zod@3.24.4`, `zod@3.25.76` (root `v3` vs subpath `zod/v4`), and `zod@4.6.7` (root `v4`, subpath `zod/v3`, subpath `zod/mini` with `$ZodError`).
- **Gate 1 Outcome:** `GO` -> selected stateless single-shot sandboxed `ts.createLanguageService`.

## 2. Gate 2 — Phase 9 Independent Held-Out Evaluation (`PASS` on Untouched `held-out-v2`)

### 2.1 First Run: `held-out-v1` (24 cases — `FAIL`, Archived Transparently per `AMEND-007`)
- **Seal SHA-256 (`cases.json`):** `fa6cbeadf6ce156de2343202f53c556c4d8dbe82df40392e002a49a0b5152f29`
- **Seal SHA-256 (`held-out-labels.json`):** `028c22c32afd40235949d4d629e1cc799353a01412ae7190391195823c22da6f`
- **Historical Observed Results (on pre-fix engine before `0.1.0-poc.0`):** `TP=15`, `FP=1`, `FN=3`, `Valid v3 Control FP=1` -> `Precision: 93.75% (15/16)`, `Recall: 83.33% (15/18)`, `F1: 88.24%`, `Abstention Rate: 5.56% (1/18)`. **Gate 2: FAIL.**
- **Reproducibility Caveat (`VG-AUD-013`):** Because `held-out-v1` was evaluated *before* the post-`v1` engine fixes were applied to reach frozen `0.1.0-poc.0`, re-running `node scripts/eval-held-out.ts --dataset held-out-v1` against the current frozen `0.1.0-poc.0` engine yields `TP=18, FP=1, FN=0` (`Precision 94.74%`, `Recall 100.00%`, `F1 97.30%`, `Valid v3 Control FP=1`, still `gate2Passed: false`), NOT the historical `88.24%` F1 snapshot. Per `AMEND-007`, `held-out-v1` was never reused as the final Gate 2 evaluation set.

### 2.2 Final Untouched Evaluation: `held-out-v2` (26 brand-new scenarios — `PASS`)
- **Evaluated At:** `2026-11-26T14:33:05.469Z` (reproduced identically via `node scripts/eval-held-out.ts --dataset held-out-v2`)
- **Seal SHA-256 (`fixtures/held-out-v2/cases.json`):** `21400135a3af30d2be8ef4614e1195098ea1bece4cf757348e66c98c1989c256`
- **Seal SHA-256 (`benchmarks/ground-truth/held-out-v2-labels.json`):** `3d73778830d94d0598e3a1268a77cf99105a724e98c2aa36016e30eb32eb0ccc`
- **Counts & Explicit Denominators:** `TP=19`, `FP=1` (`V2-16` `.passthrough()` duplicate `VG-COMPAT-DEP`), `FN=1` (`V2-05` sequential `TS2769`), Valid Zod v3 & `zod/v3` Controls: **`0/3` FP**, Resolved Symbols: `23`, Abstentions: `1` (`V2-25`).
- **Metrics:** **Precision `95.00% (19/20)`**, **Recall `95.00% (19/20)`**, **F1 `95.00%`**, **Abstention Rate `4.17% (1/24)` per decision (`3.85% [1/26]` per case)**, Avg Duration `900.5 ms`, Cumulative In-Process Peak RSS `564.6 MB`.
- **Dataset Limitation (`DEFECT-004`):** `n=26` synthetic Zod scenarios authored in the same development context; verifies Zod rule accuracy only and does not claim global generalization.
- **Gate 2 Outcome:** **`PASS` (`gate2Passed: true`)**.

---

## 3. Phase 11B/11C & Gate 3 — Controlled Docker Linux Codex Benchmark (`NO-GO` — Inconclusive Under Zero-Error Ceiling Effect)

> Full raw & forensic JSON evidence:
> - Preserved Claude Track: `benchmarks/PROTOCOL.md`, `benchmarks/results/pilot-freeze-manifest.sha256.json` (`VERIFIED_INTACT`, `0` runs, `claude loggedIn: false`)
> - Preserved Native Windows Codex Preflight Blocker: `benchmarks/runner/verify-codex-isolation.mjs` (`PILOT_STOP` on Windows host -> migrated cleanly to Docker Linux)
> - Preserved Exploratory Pilot (`v1.2.0`): `benchmarks/PROTOCOL_CODEX_v1.2.0.md`, `benchmarks/results/codex-pilot-results.json` (`9` runs)
> - Formal Wave 1 (`v1.2.1`): `benchmarks/PROTOCOL_CODEX_v1.2.1.md`, `benchmarks/results/codex-formal-v1.2.1-freeze-manifest.sha256.json` (`VERIFIED_INTACT`), `benchmarks/results/codex-formal-v1.2.1-results.json` (`30` runs)
> - Sanitized Reclassification Evidence: `benchmarks/results/reclassification-evidence-sanitized.json`
> - Historical Gate 3 Analysis (preserved unchanged): `benchmarks/results/codex-gate3-analysis.json`
> - Repaired Reproducible Analysis Script: `benchmarks/runner/analyze-codex-results.mjs` (writes to `benchmarks/results/generated/codex-gate3-recomputed.json`)
> - Live Attempt Ledger: `benchmarks/results/codex-attempt-ledger.json` (**`39 / 99` attempts used**, **`60` preserved**)

### 3.1 Docker Linux Isolation & Preflight Verification (`12 / 12 PASS`, `0` Live Calls)
- Executed via `benchmarks/runner/verify-docker-codex-preflight.mjs` on pinned image `versionguard-codex-bench:node24-codex0.167-v121` (`sha256:554c941b4c8db98efa339416df71d24ac80f8c5eada952eac413f9273c9ae77b`, `node v24.22.3`, `@openai/codex@0.167.0`, `@upstash/context7-mcp@4.8.0`, `eslint@10.15.0`, `typescript@6.0.3`, `typescript-eslint@8.74.0`, `semver@7.8.6`).
- Verified: non-root `uid=1001`, `--cap-drop=ALL`, zero Docker socket, `0/7` outside host/sibling canaries readable, `/opt/bench-tools` & `/opt/versionguard` & `/etc/codex` read-only, ChatGPT auth verified with zero credential leak and `bwrap` `deny_read` on `/home/bench/.codex/auth.json` (`DENIED`), official Linux `/etc/codex/requirements.toml` + `/etc/codex/hooks.json:ro` passing `codex doctor --summary` with **zero** bypass flags and **zero** host `~/.codex/` changes, Context7 stdio verified, typed ESLint `@typescript-eslint/no-deprecated` verified, Group A/B isolation verified (`vg=NO hooks=NO`), `git safe.directory /workspace` restoring `baselineMode: "git-head"`, and frozen engine SHA-256 `VERIFIED_INTACT`.

### 3.2 Exploratory Pilot Results (`v1.2.0-codex-docker`, `n = 9`: `T01`, `T02`, `T05` — Decision: `PILOT_REVISE`)
- Preserved separately (NOT pooled into `v1.2.1` formal statistical inference).
- All 9 runs exited cleanly (`0` timeouts, `0` quota errors): `T01` (`3/3` pass), `T02` (`3/3` pass), `T05` (`0/3` pass due to optional-vs-required `phone` ambiguity in `T05.acceptance.mjs`).
- Forensic recount confirmed **`0` true failed builds, `0` true repair attempts, `0` Zod API errors, `0` policy violations** across all 9 runs (`A: 0`, `B: 0`, `C: 0`; raw harness recorded `3` `repairAttempts` and `3` `vgDiagnosticDelivered` in Group C due to the documented `v1.2.0` substring bug on `P03`, `P05`, `P07`), while identifying 4 bounded harness defects corrected in `v1.2.1-codex-docker` (`git safe.directory`, `SKILL.md` substring parser bug, `=>` arrow-function hook skip heuristic, and versioned `acceptance-v1.2.1/T05.acceptance.mjs`).

### 3.3 Formal Benchmark Wave 1 (`v1.2.1-codex-docker`, `n = 30`: ALL 10 Tasks `T01`–`T10` × `A, B, C`)
- **Evaluated Model:** `gpt-6.2-sol`, `model_reasoning_effort = "medium"` across all 30 runs (`concurrency: 1`, Latin-square counterbalanced, `freezeIntegrityAfter: VERIFIED_INTACT`).
- **Host Resource Caveat (`VG-AUD-011`):** Host free RAM prior to formal runs dropped as low as `0.23 GB` (range `0.23–2.05 GB`, `mean 0.83 GB`; per-group minimums A `0.23`, B `0.43`, C `0.32 GB`), introducing environmental timing variance alongside Windows NTFS bind-mount I/O overhead.
- **Note on Recorded Harness Counter vs Reclassified Audit (`VG-AUD-003`):** Raw harness `BUILD_CHECK_CMD_RE` matched `eslint.config.mjs` inside non-zero `rg` lookup commands on 3 runs (`F21-T07-R1-C` exit 2, `F27-T09-R1-B` exit 1, `F30-T10-R1-C` exit 1). Sanitized container command/exit-code evidence is published in `benchmarks/results/reclassification-evidence-sanitized.json` verifying **ZERO actual `tsc`, `eslint`, `npm run build`, or `npm test` commands exited non-zero across all 30 runs**.

| Metric (`v1.2.1` Wave 1, `n=10` tasks/group) | Group A (`tsc` + tests) | Group B (+ ESLint + Context7) | Group C (+ VersionGuard) | Paired Delta (`C − B`) & 95% CI |
|---|---:|---:|---:|---:|
| **Task Success** | `10 / 10 (100.0%)` | `9 / 10 (90.0%)`* | `10 / 10 (100.0%)` | `+10.0 pp` (non-API)* |
| **Recorded Harness First-Attempt Success** | `10 / 10` | `8 / 10` | `8 / 10` | Raw harness counter |
| **Reclassified First-Attempt Success** | `10 / 10` | `9 / 10` | `10 / 10` | See `reclassification-evidence-sanitized.json` |
| **Recorded Harness `failedBuildChecks`** | `0` | `1` (`F27`, `rg`) | `2` (`F21`, `F30`, `rg`) | Reclassified to `0` (`reclassification-evidence-sanitized.json`) |
| **Reclassified True Failed Builds / Repairs** | `0 / 0` | `0 / 0` | `0 / 0` | `0` (`0/0` inconclusive) |
| **Incorrect API Usage (Post-Run VG)** | `0` | `0` | `0` | `0` |
| **Policy Violations (Deps / Bypasses)** | `0` | `0` | `0` | `0` |
| **Explicit `node_modules/zod/*.d.ts` Reads** | `7 / 10` | `9 / 10` | `5 / 10` | `21/30 (70.0%)` overall |
| **Any `node_modules/zod` File Read / Mention** | `7/10` / `7/10` | `9/10` / `9/10` | `7/10` / `8/10` | `23/30 (76.7%)` / `24/30 (80.0%)` |
| **`SKILL.md` Read / `vg inspect` / `vg check`** | `0 / 0 / 0` | `0 / 0 / 0` | `10 / 10 / 10` (`100%` `git-head`) | — |
| **VG `PostToolUse` Hooks Executed / Advisories** | `0 / 0` | `0 / 0` | `11 / 0` (`0` FP) | — |
| **Context7 MCP Tool Calls** | `0` | `5` (`T03`, `T06`) | `0` | `-5` calls |
| **Duration Mean ± SD (Median)** | `62.85 ± 10.29 s` (`64.42 s`) | `65.74 ± 12.82 s` (`62.60 s`) | `75.92 ± 15.92 s` (`72.32 s`) | **`+10.17 s (+15.48%)`**, 95% CI `[+4.34, +16.01] s` |
| **Direct VG Hook Overhead** | `0.00 s` | `0.00 s` | `10.01 s (13.14%)` | Residual `C − B` excl. hook = `+0.16 s` |
| **Total Observable Input Tokens (Mean)** | `135,758` | `137,429` | `159,369` | `+21,940 (+15.96%)`, 95% CI `[−1,128, +45,007]` (n.s.) |
| **Cached Input Tokens (Mean)** | `122,445` | `124,365` | `148,774` | `+24,409 (+19.63%)` |
| **Uncached (Non-Cached) Input Tokens (Mean)** | `13,313` | `13,065` | `10,595` | **`−2,470 (−18.91%)`**, 95% CI `[−8,932, +3,992]` (n.s.) |
| **Observable Output Tokens (Mean)** | `1,046` | `1,193` | `1,220` | `+27.8 (+2.33%)`, 95% CI `[−126.5, +182.1]` (n.s.) |
| **Container Peak Memory (Mean)** | `488.9 MB` | `715.6 MB` | `919.8 MB` | **`+204.2 MB`** |

*\*The single Group B failure (`F11-T04-R1-B`) omitted spreading `BaseEntitySchema`/`TimestampsSchema` into `LooseWebhookSchema`; it used valid Zod v4 `z.looseObject(...)` and `z.strictObject(...)` with `0` API errors, so VersionGuard would not have caught that prompt-level schema omission either.*

### 3.4 Gate 3 Verdict: **`NO-GO` (Product Decision) / `INCONCLUSIVE_ZERO_ERROR_BASELINE` (Scientific Verdict)**
- **Repair-Loop Reduction Targets (`>= 35%` vs A, `>= 20%` vs B):** **INCONCLUSIVE / UNDEFINED (`0 / 0` zero-error baseline; `0.0%` absolute reduction).** Across `20` formal baseline runs (`A + B`), `gpt-6.2-sol` committed **`0` Zod API errors and `0` policy violations** (exact Clopper-Pearson upper 95% confidence bound on baseline error rate: **`13.91%` one-sided / `16.84%` two-sided** for formal `n = 20`; `9.50%` one-sided / `11.57%` two-sided across all `n = 30` formal runs). This ceiling effect means the repair-reduction mechanism was never triggered and is therefore **inconclusive**, NOT disproven in general.
- **Diagnostic Delivery & False Positives:** Hook execution (`11/11`) and `baselineMode: "git-head"` (`10/10`) worked reliably with **`0` false positives** (including `T05` `zod/v3` and `T08` `zod@3.25.76`), and non-inference Docker preflight confirmed `4/4` Zod v4 diagnostics delivered via `additionalContext`; however, **`0` live advisories were ever triggered** in Group C because the model never made an in-scope compatibility error.
- **Net Cost vs Benefit on Evaluated Setup:** VersionGuard imposed **`+15.48%` wall-clock latency (`+10.17 s`, 95% CI `[+4.34, +16.01] s`, predominantly `10.01 s` NTFS bind-mount hook I/O) and `+204.2 MB` peak RAM** relative to Group B for **zero observed repair savings**. Total input tokens rose `+15.96%` (non-significant, driven by cached prefix tokens `+24,409`), while uncached input tokens fell `−18.91%` (non-significant, `−2,470`).
- **Exact Subscription Quota Accounting:** Token counts reflect official Codex `--json` `turn.completed.usage`; exact ChatGPT subscription quota consumption and monetary cost are **unavailable**. Stopped cleanly after Wave 1 (`39 / 99` attempts) to avoid spending `60` additional runs on an uninformative zero-error ceiling.
- **Consequence (`ADR-011`):** Phase 13 MVP expansion (`React 19`, general `@deprecated` expansion), Phase 18 public launch, and npm release remain **HALTED (`RELEASE_BLOCKED`)**.

---

## 4. Frozen `0.1.0-poc.0` Cross-Platform & Performance Verification

### 4.1 Cross-Platform Runtime Compatibility Matrix (`benchmarks/results/linux-runtime-compat.json`)
| Platform / Container Image | Runtime Version | Verified Commands | Diagnostics (`zod-v4` sample) | Duration | Peak RSS | Status |
|---|---|---|---|---:|---:|---|
| **Windows 11 Pro (`10.0.26300`)** | Node `v24.14.0` | `typecheck`, `lint`, `test`, `audit (0)`, CLI E2E | `VG-ZOD-001, 002, 004, 006` | `1462.5 ms` (warm P50, 1 file) | `195.4 MB` | **`VERIFIED`** |
| **Linux (`node:22-bookworm-slim`)** | Node `v22.23.5` | `--version`, `explain`, `inspect`, `check --json`, `.tgz` audit | `VG-ZOD-001, 002, 004, 006` | `1141.3 ms` | `190.5 MB` | **`VERIFIED`** |
| **Linux (`node:24-bookworm-slim`)** | Node `v24.22.3` | `--version`, `explain`, `inspect`, `check --json`, `.tgz` audit | `VG-ZOD-001, 002, 004, 006` | `765.9 ms` | `245.7 MB` | **`VERIFIED`** |
| **Linux (`node:26-bookworm-slim`)** | Node `v26.13.1` | `--version`, `explain`, `inspect`, `check --json`, `.tgz` audit | `VG-ZOD-001, 002, 004, 006` | `708.6 ms` | `209.3 MB` | **`VERIFIED`** |
| **GitHub Actions CI (`.github/workflows/ci.yml`)** | `ubuntu-latest` + `windows-latest` × Node `22/24/26` | Published `v0.1.0-research` (`06c2398`): `6/6` jobs green; actions SHA-pinned for `v0.1.1-research` (`VG-AUD-022`) | `VG-ZOD-001, 002, 003, 006` | — | — | **`VERIFIED (6/6 on v0.1.0)`** |

### 4.2 Windows Single-CLI Performance & Peak RSS (`benchmarks/results/poc-perf-windows.json`)
Measured on `win32-x64`, `i7-13700H`, `15.65 GB RAM`, `Node v24.14.0`, `TypeScript 6.0.3`, `6` iterations per workload (fresh CLI subprocess per run):
- **1 file (`3` diags):** Cold wall `1512.9 ms` (`1011.5 ms` engine), Warm P50 `1462.5 ms` (`1005.2 ms` engine), Warm P95 `1476.3 ms`, Max Peak RSS **`195.4 MB`**.
- **10 files (`30` diags):** Cold wall `1513.6 ms` (`1063.6 ms` engine), Warm P50 `1194.8 ms` (`817.9 ms` engine), Warm P95 `1299.1 ms`, Max Peak RSS **`201.3 MB`**.
- **25 files (`75` diags):** Cold wall `1712.7 ms` (`1284.1 ms` engine), Warm P50 `1430.6 ms` (`1013.7 ms` engine), Warm P95 `1947.2 ms`, Max Peak RSS **`203.3 MB`**.
- **Root-Cause Confirmation (`DEFECT-003`):** Single isolated CLI invocations stay bounded at `195–203 MB` RSS; the `564.6 MB` peak RSS in `eval-held-out.ts` is in-process V8 arena accumulation across 26 sequential `runAnalysis()` calls creating fresh `DocumentRegistry` instances in one Node process.

---

## 5. Final Strategic Pivot Validation — Option B (CI/PR Dependency Integrity Guard: **`NO-GO`**)

> Full frozen evidence (`0` live inference calls, frozen `0.1.0-poc.0` unmodified):
> - Frozen 36-case manifest: `benchmarks/pivot-option-b/cases-manifest.json` (SHA-256 `77e510e61442df78c14da1bf85ef2b844db5082d9c96dc175c7c716cab2d9734`, `VERIFIED_INTACT`)
> - Historical Results (preserved unmodified): `benchmarks/pivot-option-b/option-b-results.json`
> - Repaired Reproducible Runner: `benchmarks/pivot-option-b/run-option-b-eval.mjs` (writes to `benchmarks/pivot-option-b/generated/option-b-reproduced.json` with exact F1, Wilson 95% CIs, Treatment `C+`, and McNemar test)
> - Decision & Research Archive: `docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md`, `docs/RESEARCH_ARCHIVE.md`

| System (`n=36`: `20` Violations, `16` Clean Controls) | TP | FP | FN | TN | Precision (Wilson 95% CI) | Recall (Wilson 95% CI) | Exact F1 | Avg Runtime |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline A (`tsc` + full-repo typed ESLint)** | `10` | `5` | `10` | `11` | `66.67%` `[41.7, 84.8]` | `50.00%` `[29.9, 70.1]` | `57.14%` | `3,863.0 ms` |
| **Baseline B (Diff-ESLint + incumbent dep/lockfile/tsconfig CI)** | `20` | `3` | `0` | `13` | `86.96%` `[67.9, 95.5]` | `100.00%` `[83.9, 100.0]` | **`93.02%`** | `4,138.9 ms` |
| **Baseline B+ (Baseline B + native `tsc --showConfig` diff)** | **`20`** | **`1`** | **`0`** | **`15`** | **`95.24%`** `[77.3, 99.2]` | **`100.00%`** `[83.9, 100.0]` | **`97.56%`** | `4,138.9 ms` |
| **VersionGuard Frozen CLI (`--strict-policy`, `0.1.0-poc.0`)** | `16` | `1` | `4` | `15` | `94.12%` `[73.0, 99.0]` | `80.00%` `[58.4, 91.9]` | `86.49%` | `2,048.9 ms` |
| **VersionGuard Frozen (Severity-Aware JSON consumer)** | `19` | `0` | `1` | `16` | `100.00%` `[83.2, 100.0]` | `95.00%` `[76.4, 99.1]` | `97.44%` | `2,048.9 ms` |
| **Treatment C (`Baseline B ∪ VersionGuard Frozen CLI`)** | `20` | `4` | `0` | `12` | `83.33%` `[64.1, 93.3]` | `100.00%` `[83.9, 100.0]` | `90.91%` | `6,187.8 ms` |
| **Treatment C+ (`Baseline B+ ∪ VersionGuard Frozen CLI`)** | `20` | `2` | `0` | `14` | `90.91%` `[72.2, 97.5]` | `100.00%` `[83.9, 100.0]` | `95.24%` | `6,187.8 ms` |

- **Option B Verdict:** **`NO-GO`** — Existing incumbent tools (`Baseline B+`) already achieve `95.24%` Precision, `100.00%` Recall, and `97.56%` F1 without requiring a custom compiler wrapper. Frozen VersionGuard CLI (`0.1.0-poc.0`) failed both `>= 95%` Precision (`94.12%`, FP on legitimate upgrade `OPTB-01`) and `>= 90%` Recall (`80.00%`, FN on `OPTB-06/07` drift, `OPTB-13` parent `tsconfig.base.json` weakening, `OPTB-34` deprecated warning). Both `Treatment C` and `Treatment C+` add `0` TP, `+1` FP, and `+2,048.9 ms` (`+49.5%`) runtime overhead. *(Statistical note: Exact two-sided McNemar `Baseline B+` vs frozen `VG CLI` is `p = 0.21875`, non-significant at `n = 36`; Baseline B exact unrounded F1 is `93.02%`, corrected from `93.03%`.)*

---

## 6. Known Engineering Defect Ledger (Frozen `0.1.0-poc.0` vs Isolated Remediation Track `0.1.1-poc.0`)
Because the research archive preserves `versionguard@0.1.0-poc.0` (`src/` and `dist/`) byte-for-byte unmodified to maintain SHA-256 parity with all historical runs, the defects below remain intentionally unpatched inside `v0.1.1-research`, while engineering fixes and regression tests were independently verified on the isolated `remediation/post-audit-0.1.1-poc` branch (see [`REMEDIATION_TRACKER.md`](../REMEDIATION_TRACKER.md)):

1. **`DEFECT-001` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0`):** `V2-16` `.passthrough()` emits both `VG-ZOD-012` and generic `VG-COMPAT-DEP` at the same site.
2. **`DEFECT-002` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0`):** `V2-05` TypeScript `TS2769` stops after reporting the first excess property (`required_error`) before reporting `invalid_type_error`.
3. **`DEFECT-003` (`DIAGNOSED / OPEN`):** Sequential in-process `eval-held-out.ts` accumulates `564.6 MB` RSS; isolated single CLI runs stay within `195–203 MB` RSS.
4. **`DEFECT-004` (`OPEN` — Permanent Dataset Property):** `held-out-v2` (`n=26`) was authored in the same development context as the 12 Zod rules.
5. **`DEFECT-005` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0`):** Automated security tests lacked symlink, circular symlink (`ELOOP`), Windows junction, external `tsconfig` `extends`, and `.git/config` `diff.external` injection cases.
6. **`DEFECT-006` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0`):** Automated semantic tests lacked `@types/*` runtime-vs-declaration separation, `TS2305`, and lockfile-drift cases.
7. **`DEFECT-007` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0`):** Automated tests lacked an actual child-process kill assertion verifying `runNodeScriptWithHardTimeout` terminates runaway processes cleanly with `TIMEOUT_EXCEEDED`.
8. **`DEFECT-008` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0`):** Automated CLI lifecycle tests lacked subprocess tests for `init`, `uninstall`, and existing-hook preservation.
9. **`DEFECT-009` (`OPEN` in frozen `0.1.0-poc.0`; `FIXED` in `0.1.1-poc.0` — Clarified Scope):** In frozen `src/policy/policy-engine.ts` and `src/policy/git-baseline.ts`, direct Node API callers passing an uncanonicalized Windows DOS 8.3 short path (e.g., `RUNNER~1` from `os.tmpdir()`) hit a `path.relative` mismatch against Git's long path (`runneradmin`). The CLI (`runAnalysis` via `inspectWorkspace`/`SandboxedFs`) already canonicalizes `projectRoot`.
10. **Post-Audit Security & Policy Defects (`VG-AUD-004`–`VG-AUD-010`, `016`, `017`, `021`, `023`, `028`–`030`):** Documented transparently in [`SECURITY.md`](../SECURITY.md) and [`REMEDIATION_TRACKER.md`](../REMEDIATION_TRACKER.md); preserved unmodified in frozen `0.1.0-poc.0` and patched + regression-tested in isolated `0.1.1-poc.0`.
