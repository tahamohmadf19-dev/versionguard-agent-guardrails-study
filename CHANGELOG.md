# Changelog

> Note: The GitHub research release tag (`v0.1.0-research`) tracks the published study archive, documentation, and benchmark evidence. The frozen evaluated implementation package version in `package.json` remains `0.1.0-poc.0` to preserve exact SHA-256 parity with all recorded experiments.

## v0.1.0-research (2026-11-27 — Public Research Archive Release)
- Published complete empirical study: *Do Modern Coding Agents Still Need Version-Aware Guardrails? An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases* ([docs/RESEARCH_ARCHIVE.md](docs/RESEARCH_ARCHIVE.md)).
- Preserved unmodified frozen `versionguard@0.1.0-poc.0` implementation and all SHA-256 freeze manifests (`VERIFIED_INTACT`).
- Recorded complete results of 39 isolated Docker Linux coding-agent runs (`9` exploratory `v1.2.0` pilot runs + `30` formal `v1.2.1` Wave 1 runs on `Codex CLI 0.167.0` / `gpt-6.2-sol`, Gate 3 `NO-GO`, [ADR-011](docs/decisions/ADR-011-gate3-codex-falsification.md)).
- Recorded complete 36-case deterministic offline CI/PR pivot evaluation comparing `Baseline A`, `Baseline B`, `Baseline B+ (tsc --showConfig)`, frozen `VersionGuard CLI`, and `Treatment C` (Option B `NO-GO`, [ADR-012](docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md)).
- Added programmatic benchmark SVG charts, minimalist research branding, `CITATION.cff`, `LESSONS_LEARNED.md`, `docs/REPRODUCTION.md`, `docs/REUSABLE_COMPONENTS.md`, `docs/PRIVACY_SECURITY_AUDIT.md`, and `scripts/setup-fixtures.mjs` for clean-clone & GitHub Actions reproducibility.
- Closed active product development track; no npm publication executed.

## 0.1.0-poc.0 (2026-11-26 — Frozen Local Proof-of-Concept Implementation)
- Completed Phase 0 foundation and Phase 1 Engineering Spike (`Gate 1 PASS`).
- Implemented sandboxed TypeScript 6.0.3 semantic provider (`AMEND-005`), 5-tuple symbol provenance resolver (`zod@3.24.4`, `zod@3.25.76`, `zod@4.6.7`, `zod/v3`, `zod/v4`, `zod/mini`), 12 reviewed Zod compatibility rules (`VG-ZOD-001..012`), structural Git/Session baseline anti-bypass policy engine (`AMEND-004`), prompt-injection-safe bounded diagnostics (`AMEND-009`), CLI, Claude Code `PostToolUse`/`PreToolUse` contract adapter, and `agentskills.io` `SKILL.md`.
- Passed Gate 2 on untouched SHA-256-sealed `held-out-v2` (`95.00%` Precision, `95.00%` Recall, `0/3` v3/`zod/v3` false positives) after archiving failed `held-out-v1` transparently.
