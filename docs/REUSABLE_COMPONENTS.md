# VersionGuard — Reusable Engineering Component Inventory

Although VersionGuard's product hypotheses (`Gate 3` and `Option B`) were empirically falsified, the codebase contains **9 cleanly isolated, MIT-licensed engineering components** that are directly reusable in future TypeScript tooling, static-analysis, security-sandbox, and agent-benchmarking projects.

---

## 1. `SandboxedFs` — Canonical-Path Filesystem Boundary Guard
- **Location:** `src/workspace/sandbox-fs.ts`
- **Dependencies:** Node built-ins only (`node:fs`, `node:path`) — **zero external dependencies**.
- **Public Interface:**
  - `new SandboxedFs({ projectRoot, extraAllowedRoots?, maxSourceFileBytes?, maxLockfileBytes? })`
  - `resolveSafePath(targetPath, enforceSensitiveBlock?)`, `readTextFile(targetPath, isLockfile?)`, `fileExists()`, `directoryExists()`, `getDirectories()`, `listFilesRecursive()`, `getViolations()`.
- **Capabilities:** Enforces canonical `fs.realpathSync.native` containment inside allowed roots, blocks `.env` / `.env.*` and `.git` reads, rejects NUL bytes and circular symlinks (`ELOOP`), caps source (`5 MB`) and lockfile (`50 MB`) sizes, and deduplicates security violation records.
- **Known Limitations:** Automated live test coverage for symlinks, Windows junctions, and `ELOOP` cycles remains open (`DEFECT-005`).
- **Future Applications:** Any local static analyzer, MCP server, code indexer, or compiler wrapper reading untrusted repositories.

## 2. `ProvenanceResolver` — 5-Tuple TypeScript Symbol Provenance Engine
- **Location:** `src/provenance/resolver.ts`
- **Dependencies:** `semver@7.8.6`, `SandboxedFs`, `src/contracts/types.ts`.
- **Public Interface:**
  - `new ProvenanceResolver(sandbox).resolveFromDeclarationFile(declFilePath, fileImportSpecifiers?) -> SymbolProvenance`
  - Returns `{ status, runtimePackage, installedVersion, declarationPackage, declarationVersion, resolvedEntryPoint, apiGeneration }`.
- **Capabilities:** Walks up from any TypeScript `.d.ts` declaration path inside `node_modules/` to resolve the exact owning package & version, separates DefinitelyTyped `@types/*` declaration versions from sibling runtime package versions, distinguishes subpath API generations (`zod`, `zod/v3`, `zod/v4`, `zod/mini`), and abstains cleanly (`insufficient_evidence`) on ambiguity.
- **Known Limitations:** Subpath generation rules are currently specialized for `zod`; `@types/*` separation lacks dedicated unit tests (`DEFECT-006`).
- **Future Applications:** Automated codemods, SBOM/API usage telemetry, monorepo SDK migration trackers, or dependency impact analyzers.

## 3. `Ts6SemanticProvider` & `SemanticProvider` Interface — Sandboxed TypeScript 6 Language Service
- **Location:** `src/semantic/ts6-provider.ts`, `src/contracts/types.ts`
- **Dependencies:** `typescript@6.0.3`, `SandboxedFs`, `ProvenanceResolver`.
- **Public Interface:**
  - `SemanticProvider.analyze(request: SemanticAnalysisRequest): Promise<SemanticAnalysisResult>`
  - `loadEffectiveTsConfigOptions()`, `extractEffectiveTsConfigFlagsFromContent()`, `scanFileForTypeBypasses()`.
- **Capabilities:** Isolates all `typescript` Compiler API imports behind a single adapter (`SemanticProvider`), runs stateless single-shot `ts.createLanguageService` over a sandboxed `LanguageServiceHost`, extracts semantic (`TS2339`, `TS2551`, `TS2305`, `TS2769`, `TS2353`) and suggestion (`TS6385`, `TS6387`) diagnostics with resolved aliased symbols (handling barrel re-exports), and performs comment-safe AST scanning for `as any`, `<any>`, `@ts-ignore`, and `@ts-nocheck`.
- **Known Limitations:** `TS2769` stops at the first excess property (`DEFECT-002`); repeated in-process calls accumulate V8 RSS (`DEFECT-003` — isolate via subprocess for batch scans); `extractEffectiveTsConfigFlagsFromContent` overrides only `tsconfig.json` and does not overlay parent `extends` files from a Git ref (`OPTB-13`).
- **Future Applications:** Any TypeScript 6 static analyzer, custom lint engine, or compiler-backed code intelligence service.

## 4. `runNodeScriptWithHardTimeout` — Deterministic Subprocess Kill Wrapper
- **Location:** `src/semantic/subprocess-runner.ts`
- **Dependencies:** Node built-ins only (`node:child_process`) — **zero external dependencies**.
- **Public Interface:**
  - `runNodeScriptWithHardTimeout(scriptPath, args, timeoutMs, cwd, stdinData?) -> Promise<Result<{ stdout, stderr, exitCode }>>`
- **Capabilities:** Enforces genuine hard `SIGKILL` termination on synchronous CPU-bound Node/TypeScript workloads that cannot be interrupted by in-thread `AbortSignal.timeout`.
- **Known Limitations:** Does not kill detached grandchild process trees; automated timeout-expiry kill test remains open (`DEFECT-007`).
- **Future Applications:** Running untrusted TypeScript compilers, AST parsers, or plugin scripts with deterministic wall-clock limits.

## 5. Safe Git Execution & Structural AST Baseline Diffing
- **Location:** `src/policy/git-baseline.ts`, `src/policy/policy-engine.ts`
- **Dependencies:** `semver@7.8.6`, `SandboxedFs`, `scanFileForTypeBypasses`.
- **Public Interface:**
  - `execSafeGit(cwd, args)`, `readGitFileAtRef(gitRoot, ref, relPath)`, `collectGitBaselineContext(projectRoot, requestedBaseline?)`
  - `saveSessionSnapshot()`, `loadSessionSnapshot()`, `clearSessionSnapshot()`
  - `diffStructuralBypasses(baselineBypasses, currentBypasses)`, `evaluateBaselinePolicies(...)`.
- **Capabilities:** Invokes `git` strictly via `execFileSync` (`shell: false`) with `-c core.fsmonitor=false -c diff.external= --no-ext-diff --no-textconv`, handles unborn `HEAD`, untracked `-z` files, renames (`-M30%`), and session snapshots; fingerprints AST bypasses by `kind::scopeKey::normalizedSnippet` so line moves, renames, and Prettier reformatting produce `0` false positives (`OPTB-16, 17, 18, 26, 27`).
- **Known Limitations:** Parent `tsconfig.base.json` is read from working tree rather than `baselineRef` (`OPTB-13`); `VG-DEP-004` (`info`) is mixed into `policyDiagnostics` without severity filtering in `--strict-policy` (`OPTB-01`).
- **Future Applications:** Custom Git PR quality gates, technical-debt ratchet tools, or safe Git wrappers for untrusted repositories.

## 6. Prompt-Injection-Safe Diagnostic Formatter
- **Location:** `src/diagnostics/formatter.ts`
- **Dependencies:** `src/contracts/types.ts` only — **zero external dependencies**.
- **Public Interface:**
  - `deduplicateCompatibilityDiagnostics()`, `deduplicatePolicyDiagnostics()`, `formatHumanReport()`, `formatBoundedAgentFeedback(report, maxChars = 1200)`.
- **Capabilities:** Enforces deterministic sorting/deduplication, strict character budgets (`<= 1200` chars) for agent hook injection, and never forwards untrusted free-form JSDoc or package metadata into agent context.
- **Known Limitations:** Deduplication keys on `ruleId`, allowing a specific rule (`VG-ZOD-012`) and generic fallback (`VG-COMPAT-DEP`) to both appear at the same site (`DEFECT-001`).
- **Future Applications:** Any AI-agent hook, MCP tool response serializer, or LLM-facing static analyzer requiring prompt-injection resistance.

## 7. `CompatibilityRuleEngine` & Declarative Rule Contract
- **Location:** `src/rules/engine.ts`, `src/rules/zod-pack.ts`, `src/contracts/validators.ts`
- **Dependencies:** `semver@7.8.6`.
- **Public Interface:**
  - `new CompatibilityRuleEngine(rules?)`, `evaluate(events, allowedRuleIds?)`, `findRuleById(ruleId)`.
- **Capabilities:** Matches normalized semantic events against version-ranged, API-generation-scoped declarative rules with official evidence URLs and replacement templates, plus zero-dependency runtime config validation.
- **Known Limitations:** Only Zod rules (`12`) are populated.
- **Future Applications:** Internal company SDK migration checkers (where custom private breaking changes are not in public LLM weights!).

## 8. Atomic Agent Settings Installer (`Claude Code` Adapter Pattern)
- **Location:** `src/adapters/claude/adapter.ts`
- **Dependencies:** `node:fs`, `node:path`, `runAnalysis`, `formatBoundedAgentFeedback`.
- **Public Interface:**
  - `handleClaudePostToolUse()`, `handleClaudePreToolUse()`, `installClaudeIntegration()`, `uninstallClaudeIntegration()`.
- **Capabilities:** Preserves existing user hooks in `.claude/settings.local.json`, uses write-temp-then-rename atomic persistence, and cleanly removes only owned entries on uninstall.
- **Known Limitations:** Live Claude Code execution remains unverified (`claude` CLI unauthenticated).
- **Future Applications:** Safe CLI installers for Claude Code / agent hook configurations without clobbering user settings.

## 9. Isolated Docker Linux + `bwrap` Coding-Agent Benchmark Framework
- **Location:** `benchmarks/docker/Dockerfile.codex-bench-v1.2.1`, `benchmarks/runner/verify-docker-codex-preflight.mjs`, `benchmarks/runner/run-codex-docker-benchmark.ts`, `benchmarks/runner/analyze-codex-results.mjs`, `benchmarks/pivot-option-b/run-option-b-eval.mjs`
- **Dependencies:** Docker Engine, Node 24+, pinned `@openai/codex` / `eslint` / `typescript` inside container image.
- **Capabilities:**
  - Kernel-enforced non-root (`uid 1001`, `--cap-drop=ALL`, `--memory=2g --cpus=2 --pids-limit=256`) single-run containers with zero host home or repo mounts.
  - Double-layered credential protection (`auth.json:ro` outside `/workspace` + `bubblewrap` `deny_read` verified `DENIED`).
  - Official Linux `/etc/codex/` managed hook injection with zero trust-bypass flags and zero host `~/.codex/` modifications.
  - Permanent hard attempt-cap ledger (`codex-attempt-ledger.json`), incremental JSON persistence with resume support, SHA-256 freeze manifests, external hook telemetry, and independent host-side acceptance tests.
- **Known Limitations:** Bind-mounting Windows NTFS into Linux containers adds significant I/O overhead (`~10s` per hook invocation) compared to native Linux ext4.
- **Future Applications:** **Directly reusable** to run fast, scientifically valid, leak-proof A/B/C benchmarks on *any* future coding-agent tool, MCP server, skill, or model!
