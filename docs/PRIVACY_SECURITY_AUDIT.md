# VersionGuard — Privacy, Security & Licensing Audit (Public Archive Readiness)

- **Audit Date:** 2026-11-27
- **Audit Tool:** `scripts/audit-public-archive.mjs` (deterministic scan over all proposed public archive files)
- **Scope:** All repository files proposed for public archival (`archive/PUBLIC_RELEASE_MANIFEST.json`), excluding gitignored local artifacts (`node_modules/`, `dist/`, `benchmarks/results/raw/`, `benchmarks/_tools/node_modules/`, `fixtures/_deps/`, `archive/`).

---

## 1. Automated Scan Summary (Post-Remediation)

| Audit Category | Initial Scan Findings | Remediation Applied | Final Status |
|---|---:|---|---|
| **Credentials / API Keys / Tokens / Private Keys** | `0` | None needed (`auth.json` never copied into repo or Docker images) | **`PASS (0 findings)`** |
| **Private Host Filesystem Paths (Windows/WSL user-home paths)** | `8` lines across `6` non-frozen files | Replaced with `<repository-root>`, relative Markdown links, or dynamic `os.homedir()` / `REPO_ROOT` without altering any frozen SHA-256 artifact | **`PASS (0 findings)`** |
| **Machine Username Exposure** | `8` lines across `6` non-frozen files | Eliminated alongside private host paths | **`PASS (0 findings)`** |
| **Personal Information / Real Emails** | `0` real emails (`a@b.com` synthetic test strings in `T09.acceptance.mjs` and `smoke-12-and-cli.test.ts` only) | Verified synthetic; preserved frozen test files intact | **`PASS (0 PII)`** |
| **Unrelated Host/Project Data** | `0` in public candidate files (raw Docker logs in gitignored `benchmarks/results/raw/` excluded from public archive) | Confirmed excluded via `.gitignore` and archive manifest | **`PASS (0 unrelated data)`** |
| **Raw Benchmark Transcripts & Local Caches** | Present locally in gitignored `benchmarks/results/raw/` | Excluded from `PUBLIC_RELEASE_MANIFEST.json` and local archive tarball per `AMEND-009` | **`PASS (Excluded)`** |

---

## 2. Licensing & Third-Party Notice Verification

- **Project License:** `MIT` ([LICENSE](../LICENSE), copyright 2026 VersionGuard Contributors).
- **Runtime Dependencies (`package.json` `dependencies` — strictly 2 packages, `npm audit --omit=dev`: `0` vulnerabilities):**
  1. `typescript@6.0.3` — **Apache-2.0** (compatible with MIT; attributed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md))
  2. `semver@7.8.6` — **ISC** (compatible with MIT; attributed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md))
- **Benchmark Container Tools (not bundled in repository; installed at Docker build time via `Dockerfile.codex-bench*`):** `@openai/codex@0.167.0`, `@upstash/context7-mcp@4.8.0`, `eslint@10.15.0`, `typescript-eslint@8.74.0`, `typescript@6.0.3`, `semver@7.8.6`.

---

## 3. Security Architecture & Residual Limitations (Honest Disclosure)

- **Verified Controls in Frozen `0.1.0-poc.0`:**
  - Zero network requests (`net.connect` spy verified `0` calls during full analysis).
  - Read-only guarantee over inspected workspaces (SHA-256 file hashes verified unchanged).
  - `.env` / `.env.*` and `.git` reads blocked inside `SandboxedFs`.
  - Prompt-injection defense (`AMEND-009`): zero raw JSDoc or untrusted `node_modules` text forwarded into agent feedback.
  - Safe Git execution: `execFileSync` (`shell: false`) with `-c core.fsmonitor=false -c diff.external= --no-ext-diff --no-textconv`.
- **Known Residual Security Test Gaps (Held Unmodified in Frozen PoC):**
  - `DEFECT-005`: No automated live tests yet for symlinks, Windows junctions, circular symlink `ELOOP`, external `tsconfig` `extends`, or adversarial `.git/config` `diff.external` injection.
  - `DEFECT-007`: No automated live test verifying `--timeout-ms` kills runaway subprocesses with zero orphaned children.
  - `OPTB-13`: Effective `tsconfig` diff does not detect weakening made inside an inherited parent `tsconfig.base.json` when child `tsconfig.json` is untouched.

---

## 4. Publication Governance & Release Scope

Consistent with the project closure (`ADR-012`) and owner publication authorization:
1. Public release is packaged exclusively as the audited GitHub research archive (`tahamohmadf19-dev/versionguard-agent-guardrails-study`, release tag `v0.1.0-research`, manifest `archive/PUBLIC_RELEASE_MANIFEST.json`, archive tarball `versionguard-research-archive-v0.1.0-research.tar.gz`).
2. Repository naming (`versionguard-agent-guardrails-study`) explicitly distinguishes this archived empirical study from unrelated commercial/npm packages (`version-guard` on npm, "VersionGuard Approvals" on Atlassian Marketplace).
3. Git commits use a GitHub noreply author identity with zero personal email exposure; raw benchmark transcripts (`benchmarks/results/raw/`), local `node_modules/`, and private draft notes (`archive/drafts/`) remain strictly excluded.
4. No package is published to `npm` or `skills.sh`, and no further product development is planned.
