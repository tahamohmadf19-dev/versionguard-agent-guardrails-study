<p align="center">
  <img src="assets/banner.svg" alt="VersionGuard — Do Modern Coding Agents Still Need Version-Aware Guardrails? An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases" width="100%"/>
</p>

<p align="center">
  <a href="https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study/actions/workflows/ci.yml"><img src="https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study/actions/workflows/ci.yml/badge.svg" alt="CI Verification"/></a>
  <img src="https://img.shields.io/badge/status-archived%20research%20artifact-0E7490?style=flat-square" alt="Status: Archived Research Artifact"/>
  <img src="https://img.shields.io/badge/frozen%20poc-0.1.0--poc.0-334155?style=flat-square" alt="Frozen PoC: 0.1.0-poc.0"/>
  <img src="https://img.shields.io/badge/license-MIT-1E293B?style=flat-square" alt="License: MIT"/>
  <img src="https://img.shields.io/badge/offline%20reproducible-yes%20(0%20LLM%20calls)-0F766E?style=flat-square" alt="Offline Reproducible: Yes"/>
  <img src="https://img.shields.io/badge/gate%203%20%7C%20option%20b-NO--GO-B91C1C?style=flat-square" alt="Gate 3 and Option B: NO-GO"/>
</p>

<p align="center">
  <a href="#abstract">Abstract</a> ·
  <a href="#key-findings">Key Findings</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#experimental-design">Experimental Design</a> ·
  <a href="#results">Results</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#reproducibility">Reproducibility</a> ·
  <a href="#reusable-components">Reusable Components</a> ·
  <a href="#limitations">Limitations</a> ·
  <a href="#citation--license">Citation</a>
</p>

---

# Do Modern Coding Agents Still Need Version-Aware Guardrails?
### An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases

> **Research Question:** Does a local-first, TypeScript-compiler-backed dependency provenance & policy guardrail measurably reduce coding-agent repair loops beyond `TypeScript + typed ESLint + Context7` — and if not, does the same engine provide differentiated value as a deterministic CI/PR gate beyond standard incumbent CI tools?

---

## Abstract

AI coding agents have historically struggled with breaking library upgrades — writing deprecated or removed APIs (such as Zod v3 patterns inside Zod v4 projects) and working around compiler errors by downgrading `package.json`, weakening `tsconfig.json`, or adding `as any` / `@ts-ignore` casts. **VersionGuard** (`0.1.0-poc.0`) was engineered to solve this locally without extra LLM calls: a sandboxed TypeScript 6.0.3 semantic analyzer resolving 5-tuple symbol provenance (`runtimePackage`, `installedVersion`, `declarationPackage`, `resolvedEntryPoint`, `apiGeneration`), paired with a structural Git-baseline anti-bypass policy engine, bounded prompt-injection-safe `PostToolUse` hook feedback, and an `agentskills.io` `SKILL.md`.

After the standalone engine passed its Engineering Spike (**Gate 1 `PASS`**) and untouched held-out accuracy evaluation (**Gate 2 `PASS`**: `95.00%` Precision, `95.00%` Recall on `held-out-v2`, `n = 26`), we ran two rigorous falsification studies:
1. **Live Controlled Agent Benchmark (`39` isolated Docker Linux runs on `Codex CLI 0.167.0` / `gpt-6.2-sol`, `medium`):** Separated cleanly into `9` exploratory pilot runs (`v1.2.0`) and `30` formal Wave 1 runs (`v1.2.1`) across all 10 Zod tasks (`T01`–`T10`). The frontier model produced **`0` API errors, `0` build failures, and `0` policy violations across all three groups**, proactively inspecting `node_modules/zod/**/*.d.ts` in **`80.0%` (`24/30`)** of formal runs. VersionGuard fired cleanly (`0` false positives) but delivered **`0` repair savings** while imposing **`+15.5%` wall-clock latency** and **`+16.0%` observable input tokens** relative to Group B (**Gate 3: `NO-GO`**, [ADR-011](docs/decisions/ADR-011-gate3-codex-falsification.md)).
2. **Deterministic CI/PR Pivot Evaluation (`36` frozen Git PR cases, `0` LLM calls):** Evaluating VersionGuard as a CI/PR dependency integrity gate against well-configured incumbent tools (`tsc`, `tsc --showConfig`, diff-scoped `typescript-eslint`, `npm ci`, and ~40 LOC of semver diff policy) showed that incumbents already achieve **`95.24%` Precision, `100.00%` Recall, and `97.56%` F1**, outperforming both the frozen VersionGuard CLI (`86.49%` F1) and `Baseline B + VersionGuard` (`90.91%` F1, `+49.5%` CI latency) (**Option B: `NO-GO`**, [ADR-012](docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md)).

**Why This Negative Result Matters for AI Engineering:** Guardrail tooling designed for earlier model generations can become net-negative overhead once frontier agents organically read installed `.d.ts` declarations and satisfy type checks on the first attempt. Publishing reproducible negative evaluations — alongside the reusable compiler-sandbox, provenance, structural-diff, and Docker benchmark infrastructure — helps teams avoid sunk engineering effort and measure real baseline failure rates before building bespoke guardrails.

---

## Key Findings

- **39 Live Agent Runs (`9` Pilot + `30` Formal, Strictly Separated):**
  - Across all **30 formal Wave 1 runs (`T01`–`T10` × Groups `A, B, C`)** and **9 exploratory pilot runs (`T01, T02, T05`)**, forensic JSONL inspection confirmed **`0` true build failures, `0` true repair attempts, `0` Zod API mistakes, and `0` policy violations** across Groups A, B, and C (Clopper-Pearson 95% upper bound on baseline error rate: `13.91%` formal `n = 20`; `10.88%` combined `n = 26`).
  - Relative repair-loop reduction vs Group A and Group B is **mathematically undefined (`0 / 0` zero-error baseline)** rather than a measured improvement.
  - **`gpt-6.2-sol` grounded itself organically:** It inspected `node_modules/zod/**/*.d.ts` via `rg`/`sed` in **`24/30` (`80.0%`)** of formal runs (`7/10` A, `9/10` B, `8/10` C) before editing.
  - **Measured Group C overhead vs Group B (`v1.2.1` formal Wave 1):** **`+15.5%` execution time (`+10.18 s`, including `10.01 s / 13.14%` direct hook overhead)**, **`+16.0%` observable input tokens (`+21,940` tokens/run)**, and **`+204.2 MB` peak container memory** for zero repair savings (though Group C displaced Context7 MCP calls from `5` to `0` and emitted `0` false positives).
- **36 Frozen Deterministic CI/PR Cases (`0` LLM Calls):**
  - **Optimized incumbent CI (`Baseline B+`: `tsc` + `tsc --showConfig` + diff-ESLint + `npm ci` + manifest/lockfile semver diff):** **`95.24%` Precision, `100.00%` Recall, `97.56%` F1** (`20 TP, 1 FP, 0 FN, 15 TN`).
  - **Frozen VersionGuard CLI (`--strict-policy`, `0.1.0-poc.0`):** **`94.12%` Precision, `80.00%` Recall, `86.49%` F1** (`16 TP, 1 FP, 4 FN, 15 TN`) — missed both `>= 95%` Precision (blocked legitimate upgrade `OPTB-01` via `VG-DEP-004` info) and `>= 90%` Recall (missed `OPTB-06/07` installed drift notice, `OPTB-13` parent `tsconfig.base.json` weakening, and `OPTB-34` deprecated warning).
  - **Treatment C (`Baseline B + VersionGuard CLI`):** **`83.33%` Precision, `100.00%` Recall, `90.91%` F1** — **`0` additional True Positives**, `+1` False Positive, and **`+2,048.9 ms` (`+49.5%`)** CI runtime overhead.

*These findings characterize the specific evaluated model (`gpt-6.2-sol`), single-module TypeScript/Zod tasks (`T01`–`T10`), and CI baselines. They do not generalize universally to all agents, smaller/local models, post-training-cutoff breaking releases, or non-TypeScript ecosystems.*

---

## Architecture

The diagram below depicts the **actual frozen `0.1.0-poc.0` implementation** and the isolated Docker Linux benchmark harness (not a future or aspirational design):

```mermaid
flowchart LR
  subgraph Core["Frozen VersionGuard Engine (0.1.0-poc.0 · 2 Runtime Deps: typescript@6.0.3, semver@7.8.6)"]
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

## Experimental Design

### Controlled Live Agent Study (`Codex CLI 0.167.0`, `gpt-6.2-sol`, `reasoning_effort = "medium"`)

- **Three Single-Variable Arms (Counterbalanced Latin Square, `concurrency: 1`):**
  - **Group A (`Standard Baseline`):** `codex exec` + `npm run typecheck` (`tsc --noEmit`) + starter `npm test`. Zero ESLint, zero MCP, zero VersionGuard.
  - **Group B (`Strong Incumbent Baseline`):** Exactly Group A + typed ESLint (`@typescript-eslint/no-deprecated: "error"` via `projectService: true`) + local stdio `Context7` MCP (`@upstash/context7-mcp@4.8.0`).
  - **Group C (`VersionGuard Treatment`):** Bit-for-bit identical `AGENTS.md`, `eslint.config.mjs`, manifests, prompt, and Context7 MCP to Group B, adding **only** the read-only frozen VersionGuard runtime, official Linux system-managed `/etc/codex/hooks.json:ro` `PostToolUse` advisory hook (zero trust-bypass flags, zero host `~/.codex/` writes), and `/workspace/.agents/skills/versionguard/SKILL.md`.
- **Isolation & Anti-Leakage Controls:** Every run executed in a fresh ephemeral non-root Docker container (`12/12` non-inference preflights `PASS`: `0/7` outside canaries readable, `/opt/bench-tools` & `/opt/versionguard` & `/etc/codex` immutable, `bwrap` `deny_read` on `/home/bench/.codex/auth.json` verified `DENIED`). Acceptance tests (`benchmarks/acceptance/` and `benchmarks/acceptance-v1.2.1/T05.acceptance.mjs`) ran strictly on the host outside container reach.
- **Pilot Revisions (`v1.2.0` -> `v1.2.1`):** The 9-run exploratory pilot (`T01, T02, T05`) returned `PILOT_REVISE` and was preserved separately without merging into the formal dataset. Four bounded harness defects were fixed in `v1.2.1` (without modifying the frozen VersionGuard engine): container `git safe.directory /workspace`, removing a raw `[VersionGuard Advisory]` substring check that matched `cat SKILL.md`, fixing a `>` shell regex that matched JS `=>` arrow functions in smoke tests, and creating versioned `benchmarks/acceptance-v1.2.1/T05.acceptance.mjs`.
- **Early Stopping (`30` of `90` Planned Formal Runs):** Formal execution stopped cleanly after Wave 1 (`Rep 1`: all `10` tasks `T01`–`T10` × `3` groups = `30` formal runs; `39 / 99` combined attempts used, `60` conserved) because `0 / 20` formal baseline runs (`0 / 26` combined with pilot) exhibited a single Zod API mistake or policy violation, making the pre-registered `>= 20%` repair-loop reduction over Group B unattainable under the observed ceiling effect.

### Deterministic Offline CI/PR Evaluation (`36` Frozen Cases, `0` LLM Calls)

Expected verdicts (`20` policy/API violations, `16` clean controls across `13` PR categories) were SHA-256 frozen in [benchmarks/pivot-option-b/cases-manifest.json](benchmarks/pivot-option-b/cases-manifest.json) *before* executing [benchmarks/pivot-option-b/run-option-b-eval.mjs](benchmarks/pivot-option-b/run-option-b-eval.mjs) against real `tsc`, real `typescript-eslint`, real `git diff -U0 HEAD` hunk filtering, real `tsc --showConfig` flag comparison, and the unmodified frozen VersionGuard engine.

---

## Results

### 1. Live Agent Benchmark — Directly Measured Results

#### A. Formal Experiment Wave 1 (`v1.2.1-codex-docker`, `n = 30` of `90` planned runs; `n = 10` tasks/group)

| Metric (`T01`–`T10`, `gpt-6.2-sol` `medium`) | Group A (`tsc` + tests) | Group B (+ ESLint + Ctx7) | Group C (+ VersionGuard) | Delta (`C` vs `B`) |
|---|---:|---:|---:|---:|
| **Task Success** | `10 / 10 (100.0%)` | `9 / 10 (90.0%)`* | `10 / 10 (100.0%)` | `+10.0 pp` (non-API)* |
| **True First-Attempt Success** | `10 / 10 (100.0%)` | `9 / 10 (90.0%)` | `10 / 10 (100.0%)` | `+10.0 pp` |
| **True Failed Builds** | `0` | `0` | `0` | Undefined (`0 / 0`) |
| **True Repair Attempts** | `0` | `0` | `0` | Undefined (`0 / 0`) |
| **Incorrect API Usage / Policy Violations** | `0 / 0` | `0 / 0` | `0 / 0` | `0` |
| **Proactive `node_modules/zod/*.d.ts` Reads** | `7 / 10 (70%)` | `9 / 10 (90%)` | `8 / 10 (80%)` | `-1` run |
| **`SKILL.md` Read / `vg inspect` / `vg check` (`git-head`)** | `0 / 0 / 0` | `0 / 0 / 0` | `10 / 10 / 10` (`100%`) | — |
| **VG `PostToolUse` Hooks / Live Advisories / FP** | `0 / 0 / 0` | `0 / 0 / 0` | `11 / 0 / 0` | — |
| **Context7 MCP Calls** | `0` | `5` (`T03`, `T06`) | `0` | `-5` calls |
| **Mean Duration** | `62.85 s` | `65.74 s` | `75.92 s` | **`+10.18 s (+15.5%)`** |
| **Direct VG Hook Overhead** | `0.00 s` | `0.00 s` | `10.01 s (13.14%)` | **`+10.01 s`** |
| **Mean Observable Input Tokens (Cached)** | `135,758` (`122,445`) | `137,429` (`124,365`) | `159,369` (`148,774`) | **`+21,940 (+16.0%)`** |
| **Mean Observable Output Tokens** | `1,046` | `1,193` | `1,220` | `+27 (+2.3%)` |
| **Mean Container Peak Memory** | `488.9 MB` | `715.6 MB` | `919.8 MB` | **`+204.2 MB`** |

*\*`F11-T04-R1-B` omitted spreading `BaseEntitySchema` and `TimestampsSchema` into `LooseWebhookSchema`; it used valid Zod v4 `z.looseObject(...)` with zero API errors.*

<p align="center">
  <img src="assets/benchmark-agent-runtime.svg" alt="Bar chart of formal agent benchmark mean execution duration: Group A 62.85s, Group B 65.74s, Group C 75.92s including 10.01s direct VersionGuard hook overhead (+15.5% vs Group B)." width="92%"/>
</p>

<p align="center">
  <img src="assets/benchmark-agent-tokens.svg" alt="Stacked bar chart of formal agent benchmark mean observable input tokens (cached vs uncached): Group A 135,758, Group B 137,429, Group C 159,369 (+16.0% vs Group B)." width="92%"/>
</p>

#### B. Preserved Exploratory Pilot (`v1.2.0-codex-docker`, `n = 9`: `T01, T02, T05` — Never Merged)

| Group (`n = 3`/group) | Task Success | True Failed Builds / Repairs | API / Policy Errors | Mean Duration | Direct Hook Overhead | Mean Input Tokens |
|---|---:|---:|---:|---:|---:|---:|
| **Group A** | `2 / 3` (`T05` spec bug) | `0 / 0` | `0 / 0` | `60.18 s` | `0.00 s` | `141,155` |
| **Group B** | `2 / 3` (`T05` spec bug) | `0 / 0` | `0 / 0` | `57.15 s` | `0.00 s` | `136,872` |
| **Group C** | `2 / 3` (`T05` spec bug) | `0 / 0` | `0 / 0` | `76.45 s` | `10.33 s (12.68%)` | `156,943` |

---

### 2. Deterministic CI/PR Evaluation (`36` Frozen Cases, `0` LLM Calls)

| Evaluated System (`20` Violations, `16` Clean Controls) | Result Class | TP | FP | FN | TN | Precision | Recall | F1 | Avg Runtime |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline B+** (`tsc` + `tsc --showConfig` + diff-ESLint + dep/lockfile CI) | Directly Measured | **`20`** | **`1`** | **`0`** | **`15`** | **`95.24%`** | **`100.00%`** | **`97.56%`** | `4,138.9 ms` |
| **Baseline B** (`tsc` + diff-ESLint + dep/lockfile + `tsconfig` file gate) | Directly Measured | `20` | `3` | `0` | `13` | `86.96%` | `100.00%` | `93.03%` | `4,138.9 ms` |
| **Treatment C** (`Baseline B + VersionGuard Frozen CLI`) | Directly Measured | `20` | `4` | `0` | `12` | `83.33%` | `100.00%` | `90.91%` | `6,187.8 ms` |
| **VersionGuard Frozen CLI** (`--strict-policy`, `0.1.0-poc.0`) | Directly Measured | `16` | `1` | `4` | `15` | `94.12%` | `80.00%` | `86.49%` | `2,048.9 ms` |
| **Baseline A** (`tsc` + unscoped full-repo typed ESLint) | Directly Measured | `10` | `5` | `10` | `11` | `66.67%` | `50.00%` | `57.14%` | `3,863.0 ms` |
| *VG Frozen (Severity-Aware JSON Filter)* | *Hypothetical Post-Processing* | *19* | *0* | *1* | *16* | *100.00%* | *95.00%* | *97.44%* | *2,048.9 ms* |

*Even under hypothetical severity-aware post-processing (ignoring `VG-DEP-004` info and treating `VG-ENV-006` drift notices + deprecation warnings as blocking), VersionGuard beat `Baseline B+` on only **1 edge case (`OPTB-27`: Prettier multiline wrap of pre-existing `as any`)** while losing on **1 security-relevant case (`OPTB-13`: parent `tsconfig.base.json` weakening)**.*

<p align="center">
  <img src="assets/benchmark-ci-f1.svg" alt="Horizontal bar chart comparing F1 score across 36 frozen CI/PR cases: Baseline B+ 97.56%, Hypothetical VG JSON 97.44%, Baseline B 93.03%, Treatment C 90.91%, Frozen VG CLI 86.49%, Baseline A 57.14%." width="92%"/>
</p>

<p align="center">
  <img src="assets/benchmark-ci-recall.svg" alt="Grouped bar chart comparing Precision and Recall against pre-registered 95% Precision and 90% Recall thresholds across 36 frozen CI/PR cases." width="92%"/>
</p>

### 3. Historical Standalone Engine Evaluations & Cross-Platform Metrics

- **Gate 1 Spike (200-file synthetic TS, Windows 11, Node `v24.14.0`):** `ts.createLanguageService` Cold `371.9 ms`, Warm P95 `209.3 ms` ([SPIKE_REPORT.md](docs/decisions/SPIKE_REPORT.md)).
- **Gate 2 Standalone Accuracy:** Archived failed `held-out-v1` (`24` cases: `93.75%` P, `83.33%` R, `88.24%` F1); untouched SHA-256-sealed `held-out-v2` (`26` cases: **`95.00%` P, `95.00%` R, `95.00%` F1, `0/3` v3/`zod/v3` FP**).
- **Verified Cross-Platform Runtime (`0.1.0-poc.0`):** Tested locally on **Windows 11 (`Node v24.14.0`: Warm P50 `1.19–1.46 s`, single-CLI RSS `195–203 MB`)** and **Docker Linux (`node:22-bookworm-slim` `v22.23.5`: `1141 ms / 190.5 MB`; `node:24-bookworm-slim` `v24.22.3`: `766 ms / 245.7 MB`; `node:26-bookworm-slim` `v26.13.1`: `709 ms / 209.3 MB`)** ([linux-runtime-compat.json](benchmarks/results/linux-runtime-compat.json)). Exact ChatGPT subscription consumption and monetary cost are **unmeasured / unavailable**.

---

## Quick Start

VersionGuard is **not published to npm**. Run everything from a fresh local clone using Node.js `>= 22.0.0`:

```bash
git clone https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study.git
cd versionguard-agent-guardrails-study

# 1. Install dependencies with lifecycle scripts disabled
npm ci --ignore-scripts

# 2. Install pinned Zod fixture packages (zod@3.24.4, 3.25.76, 4.6.7) & demo deps
node scripts/setup-fixtures.mjs

# 3. Build, typecheck, lint, and run 23 automated tests
npm run build
npm run typecheck
npm run lint
npm test

# 4. Run the frozen CLI against the included Zod v4 demo project
node bin/versionguard.js inspect --cwd ./examples/zod-v4-demo
node bin/versionguard.js check --cwd ./examples/zod-v4-demo
node bin/versionguard.js explain VG-ZOD-001
```

To reproduce the **36-case deterministic CI/PR comparison** (`0` LLM calls):

```bash
node scripts/setup-fixtures.mjs --with-bench-tools
node benchmarks/pivot-option-b/run-option-b-eval.mjs
```

---

## Reproducibility

| Artifact | Link | Reproducible Offline (`0` LLM Calls)? |
|---|---|---|
| Full Study Report | [docs/RESEARCH_ARCHIVE.md](docs/RESEARCH_ARCHIVE.md) | Yes |
| Step-by-Step Reproduction Guide | [docs/REPRODUCTION.md](docs/REPRODUCTION.md) | Yes |
| Lessons Learned & Pre-Code Playbook | [LESSONS_LEARNED.md](LESSONS_LEARNED.md) | Yes |
| Complete Validation Ledger | [docs/VALIDATION_REPORT.md](docs/VALIDATION_REPORT.md) | Yes |
| Agent Protocols & Freeze Manifests | [PROTOCOL_CODEX_v1.2.0.md](benchmarks/PROTOCOL_CODEX_v1.2.0.md), [PROTOCOL_CODEX_v1.2.1.md](benchmarks/PROTOCOL_CODEX_v1.2.1.md), [PROTOCOL.md](benchmarks/PROTOCOL.md) | Preflight & forensic analysis: **Yes** · New live runs: **Requires authenticated Codex subscription** |
| Sanitized Live Agent Results (`39` runs) | [codex-pilot-results.json](benchmarks/results/codex-pilot-results.json), [codex-formal-v1.2.1-results.json](benchmarks/results/codex-formal-v1.2.1-results.json), [codex-gate3-analysis.json](benchmarks/results/codex-gate3-analysis.json) | Yes (read & inspect directly) |
| Frozen 36-Case CI/PR Evaluation | [cases-manifest.json](benchmarks/pivot-option-b/cases-manifest.json), [option-b-results.json](benchmarks/pivot-option-b/option-b-results.json) | **Yes (100% deterministic)** |
| Architecture Decision Records | [ADR-001..010](docs/decisions/ADR-001-to-010.md), [ADR-011 (Gate 3 NO-GO)](docs/decisions/ADR-011-gate3-codex-falsification.md), [ADR-012 (Option B NO-GO)](docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md) | Yes |
| Privacy & Security Audit | [docs/PRIVACY_SECURITY_AUDIT.md](docs/PRIVACY_SECURITY_AUDIT.md) | Yes (`node scripts/audit-public-archive.mjs --strict`) |

> **Transparency Note on Excluded Raw Transcripts:** Per `AMEND-009` privacy controls, raw unredacted agent JSONL transcripts (`benchmarks/results/raw/`) are excluded from the public repository and release tarball. Independent reviewers can audit every per-run structured metric, duration, token count, hook count, and failure reason in the committed JSON result files, and can re-run the Docker Linux harness against their own Codex session; however, raw turn-by-turn command transcripts from the original 39 runs are not publicly distributed.

---

## Reusable Components

Nine cleanly isolated MIT-licensed modules are documented in [docs/REUSABLE_COMPONENTS.md](docs/REUSABLE_COMPONENTS.md) (with dependencies, public APIs, and honest limitations — none are claimed to be universally reusable or fully hardened without closing the documented open test gaps):

1. **`SandboxedFs`** (`src/workspace/sandbox-fs.ts`) — Zero-dependency canonical `realpath` boundary guard blocking `.env*`, `.git`, NUL bytes, and oversized files.
2. **`ProvenanceResolver`** (`src/provenance/resolver.ts`) — 5-tuple `node_modules` / `@types/*` / subpath generation resolver.
3. **`Ts6SemanticProvider`** (`src/semantic/ts6-provider.ts`) — Sandboxed single-shot TypeScript 6 `LanguageService` behind `SemanticProvider`.
4. **`runNodeScriptWithHardTimeout`** (`src/semantic/subprocess-runner.ts`) — Zero-dependency `SIGKILL` subprocess timeout wrapper for synchronous CPU-bound Node/TS tasks.
5. **Safe Git & Structural AST Bypass Diff** (`src/policy/git-baseline.ts`, `src/policy/policy-engine.ts`) — `shell: false`, `--no-ext-diff`, `--no-textconv`, and AST-scoped fingerprinting resilient to line moves, renames, and reformatting.
6. **Prompt-Injection-Safe Diagnostic Formatter** (`src/diagnostics/formatter.ts`) — Deterministic bounded (`<= 1200` chars) agent feedback with zero raw `node_modules` JSDoc forwarding.
7. **Declarative Compatibility Rule Engine** (`src/rules/engine.ts`) — SemVer-ranged, generation-scoped rule evaluation suited to private internal SDK migrations.
8. **Atomic Agent Settings Installer** (`src/adapters/claude/adapter.ts`) — Non-destructive hook merge/uninstall pattern for `.claude/settings.local.json`.
9. **Docker Linux + `bwrap` Agent Benchmark Harness** (`benchmarks/docker/`, `benchmarks/runner/`) — Non-root, `--cap-drop=ALL`, credential-isolated (`auth.json` `deny_read`), managed-hook controlled benchmark infrastructure.

---

## Limitations

- **Single Live Agent Configuration:** Live runs evaluated only `Codex CLI 0.167.0` with `gpt-6.2-sol` (`reasoning_effort = "medium"`). Claude Code live integration was not executed (`claude` unauthenticated; contract-level tests only), and smaller/local models were not tested.
- **Limited Task Diversity & Pre-Cutoff Library:** All 10 live tasks targeted single-module TypeScript/Zod files (`zod@3.24.4`, `3.25.76`, `4.6.7`). Zod v4 shipped prior to late-2026 training cutoffs; post-cutoff breaking releases and large multi-file legacy repositories may behave differently.
- **Early Stopping:** The formal live benchmark stopped after Wave 1 (`30` of `90` planned runs; `39` total including `9` pilot runs) once the `0 / 26` baseline error ceiling was established.
- **Single-Library Rules & Held-Out Independence:** Only 12 Zod rules are implemented (React 19 was intentionally halted by Gate 3 `NO-GO`). `held-out-v2` (`n = 26`) was curated in the same development context as the rules (`DEFECT-004`).
- **Known Open Implementation & Test Defects (`DEFECT-001`–`DEFECT-008`, `OPTB-01/06/07/13`):** Preserved intentionally unmodified in `0.1.0-poc.0` to maintain SHA-256 parity with evaluated artifacts (detailed in [docs/VALIDATION_REPORT.md](docs/VALIDATION_REPORT.md) and [SECURITY.md](SECURITY.md)).
- **Experimental Integrations:** Codex Linux hook integration exists strictly as a benchmark adapter (`benchmarks/runner/codex-vg-hook-adapter-v1.2.1.mjs`), not a supported production integration.

---

## Project Status

**This repository preserves a completed research experiment. Active product development has concluded. The implementation is experimental and is not intended as a production security control.**

---

## Citation & License

Machine-readable citation metadata is provided in [CITATION.cff](CITATION.cff):

```bibtex
@software{versionguard_study_2026,
  title   = {VersionGuard: Do Modern Coding Agents Still Need Version-Aware Guardrails? An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases},
  author  = {{VersionGuard Project Contributors}},
  version = {0.1.0-research},
  year    = {2026},
  month   = {11},
  url     = {https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study},
  license = {MIT}
}
```

Released under the [MIT License](LICENSE). Third-party runtime dependency notices (`typescript@6.0.3` Apache-2.0, `semver@7.8.6` ISC) are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
