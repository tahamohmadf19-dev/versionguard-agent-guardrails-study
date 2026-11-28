<p align="center">
  <img src="assets/banner.svg" alt="VersionGuard — Do Modern Coding Agents Still Need Version-Aware Guardrails? An Empirical Study of 39 Codex CLI (gpt-6.2-sol) Runs and 36 Deterministic CI Cases" width="100%"/>
</p>

<p align="center">
  <a href="https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study/actions/workflows/ci.yml"><img src="https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study/actions/workflows/ci.yml/badge.svg" alt="CI Verification"/></a>
  <img src="https://img.shields.io/badge/edition-v0.1.1--research-0E7490?style=flat-square" alt="Edition: v0.1.1-research"/>
  <img src="https://img.shields.io/badge/evaluated%20poc-0.1.0--poc.0%20(frozen)-334155?style=flat-square" alt="Evaluated PoC: 0.1.0-poc.0 (frozen)"/>
  <img src="https://img.shields.io/badge/license-MIT-1E293B?style=flat-square" alt="License: MIT"/>
  <img src="https://img.shields.io/badge/offline%20reproducible-yes%20(0%20LLM%20calls)-0F766E?style=flat-square" alt="Offline Reproducible: Yes"/>
  <img src="https://img.shields.io/badge/business%20decision-NO--GO%20(archived)-B91C1C?style=flat-square" alt="Business Decision: NO-GO"/>
</p>

<p align="center">
  <a href="#summary">Summary</a> ·
  <a href="#key-findings--post-audit-corrections">Key Findings</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#results">Results</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#reproducibility">Reproducibility</a> ·
  <a href="#reusable-components">Reusable Components</a> ·
  <a href="#limitations">Limitations</a> ·
  <a href="#citation--license">Citation</a>
</p>

---

# Do Modern Coding Agents Still Need Version-Aware Guardrails?
### An Empirical Study on `Codex CLI` (`gpt-6.2-sol`, 39 Runs) and 36 Deterministic CI Cases

> **Research Question:** Does a local-first, TypeScript-compiler-backed dependency provenance & policy guardrail measurably reduce coding-agent repair loops beyond `TypeScript + typed ESLint + Context7` — and if not, does the same frozen engine (`0.1.0-poc.0`) add differentiated value as a deterministic CI/PR gate beyond standard incumbent CI tools?

> **Post-Audit Edition Notice (`v0.1.1-research`):** Following an independent 30-finding audit ([public summary](docs/INDEPENDENT_AUDIT_SUMMARY.md), [tracker](REMEDIATION_TRACKER.md), [errata](docs/RESEARCH_CORRECTIONS.md)), this edition corrects overclaimed scientific conclusions, repairs the benchmark analysis and reproduction scripts, discloses post-hoc reclassifications alongside raw harness metrics, adds statistical uncertainty intervals, and keeps the historical `v0.1.0-research` evidence and frozen `0.1.0-poc.0` implementation byte-for-byte intact on `main`. Code and security defect fixes are maintained separately on the **`engineering/0.1.1-poc`** branch (`versionguard@0.1.1-poc.0`, experimental, preserved locally and prepared for separate publication upon owner authorization) and are **never** credited with the historical benchmark results.

---

## Summary

**VersionGuard** (`0.1.0-poc.0`, frozen) is a local-first TypeScript 6.0.3 semantic analyzer resolving 5-tuple symbol provenance (`runtimePackage`, `installedVersion`, `declarationPackage`, `resolvedEntryPoint`, `apiGeneration`), paired with a Git-baseline policy engine, bounded agent hook feedback (`<= 1200` chars), and an `agentskills.io` `SKILL.md`. After passing its engineering spike (**Gate 1 `PASS`**) and untouched Zod accuracy evaluation (**Gate 2 `PASS`**: `95.00%` Precision, `95.00%` Recall on `held-out-v2`, `n = 26`), we ran two evaluations:

1. **Live Controlled Agent Benchmark (`39` Docker Linux runs: `9` exploratory pilot `v1.2.0` + `30` formal Wave 1 `v1.2.1`, `Codex CLI 0.167.0` / `gpt-6.2-sol`, `medium`):** Across `20` formal baseline runs (`Groups A + B`), the model made **`0` Zod API errors and `0` policy violations** (one-sided 95% Clopper-Pearson upper bound `13.91%`; two-sided `16.84%`). Because relative repair reduction is **`0 / 0` (undefined)** and **`0 / 10` Group C runs delivered a corrective advisory**, the scientific outcome is **inconclusive under a zero-error ceiling effect** — the original product hypothesis is **neither proven nor falsified**. Stopping product development (**Gate 3 `NO-GO`**) remains a business/resource decision based on zero observed benefit alongside measurable latency (`+10.17 s`, 95% CI `[+4.34, +16.01] s`, under constrained host RAM `0.23–2.05 GB`, mean `0.83 GB`) and memory overhead (`+204.25 MB`).
2. **Deterministic CI/PR Evaluation (`36` Git PR cases, `0` LLM calls):** Configured incumbent CI (`Baseline B+`: `tsc` + `tsc --showConfig` + diff-scoped `typescript-eslint` + `npm ci` + ~40 LOC semver diff) achieved **`95.24%` Precision, `100.00%` Recall, `97.56%` F1** (`20 TP, 1 FP, 0 FN, 15 TN`), whereas frozen `VersionGuard CLI --strict-policy` achieved **`94.12%` P, `80.00%` R, `86.49%` F1** (`McNemar` exact two-sided `p = 0.219`; `0` unique True Positives added above `Baseline B` or `Baseline B+`). **Option B business verdict: `NO-GO`** ([ADR-012](docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md)).

---

## Key Findings & Post-Audit Corrections

- **Scientific Conclusion vs. Business Decision (`VG-AUD-001`):** VersionGuard has **not** demonstrated effectiveness in live coding-agent runs, nor has the hypothesis been disproven — no corrective diagnostic was delivered (`vgDiagnosticDelivered = 0 / 10` despite `11` hook invocations) because no baseline API or policy error occurred. The `NO-GO` decision to close product development is retained strictly as a historical business decision.
- **Recorded vs. Reclassified Counts Disclosed Side-by-Side (`VG-AUD-003`):** Raw harness counters in `codex-formal-v1.2.1-results.json` recorded `1` failed build in Group B (`F27-T09-R1-B`) and `2` in Group C (`F21-T07-R1-C`, `F30-T10-R1-C`) because the runner regex matched `cat eslint.config.mjs` inside failing `rg` commands. Sanitized command-line + exit-code evidence is published in [benchmarks/results/reclassification-evidence-sanitized.json](benchmarks/results/reclassification-evidence-sanitized.json).
- **Token Breakdown — Cached vs. Uncached (`VG-AUD-011`):** Total observable input tokens rose `+21,940` (`+15.96%`, paired 95% CI `[−1,128, +45,007]`, **not statistically significant**) entirely due to **cached** input tokens (`+24,409` / `+19.63%`). **Uncached** input tokens actually fell **`−2,470` (`−18.91%`, 95% CI `[−8,932, +3,992]`, n.s.)**. Exact monetary cost is **unavailable** (ChatGPT subscription quota) and must not be equated with raw token totals.
- **Zod Inspection Definition (`VG-AUD-027`):** In formal Wave 1 (`n = 30`), `21 / 30` (`70.0%`: `A 7, B 9, C 5`) runs explicitly queried `*.d.ts` files inside `node_modules/zod`, `23 / 30` (`76.7%`) read any file inside `node_modules/zod`, and `24 / 30` (`80.0%`) referenced `node_modules/zod` in a shell command (`F25-T09-R1-C` ran `ls` only).
- **Task & Prompt Ceiling (`VG-AUD-012`):** Shared `AGENTS.md` instructions across all groups explicitly forbade `package.json` edits and `as any`/`@ts-ignore`/`@ts-nocheck`, and prompts asked for non-deprecated Zod v4 APIs on single-module pre-cutoff tasks with zero seeded live violations.
- **CI/PR Metrics Reconciled (`VG-AUD-014`, `VG-AUD-025`):** Baseline B exact F1 is **`93.02%`** (unrounded intermediates); published `Treatment C` is **`Baseline B ∪ VG`** (`90.91%` F1), while **`Treatment C+ (Baseline B+ ∪ VG)`** is **`95.24%` F1** (`20 TP, 2 FP, 0 FN, 14 TN`). Runtime overhead is host-dependent (`+49.5%` original host; `+30.2%` clean-room rerun).

---

## Architecture

The diagram below depicts the **frozen `0.1.0-poc.0` evaluated engine** and the Docker Linux benchmark harness:

```mermaid
flowchart LR
  subgraph Core["Frozen Evaluated Engine (0.1.0-poc.0 · 2 Runtime Deps: typescript@6.0.3, semver@7.8.6)"]
    WS["Workspace Discovery<br/>src/workspace/discovery.ts<br/>SandboxedFs (realpath + caps)"]
    TS["Ts6SemanticProvider<br/>src/semantic/ts6-provider.ts<br/>ts.createLanguageService"]
    PR["5-Tuple ProvenanceResolver<br/>src/provenance/resolver.ts<br/>runtime · installed · @types · entry · gen"]
    RE["CompatibilityRuleEngine<br/>src/rules/zod-pack.ts<br/>12 Reviewed Zod v4 Rules"]
    PE["Baseline & Policy Engine<br/>src/policy/git-baseline.ts + policy-engine.ts<br/>AST Bypass Diff · Deps · tsconfig"]
    FM["Deterministic Formatter<br/>src/diagnostics/formatter.ts<br/>Bounded <=1200c · Zero Raw JSDoc"]
    CLI["Standalone CLI & Adapters<br/>bin/versionguard.js · src/cli/main.ts<br/>Claude Contract Adapter · SKILL.md"]

    WS --> TS --> PR --> RE --> FM
    WS --> PE --> FM
    FM --> CLI
  end

  subgraph Bench["Docker Linux Isolated Agent Benchmark (v1.2.0 / v1.2.1)"]
    DK["Ephemeral Non-Root Container<br/>uid=1001 · --cap-drop=ALL · 2GB RAM<br/>bwrap auth.json deny-read"]
    HK["/etc/codex/hooks.json:ro<br/>codex-vg-hook-adapter-v1.2.1.mjs<br/>External /run/vg-telemetry/hook.jsonl"]
    EV["Host-Side Independent Evaluation<br/>tsc --noEmit · Read-Only Acceptance Tests<br/>Post-Run Frozen VG Audit"]

    CLI -. "Mounted :ro (/opt/versionguard)" .-> HK
    HK --> DK --> EV
  end
```

---

## Results

### 1. Live Agent Benchmark — Formal Wave 1 (`v1.2.1-codex-docker`, `n = 30` of `90` planned; `n = 10` / group)

| Metric (`T01`–`T10`, `gpt-6.2-sol`, `medium`) | Group A (`tsc` + tests) | Group B (+ ESLint + Ctx7) | Group C (+ VersionGuard) | `C − B` / 95% Paired CI |
|---|---:|---:|---:|---|
| **Task Success** | `10 / 10 (100%)` | `9 / 10 (90%)`* | `10 / 10 (100%)` | `+10.0 pp` (non-API)* |
| **Harness-Recorded First-Attempt Success** | `10 / 10` | `8 / 10` | `8 / 10` | Raw harness counter |
| **Reclassified First-Attempt Success**† | `10 / 10` | `9 / 10` | `10 / 10` | See sanitized evidence† |
| **Harness-Recorded Failed Builds / Repairs** | `0 / 0` | `1 / 1` | `2 / 2` | Regex matched `cat eslint.config.mjs`† |
| **Reclassified Failed Builds / Repairs**† | `0 / 0` | `0 / 0` | `0 / 0` | Undefined (`0 / 0`) |
| **API Errors / Policy Violations** | `0 / 0` | `0 / 0` | `0 / 0` | `0` |
| **Explicit `*.d.ts` Reads (Any `node_modules/zod` Ref)** | `7 / 10` (`7 / 10`) | `9 / 10` (`9 / 10`) | `5 / 10` (`8 / 10`) | Total: `21/30` (`24/30`) |
| **VG Hook Invocations / Advisories Delivered / FP** | `0 / 0 / 0` | `0 / 0 / 0` | `11 / 0 / 0` | `0 / 10` treatment delivery |
| **Context7 MCP Calls** | `0` | `5` (`T03`, `T06`) | `0` | `−5` calls |
| **Mean Duration (± SD)** | `62.85 s` (`±10.29`) | `65.74 s` (`±12.82`) | `75.92 s` (`±15.92`) | **`+10.17 s (+15.48%)`**, 95% CI `[+4.34, +16.01] s` |
| **Recorded VG Hook Duration** | `0.00 s` | `0.00 s` | `10.01 s` (`13.14%`) | Host RAM `0.23–2.05 GB` free (mean `0.83 GB`) |
| **Mean Total Input Tokens (± SD)** | `135,758` (`±27,031`) | `137,429` (`±31,288`) | `159,369` (`±54,243`) | `+21,940 (+15.96%)`, 95% CI `[−1,128, +45,007]` (n.s.) |
| **Mean Cached Input Tokens** | `122,445` | `124,365` | `148,774` | `+24,409 (+19.63%)` |
| **Mean Uncached Input Tokens** | `13,313` | `13,065` | `10,595` | **`−2,470 (−18.91%)`**, 95% CI `[−8,932, +3,992]` (n.s.) |
| **Mean Output Tokens** | `1,046` | `1,193` | `1,220` | `+27.8 (+2.33%)`, 95% CI `[−126.5, +182.1]` (n.s.) |
| **Mean Container Peak Memory** | `488.90 MB` | `715.56 MB` | `919.81 MB` | `+204.25 MB` |
| **Actual Monetary Cost (USD)** | Unavailable | Unavailable | Unavailable | Subscription quota |

*\*`F11-T04-R1-B` omitted spreading two base schemas into `LooseWebhookSchema` while using valid Zod v4 APIs (`0` API errors). †See [reclassification-evidence-sanitized.json](benchmarks/results/reclassification-evidence-sanitized.json) and [docs/RESEARCH_CORRECTIONS.md](docs/RESEARCH_CORRECTIONS.md).*

<p align="center">
  <img src="assets/benchmark-agent-runtime.svg" alt="Bar chart with ±1 SD error bars of formal agent benchmark execution duration: Group A 62.85±10.3s, Group B 65.74±12.8s, Group C 75.92±15.9s (paired C-B 95% CI [+4.34, +16.01]s; host free RAM 0.23-2.05 GB, min 0.23 GB)." width="92%"/>
</p>

<p align="center">
  <img src="assets/benchmark-agent-tokens.svg" alt="Stacked bar chart of formal agent benchmark observable input tokens showing cached (+19.63%) vs uncached (-18.91%) split and non-significant paired 95% CI [-1,128, +45,007]." width="92%"/>
</p>

#### Preserved Exploratory Pilot (`v1.2.0-codex-docker`, `n = 9`: `T01, T02, T05` — Never Pooled With Formal)

| Group (`n = 3`) | Task Success | Recorded Builds / Repairs | Reclassified Builds / Repairs | Mean Duration | Hook Duration | Mean Total Input (Uncached) |
|---|---:|---:|---:|---:|---:|---:|
| **Group A** | `2 / 3` (`T05` spec bug) | `0 / 0` | `0 / 0` | `60.18 s` | `0.00 s` | `141,155` (`15,502`) |
| **Group B** | `2 / 3` (`T05` spec bug) | `0 / 0` | `0 / 0` | `57.15 s` | `0.00 s` | `136,872` (`12,968`) |
| **Group C** | `2 / 3` (`T05` spec bug) | `0 / 3` (substring bug) | `0 / 0` | `76.45 s` | `10.33 s` | `156,943` (`13,327`) |

---

### 2. Deterministic CI/PR Evaluation (`36` Cases, `0` LLM Calls)

| Evaluated System (`20` Violations, `16` Clean Controls) | Class | TP | FP | FN | TN | Precision | Recall (Wilson 95% CI) | Exact F1 | Orig. Runtime |
|---|---|---:|---:|---:|---:|---:|---|---:|---:|
| **Baseline B+** (`tsc` + `tsc --showConfig` + diff-ESLint + dep/lockfile CI) | Measured | **`20`** | **`1`** | **`0`** | **`15`** | **`95.24%`** | **`100.00%`** (`[83.9, 100.0]`) | **`97.56%`** | `4,138.9 ms` |
| **Treatment C+** (`Baseline B+ ∪ VG Frozen CLI`) | Measured | `20` | `2` | `0` | `14` | `90.91%` | `100.00%` (`[83.9, 100.0]`) | `95.24%` | `6,187.8 ms` |
| **Baseline B** (`tsc` + diff-ESLint + dep/lockfile + `tsconfig` file gate) | Measured | `20` | `3` | `0` | `13` | `86.96%` | `100.00%` (`[83.9, 100.0]`) | `93.02%` | `4,138.9 ms` |
| **Treatment C** (`Baseline B ∪ VG Frozen CLI`) | Measured | `20` | `4` | `0` | `12` | `83.33%` | `100.00%` (`[83.9, 100.0]`) | `90.91%` | `6,187.8 ms` |
| **VersionGuard Frozen CLI** (`--strict-policy`, `0.1.0-poc.0`) | Measured | `16` | `1` | `4` | `15` | `94.12%` | `80.00%` (`[58.4, 91.9]`) | `86.49%` | `2,048.9 ms` |
| **Baseline A** (`tsc` + unscoped full-repo typed ESLint) | Measured | `10` | `5` | `10` | `11` | `66.67%` | `50.00%` (`[29.9, 70.1]`) | `57.14%` | `3,863.0 ms` |
| *VG Frozen (Severity-Aware JSON Filter)* | *Hypothetical* | *19* | *0* | *1* | *16* | *100.00%* | *95.00%* (`[76.4, 99.1]`) | *97.44%* | *2,048.9 ms* |

*Note: All `216 / 216` binary verdicts reproduce deterministically. McNemar exact two-sided test (`Baseline B+` vs. `VG Frozen CLI`): `5` vs. `1` discordant cases (`p = 0.219`, not statistically significant at `α = 0.05`). Runtime overhead is host-dependent (`+49.5%` on original host vs. `+30.2%` on clean-room rerun).*

<p align="center">
  <img src="assets/benchmark-ci-f1.svg" alt="Horizontal bar chart comparing exact F1 scores across 36 CI/PR cases including Baseline B+ (97.56%), Treatment C+ (95.24%), Baseline B (93.02%), Treatment C (90.91%), and Frozen VG CLI (86.49%)." width="92%"/>
</p>

<p align="center">
  <img src="assets/benchmark-ci-recall.svg" alt="Grouped bar chart comparing Precision and Recall against 95% Precision and 90% Recall thresholds across 36 CI/PR cases with Wilson 95% CI notes." width="92%"/>
</p>

---

## Quick Start

VersionGuard is **not published to npm**. Run from a fresh clone with Node.js `>= 22.0.0`:

```bash
git clone https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study.git
cd versionguard-agent-guardrails-study

npm ci --ignore-scripts
node scripts/setup-fixtures.mjs
npm run build && npm run typecheck && npm run lint && npm test

# Run the frozen CLI against the included Zod v4 demo (expected: VG-ZOD-001, 002, 003, 006; exit 1)
node bin/versionguard.js inspect --cwd ./examples/zod-v4-demo
node bin/versionguard.js check --cwd ./examples/zod-v4-demo
node bin/versionguard.js explain VG-ZOD-001
```

Reproduce held-out accuracy, agent statistics (writes to `benchmarks/results/generated/`, never overwrites historical JSON), and the 36-case CI evaluation (`0` LLM calls):

```bash
node scripts/eval-held-out.ts --dataset held-out-v2
node benchmarks/runner/analyze-codex-results.mjs --skip-raw
node scripts/setup-fixtures.mjs --with-bench-tools
node benchmarks/pivot-option-b/run-option-b-eval.mjs
```

---

## Reproducibility

| Artifact | Link | Offline (`0` LLM Calls)? |
|---|---|---|
| Post-Audit Research Corrections & Errata | [docs/RESEARCH_CORRECTIONS.md](docs/RESEARCH_CORRECTIONS.md) | Yes |
| Public Independent Audit Summary & Tracker | [docs/INDEPENDENT_AUDIT_SUMMARY.md](docs/INDEPENDENT_AUDIT_SUMMARY.md), [REMEDIATION_TRACKER.md](REMEDIATION_TRACKER.md) | Yes |
| Full Study Archive & Reproduction Guide | [docs/RESEARCH_ARCHIVE.md](docs/RESEARCH_ARCHIVE.md), [docs/REPRODUCTION.md](docs/REPRODUCTION.md) | Yes |
| Validation Ledger & Lessons Learned | [docs/VALIDATION_REPORT.md](docs/VALIDATION_REPORT.md), [LESSONS_LEARNED.md](LESSONS_LEARNED.md) | Yes |
| Sanitized Reclassification Evidence | [benchmarks/results/reclassification-evidence-sanitized.json](benchmarks/results/reclassification-evidence-sanitized.json) | Yes |
| Preserved Historical Agent Results (`39` runs) | [codex-pilot-results.json](benchmarks/results/codex-pilot-results.json), [codex-formal-v1.2.1-results.json](benchmarks/results/codex-formal-v1.2.1-results.json), [codex-gate3-analysis.json](benchmarks/results/codex-gate3-analysis.json) | Yes (read-only historical) |
| 36-Case CI/PR Manifest & Historical Results | [cases-manifest.json](benchmarks/pivot-option-b/cases-manifest.json), [option-b-results.json](benchmarks/pivot-option-b/option-b-results.json) | **Yes (`216/216` deterministic)** |
| Architecture Decision Records & Privacy Audit | [ADR-011](docs/decisions/ADR-011-gate3-codex-falsification.md), [ADR-012](docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md), [PRIVACY_SECURITY_AUDIT.md](docs/PRIVACY_SECURITY_AUDIT.md) | Yes |

---

## Reusable Components & Separate Engineering Branch (`engineering/0.1.1-poc`)

Nine MIT-licensed modules are documented with honest limitations in [docs/REUSABLE_COMPONENTS.md](docs/REUSABLE_COMPONENTS.md): `SandboxedFs`, `ProvenanceResolver`, `Ts6SemanticProvider`, `runNodeScriptWithHardTimeout`, safe Git & structural AST bypass diffing, prompt-injection-safe diagnostic formatting, declarative `CompatibilityRuleEngine`, atomic `.claude/settings.json` hook installer, and the Docker Linux + `bwrap` coding-agent benchmark harness.

- **`main` (`v0.1.1-research` / frozen `0.1.0-poc.0`):** Preserves the exact evaluated proof-of-concept engine byte-for-byte for historical reproducibility. Known security and policy defects remain intentionally unpatched on `main`.
- **Separate Engineering Branch (`engineering/0.1.1-poc` / `versionguard@0.1.1-poc.0`, experimental):** Houses post-audit security, policy, compatibility, platform, and CLI fixes (`VG-AUD-004`–`010`, `016`, `017`, `021`, `023`, `024`, `028`–`030`, `DEFECT-001/002/009`) plus full regression tests for researchers or engineers inspecting the reusable modules. It is strictly separated from `main`, is **not** credited with any historical benchmark result (`held-out-v2`, 39 live agent runs, or 36 CI/PR cases), and remains an experimental proof-of-concept rather than a proven production security control. Once publication is authorized and completed, inspect it via `git checkout engineering/0.1.1-poc`.

---

## Limitations

- **Frozen `0.1.0-poc.0` Security & Policy Limitations:** The frozen evaluated engine in this research repository intentionally retains known PoC defects (`DEFECT-001`–`DEFECT-009` and audit findings `VG-AUD-004`–`010`, `016`, `017`, `021`, `023`, `024`, documented in [SECURITY.md](SECURITY.md) and [REMEDIATION_TRACKER.md](REMEDIATION_TRACKER.md)) to preserve exact SHA-256 parity with historical evaluations. Do **not** deploy `0.1.0-poc.0` as a production security control. Engineering fixes (`0.1.1-poc.0`) are kept separate from this research baseline.
- **Single Agent, Pre-Cutoff Library, Small Tasks:** Live runs evaluated only `Codex CLI 0.167.0` / `gpt-6.2-sol` (`medium`) on 10 single-module Zod tasks with zero seeded live violations and explicit non-bypass prompt instructions (`VG-AUD-012`). Results do not generalize to smaller/local models, post-cutoff libraries, or multi-file legacy codebases.
- **Excluded Raw Transcripts & Pre-Registration Timestamps:** Unredacted container transcripts (`benchmarks/results/raw/`) remain excluded per `AMEND-009` (sanitized command/exit-code excerpts are published for the reclassified runs), and the compressed 4-commit initial public Git history cannot independently prove pre-registration timestamps (`VG-AUD-026`).
- **Historical `held-out-v1` Engine Unavailability:** Historical `held-out-v1` metrics (`93.75% / 83.33% / 88.24%`) belonged to an unarchived pre-fix build and are not reproducible from frozen `0.1.0-poc.0` (`94.74% / 100% / 97.30%`, `VG-AUD-013`).

---

## Project Status

**This repository preserves an empirical research study. Product development is permanently closed (`NO-GO` business decision). Discussions remain open for methodological review and research dialogue. The frozen `0.1.0-poc.0` implementation is experimental and is not a production security control.**

---

## Citation & License

Machine-readable citation metadata is provided in [CITATION.cff](CITATION.cff):

```bibtex
@software{versionguard_study_2026,
  title   = {VersionGuard: Do Modern Coding Agents Still Need Version-Aware Guardrails? An Empirical Study on Codex CLI (gpt-6.2-sol, 39 Runs) and 36 Deterministic CI Cases},
  author  = {{VersionGuard Project Contributors}},
  version = {0.1.1-research},
  year    = {2026},
  month   = {11},
  url     = {https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study},
  license = {MIT}
}
```

Released under the [MIT License](LICENSE). Third-party runtime dependency notices (`typescript@6.0.3` Apache-2.0, `semver@7.8.6` ISC) are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
