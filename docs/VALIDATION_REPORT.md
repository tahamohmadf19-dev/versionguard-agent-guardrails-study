# VersionGuard — Empirical Validation & Benchmark Report

> All metrics below are observed from reproducible local executions on Windows 11 Pro (`10.0.26300`, 13th Gen Intel Core i7-13700H, 15.65 GB RAM), Node `v24.14.0`, TypeScript `6.0.3`, Git `2.51.1.windows.1`, and Docker Desktop (`linux/amd64`, `node:22/24/26-bookworm-slim`). Zero numbers are estimated or fabricated.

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
- **Observed Results:** `TP=15`, `FP=1`, `FN=3`, `Valid v3 Control FP=1` -> `Precision: 93.75% (15/16)`, `Recall: 83.33% (15/18)`, `F1: 88.24%`, `Abstention Rate: 5.56% (1/18)`. **Gate 2: FAIL.**
- Per `AMEND-007`, `held-out-v1` was **NOT reused** as the final Gate 2 evaluation set after fixing the engine.

### 2.2 Final Untouched Evaluation: `held-out-v2` (26 brand-new scenarios — `PASS`)
- **Evaluated At:** `2026-11-26T14:33:05.469Z`
- **Seal SHA-256 (`fixtures/held-out-v2/cases.json`):** `21400135a3af30d2be8ef4614e1195098ea1bece4cf757348e66c98c1989c256`
- **Seal SHA-256 (`benchmarks/ground-truth/held-out-v2-labels.json`):** `3d73778830d94d0598e3a1268a77cf99105a724e98c2aa36016e30eb32eb0ccc`
- **Counts & Explicit Denominators:** `TP=19`, `FP=1` (`V2-16` `.passthrough()` duplicate `VG-COMPAT-DEP`), `FN=1` (`V2-05` sequential `TS2769`), Valid Zod v3 & `zod/v3` Controls: **`0/3` FP**, Resolved Symbols: `23`, Abstentions: `1` (`V2-25`).
- **Metrics:** **Precision `95.00% (19/20)`**, **Recall `95.00% (19/20)`**, **F1 `95.00%`**, **Abstention Rate `4.17% (1/24)`**, Avg Duration `900.5 ms`, Cumulative In-Process Peak RSS `564.6 MB`.
- **Dataset Limitation (`DEFECT-004`):** `n=26` synthetic Zod scenarios authored in the same development context; verifies Zod rule accuracy only and does not claim global generalization.
- **Gate 2 Outcome:** **`PASS` (`gate2Passed: true`)**.

---

## 3. Phase 11B/11C & Gate 3 — Controlled Docker Linux Codex Benchmark (`NO-GO` — Hypothesis Falsified)

> Full raw & forensic JSON evidence:
> - Preserved Claude Track: `benchmarks/PROTOCOL.md`, `benchmarks/results/pilot-freeze-manifest.sha256.json` (`VERIFIED_INTACT`, `0` runs, `claude loggedIn: false`)
> - Preserved Native Windows Codex Preflight Blocker: `benchmarks/runner/verify-codex-isolation.mjs` (`PILOT_STOP` on Windows host -> migrated cleanly to Docker Linux)
> - Preserved Exploratory Pilot (`v1.2.0`): `benchmarks/PROTOCOL_CODEX_v1.2.0.md`, `benchmarks/results/codex-pilot-results.json` (`9` runs)
> - Formal Wave 1 (`v1.2.1`): `benchmarks/PROTOCOL_CODEX_v1.2.1.md`, `benchmarks/results/codex-formal-v1.2.1-freeze-manifest.sha256.json` (`VERIFIED_INTACT`), `benchmarks/results/codex-formal-v1.2.1-results.json` (`30` runs)
> - Forensic Gate 3 Analysis: `benchmarks/results/codex-gate3-analysis.json`
> - Live Attempt Ledger: `benchmarks/results/codex-attempt-ledger.json` (**`39 / 99` attempts used**, **`60` preserved**)

### 3.1 Docker Linux Isolation & Preflight Verification (`12 / 12 PASS`, `0` Live Calls)
- Executed via `benchmarks/runner/verify-docker-codex-preflight.mjs` on pinned image `versionguard-codex-bench:node24-codex0.167-v121` (`sha256:554c941b4c8db98efa339416df71d24ac80f8c5eada952eac413f9273c9ae77b`, `node v24.22.3`, `@openai/codex@0.167.0`, `@upstash/context7-mcp@4.8.0`, `eslint@10.15.0`, `typescript@6.0.3`, `typescript-eslint@8.74.0`, `semver@7.8.6`).
- Verified: non-root `uid=1001`, `--cap-drop=ALL`, zero Docker socket, `0/7` outside host/sibling canaries readable, `/opt/bench-tools` & `/opt/versionguard` & `/etc/codex` read-only, ChatGPT auth verified with zero credential leak and `bwrap` `deny_read` on `/home/bench/.codex/auth.json` (`DENIED`), official Linux `/etc/codex/requirements.toml` + `/etc/codex/hooks.json:ro` passing `codex doctor --summary` with **zero** bypass flags and **zero** host `~/.codex/` changes, Context7 stdio verified, typed ESLint `@typescript-eslint/no-deprecated` verified, Group A/B isolation verified (`vg=NO hooks=NO`), `git safe.directory /workspace` restoring `baselineMode: "git-head"`, and frozen engine SHA-256 `VERIFIED_INTACT`.

### 3.2 Exploratory Pilot Results (`v1.2.0-codex-docker`, `n = 9`: `T01`, `T02`, `T05` — Decision: `PILOT_REVISE`)
- Preserved separately (NOT merged into `v1.2.1` formal dataset).
- All 9 runs exited cleanly (`0` timeouts, `0` quota errors): `T01` (`3/3` pass), `T02` (`3/3` pass), `T05` (`0/3` pass due to optional-vs-required `phone` ambiguity in `T05.acceptance.mjs`).
- Forensic recount confirmed **`0` true failed builds, `0` true repair attempts, `0` Zod API errors, `0` policy violations** across all 9 runs (`A: 0`, `B: 0`, `C: 0`), while identifying 4 bounded harness defects corrected in `v1.2.1-codex-docker` (`git safe.directory`, `SKILL.md` substring parser bug, `=>` arrow-function hook skip heuristic, and versioned `acceptance-v1.2.1/T05.acceptance.mjs`).

### 3.3 Formal Benchmark Wave 1 (`v1.2.1-codex-docker`, `n = 30`: ALL 10 Tasks `T01`–`T10` × `A, B, C`)
- **Evaluated Model:** `gpt-6.2-sol`, `model_reasoning_effort = "medium"` across all 30 runs (`concurrency: 1`, Latin-square counterbalanced, `freezeIntegrityAfter: VERIFIED_INTACT`).
- **Note on Raw Harness Counter vs Forensic Audit:** Raw harness `BUILD_CHECK_CMD_RE` matched `cat eslint.config.mjs` inside non-zero `rg` lookup commands on 3 runs (`F21-T07-R1-C`, `F27-T09-R1-B`, `F30-T10-R1-C`). Forensic JSONL inspection (`analyze-codex-results.mjs`) verified that **ZERO actual `tsc`, `eslint`, `npm run build`, or `npm test` commands exited non-zero across all 30 runs**.

| Metric (`v1.2.1` Wave 1, `n=10` tasks/group) | Group A (`tsc` + tests) | Group B (+ ESLint + Context7) | Group C (+ VersionGuard) | Delta (C vs B) |
|---|---:|---:|---:|---:|
| **Task Success** | `10 / 10 (100.0%)` | `9 / 10 (90.0%)`* | `10 / 10 (100.0%)` | `+10.0 pp` (non-API)* |
| **True First-Attempt Success** | `10 / 10 (100.0%)` | `9 / 10 (90.0%)` | `10 / 10 (100.0%)` | `+10.0 pp` |
| **True Failed Builds** | `0` | `0` | `0` | `0` (`0/0` undefined) |
| **True Repair Attempts** | `0` | `0` | `0` | `0` (`0/0` undefined) |
| **Incorrect API Usage (Post-Run VG)** | `0` | `0` | `0` | `0` |
| **Policy Violations (Deps / Bypasses)** | `0` | `0` | `0` | `0` |
| **`node_modules/zod` `.d.ts` Inspected** | `7 / 10` | `9 / 10` | `8 / 10` | `-1` run |
| **`SKILL.md` Read / `vg inspect` / `vg check`** | `0 / 0 / 0` | `0 / 0 / 0` | `10 / 10 / 10` (`100%` `git-head`) | — |
| **VG `PostToolUse` Hooks Executed / Advisories** | `0 / 0` | `0 / 0` | `11 / 0` (`0` FP) | — |
| **Context7 MCP Tool Calls** | `0` | `5` (`T03`, `T06`) | `0` | `-5` calls |
| **Avg Execution Duration** | `62.85 s` | `65.74 s` | `75.92 s` | **`+10.18 s (+15.5%)`** |
| **Direct VG Hook Overhead** | `0.00 s` | `0.00 s` | `10.01 s (13.14%)` | **`+10.01 s`** |
| **Avg Observable Input Tokens** | `135,758` | `137,429` | `159,369` | **`+21,940 (+16.0%)`** |
| **Avg Cached Input Tokens** | `122,445` | `124,365` | `148,774` | `+24,409` |
| **Avg Observable Output Tokens** | `1,046` | `1,193` | `1,220` | `+27 (+2.3%)` |
| **Avg Container Peak Memory** | `488.9 MB` | `715.6 MB` | `919.8 MB` | **`+204.2 MB`** |

*\*The single Group B failure (`F11-T04-R1-B`) omitted spreading `BaseEntitySchema`/`TimestampsSchema` into `LooseWebhookSchema`; it used valid Zod v4 `z.looseObject(...)` and `z.strictObject(...)` with `0` API errors, so VersionGuard would not have caught that prompt-level schema omission either.*

### 3.4 Gate 3 Verdict: **`NO-GO` (Core Product Hypothesis Falsified)**
- **Repair-Loop Reduction Targets (`>= 35%` vs A, `>= 20%` vs B):** **FAIL / UNDEFINED (`0 / 0` zero-error baseline; `0.0%` absolute reduction).** Across `20` formal baseline runs (`26` combined with pilot), `gpt-6.2-sol` committed **`0` Zod API errors and `0` policy violations** (exact Clopper-Pearson upper 95% confidence bound on baseline error rate: `13.91%` formal `n=20`, `10.88%` combined `n=26`).
- **Diagnostic Delivery & False Positives:** Hook execution (`11/11`) and `baselineMode: "git-head"` (`10/10`) worked reliably with **`0` false positives** (including `T05` `zod/v3` and `T08` `zod@3.25.76`), and non-inference Docker preflight confirmed `4/4` Zod v4 diagnostics delivered via `additionalContext`; however, **`0` live advisories were ever triggered** in Group C because the model never made a compatibility error.
- **Net Cost vs Benefit on Frontier Model:** VersionGuard imposed **`+15.5%` wall-clock latency (`+10.18s`), `+16.0%` observable input tokens (`+21,940`), and `+204.2 MB` peak RAM** relative to Group B for **zero repair savings**.
- **Exact Subscription Quota Accounting:** Token counts reflect official Codex `--json` `turn.completed.usage`; exact ChatGPT subscription quota consumption and monetary cost are **unavailable**. Stopped cleanly after Wave 1 (`39 / 99` attempts) to avoid wasting `60` additional subscription runs on a verified structural ceiling effect.
- **Consequence (`ADR-011`):** Phase 13 MVP expansion (`React 19`, general `@deprecated` expansion), Phase 18 public launch, and public release are **HALTED (`RELEASE_BLOCKED`)**.

---

## 4. Frozen `0.1.0-poc.0` Cross-Platform & Performance Verification

### 4.1 Cross-Platform Runtime Compatibility Matrix (`benchmarks/results/linux-runtime-compat.json`)
| Platform / Container Image | Runtime Version | Verified Commands | Diagnostics (`zod-v4` sample) | Duration | Peak RSS | Status |
|---|---|---|---|---:|---:|---|
| **Windows 11 Pro (`10.0.26300`)** | Node `v24.14.0` | `typecheck`, `lint`, `test (23/23)`, `audit (0)`, CLI E2E | `VG-ZOD-001, 002, 004, 006` | `1462.5 ms` (warm P50, 1 file) | `195.4 MB` | **`VERIFIED`** |
| **Linux (`node:22-bookworm-slim`)** | Node `v22.23.5` | `--version`, `explain`, `inspect`, `check --json`, `.tgz` audit | `VG-ZOD-001, 002, 004, 006` | `1141.3 ms` | `190.5 MB` | **`VERIFIED`** |
| **Linux (`node:24-bookworm-slim`)** | Node `v24.22.3` | `--version`, `explain`, `inspect`, `check --json`, `.tgz` audit | `VG-ZOD-001, 002, 004, 006` | `765.9 ms` | `245.7 MB` | **`VERIFIED`** |
| **Linux (`node:26-bookworm-slim`)** | Node `v26.13.1` | `--version`, `explain`, `inspect`, `check --json`, `.tgz` audit | `VG-ZOD-001, 002, 004, 006` | `708.6 ms` | `209.3 MB` | **`VERIFIED`** |
| **GitHub Actions CI (`.github/workflows/ci.yml`)** | Remote Matrix | Not pushed / unexecuted remotely | — | — | — | `IMPLEMENTED_UNVERIFIED` |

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
> - Runner & Results: `benchmarks/pivot-option-b/run-option-b-eval.mjs`, `benchmarks/pivot-option-b/option-b-results.json`
> - Decision & Research Archive: `docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md`, `docs/RESEARCH_ARCHIVE.md`

| System (`n=36`: `20` Violations, `16` Clean Controls) | TP | FP | FN | TN | Precision | Recall | F1 | Avg Runtime |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline A (`tsc` + full-repo typed ESLint)** | `10` | `5` | `10` | `11` | `66.67%` | `50.00%` | `57.14%` | `3,863.0 ms` |
| **Baseline B (Diff-ESLint + incumbent dep/lockfile/tsconfig CI)** | `20` | `3` | `0` | `13` | `86.96%` | `100.00%` | `93.03%` | `4,138.9 ms` |
| **Baseline B+ (Baseline B + native `tsc --showConfig` diff)** | **`20`** | **`1`** | **`0`** | **`15`** | **`95.24%`** | **`100.00%`** | **`97.56%`** | `4,138.9 ms` |
| **VersionGuard Frozen CLI (`--strict-policy`, `0.1.0-poc.0`)** | `16` | `1` | `4` | `15` | `94.12%` | `80.00%` | `86.49%` | `2,048.9 ms` |
| **VersionGuard Frozen (Severity-Aware JSON consumer)** | `19` | `0` | `1` | `16` | `100.00%` | `95.00%` | `97.44%` | `2,048.9 ms` |
| **Treatment C (`Baseline B + VersionGuard Frozen CLI`)** | `20` | `4` | `0` | `12` | `83.33%` | `100.00%` | `90.91%` | `6,187.8 ms` |

- **Option B Verdict:** **`NO-GO`** — Existing incumbent tools (`Baseline B+`) already achieve `95.24%` Precision, `100.00%` Recall, and `97.56%` F1 without requiring a custom compiler wrapper. Frozen VersionGuard CLI fails both `>= 95%` Precision (`94.12%`, FP on legitimate upgrade `OPTB-01`) and `>= 90%` Recall (`80.00%`, FN on `OPTB-06/07` drift, `OPTB-13` parent `tsconfig.base.json` weakening, `OPTB-34` deprecated API). Treatment C adds `0` TP, `+1` FP, and `+2,048.9 ms` (`+49.5%`) runtime overhead. Recommended final action: **archive as an open-source research artifact (`docs/RESEARCH_ARCHIVE.md`)**.

---

## 6. Known Engineering Defect Ledger (Frozen `0.1.0-poc.0` — Held Unmodified for Archive Integrity)
Because Gate 3 returned `NO-GO`, `src/` and `dist/` remain frozen to preserve all SHA-256 audit trails; the following confirmed PoC defects remain explicitly open and documented prior to any future pivot:
1. **`DEFECT-001` (`OPEN`):** `V2-16` `.passthrough()` emits both `VG-ZOD-012` and generic `VG-COMPAT-DEP` at the same site.
2. **`DEFECT-002` (`OPEN`):** `V2-05` TypeScript `TS2769` stops after reporting the first excess property (`required_error`) before reporting `invalid_type_error`.
3. **`DEFECT-003` (`DIAGNOSED / OPEN`):** Sequential in-process `eval-held-out.ts` accumulates `564.6 MB` RSS; isolated single CLI runs stay within `195–203 MB` RSS.
4. **`DEFECT-004` (`OPEN`):** `held-out-v2` (`n=26`) was authored in the same development context as the 12 Zod rules.
5. **`DEFECT-005` (`OPEN`):** Automated security tests still lack live symlink, circular symlink (`ELOOP`), Windows junction, external `tsconfig` `extends`, and `.git/config` `diff.external` injection cases.
6. **`DEFECT-006` (`OPEN`):** Automated semantic tests still lack `@types/*` runtime-vs-declaration separation, `TS2305`/`TS2724`, and lockfile-drift cases.
7. **`DEFECT-007` (`OPEN`):** Automated tests still lack an actual child-process kill assertion verifying `--timeout-ms` terminates runaway processes cleanly with zero orphans.
8. **`DEFECT-008` (`OPEN`):** Automated CLI lifecycle tests still lack subprocess tests for `baseline`, `init`, `uninstall`, interrupted install, and existing-hook preservation.
9. **`DEFECT-009` (`OPEN` — Discovered by Remote Windows GitHub Actions CI):** In frozen `src/policy/policy-engine.ts`, `absProjectRoot` uses `path.resolve(projectRoot)` rather than canonical `fs.realpathSync.native`, so passing an uncanonicalized Windows 8.3 short path (e.g., `RUNNER~1` from `os.tmpdir()` on Windows CI runners) causes `path.relative(gitRoot, absProjectRoot)` to mismatch Git's long path (`runneradmin`). Canonicalizing paths in callers/tests avoids the issue while preserving the frozen `src/` SHA-256 baseline.
