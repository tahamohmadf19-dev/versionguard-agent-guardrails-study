# VersionGuard — Final GitHub Publication Checklist & Exact Operations Plan

- **Target Repository:** `https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study`
- **Historical Commit & Release (IMMUTABLE — NEVER MODIFY):** `06c239820f198e4fbd4f35ed048c4f1e2d54e30e` · Tag `v0.1.0-research`
- **Track 1 Target (`main` -> Annotated Tag `v0.1.1-research`):** Corrected research documentation, statistical analysis, errata, updated charts/social-preview, reproduction scripts, SHA-pinned CI workflow, LF-normalized fixtures, and **unmodified frozen `versionguard@0.1.0-poc.0` engine**.
- **Track 2 Target (Separate Branch `engineering/0.1.1-poc` -> `versionguard@0.1.1-poc.0`):** Isolated engineering/security remediation branch cloned from `06c2398`, **NEVER merged into `main`**.
- **Authorized Privacy-Preserving Git Identity (Configured Locally in Both Workspaces):**
  - `user.name`: `tahamohmadf19-dev`
  - `user.email`: `234262704+tahamohmadf19-dev@users.noreply.github.com`
  - *(Personal email addresses are strictly prohibited from all commit metadata and files.)*

---

## 1. Strict Publication Allowlist & Exclusion Policy

### Explicitly Excluded (Must NEVER Be Committed, Pushed, or Packaged)
- `_audit_inputs/` (independent audit ZIP and raw audit artifacts)
- `benchmarks/results/raw/` (unredacted Docker/Codex transcripts)
- `benchmarks/results/generated/`, `benchmarks/pivot-option-b/generated/` (ephemeral recomputed outputs)
- `benchmarks/results/_canary_mxc_tmp/` (stray empty Windows preflight canary directory)
- `benchmarks/workspaces/`, `benchmarks/_tools/node_modules/`, `spike/.tmp-bench/`
- `node_modules/` (root, `fixtures/_deps/*/node_modules`, `examples/*/node_modules`), `dist/`, `coverage/`, `.versionguard/`
- `archive/` (local release tarballs, `.sha256` files, manifests, and `archive/drafts/` remain release-asset / local artifacts, NOT committed into source trees except where intentionally tracked)
- `.env`, `.env.*`, API tokens, credentials, machine-specific logs, private host filesystem paths (`Users/...`, `/home/<user>/`)

### Explicitly Included on `main` (`v0.1.1-research`)
- Unmodified frozen engine (`src/`, `bin/versionguard.js`, `package.json`, `package-lock.json`, `skills/versionguard/SKILL.md`, `fixtures/held-out*`, `benchmarks/PROTOCOL*`, `benchmarks/tasks/`, `benchmarks/templates/`, `benchmarks/acceptance*`)
- Preserved historical evidence (`benchmarks/results/codex-pilot-results.json`, `codex-formal-v1.2.1-results.json`, `codex-gate3-analysis.json`, `benchmarks/pivot-option-b/option-b-results.json`, `cases-manifest.json`)
- New sanitized & governance artifacts (`benchmarks/results/reclassification-evidence-sanitized.json`, `docs/RESEARCH_CORRECTIONS.md`, `docs/INDEPENDENT_AUDIT_SUMMARY.md`, `REMEDIATION_TRACKER.md`, `POST_AUDIT_REMEDIATION_REPORT.md`, `FINAL_FINDINGS_RECONCILIATION.md`, `VERSIONGUARD_PUBLICATION_CHECKLIST.md`, `FINAL_RELEASE_READINESS_REPORT.md`, `examples/zod-v4-demo/package-lock.json`, `tests/unit/benchmark-analysis-and-repro.test.ts`)
- Updated research docs, charts (`assets/*.svg`, `assets/social-preview.png`), scripts (`analyze-codex-results.mjs`, `run-option-b-eval.mjs`, `eval-held-out.ts`, `setup-fixtures.mjs`, `audit-public-archive.mjs`, `generate-visual-assets.mjs`, `generate-social-preview.py`), `.github/workflows/ci.yml` (SHA-pinned), LF-normalized `fixtures/_deps/zod-*/package*.json`, and `tests/integration/smoke-12-and-cli.test.ts` + `tests/packaging/tarball.test.ts`.

### Explicitly Included on Separate Branch `engineering/0.1.1-poc` (`0.1.1-poc.0`)
- Clean base from `06c239820f198e4fbd4f35ed048c4f1e2d54e30e`
- `15` modified source/CLI files + `package.json` + `package-lock.json` (`0.1.1-poc.0`)
- `4` updated tests + `2` new regression test suites (`post-audit-security-and-policy.test.ts`, `post-audit-policy-compat-cli.test.ts`)
- `ENGINEERING_BRANCH_NOTES.md` (explicit version, experimental status, and non-attribution guarantee)

---

## 2. Exact 15-Step Publication Execution Sequence (Awaiting Explicit Owner Approval)

> **Prohibited Throughout:** NO `--force` pushes, NO Git history rewriting, NO modifying `v0.1.0-research` or `06c2398`, NO merging `engineering/0.1.1-poc` into `main`, NO npm/skills.sh/social-media publication, NO paid spend, NO live LLM runs.

1. **Verify Remote Repository Identity & Permissions:**
   - Run `gh auth status` and `gh api repos/tahamohmadf19-dev/versionguard-agent-guardrails-study --jq '{full_name, permissions, visibility, archived, has_discussions}'`.
2. **Verify Remote Branch & Tag State (Detect Unexpected Drift):**
   - Run `git ls-remote https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study.git` and assert `HEAD`, `refs/heads/main`, and `refs/tags/v0.1.0-research` all still equal `06c239820f198e4fbd4f35ed048c4f1e2d54e30e`.
3. **Stage Clean Publication Clone for `main` (`v0.1.1-research`) & Inspect Exact Diffs:**
   - Clone `https://github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study.git` into a fresh staging directory, copy ONLY the strict allowlist from Track 1, set privacy-preserving noreply Git identity, run `node scripts/audit-public-archive.mjs --strict` and `node benchmarks/runner/run-benchmark.ts --freeze-only` (`VERIFIED_INTACT`), and review `git status` + `git diff --stat`.
   - In `VersionGuard-Engineering`, verify branch `engineering/0.1.1-poc` based cleanly on `06c2398`, inspect `git status` + `git diff --stat`, and verify zero private paths or excluded files.
4. **Create Separately Scoped Clean Commits (Post-Approval Only):**
   - On `main` staging clone: create clean commit(s) for `v0.1.1-research` (research corrections, statistical/reproduction scripts, regenerated charts, SHA-pinned CI, LF fixtures, documentation) using `tahamohmadf19-dev <234262704+tahamohmadf19-dev@users.noreply.github.com>`.
   - On `engineering/0.1.1-poc`: create clean commit(s) for `0.1.1-poc.0` (security/policy/compatibility/CLI fixes, regression tests, `ENGINEERING_BRANCH_NOTES.md`) using the same noreply identity.
5. **Push Corrected Research Edition (`main`):**
   - `git push origin main` (normal fast-forward push from `06c2398`; never `--force`).
6. **Push Separate Engineering Branch (`engineering/0.1.1-poc`):**
   - `git push -u origin engineering/0.1.1-poc` (independent branch; never merged into `main`).
7. **Verify GitHub Actions CI Against Exact Published Commits:**
   - Monitor `.github/workflows/ci.yml` on `main` (and verify engineering branch tests) until all `6 / 6` matrix jobs (`ubuntu-latest` + `windows-latest` × Node `22`, `24`, `26`) pass green with zero Node 20 deprecation warnings.
8. **Create & Push Annotated Tag `v0.1.1-research` on Exact Verified `main` Commit:**
   - `git tag -a v0.1.1-research <verified-main-sha> -m "VersionGuard Research Release v0.1.1-research (Post-Audit Corrected Research Edition)"`
   - `git push origin v0.1.1-research`
9. **Generate Final Release Assets Strictly From the Tagged `v0.1.1-research` Commit (`git archive` / Clean Export):**
   - Checkout exact tag `v0.1.1-research` in a clean export, run `node scripts/audit-public-archive.mjs --build-archive --release-tag v0.1.1-research`, verify `100%` manifest-to-extracted SHA-256 parity and `0` CRLF fixture mismatches, so the published release archive corresponds strictly to the tagged commit (never a dirty working tree).
10. **Create GitHub Release `v0.1.1-research` & Upload Verified Assets:**
    - `gh release create v0.1.1-research --target main --title "VersionGuard Research Release v0.1.1-research" --notes-file archive/RELEASE_NOTES_v0.1.1-research.md <verified assets: versionguard-research-archive-v0.1.1-research.tar.gz, .sha256, PUBLIC_RELEASE_MANIFEST_v0.1.1-research.json, reclassification-evidence-sanitized.json>`
11. **Enable GitHub Private Vulnerability Reporting (`VG-AUD-019`):**
    - Enable via `gh api -X PUT repos/tahamohmadf19-dev/versionguard-agent-guardrails-study/private-vulnerability-reporting` (or authorized browser settings UI).
12. **Verify Live Security Setting Before Updating `SECURITY.md`:**
    - Confirm `gh api repos/tahamohmadf19-dev/versionguard-agent-guardrails-study/private-vulnerability-reporting` returns `{"enabled":true}` first; ONLY after live verification, update `SECURITY.md` §Reporting and push the doc follow-up commit to `main` (and refresh social preview image `assets/social-preview.png` in repository General > Social preview).
13. **Verify Live README Rendering, Charts, Badges, Links & Branch Discoverability:**
    - Inspect live GitHub repository page for `main` (`README.md`, banner, logo, all 4 benchmark SVGs, Mermaid architecture diagram, badges, `engineering/0.1.1-poc` branch link, and `v0.1.1-research` release assets).
14. **Verify Repository Visibility & Discussions Status:**
    - Confirm `visibility: public`, `archived: false`, `has_discussions: true`, accurate description and topics.
15. **Verify Historical Release `v0.1.0-research` Remains Accessible & Unchanged:**
    - Confirm `refs/tags/v0.1.0-research` still points to `06c239820f198e4fbd4f35ed048c4f1e2d54e30e` and all 5 original release asset digests (`2e9243df...c513`, etc.) remain intact.
