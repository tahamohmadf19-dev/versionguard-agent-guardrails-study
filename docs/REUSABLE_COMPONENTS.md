# VersionGuard — Reusable Engineering Component Inventory

Although VersionGuard's product tracks (`Gate 3` AI-agent hook under a zero-error frontier ceiling, and `Option B` CI/PR pivot against incumbent CI tools) resulted in **`NO-GO`** product decisions, the codebase contains **9 cleanly isolated, MIT-licensed engineering components** that are directly reusable in future TypeScript tooling, static-analysis, security-sandbox, and agent-benchmarking projects.

> **Important Security Notice for Downstream Reusers (`v0.1.1-research`):** The frozen `versionguard@0.1.0-poc.0` source in this research archive retains known security and policy defects documented in [`SECURITY.md`](../SECURITY.md) and [`REMEDIATION_TRACKER.md`](../REMEDIATION_TRACKER.md) to preserve byte-for-byte SHA-256 parity with historical experimental runs. Before adopting any component below in production, review its **Known Limitations & Post-Audit Fixes** entry (implemented and regression-tested on the isolated `0.1.1-poc.0` engineering remediation branch).

---

## 1. `SandboxedFs` — Canonical-Path Filesystem Boundary Guard
- **Location:** `src/workspace/sandbox-fs.ts`
- **Dependencies:** Node built-ins only (`node:fs`, `node:path`) — **zero external dependencies**.
- **Public Interface:**
  - `new SandboxedFs({ projectRoot, extraAllowedRoots?, maxSourceFileBytes?, maxLockfileBytes? })`
  - `resolveSafePath(targetPath, enforceSensitiveBlock?)`, `readTextFile(targetPath, isLockfile?)`, `fileExists()`, `directoryExists()`, `getDirectories()`, `listFilesRecursive()`, `getViolations()`.
- **Capabilities:** Enforces canonical `fs.realpathSync.native` containment inside allowed roots, blocks `.env` / `.env.*` and `.git` reads, rejects NUL bytes and circular symlinks (`ELOOP`), caps source (`5 MB`) and lockfile (`50 MB`) sizes, and deduplicates security violation records.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** In frozen `0.1.0-poc.0`, `.env`/`.git` segment filtering ran only before `fs.realpathSync.native` (`VG-AUD-016`), so an in-repo symlink pointing to `.env` could bypass the block; automated symlink/`ELOOP` tests were missing (`DEFECT-005`). Both are fixed and regression-tested in `0.1.1-poc.0`.
- **Future Applications:** Any local static analyzer, MCP server, code indexer, or compiler wrapper reading untrusted repositories.

## 2. `ProvenanceResolver` — 5-Tuple TypeScript Symbol Provenance Engine
- **Location:** `src/provenance/resolver.ts`
- **Dependencies:** `semver@7.8.6`, `SandboxedFs`, `src/contracts/types.ts`.
- **Public Interface:**
  - `new ProvenanceResolver(sandbox).resolveFromDeclarationFile(declFilePath, fileImportSpecifiers?) -> SymbolProvenance`
  - Returns `{ status, runtimePackage, installedVersion, declarationPackage, declarationVersion, resolvedEntryPoint, apiGeneration }`.
- **Capabilities:** Walks up from any TypeScript `.d.ts` declaration path inside `node_modules/` to resolve the exact owning package & version, separates DefinitelyTyped `@types/*` declaration versions from sibling runtime package versions, distinguishes subpath API generations (`zod`, `zod/v3`, `zod/v4`, `zod/mini`), and abstains cleanly (`insufficient_evidence`) on ambiguity.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** Subpath generation rules are specialized for `zod`; `@types/*` separation unit tests (`DEFECT-006`) were added in `0.1.1-poc.0`.
- **Future Applications:** Automated codemods, SBOM/API usage telemetry, monorepo SDK migration trackers, or dependency impact analyzers.

## 3. `Ts6SemanticProvider` & `SemanticProvider` Interface — Sandboxed TypeScript 6 Language Service
- **Location:** `src/semantic/ts6-provider.ts`, `src/contracts/types.ts`
- **Dependencies:** `typescript@6.0.3`, `SandboxedFs`, `ProvenanceResolver`.
- **Public Interface:**
  - `SemanticProvider.analyze(request: SemanticAnalysisRequest): Promise<SemanticAnalysisResult>`
  - `loadEffectiveTsConfigOptions()`, `extractEffectiveTsConfigFlagsFromContent()`, `scanFileForTypeBypasses()`.
- **Capabilities:** Isolates all `typescript` Compiler API imports behind a single adapter (`SemanticProvider`), runs stateless single-shot `ts.createLanguageService` over a sandboxed `LanguageServiceHost`, extracts semantic (`TS2339`, `TS2551`, `TS2305`, `TS2769`, `TS2353`, `TS7053`) and suggestion (`TS6385`, `TS6387`) diagnostics with resolved aliased symbols (handling barrel re-exports), and performs comment-safe AST scanning for type-safety bypasses.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** In frozen `0.1.0-poc.0`, `TS2769` stops at the first excess property (`DEFECT-002`), repeated in-process calls accumulate V8 RSS (`DEFECT-003` — isolate via subprocess), `extractEffectiveTsConfigFlagsFromContent` does not read parent `extends` configs from `baselineRef` (`OPTB-13` / `VG-AUD-008`), `@ts-expect-error` / double-casts / `: any` annotations and bracket/destructuring accesses (`VG-AUD-023`) were missed. All except V8 arena accumulation (`DEFECT-003`) are fixed in `0.1.1-poc.0`.
- **Future Applications:** Any TypeScript 6 static analyzer, custom lint engine, or compiler-backed code intelligence service.

## 4. `runNodeScriptWithHardTimeout` — Deterministic Subprocess Kill Wrapper
- **Location:** `src/semantic/subprocess-runner.ts`
- **Dependencies:** Node built-ins only (`node:child_process`) — **zero external dependencies**.
- **Public Interface:**
  - `runNodeScriptWithHardTimeout(scriptPath, args, timeoutMs, cwd, stdinData?) -> Promise<Result<{ stdout, stderr, exitCode }>>`
- **Capabilities:** Enforces genuine hard `SIGKILL` termination on synchronous CPU-bound Node/TypeScript workloads that cannot be interrupted by in-thread `AbortSignal.timeout`.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** Does not kill detached grandchild process trees; in frozen `0.1.0-poc.0`, signal-terminated workers returned `exitCode: 1` (`code ?? 1`, conflated with API-error exit code `1`, `VG-AUD-030`) and lacked an automated timeout-kill test (`DEFECT-007`). Fixed (`code ?? 2`) and tested in `0.1.1-poc.0`.
- **Future Applications:** Running untrusted TypeScript compilers, AST parsers, or plugin scripts with deterministic wall-clock limits.

## 5. Safe Git Execution & Structural AST Baseline Diffing
- **Location:** `src/policy/git-baseline.ts`, `src/policy/policy-engine.ts`
- **Dependencies:** `semver@7.8.6`, `SandboxedFs`, `scanFileForTypeBypasses`.
- **Public Interface:**
  - `execSafeGit(cwd, args)`, `readGitFileAtRef(gitRoot, ref, relPath)`, `collectGitBaselineContext(projectRoot, requestedBaseline?)`
  - `saveSessionSnapshot()`, `loadSessionSnapshot()`, `clearSessionSnapshot()`
  - `diffStructuralBypasses(baselineBypasses, currentBypasses)`, `evaluateBaselinePolicies(...)`.
- **Capabilities:** Invokes `git` strictly via `execFileSync` (`shell: false`) with `-c core.fsmonitor=false -c diff.external= --no-ext-diff --no-textconv`, handles unborn `HEAD`, untracked `-z` files, renames (`-M30%`), and session snapshots; fingerprints AST bypasses by `kind::scopeKey::normalizedSnippet` so line moves, renames, and Prettier reformatting produce `0` false positives (`OPTB-16, 17, 18, 26, 27`).
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** Frozen `0.1.0-poc.0` had several confirmed policy/security bugs: unvalidated `--baseline` Git ref (`VG-AUD-005`), non-semver specifier crash (`VG-AUD-006`), `--strict-policy` blocking `VG-DEP-004:info` upgrades (`VG-AUD-007`), working-tree `versionguard.config.json` self-allowlisting (`VG-AUD-004`), parent `tsconfig` `extends` gap (`VG-AUD-008`), unstaged/snapshot rename FPs (`VG-AUD-010`), and Windows DOS 8.3 short-path mismatch on direct API calls (`DEFECT-009` / `VG-AUD-024`). All are fixed and regression-tested in `0.1.1-poc.0`.
- **Future Applications:** Custom Git PR quality gates, technical-debt ratchet tools, or safe Git wrappers for untrusted repositories.

## 6. Prompt-Injection-Safe Diagnostic Formatter
- **Location:** `src/diagnostics/formatter.ts`
- **Dependencies:** `src/contracts/types.ts` only — **zero external dependencies**.
- **Public Interface:**
  - `deduplicateCompatibilityDiagnostics()`, `deduplicatePolicyDiagnostics()`, `formatHumanReport()`, `formatBoundedAgentFeedback(report, maxChars = 1200)`.
- **Capabilities:** Enforces deterministic sorting/deduplication, strict character budgets (`<= 1200` chars) for agent hook injection, and never forwards untrusted free-form JSDoc or package descriptions into agent context.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** Frozen `0.1.0-poc.0` echoed unsanitized `package.json` `version`/`name` strings into `formatBoundedAgentFeedback` (`VG-AUD-009`) and allowed a specific rule (`VG-ZOD-012`) plus generic fallback (`VG-COMPAT-DEP`) to duplicate at the same site (`DEFECT-001`). Strict version/package sanitization and same-site deduplication are fixed in `0.1.1-poc.0`.
- **Future Applications:** Any AI-agent hook, MCP tool response serializer, or LLM-facing static analyzer requiring prompt-injection resistance.

## 7. `CompatibilityRuleEngine` & Declarative Rule Contract
- **Location:** `src/rules/engine.ts`, `src/rules/zod-pack.ts`, `src/contracts/validators.ts`
- **Dependencies:** `semver@7.8.6`.
- **Public Interface:**
  - `new CompatibilityRuleEngine(rules?)`, `evaluate(events, allowedRuleIds?)`, `findRuleById(ruleId)`.
- **Capabilities:** Matches normalized semantic events against version-ranged, API-generation-scoped declarative rules with official evidence URLs and replacement templates, plus zero-dependency runtime config validation.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** Only Zod rules (`12`) are populated; `diagnosticId` embedded absolute host paths in `0.1.0-poc.0` (`VG-AUD-030`, changed to portable relative POSIX paths in `0.1.1-poc.0`).
- **Future Applications:** Internal company SDK migration checkers (where private breaking changes are absent from public LLM training weights).

## 8. Atomic Agent Settings Installer (`Claude Code` Adapter Pattern)
- **Location:** `src/adapters/claude/adapter.ts`
- **Dependencies:** `node:fs`, `node:path`, `runAnalysis`, `formatBoundedAgentFeedback`.
- **Public Interface:**
  - `handleClaudePostToolUse()`, `handleClaudePreToolUse()`, `installClaudeIntegration()`, `uninstallClaudeIntegration()`.
- **Capabilities:** Preserves existing user hooks in **`.claude/settings.json`** (corrected from an earlier doc typo), uses write-temp-then-rename atomic persistence, and cleanly removes only owned entries on uninstall.
- **Known Limitations (`0.1.0-poc.0`) & Post-Audit Fixes (`0.1.1-poc.0`):** Live Claude Code execution remains unverified (`claude` CLI unauthenticated). In frozen `0.1.0-poc.0`, `PreToolUse` blocked `tsconfig.json` but missed `versionguard.config.json`, `tsconfig.base.json`/`tsconfig.*.json`, `.versionguard/baseline.json`, `bun add`, and `npm update` (`VG-AUD-004`), and `uninstall` left an empty `.claude/skills/` directory and wrote a `.bak` file (`VG-AUD-029`). Fixed and verified via CLI subprocess tests (`DEFECT-008`) in `0.1.1-poc.0`.
- **Future Applications:** Safe CLI installers for Claude Code / agent hook configurations without clobbering user settings.

## 9. Isolated Docker Linux + `bwrap` Coding-Agent Benchmark Framework
- **Location:** `benchmarks/docker/Dockerfile.codex-bench-v1.2.1`, `benchmarks/runner/verify-docker-codex-preflight.mjs`, `benchmarks/runner/run-codex-docker-benchmark.ts`, `benchmarks/runner/analyze-codex-results.mjs`, `benchmarks/pivot-option-b/run-option-b-eval.mjs`
- **Dependencies:** Docker Engine, Node 24+, pinned `@openai/codex` / `eslint` / `typescript` inside container image.
- **Capabilities:**
  - Kernel-enforced non-root (`uid 1001`, `--cap-drop=ALL`, `--memory=2g --cpus=2 --pids-limit=256`) single-run containers with zero host home or repo mounts.
  - Double-layered credential protection (`auth.json:ro` outside `/workspace` + `bubblewrap` `deny_read` verified `DENIED`).
  - Official Linux `/etc/codex/` managed hook injection with zero trust-bypass flags and zero host `~/.codex/` modifications.
  - Permanent hard attempt-cap ledger (`codex-attempt-ledger.json`), incremental JSON persistence with resume support, SHA-256 freeze manifests, external hook telemetry, fail-closed analysis scripts (`analyze-codex-results.mjs` repaired in `v0.1.1-research`), and independent host-side acceptance tests.
- **Known Limitations:** Bind-mounting Windows NTFS into Linux containers adds significant I/O overhead (`~10 s` per hook invocation) compared to native Linux ext4; host free RAM should be >= 4 GB before timing benchmarks.
- **Future Applications:** **Directly reusable** to run scientifically valid, leak-proof A/B/C benchmarks on *any* future coding-agent tool, MCP server, skill, or model!
