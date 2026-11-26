# Security Policy & Threat Model — VersionGuard

> **Research Disclaimer:** This repository preserves an archived, experimental research proof-of-concept (`versionguard@0.1.0-poc.0`). It is **not** actively maintained as a commercial product and is **not intended as a production security control**.

## Implemented Security Boundaries (Frozen `0.1.0-poc.0`)
1. **Local-First, Zero-Network Core:** VersionGuard performs zero network calls and emits zero telemetry during workspace inspection or analysis (verified via `net.connect` spy in `tests/security/sandbox-and-privacy.security.test.ts`).
2. **No Execution of Untrusted Code:** Target repository source files, `package.json`, `package-lock.json`, `tsconfig.json`, and `node_modules` declarations are parsed strictly as data (`JSON.parse` / TypeScript static analysis). VersionGuard never executes `import()` or `require()` on inspected packages and never runs repository lifecycle scripts.
3. **Sandboxed Compiler Filesystem Host (`AMEND-005`):** All file reads inside the TypeScript compiler and configuration host validate canonical `fs.realpathSync.native` containment within the authorized project root, workspace root, and bundled TypeScript standard library. `.env` / `.env.*` files, `.git/` internals, NUL bytes, circular symlinks (`ELOOP`), and oversized files (`> 5 MB` source, `> 50 MB` lockfile) are blocked.
4. **Safe Git Execution (`AMEND-004`):** Git commands execute strictly via `execFileSync` (`shell: false`) with `-c core.fsmonitor=false`, `-c diff.external=`, `--no-ext-diff`, and `--no-textconv`.
5. **Indirect Prompt Injection Defense (`AMEND-009`):** Raw JSDoc comments, package descriptions, and README files from `node_modules` are never injected into AI agent context (`additionalContext`). Agent feedback is generated exclusively from trusted internal templates and validated structured identifiers (`<= 1200` chars).
6. **Non-Destructive Agent Integration:** Project-local `.claude/settings.local.json` integration backs up existing files, refuses malformed JSON, preserves pre-existing user hooks, writes atomically, and never modifies global `~/.claude/` or `~/.codex/` settings.

## Residual Risks & Unverified Security Test Gaps
- **Hooks Are Not an OS Sandbox:** Agent hooks operate inside the agent lifecycle; an agent granted unrestricted shell access can mutate files outside editor hooks.
- **Unverified Automated Security Test Vectors (`DEFECT-005`, `DEFECT-007`):** Live automated tests for symlink traversal, Windows junctions, `ELOOP` cycles, external `tsconfig` `extends`, adversarial `.git/config` `diff.external` injection, and live child-process kill under `--timeout-ms` were not added prior to freezing the PoC.
- **Parent `tsconfig` Weakening Gap (`OPTB-13`):** The frozen policy engine does not detect weakening inside a parent `tsconfig.base.json` when child `tsconfig.json` is unchanged.
- **Third-Party Agent Transmission:** While VersionGuard itself transmits zero data, third-party coding agents transmit conversation context to their configured providers under their own privacy policies.

## Reporting Issues
For concerns regarding published archive artifacts or accidental sensitive data exposure, please open a private report via GitHub Security Advisories on the public repository (`tahamohmadf19-dev/versionguard-agent-guardrails-study`).
