# VersionGuard — Privacy, Security & Licensing Audit (`v0.1.1-research`)

- **Audit Date:** `2026-11-28` (Post-Audit Remediation Edition `v0.1.1-research`, superseding the `2026-11-27` `v0.1.0-research` snapshot while preserving historical `v0.1.0-research` intact)
- **Audit Tool:** `scripts/audit-public-archive.mjs --strict` (deterministic scan over all candidate public release files)
- **Scope:** All repository files proposed for `v0.1.1-research` (`archive/PUBLIC_RELEASE_MANIFEST_v0.1.1-research.json`), strictly excluding gitignored/private artifacts (`_audit_inputs/`, `benchmarks/results/raw/`, `benchmarks/results/generated/`, `benchmarks/pivot-option-b/generated/`, `benchmarks/results/_canary_mxc_tmp/`, `node_modules/`, `dist/`, `archive/`, `.env*`). Note: lightweight LF-normalized manifest files under `fixtures/_deps/zod-*/package*.json` and `examples/zod-v4-demo/package-lock.json` *are* included in the public manifest (zero `node_modules` directories included).

---

## 1. Automated Publication Privacy & Safety Scan (`v0.1.1-research`)

| Audit Category | Initial `v0.1.0` Findings | Post-Audit `v0.1.1-research` Verification | Final Status |
|---|---:|---|---|
| **Credentials / API Keys / Tokens / Private Keys** | `0` | `0` matches across all candidate files (`auth.json` never stored in repo or images) | **`PASS (0 findings)`** |
| **Private Host Filesystem Paths (`Users/...`, `/home/<user>/`)** | `8` (cleaned in `v0.1.0`) | `0` matches (`audit-public-archive.mjs` strengthened with generic `/home/<user>/` regex per `VG-AUD-022`; only container `/home/bench/.codex` remains) | **`PASS (0 findings)`** |
| **Machine Username & Personal Email Exposure** | `8` (cleaned in `v0.1.0`) | `0` real personal emails or machine usernames; local Git author configured to privacy-preserving GitHub noreply identity (`234262704+tahamohmadf19-dev@users.noreply.github.com`) | **`PASS (0 PII)`** |
| **Raw Audit Inputs & Raw Benchmark Transcripts** | Excluded | `_audit_inputs/` (independent audit ZIP/evidence) and `benchmarks/results/raw/` strictly excluded; only sanitized command+exit-code excerpts published in `benchmarks/results/reclassification-evidence-sanitized.json` (`VG-AUD-003`) | **`PASS (Excluded)`** |
| **CRLF Line-Ending Consistency (`VG-AUD-020`)** | `6` fixture manifests CRLF in `v0.1.0` | All `6` `fixtures/_deps/zod-*/package*.json` + `examples/zod-v4-demo/package-lock.json` normalized to `LF` (`hasCR = false`) and gated automatically in `audit-public-archive.mjs` | **`PASS (0 CRLF)`** |
| **Markdown Link Integrity & PNG Metadata** | `0` broken | `0` broken relative links; `0` sensitive PNG text/EXIF metadata chunks | **`PASS (0 findings)`** |

---

## 2. Licensing & Third-Party Notice Verification

- **Project License:** `MIT` ([LICENSE](../LICENSE), copyright 2026 VersionGuard Contributors).
- **Runtime Dependencies (`package.json` `dependencies` — strictly 2 packages, `npm audit --omit=dev`: `0` vulnerabilities):**
  1. `typescript@6.0.3` — **Apache-2.0** (compatible with MIT; attributed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md))
  2. `semver@7.8.6` — **ISC** (compatible with MIT; attributed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md))
- **Benchmark Container Tools (not bundled in repository; installed at Docker build time via `Dockerfile.codex-bench*`):** `@openai/codex@0.167.0`, `@upstash/context7-mcp@4.8.0`, `eslint@10.15.0`, `typescript-eslint@8.74.0`, `typescript@6.0.3`, `semver@7.8.6`.

---

## 3. Security Architecture & Post-Audit Disclosures (Frozen `0.1.0-poc.0` vs. `engineering/0.1.1-poc`)

- **Verified Controls in Frozen `0.1.0-poc.0` (Research Archive Baseline):**
  - Local-first, zero-network execution during workspace inspection/analysis (`0` outbound connections).
  - Read-only guarantee over inspected workspaces (SHA-256 file hashes verified unchanged).
  - External symlink, outside directory junction, path traversal (`../`), NUL byte, and file-size caps enforced inside `SandboxedFs`.
  - JSDoc prompt-injection defense (`AMEND-009`): zero raw `node_modules` JSDoc comments forwarded into agent feedback.
  - Safe Git subprocess execution: `execFileSync` (`shell: false`) with `-c core.fsmonitor=false -c diff.external= --no-ext-diff --no-textconv`.
- **Confirmed Security & Policy Defects in Frozen `0.1.0-poc.0` (Intentionally Unmodified on `main` for Historical SHA-256 Parity; Fixed & Regression-Tested on `engineering/0.1.1-poc` / `0.1.1-poc.0`):**
  - `VG-AUD-004`: Untrusted working-tree `versionguard.config.json` self-allowlisting, automatic snapshot preference over Git `HEAD`, and incomplete Claude `PreToolUse`/`PostToolUse` protection.
  - `VG-AUD-005`: Fail-open invalid `--baseline` reference degradation to `unborn-head`.
  - `VG-AUD-008` / `OPTB-13`: Parent `tsconfig` `extends` files read from working tree instead of `baselineRef`, missed deleted `tsconfig.json`, missing `noImplicitThis`/`alwaysStrict`, and missing `@ts-expect-error` / double-cast / `: any` scans.
  - `VG-AUD-009`: Untrusted `package.json` dependency keys, weakly sanitized version strings, and `resolvedEntryPoint` values reaching `formatBoundedAgentFeedback()`.
  - `VG-AUD-016` / `DEFECT-005`: In-project symlink targeting `.env` or `.git` bypassed pre-`realpath` segment checks inside `SandboxedFs`.
  - `VG-AUD-024` / `DEFECT-009`: Windows DOS 8.3 short-path mismatch on direct API calls (`evaluateBaselinePolicies()`).
  - `VG-AUD-019`: GitHub Private Vulnerability Reporting has been enabled and verified live (`{"enabled": true}`) on `tahamohmadf19-dev/versionguard-agent-guardrails-study`, and [SECURITY.md](../SECURITY.md) reflects the verified reporting flow.
  - **Do NOT deploy frozen `0.1.0-poc.0` (or experimental `0.1.1-poc.0`) as a proven production security control.**

---

## 4. Publication Governance & Track Separation

1. **`main` branch (`v0.1.1-research`):** Preserves frozen `versionguard@0.1.0-poc.0` (`--freeze-only: VERIFIED_INTACT`) alongside corrected research documentation, statistical analysis, errata, charts, and SHA-pinned GitHub Actions CI. Historical release `v0.1.0-research` (`06c2398`) remains completely untouched.
2. **Separate engineering branch (`engineering/0.1.1-poc`, `0.1.1-poc.0`):** Houses all confirmed code, security, compatibility, and CLI fixes plus regression tests, strictly separated from `main` and never credited with historical benchmark results.
3. No package is published to `npm` or `skills.sh`, and active commercial product development remains closed.
