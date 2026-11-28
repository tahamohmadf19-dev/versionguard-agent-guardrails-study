# CLAUDE.md — VersionGuard Operational Guide

## 1. Project Purpose
VersionGuard (working name) is a local-first, deterministic dependency intelligence and compatibility enforcement layer for AI coding agents and developers. It resolves actual installed package versions and entry-point API generations via TypeScript's semantic engine, provides evidence-backed corrective diagnostics, and detects newly introduced dependency mutations and type-safety bypasses relative to a baseline.

## 2. Critical Architecture Constraints
- **Runtime:** Node.js 24 LTS primary (`>=22.0.0`), ESM, TypeScript, npm.
- **Dependencies:** Runtime `dependencies` restricted to `typescript@6.0.3` and `semver@7.8.6`.
- **Semantic Isolation:** Only `src/semantic/` imports `typescript`, isolated behind `SemanticProvider`.
- **Compiler Security:** Custom `CompilerHost` enforces workspace/dependency path boundaries (`fs.realpath`), handles symlinks/junctions safely, caps file sizes, and never executes untrusted package code (`import()`/`require()`).
- **Git Safety:** Always invoke `git` via `execFile` (`shell: false`) with `--no-ext-diff` and `--no-textconv`.
- **Prompt Injection Defense:** Never pass raw JSDoc, package descriptions, or README text into agent feedback (`additionalContext`). Use trusted templates and validated structured identifiers only.
- **Resource Discipline:** Check free RAM; keep test concurrency bounded (`maxWorkers: 1` when free RAM < 4 GB); never spawn persistent background daemons.

## 3. Authorization Boundaries & Current Gate State
- **Current Project State:** Frozen PoC `0.1.0-poc.0` (`v0.1.1-research` post-audit corrected research archive) — **Gate 1 `PASS`**, **Gate 2 `PASS`**, **Gate 3 `NO-GO` (`ADR-011` + `2026-11-28` Addendum: `INCONCLUSIVE_ZERO_ERROR_BASELINE`)**, **Strategic Pivot Option B `NO-GO` (`ADR-012`)** -> **Archived as Honest Open-Source Research Artifact ([docs/RESEARCH_ARCHIVE.md](docs/RESEARCH_ARCHIVE.md), [docs/RESEARCH_CORRECTIONS.md](docs/RESEARCH_CORRECTIONS.md))**. Do NOT modify frozen `src/`/`dist/` inside this research archive, pursue additional product pivots, implement React 19 expansion, or consume the remaining 60 live Codex attempts without explicit new owner authorization.
- **Authorized:** Local file edits inside `<repository-root>` (excluding frozen `0.1.0-poc.0` engine & historical benchmark datasets), script-disabled verified npm installs (`--ignore-scripts`), local builds/tests, synthetic temp git repos in `os.tmpdir()`, local tarball verification.
- **Prohibited without separate explicit owner approval:** `git commit`, `git push`, `git merge` in this repo; remote repository creation or GitHub settings changes; `npm publish`; paid API usage; exceeding `99` combined live Codex benchmark attempts (`39/99` used, `60` remaining); global config edits (`~/.claude/`, `~/.codex/`).

## 4. Required Verification Commands
- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run build`

## 5. Source-of-Truth Documents
- Master Plan & Amendments: `docs/MASTER_IMPLEMENTATION_PLAN.md`
- Requirements: `docs/REQUIREMENTS.md`
- Architecture: `docs/ARCHITECTURE.md`
- ADRs: `docs/decisions/`
- Traceability: `docs/TRACEABILITY_MATRIX.md`
- Risks: `docs/RISK_REGISTER.md`
- Live Task Ledger & State: `docs/PROJECT_STATUS.md`
- Empirical Validation & Benchmarks: `docs/VALIDATION_REPORT.md`

## 6. Session Recovery Procedure
1. Read `docs/PROJECT_STATUS.md` and `git status`.
2. Inspect active gates and the first task in `IN_PROGRESS`, `IMPLEMENTED_UNVERIFIED`, or `NOT_STARTED`.
3. Run `npm test` to verify current baseline health before continuing.

## 7. Hard Stop Conditions
Stop and report immediately if: (a) a mandatory phase gate (`Gate 1/2/3/4/5`) fails after bounded remediation, (b) Phase 11 live Claude subscription quota approval is reached, (c) core hypothesis is falsified (`NO-GO`), or (d) an operation requires unauthorized permissions or external spend.
