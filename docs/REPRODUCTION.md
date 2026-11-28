# VersionGuard — Reproducibility Guide (`v0.1.1-research`)

This guide reproduces every offline verification, evaluation, and statistical summary in [RESEARCH_ARCHIVE.md](RESEARCH_ARCHIVE.md), [RESEARCH_CORRECTIONS.md](RESEARCH_CORRECTIONS.md), and [VALIDATION_REPORT.md](VALIDATION_REPORT.md) **without modifying the frozen `versionguard@0.1.0-poc.0` engine (`src/`, `dist/`, `src/rules/`) or overwriting historical benchmark results**.

---

## 1. Prerequisites

- **Verified Host Environments:** Windows 11 (`Node v24.14.0`, `npm 11.9.0`, `Git 2.51+`) and Linux (`Node 22.x`, `24.x`, `26.x`).
- **Optional (Docker isolation & Linux runtime checks):** Docker Engine / Docker Desktop (`linux/amd64`).
- **Zero External APIs Required for Offline Reproduction:** Sections 2–6 execute with **0 LLM inference calls** and **0 paid API keys**.

---

## 2. Reproduce Frozen PoC Engine & Automated Test Suite (`0.1.0-poc.0`)

```bash
# 1. Install dependencies with lifecycle scripts disabled
npm ci --ignore-scripts

# 2. Install pinned offline Zod fixture packages (3.24.4, 3.25.76, 4.6.7) and pinned demo deps
#    All target directories contain pinned package-lock.json files, keeping `git status` clean.
node scripts/setup-fixtures.mjs

# 3. Build frozen PoC engine FIRST (required before typecheck because benchmark scripts import dist/)
npm run build
npm run typecheck
npm run lint
npm test

# 4. Verify zero runtime dependency vulnerabilities
npm audit --omit=dev

# 5. Run the standalone CLI against the Zod v4 demonstration project
node bin/versionguard.js inspect --cwd ./examples/zod-v4-demo
node bin/versionguard.js check --cwd ./examples/zod-v4-demo
node bin/versionguard.js check --cwd ./examples/zod-v4-demo --json
node bin/versionguard.js explain VG-ZOD-001
```

**Expected demo result (`examples/zod-v4-demo`):** `4` Zod v4 diagnostics — **`VG-ZOD-001`**, **`VG-ZOD-002`**, **`VG-ZOD-003`**, **`VG-ZOD-006`** — exit code `1`. *(Corrected from `v0.1.0-research`, which misprinted `004` instead of `003`; see `VG-AUD-013`.)*

---

## 3. Reproduce Cross-Platform Linux (`Node 22 / 24 / 26`) & Windows CLI Performance

```bash
# Windows single-CLI cold/warm P50/P95 and peak RSS across 1, 10, and 25 files
node benchmarks/runner/measure-poc-perf.mjs

# Genuine Linux amd64 verification across node:22/24/26-bookworm-slim (requires Docker)
node benchmarks/runner/verify-linux-runtimes.mjs
```

---

## 4. Reproduce Gate 2 Held-Out Evaluations (`held-out-v2` & Historical `held-out-v1` Note)

`scripts/eval-held-out.ts` supports both `--dataset <name>` and positional `<name>` arguments (remediated per `VG-AUD-013`):

```bash
# Untouched SHA-256 sealed held-out-v2 (reproduces 100% identically with frozen 0.1.0-poc.0):
# Expected: TP=19, FP=1, FN=1 | Precision 95.00% | Recall 95.00% | F1 95.00% | 0/3 v3 FP
#           Abstention: 4.17% per decision (1/24) / 3.85% per case (1/26) | gate2Passed: true
node scripts/eval-held-out.ts --dataset held-out-v2
# (Equivalent positional syntax: `node scripts/eval-held-out.ts held-out-v2`)

# Historical held-out-v1 alias (maps to fixtures/held-out):
# IMPORTANT: Historical pre-fix failed metrics (93.75% P, 83.33% R, 88.24% F1) belonged to an
# earlier unarchived pre-fix build and are NOT reproducible from the current frozen 0.1.0-poc.0
# engine. Running frozen 0.1.0-poc.0 against fixtures/held-out produces:
#   TP=18, FP=1 (HO-15 v3 control), FN=0 | Precision 94.74% | Recall 100.00% | F1 97.30% | gate2Passed: false (exit 1)
node scripts/eval-held-out.ts --dataset held-out-v1
```

---

## 5. Reproduce the 36-Case Deterministic CI/PR Evaluation (Option B — Zero LLM Calls)

```bash
node scripts/setup-fixtures.mjs --with-bench-tools
node benchmarks/pivot-option-b/run-option-b-eval.mjs
```

- Verifies `benchmarks/pivot-option-b/cases-manifest.json` against frozen SHA-256 (`cases-manifest.sha256.json`) and records `caseGeneratorScriptSha256`.
- Executes real `tsc --noEmit`, real `eslint` (`typescript-eslint` `projectService: true`), real `git diff -U0 HEAD` filtering, real `tsc --showConfig` diffing, and unmodified `dist/orchestrator/analyze.js` across all 36 temporary Git repos.
- Writes output safely to **`benchmarks/pivot-option-b/generated/option-b-reproduced.json`** (refuses overwriting historical `benchmarks/pivot-option-b/option-b-results.json`).
- **Expected deterministic parity:** All **`216 / 216`** binary verdicts match `option-b-results.json` (`Baseline B+`: `97.56%` F1; `Treatment C+ (B+ ∪ VG)`: `95.24%` F1; `Baseline B`: `93.02%` exact F1; `Treatment C (B ∪ VG)`: `90.91%` F1; `VG Frozen CLI`: `86.49%` F1; McNemar `p = 0.219`). Absolute runtimes vary by host hardware (`+49.5%` original host vs. `+30.2%` clean-room audit host).

---

## 6. Recompute Historical 39-Run Codex Study Metrics & Verify Freeze Integrity (Zero LLM Calls)

```bash
# 1. Verify frozen PoC engine & protocol SHA-256 manifest (`VERIFIED_INTACT`, 0 mismatches)
node benchmarks/runner/run-benchmark.ts --freeze-only

# 2. Verify offline benchmark templates & acceptance tests
node benchmarks/runner/verify-infra.mjs

# 3. Independently recompute all statistics from committed per-run JSON datasets
#    Writes to `benchmarks/results/generated/codex-gate3-recomputed.json` (NEVER overwrites historical codex-gate3-analysis.json)
#    On a clean public clone without raw transcripts, pass `--skip-raw` (transcript-derived fields are marked NOT_INDEPENDENTLY_VERIFIABLE):
node benchmarks/runner/analyze-codex-results.mjs --skip-raw

#    If local raw transcripts (`benchmarks/results/raw/`) are present, require full transcript verification:
node benchmarks/runner/analyze-codex-results.mjs --require-raw
```

> **Transparency on Excluded Raw Logs:** Raw container JSONL transcripts (`benchmarks/results/raw/`) remain excluded from public releases per `AMEND-009`. Sanitized command-line + exit-code excerpts for all reclassified runs are published in [../benchmarks/results/reclassification-evidence-sanitized.json](../benchmarks/results/reclassification-evidence-sanitized.json).

---

## 7. Verify Release Archive Integrity & Line-Ending Parity (`v0.1.1-research`)

```bash
# Verify privacy, secret, Markdown link, PNG metadata, and LF fixture integrity
node scripts/audit-public-archive.mjs --strict

# Extract a release tarball and verify every file against its manifest SHA-256
sha256sum -c archive/versionguard-research-archive-v0.1.1-research.tar.gz.sha256
```

---

## 8. Reproduce the Docker Linux Agent Isolation Harness (Non-Inference Preflight)

```bash
docker build \
  -f benchmarks/docker/Dockerfile.codex-bench-v1.2.1 \
  -t versionguard-codex-bench:node24-codex0.167-v121 \
  benchmarks/docker

node benchmarks/runner/verify-docker-codex-preflight.mjs
node benchmarks/runner/run-codex-docker-benchmark.ts --mode dry-run
```

> **Note:** Live inference runs (`--mode formal-90 --confirm-owner-authorized`) require an authenticated Codex CLI session and consume quota; they are **not** required to reproduce any offline result or statistical verification above.
