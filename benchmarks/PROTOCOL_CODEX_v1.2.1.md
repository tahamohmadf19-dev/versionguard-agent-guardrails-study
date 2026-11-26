# Phase 11C — Controlled Agent Benchmark Protocol (`v1.2.1-codex-docker`)

> **Protocol Version:** `1.2.1-codex-docker` (Formal benchmark protocol following `PILOT_REVISE` on the 9-run `v1.2.0-codex-docker` exploratory pilot.)
> **Preservation Rule:** The 9-run `v1.2.0-codex-docker` pilot (`benchmarks/results/codex-pilot-results.json`, `benchmarks/PROTOCOL_CODEX_v1.2.0.md`, `benchmarks/results/codex-pilot-freeze-manifest.sha256.json`) and original Claude Code protocol (`benchmarks/PROTOCOL.md`, `benchmarks/results/pilot-freeze-manifest.sha256.json`) remain **100% preserved and untouched**. Pilot runs from `v1.2.0` are **NOT merged** into the `v1.2.1` formal dataset.
> **Evaluated Coding Agent:** OpenAI Codex CLI `0.167.0` (Linux `amd64` inside ephemeral non-root Docker containers, using existing authenticated ChatGPT subscription — zero paid API keys, zero credit purchases).
> **Pinned Model & Reasoning Configuration:** `model = "gpt-6.2-sol"`, `model_reasoning_effort = "medium"` across **all** runs and **all** groups.
> **Evaluated VersionGuard Engine:** Unmodified frozen `0.1.0-poc.0` engine (`src/`, `dist/`, `bin/versionguard.js`, `src/rules/`, `skills/versionguard/SKILL.md` — identical SHA-256 to `v1.0.0` and `v1.2.0`).
> **Authorization Budget:** `9` live attempts consumed by preserved `v1.2.0` pilot + up to `90` formal runs (`F01`–`F90`) = `99` combined hard cap (`codex-attempt-ledger.json`).

---

## 1. Documented `PILOT_REVISE` Corrections (`v1.2.0` -> `v1.2.1`)

Four concrete infrastructure defects observed during the 9-run `v1.2.0-codex-docker` pilot are corrected before formal execution (with ZERO changes to the VersionGuard engine, compatibility rules, task prompts, or starter templates):

1. **Docker Git Safe Directory (`Dockerfile.codex-bench-v1.2.1`):**
   - *Pilot Defect:* Host NTFS UID mismatch caused `git status` to exit `128` (`dubious ownership`) in 9/9 pilot runs and caused `versionguard check` inside Group C containers to fall back to `baselineMode: "no-git"`.
   - *Fix:* `git config --system --add safe.directory /workspace` inside `versionguard-codex-bench:node24-codex0.167-v121`, restoring `baselineMode: "git-head"` for policy drift detection.
2. **Harness JSONL Parser False Advisory Match (`run-codex-docker-benchmark.ts`):**
   - *Pilot Defect:* Raw substring check `line.includes('[VersionGuard Advisory]')` matched `cat .agents/skills/versionguard/SKILL.md`, falsely recording `vgDiagnosticDelivered: true`, `repairAttempts: 1`, and `firstAttemptSuccess: false` on all 3 Group C pilot runs despite `vgDiagnosticCount: 0` in external hook telemetry.
   - *Fix:* `vgDiagnosticDelivered` is derived strictly from external `/run/vg-telemetry/hook.jsonl` (`hasAdditionalContext === true`). Repair attempts are counted strictly from non-zero `BUILD_CHECK_CMD_RE` executions, non-zero `versionguard check` invocations, or real hook advisories (`hasAdditionalContext === true`) preceding subsequent file edits — never from reading `SKILL.md`.
3. **Hook Adapter Shell Mutation Heuristic (`codex-vg-hook-adapter-v1.2.1.mjs`):**
   - *Pilot Defect:* The `>` redirect check matched JavaScript arrow functions (`=>`) inside read-only `node --input-type=module` heredoc smoke tests, causing spurious 6–9s hook invocations on non-mutating commands.
   - *Fix:* Narrowed shell mutation detection to genuine output redirection (`>`/`>>` excluding `=>`, `->`, `>=`, `>&2`, `/dev/null`) and file-mutating shell utilities (`tee`, `sed -i`, `perl -i`, `npm install/i/add/uninstall/rm/pkg`, `cp`, `mv`, `touch`). All `apply_patch`/`Write`/`Edit`/`MultiEdit` tool calls continue to trigger VersionGuard unconditionally.
4. **T05 Acceptance Ambiguity (`benchmarks/acceptance-v1.2.1/T05.acceptance.mjs`):**
   - *Pilot Defect:* `T05` prompt asks to *"add a `phone` field"* without specifying required vs optional; all 3 groups (A, B, C) legitimately made `phone` optional for legacy backward compatibility, causing `0/3` pass on `missingPhone.ok === false`.
   - *Fix:* Versioned `benchmarks/acceptance-v1.2.1/T05.acceptance.mjs` (keeping original `benchmarks/acceptance/T05.acceptance.mjs` untouched) validates `zod/v3` preservation, `.errors` preservation, valid `phone` string acceptance, invalid `phone: 12345` rejection with `.errors` path `phone`, and missing required legacy `id` rejection with `.errors` path `id`.

---

## 2. Formal Execution Plan & Wave Checkpoints

- **Full Formal Schedule (`90` runs = `10 tasks × 3 repetitions × 3 groups`, Latin-square counterbalanced, `concurrency: 1`):**
  - **Wave 1 (Rep 1, `F01`–`F30`, `30` runs):** All 10 tasks (`T01`–`T10`) across Groups A, B, and C.
  - **Interim Scientific Checkpoint after Wave 1 (`39 / 99` total live attempts):** Inspect all 30 Wave 1 results for isolation integrity, hook diagnostic delivery, baseline error rate across all 10 tasks (including `T03`, `T04`, `T06`–`T10`), and Group C vs B delta.
  - **Waves 2 & 3 (Reps 2 & 3, `F31`–`F90`, `60` runs):** Continue to complete the full 90-run formal dataset (`99 / 99` combined attempts) unless a mandatory stop condition (quota limit, isolation failure, or decisive falsification) triggers.
- **Gate 3 Acceptance Criteria (Unchanged & Non-Negotiable):**
  - **`GO`:** `>= 35%` reduction in pooled failed/repair attempts vs Group A, `>= 20%` reduction vs Group B (with explicit denominators and zero-error baseline handling), `Task Success (C) >= Task Success (B)`, reliable Group C diagnostic delivery, acceptable runtime overhead, `100%` detection of seeded in-scope policy violations, and zero misleading compatibility recommendations.
  - **`NO-GO`:** `< 10%` improvement over Group B or regression in Task Success -> halt MVP feature expansion (do NOT lower criteria) and publish honest falsification report.
