# VersionGuard — Post-Audit Research Corrections & Statistical Errata (`v0.1.1-research`)

- **Edition:** `v0.1.1-research` (correcting presentation, analysis scripts, and statistical reporting for `v0.1.0-research`)
- **Historical Baseline Preserved Untouched:** Commit `06c239820f198e4fbd4f35ed048c4f1e2d54e30e`, release tag `v0.1.0-research`, frozen evaluated engine `versionguard@0.1.0-poc.0` (`src/`, `dist/`, `bin/`, `src/rules/`, `package.json`, `SKILL.md`), sealed datasets (`held-out`, `held-out-v2`), original protocols, and raw benchmark JSON files (`codex-pilot-results.json`, `codex-formal-v1.2.1-results.json`, `codex-gate3-analysis.json`, `option-b-results.json`, `cases-manifest.json`).
- **Trigger:** Independent audit (`30` findings: `0` Critical, `5` High, `10` Medium, `12` Low, `3` Optional); summarized publicly in [INDEPENDENT_AUDIT_SUMMARY.md](INDEPENDENT_AUDIT_SUMMARY.md) and tracked in full in [../REMEDIATION_TRACKER.md](../REMEDIATION_TRACKER.md).

---

## 1. Correction of Primary Scientific Conclusions (`VG-AUD-001`, `VG-AUD-012`)

### What Was Overstated in `v0.1.0-research`
Several sections of `v0.1.0-research` (`ADR-011`, `VALIDATION_REPORT.md` §3, `README.md`) stated that the primary product hypothesis was **"falsified"** based on the 39 live Docker Codex runs.

### Scientifically Defensible Conclusion (Adopted in `v0.1.1-research`)
1. **Inconclusive Under a Zero-Error Ceiling Effect — Neither Proven Nor Falsified:**
   - Across `20` formal baseline runs (`Groups A + B`, `T01`–`T10`, `gpt-6.2-sol`, `reasoning_effort = "medium"`), `0` Zod API errors and `0` policy violations occurred.
   - Relative repair-loop reduction versus Group A and Group B is therefore **`0 / 0` (mathematically undefined)** rather than `< 10%` or a disproof of diagnostic effectiveness.
   - Group C task success (`10/10`) did not regress relative to Group B (`9/10`).
2. **Absence of Delivered Corrective Treatment (`Hook Invocation` ≠ `Diagnostic Delivery`):**
   - Although the managed `PostToolUse` hook invoked `11` times across the `10` formal Group C runs (confirming runtime wiring and `0` false positives), **`vgDiagnosticDelivered = 0 / 10` (`hookAdvisoriesTotal = 0`)**.
   - Because no corrective diagnostic was ever delivered to the model during a formal run, the live experiment **never tested** whether VersionGuard advisories help an agent recover once a compatibility error actually occurs.
3. **Task Difficulty & Prompt-Induced Ceiling (`VG-AUD-012`):**
   - All `10` live tasks (`T01`–`T10`) were compact single-module TypeScript/Zod tasks (`1`–`3` files), targeting a library (`zod@4`) released prior to late-2026 training cutoffs.
   - Shared `AGENTS.md` instructions across **all** groups (including Group A) explicitly prohibited modifying `package.json` and adding `as any`/`@ts-ignore`/`@ts-nocheck`, and task prompts explicitly requested *"non-deprecated Zod APIs"* (`T01`, `T03`) or *"without deprecated object helpers"* (`T04`). No live policy violations were seeded. Consequently, policy-violation avoidance could not discriminate between groups.
4. **Early Stopping & Business Decision vs. Scientific Conclusion:**
   - Stopping after Wave 1 (`30 / 90` formal runs; `39 / 99` total attempts) was a **prudent resource/business decision** to avoid spending `60` quota runs under a `0 / 20` formal error ceiling — not a pre-registered quantitative futility stopping rule.
   - The historical **Gate 3 `NO-GO`** business decision (halting further product investment in this setting due to zero observed benefit alongside measurable latency and memory overhead) is **retained unchanged as a historical business decision**, cleanly separated from the scientific finding (**`INCONCLUSIVE_ZERO_ERROR_BASELINE` / `NO_GO_INSUFFICIENT_EVIDENCE`**).
   - VersionGuard has **not** demonstrated effectiveness in live coding-agent runs.

---

## 2. Transparency on Post-Hoc Build/Repair Reclassification (`VG-AUD-003`)

In `v0.1.0-research`, `README.md` and `assets/benchmark-agent-runtime.svg` displayed only the post-hoc reclassified counts (`0` failed builds / `0` repair attempts) without displaying the raw harness-recorded counts side-by-side.

### Side-by-Side Recorded vs. Reclassified Formal Wave 1 Metrics (`n = 30`)

| Metric (`v1.2.1` Formal Wave 1) | Group A (`n = 10`) | Group B (`n = 10`) | Group C (`n = 10`) | Notes |
|---|---:|---:|---:|---|
| **Harness-Recorded Failed Builds** | `0` | `1` (`F27-T09-R1-B`) | `2` (`F21-T07-R1-C`, `F30-T10-R1-C`) | From `codex-formal-v1.2.1-results.json` |
| **Harness-Recorded Repair Attempts** | `0` | `1` | `2` | From `codex-formal-v1.2.1-results.json` |
| **Harness-Recorded First-Attempt Success** | `10 / 10` | `8 / 10` | `8 / 10` | From `codex-formal-v1.2.1-results.json` |
| **Reclassified Failed Builds (Sanitized Evidence)** | `0` | `0` | `0` | See sanitized command excerpts below |
| **Reclassified Repair Attempts (Sanitized Evidence)** | `0` | `0` | `0` | See sanitized command excerpts below |
| **Reclassified First-Attempt Success** | `10 / 10` | `9 / 10` | `10 / 10` | `F11-T04-R1-B` failed non-API acceptance test |

**Reclassification Rule & Sanitized Evidence:** The original harness regex matched the substring `eslint` inside `cat eslint.config.mjs && rg ...` commands whose trailing `rg` exited non-zero (`1` = no matches, `2` = missing file path). Zero actual `tsc`, `eslint`, `vitest`, `npm test`, or `node --test` commands exited non-zero across all `30` formal runs. Complete sanitized container command lines and exit codes (zero private data) are now published in [../benchmarks/results/reclassification-evidence-sanitized.json](../benchmarks/results/reclassification-evidence-sanitized.json). Note that full unredacted container transcripts remain excluded per `AMEND-009`, so independent verification beyond those sanitized command excerpts requires re-running the Docker harness.

For the separate **Exploratory Pilot (`v1.2.0`, `n = 9`)**, Group C recorded `3` `repairAttempts` and `3` `vgDiagnosticDelivered` (`0` failed builds, `0` diagnostics) due to the documented v1.2.0 substring collision (`P03`, `P05`, `P07`).

---

## 3. Corrected Statistical Reporting & Confounding Disclosures (`VG-AUD-011`, `VG-AUD-014`, `VG-AUD-025`, `VG-AUD-027`)

### 3.1 Full Live Agent Resource Breakdown (`v1.2.1` Formal Wave 1, `n = 30`)

| Metric | Group A (`n = 10`) | Group B (`n = 10`) | Group C (`n = 10`) | `C − B` Delta / Paired 95% CI (`df = 9`) |
|---|---:|---:|---:|---|
| **Mean Total Duration (SD / Median)** | `62.85 s` (`10.29` / `64.42 s`) | `65.74 s` (`12.82` / `62.60 s`) | `75.92 s` (`15.92` / `72.32 s`) | **`+10.17 s` (`+15.48%`)** · 95% CI `[+4.34, +16.01] s` (`8/10` > 0) |
| **Direct Hook Duration** | `0.00 s` | `0.00 s` | `10.01 s` (`13.14%` mean/run; `13.19%` ratio of means) | Residual `C − B − hook = +0.16 s` (within SD noise) |
| **Total Input Tokens (Mean / SD)** | `135,758` (`27,031`) | `137,429` (`31,288`) | `159,369` (`54,243`) | `+21,940` (`+15.96%`) · **95% CI `[−1,128, +45,007]` (includes 0; n.s.)** |
| **Cached Input Tokens (Mean)** | `122,445` | `124,365` | `148,774` | **`+24,409` (`+19.63%`)** (accounts for 100%+ of total input increase) |
| **Uncached Input Tokens (Mean)** | `13,313` | `13,065` | `10,595` | **`−2,470` (`−18.91%`)** · 95% CI `[−8,932, +3,992]` (n.s.) |
| **Output Tokens (Mean)** | `1,046` | `1,193` | `1,220` | `+27.8` (`+2.33%`) · 95% CI `[−126.5, +182.1]` (n.s.) |
| **Container Peak Memory (Mean)** | `488.90 MB` | `715.56 MB` | `919.81 MB` | `+204.25 MB` |
| **Host Free RAM Before Run (Min / Max)** | `0.23 / 2.05 GB` | `0.43 / 1.61 GB` | `0.32 / 1.81 GB` | Severe host memory pressure (`0.23–2.05 GB` free, mean `0.83 GB` for `2 GB` containers) |
| **Actual Monetary Cost (USD)** | Unavailable | Unavailable | Unavailable | ChatGPT subscription quota; token counts are **not** equated to USD cost |

- **Environmental Confounding Warning (`VG-AUD-011`):** Host free RAM prior to launching 2 GB Docker containers dropped as low as `0.23 GB` (range `0.23–2.05 GB`, mean `0.83 GB`; per-group minimums A `0.23 GB`, B `0.43 GB`, C `0.32 GB`), and individual Group C hook invocations took `5.6–19.3 s` (compared to `0.7–1.1 s` standalone Linux CLI runs). Measured wall-clock and hook durations reflect real container/NTFS/host-memory overhead during execution and cannot cleanly isolate intrinsic engine latency from host contention.
- **Clopper-Pearson Zero-Error Bounds (`VG-AUD-025`):**
  - Formal baseline only (`0 / 20`): **one-sided** 95% upper bound = **`13.91%`**; **two-sided** 95% CI upper bound = **`16.84%`**.
  - All formal runs (`0 / 30` API/policy errors): one-sided 95% upper bound = `9.50%`; two-sided = `11.57%`.
  - Earlier `v0.1.0-research` text cited `10.88%` (`n = 26`, pooling `6` pilot `v1.2.0` baseline runs with `20` formal `v1.2.1` runs); in `v0.1.1-research`, pilot and formal batches are never pooled into a single Clopper-Pearson bound.
- **Zod Inspection Definition (`VG-AUD-027`):**
  - Across `30` formal runs: **`21 / 30` (`70.0%`: `A 7, B 9, C 5`)** explicitly read `*.d.ts` files inside `node_modules/zod`, **`23 / 30` (`76.7%`: `A 7, B 9, C 7`)** read any source/declaration/manifest file inside `node_modules/zod`, and **`24 / 30` (`80.0%`: `A 7, B 9, C 8`)** referenced `node_modules/zod` in a shell command (`F25-T09-R1-C` ran `ls node_modules/zod` only). Causal claims that the remaining runs relied on *"pretraining weights"* have been removed as unmeasured.

### 3.2 Option B CI/PR Corrections (`n = 36`, `VG-AUD-014`, `VG-AUD-025`)
- **Baseline B F1 Rounding:** Exact unrounded-intermediate F1 is **`93.02%`** (`2 × 20 / (2 × 20 + 3 + 0)`), correcting the `93.03%` artifact from rounding `P` and `R` before computing F1.
- **Unambiguous Treatment C Labeling:** Historical `treatmentC_baselineBPlusVersionGuard` actually evaluated **`Baseline B ∪ VG`** (`20 TP, 4 FP, 0 FN, 12 TN`, F1 **`90.91%`**). The remediated runner now reports both **`Treatment C (Baseline B ∪ VG)`** (`90.91%` F1) and **`Treatment C+ (Baseline B+ ∪ VG)`** (`20 TP, 2 FP, 0 FN, 14 TN`, F1 **`95.24%`**).
- **Confidence Intervals & Significance:** Frozen VG strict Recall = `80.00%` (Wilson 95% CI `[58.4%, 91.9%]`); Baseline B+ vs. Frozen VG strict McNemar exact two-sided **`p = 0.219`** (`5` vs. `1` discordant cases — not statistically significant at `α = 0.05`). The business `NO-GO` stands on the deterministic fact that VG added `0` True Positives above Baseline B (`0` unique TP) while adding `+1` FP and measurable latency (`+49.5%` on original host; `+30.2%` on an independent clean-room rerun — runtimes are host-dependent).
- **Freeze Scope Caveat:** `cases-manifest.sha256.json` froze case labels and expected verdicts, not the case-workspace generator code in `run-option-b-eval.mjs` (the remediated runner now hashes `run-option-b-eval.mjs` alongside the manifest). Both cases and incumbent baseline scripts were authored by the same maintainer.

### 3.3 Held-Out & Archive Integrity Corrections (`VG-AUD-013`, `VG-AUD-020`, `VG-AUD-025`)
- **`held-out-v1` (`fixtures/held-out`):** Historical failed metrics (`93.75% P, 83.33% R, 88.24% F1`) belonged to an earlier pre-fix PoC build that was not separately archived and are **`NOT_REPRODUCIBLE_FROM_CURRENT_FROZEN_ENGINE`**. Running the frozen `0.1.0-poc.0` engine against `fixtures/held-out` yields `94.74% P, 100.00% R, 97.30% F1` (`TP=18, FP=1, FN=0`, `Gate 2 FAIL` due to 1 v3 control FP on `HO-15`).
- **`held-out-v2` Abstention Denominator:** `1 / 24 = 4.17%` is per symbol decision (`23` resolved + `1` abstention); per case (`26` cases), the rate is `1 / 26 = 3.85%`.
- **Six Differing Fixture Files in `v0.1.0-research` (`VG-AUD-020`):** All 6 byte mismatches between the `v0.1.0-research` tarball/manifest and Git `06c2398` blobs were exclusively CRLF vs. LF line endings on `fixtures/_deps/zod-{3.24.4,3.25.76,4.6.7}/{package.json,package-lock.json}` (`+8` bytes per `package.json`, `+24` bytes per `package-lock.json`; identical LF-normalized SHA-256). All 6 files are normalized to LF for `v0.1.1-research`, and `scripts/audit-public-archive.mjs` now rejects CRLF fixture manifests.

---

## 4. Separation of Frozen Evaluated Engine (`0.1.0-poc.0`) vs. Engineering Remediation (`0.1.1-poc.0`)

- The frozen implementation **`versionguard@0.1.0-poc.0`** in this research archive remains **100% unmodified** (`--freeze-only`: `VERIFIED_INTACT`) so every historical measurement remains auditable against its exact evaluated SHA-256.
- All code and security fixes identified by the independent audit (`VG-AUD-004`–`010`, `016`, `017`, `021`, `023`, `024`, `028`–`030`, plus `DEFECT-001`, `DEFECT-002`, `DEFECT-009`) were implemented and verified separately on an isolated engineering branch (`engineering/0.1.1-poc`, version `0.1.1-poc.0`).
- **No historical benchmark result (`held-out-v2`, 39 live agent runs, or 36 CI/PR cases) is claimed for the remediated `0.1.1-poc.0` engine.**
