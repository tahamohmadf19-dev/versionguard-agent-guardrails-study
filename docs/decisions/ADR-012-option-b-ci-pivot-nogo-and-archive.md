# ADR-012 — Strategic Pivot Option B (CI/PR Dependency Integrity Guard) `NO-GO` & Final Archive Decision

- **Date:** 2026-11-27
- **Status:** Accepted (Final Project Stop — Archive as Honest Open-Source Research Artifact)
- **Evaluated Artifact:** Frozen `versionguard@0.1.0-poc.0` (zero engine rewrite, zero live LLM calls, all prior 39 Codex runs & freeze manifests preserved intact).

## 1. Decision Context
Following Gate 3 `NO-GO` (`ADR-011`) on the original AI-agent hook hypothesis, we conducted one final bounded strategic validation of **Option B**: repositioning VersionGuard as a deterministic, baseline-aware **Dependency Integrity Guard for CI and Pull Requests**.

## 2. Competitive & Offline Empirical Evidence
1. **Verified Incumbent Ecosystem:** Existing open-source CI tools already cover nearly the entire proposed scope:
   - `tsc --noEmit` + `tsc --showConfig` (removed APIs + effective inherited compiler flags)
   - `typescript-eslint` (`@typescript-eslint/no-explicit-any`, `ban-ts-comment`, `no-deprecated`) scoped via `eslint-plugin-diff` or `reviewdog` (`filter_mode: added`) and SonarQube "Clean as You Code"
   - `npm ci` / `npm ls` (lockfile-vs-installed parity), GitHub `actions/dependency-review-action`, `syncpack`, `dependency-cruiser`, and ~40 lines of semver manifest/lockfile diff script.
2. **36-Case Frozen Offline Evaluation (`benchmarks/pivot-option-b/option-b-results.json`, SHA-256 `77e510e6...`):**
   - **Baseline A (`tsc` + full ESLint):** `Precision 66.67%`, `Recall 50.00%`, `F1 57.14%` (`10 TP, 5 FP, 10 FN, 11 TN`).
   - **Baseline B (Diff-ESLint + standard incumbent CI dep/lockfile/tsconfig checks):** `Precision 86.96%`, `Recall 100.00%`, `F1 93.03%` (`20 TP, 3 FP, 0 FN, 13 TN`).
   - **Baseline B+ (Baseline B + ~15 LOC native `tsc --showConfig` diff):** **`Precision 95.24%`, `Recall 100.00%`, `F1 97.56%`** (`20 TP, 1 FP, 0 FN, 15 TN`).
   - **Frozen VersionGuard CLI (`--strict-policy`):** `Precision 94.12%`, `Recall 80.00%`, `F1 86.49%` (`16 TP, 1 FP, 4 FN, 15 TN`) — fails both `>= 95%` Precision (blocks legitimate upgrade `OPTB-01` via `VG-DEP-004`) and `>= 90%` Recall (misses `OPTB-06`/`07` drift, `OPTB-13` parent `tsconfig.base.json` weakening, `OPTB-34` deprecated warning).
   - **Treatment C (`Baseline B + VersionGuard CLI`):** `Precision 83.33%`, `Recall 100.00%`, `F1 90.91%` (`+0` TP, `+1` FP, `+2,048.9 ms / +49.5%` runtime overhead vs Baseline B).
   - **Hypothetical Severity-Aware VersionGuard JSON Consumer (`100.00%` P, `95.00%` R, `97.44%` F1):** Beats `Baseline B+` on only **1 edge case (`OPTB-27` Prettier wrap of pre-existing `as any`)** while losing to `Baseline B+` on **1 security-critical case (`OPTB-13` parent `tsconfig.base.json` weakening)**.

## 3. Decision: **`NO-GO` -> Archive & Move On**
Existing incumbent CI tools (`Baseline B+`) already provide **substantially equivalent or superior functionality (`97.56%` F1, `100%` Recall)** without introducing a custom compiler-wrapping tool or single-library rule maintenance burden.

**Final Recommendation:**
1. **Do NOT pursue additional product pivots** (no React 19 expansion, no rewrite, no spending the remaining 60 live Codex inference attempts).
2. **Archive VersionGuard cleanly** as an honest open-source empirical research artifact ([docs/RESEARCH_ARCHIVE.md](../RESEARCH_ARCHIVE.md): *"Do Modern Coding Agents Still Need Version-Aware Guardrails? A Controlled 39-Run Study"*), preserving the frozen `0.1.0-poc.0` engine, Docker benchmark harness, and both negative empirical evaluations transparently.
