# VersionGuard — Requirements Specification

## Functional Requirements (FR)
- **FR-01:** Safe project root discovery, effective `tsconfig.json` resolution (including `extends`), and pure-JSON parsing of `package.json` and `package-lock.json` (v2/v3) with degraded-mode diagnostics (`VG-ENV-*`) for missing `node_modules` or non-npm lockfiles.
- **FR-02:** 5-part symbol provenance resolution (`runtimePackage`, `installedVersion`, `declarationPackage`, `resolvedEntryPoint`, `apiGeneration`) via TypeScript's module/symbol resolution, distinguishing `zod@3.24.4`, `zod@3.25.76` (`.` vs `./v4`), and `zod@4.6.7` (`.` vs `./v3` vs `./mini`), plus `@types/*` declaration packages.
- **FR-03:** Resolution across aliased imports, barrel re-exports, workspaces, and nested/multiple installed package versions.
- **FR-04:** Receiver-type provenance extraction on missing-member/signature diagnostics (`TS2339`, `TS2305`, `TS2551`, `TS2353`), abstaining (`insufficient_evidence`) on `any`, `unknown`, or ambiguous union receivers.
- **FR-05:** Structured deprecation detection via TypeScript suggestion diagnostics (`TS6385` / `TS6387`), classified separately from breaking incompatibilities.
- **FR-06:** Reviewed compatibility rule matching (`Zod` in PoC; `Zod` + `React 19` in MVP P0) with separate compatibility vs policy namespaces and explicit diagnostic coverage reporting (`AMEND-006`).
- **FR-07:** Git & session baseline engine supporting unborn `HEAD`, tracked, untracked (`git ls-files --others --exclude-standard -z`), staged, unstaged, renamed, deleted, pre-existing dirty state, and explicit session snapshots (`AMEND-004`).
- **FR-08:** Structural/semantic baseline diffing (resilient to line shifts, formatting, and file renames) for newly introduced `as any`, `<any>`, `@ts-ignore`, `@ts-nocheck`, manifest range vs installed version downgrades/mutations, and weakened effective `tsconfig` flags (`strict`, `noImplicitAny`, `strictNullChecks`), defaulting to `report-only` with explicit exception/approval rules (`AMEND-004`).
- **FR-09:** Standalone CLI (`check`, `explain`, `inspect`, `baseline`, `init`, `uninstall`) with deterministic human and `--json` output and documented exit codes (`0`, `1`, `2`).
- **FR-10:** Isolated Claude Code integration (`PostToolUse` `Report-Only` default via `hookSpecificOutput.additionalContext`, optional `PreToolUse` policy mode) and `agentskills.io`-compliant `skills/versionguard/SKILL.md`.

## Non-Functional Requirements (NFR)
- **NFR-01:** Node.js 24 LTS primary runtime; compatible with Node.js 22, 24, and 26 across Windows and Linux (`IMPLEMENTED_UNVERIFIED` until executed on each target OS/Node runtime per `AMEND-010`).
- **NFR-02:** Deterministic output ordering and reproducible JSON payloads.
- **NFR-03:** Adaptive resource bounds (`AMEND-002`): measured Cold/Warm P50/P95 latency and peak RSS; single-worker execution under low RAM (`< 4 GB` free); hard timeout isolation via terminable child process when `--timeout-ms` is enforced (`AMEND-005`).
- **NFR-04:** Production runtime dependencies strictly limited to `typescript@6.0.3` and `semver@7.8.6`.
- **NFR-05:** Agent `additionalContext` bounded to `<= 1200` characters by default.
- **NFR-06:** Persistent single-source project state across `CLAUDE.md` and `docs/*`.

## Security & Privacy Requirements (SEC & PRIV)
- **SEC-01:** Zero execution of untrusted code (`no import()/require()` of target repo files; `--ignore-scripts`).
- **SEC-02:** Zero raw JSDoc, README, or free-form package strings in agent output; structured validated fields + trusted templates only (`AMEND-009`).
- **SEC-03:** Safe `git` invocation via `execFile` (`shell: false`) with `--no-ext-diff`, `--no-textconv`, and `--` path separators (`AMEND-004`).
- **SEC-04:** Custom `CompilerHost` and `ParseConfigHost` enforcing `fs.realpathSync` containment across source reads, module resolution, `tsconfig` extends, symlinks, circular symlinks, and Windows junctions (`AMEND-005`).
- **SEC-05:** Input size caps (`<= 5 MB` per source/config file, `<= 50 MB` per lockfile, `<= 5,000` source files default cap) and terminable subprocess execution for hard timeouts (`AMEND-005`).
- **SEC-06:** Non-destructive project-local `.claude/settings.json` backup, validation, atomic merge, and clean uninstall; zero global `~/.claude/` edits.
- **SEC-07:** Read-only guarantee on all inspected repository source, manifest, and lockfile files.
- **PRIV-01..04:** Zero network calls or telemetry; `.env*` exclusion; project-isolated cache; path/credential scrubbing in public benchmark artifacts (`AMEND-009`) and honest third-party agent disclosure.

## DX, Evaluation & Distribution Requirements (DX / EVAL / DIST)
- **DX-01..05:** Zero-config `check`, `NO_COLOR`/CI support, offline `explain <ID>`, `<30s` reproducible demo, validated rule authoring schema.
- **EVAL-01..05:** Frozen SHA-256 `held-out` dataset with externalized ground-truth labels (`Precision >= 95%`, `Recall >= 90%`), 9-run Pilot + 90-run benchmark harness (gated on owner quota approval), honest denominators and abstention reporting (`AMEND-006..008`).
- **DIST-01..04:** Pre-publication name clearance, clean external `.tgz` install test including `skills/`, license verification (`MIT`/`Apache-2.0`/`ISC`), and `agentskills.io` spec validation (`AMEND-010`).
