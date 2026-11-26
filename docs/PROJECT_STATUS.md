# VersionGuard — Project Status & Persistent Task Ledger

- **Last Updated:** 2026-11-27 (Project Closed — Frozen as Open-Source Research Artifact after Gate 3 `NO-GO` [`ADR-011`] and Strategic Pivot Option B `NO-GO` [`ADR-012`]; Local Archive & Release Manifest Verified)
- **Workspace:** `<repository-root>` (dedicated local repository; zero commits/pushes executed)
- **Host Environment:** Windows 11 Pro (`10.0.26300`, i7-13700H, 15.65 GB RAM), Node `v24.14.0`, npm `11.9.0`, Git `2.51.1.windows.1`, Docker Desktop `29.9.3` (`linux/amd64`).
- **Final Gate & Decision Ledger:**
  - **Gate 1 (Engineering Spike):** `PASS`
  - **Gate 2 (Held-Out Accuracy on `held-out-v2`):** `PASS` (`95.00%` P / `95.00%` R, `0/3` v3 FP)
  - **Gate 3 (Primary Hypothesis — 39 Live Docker Codex Runs):** **`NO-GO` (`ADR-011`)** — Zero-error ceiling effect on `gpt-6.2-sol` (`0/26` baseline API errors; Group C added `+15.5%` duration and `+16.0%` tokens vs Group B). `60 / 99` live attempts conserved.
  - **Strategic Pivot Gate (Option B — 36-Case Deterministic Offline CI/PR Evaluation):** **`NO-GO` (`ADR-012`)** — Incumbent tools (`Baseline B+`: diff-ESLint + `tsc --showConfig` + `npm ci` + manifest/lockfile semver diff) achieved **`95.24%` Precision, `100.00%` Recall, `97.56%` F1**, outperforming both frozen VersionGuard CLI (`94.12%` P / `80.00%` R / `86.49%` F1) and Treatment C (`83.33%` P / `100.00%` R / `+49.5%` latency).
  - **Phases 13–19 (MVP Expansion & Product Launch):** **`TERMINATED / ARCHIVED`** — Project recommended for archiving as an honest open-source research artifact (`docs/RESEARCH_ARCHIVE.md`).

## Task Ledger

| Task ID | Phase | Req ID | Status | Dependencies | Key Files | Verification | Actual Results | Remaining Risks | Next Action |
|---|---|---|---|---|---|---|---|---|---|
| VG-T001..027 | Ph 0–11A | Core PoC + Claude Track | `VERIFIED` | Owner Auth | `src/*`, `dist/*`, `fixtures/held-out-v2/*`, `benchmarks/PROTOCOL.md` | `typecheck`, `lint`, `23/23` tests, Linux `Node 22/24/26`, SHA-256 freeze | Frozen `0.1.0-poc.0` intact (`VERIFIED_INTACT`) | `DEFECT-001..008` preserved unmodified | Archive intact |
| VG-T028..030 | Ph 11B–12 | EVAL-02..05 | `VERIFIED` (**`NO-GO`**) | Docker Linux | `PROTOCOL_CODEX_v1.2.0/1.md`, `codex-pilot-results.json`, `codex-formal-v1.2.1-results.json`, `codex-gate3-analysis.json`, `ADR-011` | `12/12` preflight + `39/99` live Codex runs | Gate 3 **`NO-GO`** (frontier ceiling effect; `60` attempts saved) | Scope limited to `gpt-6.2-sol` + Zod | Preserved in Research Archive |
| VG-T031 | Pivot B | Competitive + Reuse + 36-Case Offline Eval | `VERIFIED` (**`NO-GO`**) | Gate 3 `NO-GO` | `benchmarks/pivot-option-b/cases-manifest.json`, `run-option-b-eval.mjs`, `option-b-results.json`, `ADR-012` | SHA-256 frozen `36` cases (`0` LLM calls), real `tsc` + `eslint` + `tsc --showConfig` + frozen VG | **`NO-GO`**: `Baseline B+` `97.56%` F1 (`100%` R) vs VG CLI `86.49%` F1 (`80%` R) & Treatment C `90.91%` F1 | Incumbents already solve problem | Stop further pivots |
| VG-T032 | Archive | Research Artifact | `VERIFIED` | Pivot B `NO-GO` | `docs/RESEARCH_ARCHIVE.md`, `docs/VALIDATION_REPORT.md`, `docs/RISK_REGISTER.md`, `CLAUDE.md` | All SHA-256 manifests + PoC suite verified | Ready for owner decision on archiving (zero commits/pushes made) | Remote repo / publish unexecuted | Await owner archive confirmation |
