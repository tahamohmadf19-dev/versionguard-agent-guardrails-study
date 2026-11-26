# VersionGuard — Reproducibility Guide

This guide reproduces every empirical result reported in [RESEARCH_ARCHIVE.md](RESEARCH_ARCHIVE.md) and [VALIDATION_REPORT.md](VALIDATION_REPORT.md) without modifying the frozen `versionguard@0.1.0-poc.0` engine (`src/`, `dist/`, `src/rules/`) or historical benchmark datasets.

---

## 1. Prerequisites

- **Verified Host Environment:** Windows 11 (`Node v24.14.0`, `npm 11.9.0`, `Git 2.51+`) or Linux (`Node 22.x`, `24.x`, `26.x`).
- **Optional (for Linux runtime & Docker isolation checks):** Docker Desktop / Docker Engine (`linux/amd64`).
- **Zero External APIs Required for Offline Reproduction:** Sections 2–6 execute completely offline with **zero** LLM inference calls and **zero** paid API keys.

---

## 2. Reproduce Frozen PoC Engine & Automated Test Suite (`0.1.0-poc.0`)

```bash
# Install dependencies with lifecycle scripts disabled
npm ci --ignore-scripts

# Install pinned offline Zod fixture packages (3.24.4, 3.25.76, 4.6.7) and demo deps
node scripts/setup-fixtures.mjs

# Build, typecheck, lint, and run 23 automated Vitest tests
npm run build
npm run typecheck
npm run lint
npm test

# Verify zero runtime dependency vulnerabilities
npm audit --omit=dev

# Run the standalone CLI against the Zod v4 demonstration project
node bin/versionguard.js inspect --cwd ./examples/zod-v4-demo
node bin/versionguard.js check --cwd ./examples/zod-v4-demo
node bin/versionguard.js check --cwd ./examples/zod-v4-demo --json
node bin/versionguard.js explain VG-ZOD-001
```

Expected demo result: `4` Zod v4 diagnostics (`VG-ZOD-001`, `VG-ZOD-002`, `VG-ZOD-004`, `VG-ZOD-006`), exit code `1`.

---

## 3. Reproduce Cross-Platform Linux (`Node 22 / 24 / 26`) & Windows CLI Performance

```bash
# Windows single-CLI cold/warm P50/P95 and peak RSS across 1, 10, and 25 files
node benchmarks/runner/measure-poc-perf.mjs
# Output: benchmarks/results/poc-perf-windows.json

# Genuine Linux amd64 verification across node:22/24/26-bookworm-slim (requires Docker)
node benchmarks/runner/verify-linux-runtimes.mjs
# Output: benchmarks/results/linux-runtime-compat.json
```

---

## 4. Reproduce Gate 2 Held-Out Evaluations (`held-out-v1` & `held-out-v2`)

Requires real pinned Zod fixture packages under `fixtures/_deps/zod-{3.24.4,3.25.76,4.6.7}` (installable offline/locally with `npm install --ignore-scripts` per version directory if freshly cloned without `_deps/`):

```bash
# Evaluate untouched SHA-256 sealed held-out-v2 (expected: 95.00% P, 95.00% R, 0/3 v3 FP)
node scripts/eval-held-out.ts --dataset held-out-v2

# Verify archived failed held-out-v1 (expected: 93.75% P, 83.33% R, 88.24% F1)
node scripts/eval-held-out.ts --dataset held-out-v1
```

---

## 5. Reproduce the 36-Case Deterministic CI/PR Evaluation (Option B — Zero LLM Calls)

Requires `benchmarks/_tools/node_modules` (`typescript`, `eslint`, `typescript-eslint`) and `fixtures/_deps/zod-{3.24.4,3.25.76,4.6.7}`, both installed cleanly via:

```bash
node scripts/setup-fixtures.mjs --with-bench-tools
node benchmarks/pivot-option-b/run-option-b-eval.mjs
```

- Verifies `benchmarks/pivot-option-b/cases-manifest.json` against frozen SHA-256 (`benchmarks/pivot-option-b/cases-manifest.sha256.json`).
- Runs real `tsc --noEmit`, real `eslint` (`typescript-eslint` `projectService: true`), real `git diff -U0 HEAD` filtering, real `tsc --showConfig` diffing, and unmodified `dist/orchestrator/analyze.js` across all 36 isolated temporary Git repositories.
- Writes complete per-case & aggregate JSON to `benchmarks/pivot-option-b/option-b-results.json`.

---

## 6. Verify Historical 39-Run Codex Study & Freeze Integrity (Zero LLM Calls)

```bash
# 1. Verify original Claude protocol & frozen PoC engine SHA-256 manifest
node benchmarks/runner/run-benchmark.ts --freeze-only

# 2. Verify offline benchmark templates & acceptance tests
node benchmarks/runner/verify-infra.mjs

# 3. Inspect forensic aggregates from the preserved 9 pilot + 30 formal runs
# (Reads benchmarks/results/codex-pilot-results.json and codex-formal-v1.2.1-results.json)
node benchmarks/runner/analyze-codex-results.mjs
```

> **Note on Raw Logs:** Gitignored raw JSONL transcripts (`benchmarks/results/raw/`) are retained locally on the original workstation and excluded from public archive packages per `AMEND-009` privacy rules; all per-run structured metrics, token counts, durations, failure reasons, and forensic aggregates are preserved in `benchmarks/results/codex-pilot-results.json`, `benchmarks/results/codex-formal-v1.2.1-results.json`, and `benchmarks/results/codex-gate3-analysis.json`.

---

## 7. Reproduce the Docker Linux Agent Isolation Harness (Non-Inference Preflight)

```bash
# Build pinned non-root Linux benchmark image (no credentials embedded)
docker build \
  -f benchmarks/docker/Dockerfile.codex-bench-v1.2.1 \
  -t versionguard-codex-bench:node24-codex0.167-v121 \
  benchmarks/docker

# Run all 12 mandatory non-inference isolation, bwrap deny-read, and managed-hook checks (0 LLM calls)
node benchmarks/runner/verify-docker-codex-preflight.mjs

# Verify v1.2.1 freeze manifest and schedule without spending live quota
node benchmarks/runner/run-codex-docker-benchmark.ts --mode dry-run
```

> **Important:** Live runs (`--mode formal-90 --confirm-owner-authorized`) require an authenticated Codex CLI session and consume subscription/API quota; they are **NOT** required to reproduce the study's recorded datasets or verify isolation guarantees.
