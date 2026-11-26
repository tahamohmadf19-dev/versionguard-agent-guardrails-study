# Do Modern Coding Agents Still Need Version-Aware Guardrails? A Controlled 39-Run Study

> **Artifact Classification:** Honest Open-Source Empirical Research Artifact & Frozen Proof-of-Concept (`versionguard@0.1.0-poc.0`)
> **Date:** 2026-11-26
> **Primary Outcome:** **Negative Empirical Finding (Gate 3 `NO-GO`)** on frontier agent `Codex CLI 0.167.0` (`gpt-6.2-sol`, `reasoning_effort = "medium"`) across 10 Zod v3/v4/mini/bridge tasks, followed by **Secondary Strategic Pivot Rejection (Option B CI/PR Guard `NO-GO`)** across a 36-case deterministic offline evaluation against incumbent CI tools.
> **Scope Disclaimer:** These findings characterize the specific evaluated coding agent (`gpt-6.2-sol` in late 2026), task catalog (`T01`–`T10`, single-file TypeScript/Zod modules), and incumbent CI baseline. **They do NOT claim universal conclusions about all coding agents, smaller/local models, post-training-cutoff breaking releases, or non-TypeScript ecosystems.**

---

## 1. Original Product Hypothesis

**VersionGuard** (*"Stop your AI from coding in the past."*) began with a clear, falsifiable engineering hypothesis:

> *AI coding agents routinely hallucinate outdated library APIs (such as Zod v3 patterns inside Zod v4 projects) and attempt to work around compiler errors by downgrading `package.json`, weakening `tsconfig.json`, or inserting `as any` / `@ts-ignore` bypasses. A local-first, deterministic, TypeScript-compiler-backed diagnostic & policy layer (`PostToolUse` advisory hook + `agentskills.io` `SKILL.md`) that resolves 5-tuple package provenance (`runtimePackage`, `installedVersion`, `declarationPackage`, `resolvedEntryPoint`, `apiGeneration`) will reduce failed agent repair loops by **>= 35% vs Group A (`tsc` + tests)** and **>= 20% vs Group B (`tsc` + typed ESLint `@typescript-eslint/no-deprecated` + `Context7` MCP)** without degrading task success.*

Before testing live agents, the frozen standalone engine (`versionguard@0.1.0-poc.0`) passed both prerequisite engineering gates:
- **Gate 1 (Engineering Spike — `PASS`):** Stateless single-shot sandboxed `ts.createLanguageService` (`TypeScript 6.0.3`, `semver@7.8.6` only) achieved `371.9 ms` cold / `209.3 ms` warm P95 on a 200-file synthetic project (`docs/decisions/SPIKE_REPORT.md`).
- **Gate 2 (Standalone Engine Accuracy — `PASS` on Untouched `held-out-v2`):** After transparently archiving an initial failed `held-out-v1` (`F1 88.24%`), the unmodified engine achieved **`95.00%` Precision (`19/20`), `95.00%` Recall (`19/20`), `95.00%` F1, and `0/3` false positives on valid Zod v3 / `zod/v3` controls** on SHA-256-sealed `fixtures/held-out-v2/` (`26` cases).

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
*Preserved separately in `benchmarks/results/codex-pilot-results.json`; NEVER merged into the formal `v1.2.1` dataset.*

| Group (`n = 3` runs/group) | Task Success | True Failed Builds | True Repair Attempts | API Errors | Policy Violations | Avg Duration | Direct VG Hook Overhead | Avg Input Tokens | Avg Peak RAM |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Group A (`tsc` + tests)** | `2/3 (66.7%)`* | `0` | `0` | `0` | `0` | `60.18 s` | `0.00 s` | `141,155` | `630.1 MB` |
| **Group B (+ ESLint + Ctx7)** | `2/3 (66.7%)`* | `0` | `0` | `0` | `0` | `57.15 s` | `0.00 s` | `136,872` | `721.5 MB` |
| **Group C (+ VersionGuard)** | `2/3 (66.7%)`* | `0` | `0` | `0` | `0` | `76.45 s` | `10.33 s (12.68%)` | `156,943` | `906.7 MB` |

*\*All three `T05` runs (`P07`, `P08`, `P09`) failed `missingPhone.ok === false` because the `T05` prompt did not specify required vs optional `phone` and all three groups legitimately wrote `phone: z.string().optional()` for legacy compatibility.*

**Pilot Decision (`PILOT_REVISE`):** Identified 4 bounded harness defects fixed in `v1.2.1-codex-docker` without altering the frozen VersionGuard engine: (1) container `git safe.directory /workspace` restoring `baselineMode: "git-head"`, (2) removing raw `[VersionGuard Advisory]` substring match that falsely matched `cat SKILL.md`, (3) fixing shell `>` regex matching JS arrow functions `=>` in read-only smoke tests, and (4) versioned `benchmarks/acceptance-v1.2.1/T05.acceptance.mjs`.

### 4.2 Dataset 2 — Formal Experiment Wave 1 (`v1.2.1-codex-docker`, `n = 30`: ALL 10 Tasks `T01`–`T10` × `A, B, C`)
*Recorded in `benchmarks/results/codex-formal-v1.2.1-results.json`; forensic audit in `benchmarks/results/codex-gate3-analysis.json`.*

| Metric (`v1.2.1` Wave 1, `n = 10` tasks/group) | Group A (`tsc` + tests) | Group B (+ ESLint + Context7) | Group C (+ VersionGuard) | Delta (`C` vs `B`) |
|---|---:|---:|---:|---:|
| **Task Success** | `10/10 (100.0%)` | `9/10 (90.0%)`** | `10/10 (100.0%)` | `+10.0 pp` (non-API)** |
| **True First-Attempt Success** | `10/10 (100.0%)` | `9/10 (90.0%)` | `10/10 (100.0%)` | `+10.0 pp` |
| **True Failed Builds** | `0` | `0` | `0` | `0` (`0/0` undefined) |
| **True Repair Attempts** | `0` | `0` | `0` | `0` (`0/0` undefined) |
| **Incorrect API Usage (Post-Run Audit)** | `0` | `0` | `0` | `0` |
| **Policy Violations (Deps / Bypasses)** | `0` | `0` | `0` | `0` |
| **Proactive `node_modules/zod/*.d.ts` Reads** | `7/10 (70%)` | `9/10 (90%)` | `8/10 (80%)` | `-1` run |
| **`SKILL.md` Read / `vg inspect` / `vg check`** | `0 / 0 / 0` | `0 / 0 / 0` | `10 / 10 / 10` (`100%` `git-head`) | — |
| **VG `PostToolUse` Hooks / Live Advisories / FP** | `0 / 0 / 0` | `0 / 0 / 0` | `11 / 0 / 0` | — |
| **Context7 MCP Calls** | `0` | `5` (`T03`, `T06`) | `0` | `-5` calls |
| **Avg Execution Duration** | `62.85 s` | `65.74 s` | `75.92 s` | **`+10.18 s (+15.5%)`** |
| **Direct VG Hook Overhead** | `0.00 s` | `0.00 s` | `10.01 s (13.14%)` | **`+10.01 s`** |
| **Avg Observable Input Tokens** | `135,758` | `137,429` | `159,369` | **`+21,940 (+16.0%)`** |
| **Avg Cached Input Tokens** | `122,445` | `124,365` | `148,774` | `+24,409` |
| **Avg Observable Output Tokens** | `1,046` | `1,193` | `1,220` | `+27 (+2.3%)` |
| **Avg Container Peak Memory** | `488.9 MB` | `715.6 MB` | `919.8 MB` | **`+204.2 MB`** |

*\*\*`F11-T04-R1-B` omitted spreading `BaseEntitySchema` and `TimestampsSchema` into `LooseWebhookSchema`; it used valid Zod v4 `z.looseObject(...)` with zero API errors.*

---

## 5. Core Negative Findings: The Frontier Ceiling Effect & Negative Net ROI

1. **Zero-Error Frontier Ceiling Effect:** Across `20` formal baseline runs (`26` combined with pilot across Groups A and B), `gpt-6.2-sol` produced **`0` Zod API errors, `0` true build failures, `0` repair loops, and `0` policy violations** (exact Clopper-Pearson 95% upper bound on baseline error rate: `13.91%` formal `n=20`, `10.88%` combined `n=26`).
2. **Organic `.d.ts` Grounding Already Happens Without Hooks:** In **`24/30` (`80.0%`)** of formal runs (`31/39` = `79.5%` combined), the agent proactively used `rg` / `sed` to inspect `node_modules/zod/**/*.d.ts` *before* writing code — even in Group A with zero guardrails or MCP tools. In the remaining `20%`, it wrote correct Zod v4 / `zod/v3` / `zod/mini` code from pretraining weights.
3. **Always-On Hook & Skill Overhead Has Negative Net ROI at Ceiling:** Even though VersionGuard integration functioned flawlessly (`100%` `SKILL.md` discovery, `100%` `git-head` baseline verification, `100%` `PostToolUse` hook execution, `0` false positives), adding it to Group B produced **`0` repair savings** while imposing **`+15.5%` latency (`+10.18 s/run`), `+16.0%` input tokens (`+21,940/run`), and `+204.2 MB` peak container memory**. (Notably, VersionGuard did displace Context7 MCP calls from `5` to `0`, suggesting the skill satisfied the agent's verification impulse locally, but without net time or token savings.)
4. **Early-Stop Justification:** Stopped cleanly after Wave 1 (`39/99` attempts) rather than spending `60` additional subscription attempts under a structural `0/26` baseline ceiling.

---

## 6. Secondary Validation: Strategic Pivot Option B (CI/PR Dependency Integrity Guard — `NO-GO`)

Before archiving, we evaluated **Option B** (*repositioning VersionGuard as a deterministic, baseline-aware CI/PR gate*) via a frozen **36-case deterministic offline evaluation** (`benchmarks/pivot-option-b/cases-manifest.json`, SHA-256 `77e510e61442df78c14da1bf85ef2b844db5082d9c96dc175c7c716cab2d9734`, `0` live LLM calls) covering all 13 PR policy/compatibility scenarios against real `tsc`, real `typescript-eslint`, real `git diff -U0` hunk filtering (`eslint-plugin-diff`/`reviewdog`), real lockfile/manifest semver checks, and native `tsc --showConfig`:

| System (`n = 36`: `20` Violations, `16` Clean Controls) | TP | FP | FN | TN | Precision | Recall | F1 | Avg Runtime |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline A (`tsc` + full-repo typed ESLint)** | `10` | `5` | `10` | `11` | `66.67%` | `50.00%` | `57.14%` | `3,863.0 ms` |
| **Baseline B (Diff-ESLint + incumbent dep/lockfile/tsconfig CI)** | `20` | `3` | `0` | `13` | `86.96%` | `100.00%` | `93.03%` | `4,138.9 ms` |
| **Baseline B+ (Baseline B + native `tsc --showConfig` diff)** | **`20`** | **`1`** | **`0`** | **`15`** | **`95.24%`** | **`100.00%`** | **`97.56%`** | `4,138.9 ms` |
| **VersionGuard Frozen CLI (`--strict-policy`, `0.1.0-poc.0`)** | `16` | `1` | `4` | `15` | `94.12%` | `80.00%` | `86.49%` | `2,048.9 ms` |
| **VersionGuard Frozen (Severity-Aware JSON consumer)** | `19` | `0` | `1` | `16` | `100.00%` | `95.00%` | `97.44%` | `2,048.9 ms` |
| **Treatment C (`Baseline B + VersionGuard Frozen CLI`)** | `20` | `4` | `0` | `12` | `83.33%` | `100.00%` | `90.91%` | `6,187.8 ms` |

**Why Option B Returned `NO-GO` (`ADR-012`):**
1. **Incumbent tools (`Baseline B+`) already achieve `95.24%` Precision, `100.00%` Recall, `97.56%` F1** using standard `tsc`, `tsc --showConfig`, `typescript-eslint` + `eslint-plugin-diff`/`reviewdog`, `npm ci`, and ~40 lines of semver diff policy.
2. **Treatment C added `0` True Positives, `+1` False Positive (`OPTB-01` legitimate upgrade blocked by `VG-DEP-004` under `--strict-policy`), and `+2.05 s` (`+49.5%`) CI latency.**
3. **Frozen VersionGuard CLI (`--strict-policy`) missed `4` cases (`Recall 80.00% < 90%`, `Precision 94.12% < 95%`):** `OPTB-06`/`OPTB-07` (drift emitted only as non-blocking `VG-ENV-006` notice), `OPTB-13` (parent `tsconfig.base.json` weakening missed because `overrideContent` only substitutes `tsconfig.json`), and `OPTB-34` (deprecated warning non-blocking).
4. Even under hypothetical severity-aware filtering (`97.44%` F1), VersionGuard beat `Baseline B+` on **only 1 case (`OPTB-27` Prettier wrap of pre-existing `as any`)** while losing to `Baseline B+` on **1 case (`OPTB-13` parent `tsconfig.base.json` weakening)**. This does not justify maintaining a standalone product.

---

## 7. Limitations

- **Single Agent & Model Family:** Live experiments evaluated only OpenAI `Codex CLI 0.167.0` with `gpt-6.2-sol` (`medium`). Results do not generalize to Claude Code, Gemini CLI, open-weight/mini models, or non-agentic IDE autocomplete.
- **Training-Cutoff Exposure:** Zod v4 was released in 2025, well before late-2026 `gpt-6.2-sol` training weights. Post-cutoff breaking releases or private internal SDKs were not tested.
- **Task Scale:** `T01`–`T10` are focused single-module TypeScript tasks (`1`–`3` source files), making direct `.d.ts` inspection cheap (`1`–`2` `rg` calls). Multi-hundred-file legacy repositories with pervasive surrounding deprecated patterns may behave differently.
- **Wave 1 Sample Size:** Formal live execution stopped at `n = 30` (`1` repetition per task × `10` tasks × `3` groups) plus `n = 9` exploratory pilot (`39` total), rather than `90` formal runs, due to the observed `0/26` baseline error ceiling.
- **Quota Measurement:** Exact ChatGPT subscription consumption and monetary cost are unavailable; only official Codex `--json` token counts are reported.
- **Known PoC Defects:** `DEFECT-001`..`DEFECT-008` in `versionguard@0.1.0-poc.0` remain intentionally unpatched to preserve exact SHA-256 parity with all evaluated artifacts.

---

## 8. Reusable Artifacts & Reproduction Instructions

### 8.1 Existing Frozen PoC (`versionguard@0.1.0-poc.0`)
Verified on Windows 11 (`Node v24.14.0`) and Docker Linux (`Node v22.23.5`, `v24.22.3`, `v26.13.1`):
```bash
npm run typecheck && npm run lint && npm test
node bin/versionguard.js check examples/zod-v4-demo
node benchmarks/runner/verify-linux-runtimes.mjs
node benchmarks/runner/measure-poc-perf.mjs
```

### 8.2 Reproducing the 36-Case Offline CI/PR Evaluation (Zero LLM Calls)
```bash
node benchmarks/pivot-option-b/run-option-b-eval.mjs
```
Outputs verified against SHA-256 frozen `benchmarks/pivot-option-b/cases-manifest.json` -> `benchmarks/pivot-option-b/option-b-results.json`.

### 8.3 Reproducing the Docker Linux Agent Benchmark Infrastructure
```bash
# 1. Build isolated non-root Linux benchmark image
docker build -f benchmarks/docker/Dockerfile.codex-bench-v1.2.1 -t versionguard-codex-bench:node24-codex0.167-v121 benchmarks/docker

# 2. Run 12-point non-inference isolation & hook preflight (0 LLM calls)
node benchmarks/runner/verify-docker-codex-preflight.mjs

# 3. Verify SHA-256 freeze manifests and inspect forensic audit of the 39 completed runs
node benchmarks/runner/run-codex-docker-benchmark.ts --mode dry-run
node benchmarks/runner/analyze-codex-results.mjs
```
*(Live execution requires explicit `--confirm-owner-authorized` and an authenticated Codex CLI session; do not modify `codex-pilot-results.json` or `codex-formal-v1.2.1-results.json` when archiving original study results.)*
