# VersionGuard — System Architecture

## 1. Layered Module Boundaries
`CLI / Claude Adapter` -> `AnalysisOrchestrator (with optional Subprocess Timeout Wrapper)` -> `WorkspaceInspector | CompatibilityRuleEngine | BaselinePolicyEngine` -> `SemanticProvider (Ts6SemanticProvider with Sandboxed CompilerHost) + ProvenanceResolver` -> `Contracts`.

Strict rule: Only `src/semantic/` imports `typescript`. Compatibility diagnostics (`compatibilityDiagnostics`) and policy diagnostics (`policyDiagnostics`) are modeled, evaluated, and summarized in distinct channels (`AMEND-006`).

## 2. Sandboxed Compiler & Config Host (`AMEND-005`)
`SandboxedHost` wraps `ts.sys` / `ts.CompilerHost` / `ts.ParseConfigHost`:
1. Resolves canonical paths via `fs.realpathSync` (catching `ELOOP` circular symlinks and broken links safely).
2. Permits reads ONLY within: (a) canonical `projectRoot` (excluding `.env*` and `.git/`), (b) canonical bundled `typescript/lib` directory for standard `lib.*.d.ts`, and (c) explicitly configured workspace root when monorepo root is detected.
3. Enforces per-file byte limit (`5 MB` for `.ts/.tsx/.d.ts/.json`) before reading into memory.
4. For hard CLI/Hook `--timeout-ms` guarantees, `runAnalysisWithHardTimeout` spawns a child Node worker process that can be deterministically terminated (`child.kill('SIGKILL')`) if synchronous type-checking hangs.

## 3. Structural Baseline & Git Safety (`AMEND-004`)
1. All Git commands execute via `execFile('git', ['-c', 'core.fsmonitor=false', ...args], { shell: false })` with `--no-ext-diff` and `--no-textconv` on diff/show invocations, plus `-z` NUL-delimited path parsing to handle spaces, Unicode, and renames (`-M`) safely across Windows and Linux.
2. **Structural Bypass Comparison:** Instead of relying purely on raw diff line numbers (which break under code movement, reformatting, or file renames), VersionGuard parses both the **baseline file content** (`HEAD:<oldPath>` or saved `SessionSnapshot`) and the **current working file content** using fast single-file AST scanning (`ts.createSourceFile`) to count and fingerprint structural bypass occurrences (`as any`, `<any>`, `@ts-ignore`, `@ts-nocheck`) per enclosing function/declaration scope, flagging ONLY net-new bypasses!
3. **Effective TSConfig Policy Diff:** Compares effective resolved compiler options (`ts.parseJsonConfigFileContent` across `extends` chains) between baseline and current workspace so weakening an inherited base config or overriding `strict: false` is accurately detected.
