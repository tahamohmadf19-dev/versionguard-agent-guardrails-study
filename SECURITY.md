# Security Policy & Threat Model — VersionGuard

> **Research Disclaimer:** This repository preserves an experimental research proof-of-concept (**frozen evaluated engine `versionguard@0.1.0-poc.0`**). Active product development is closed, and **`0.1.0-poc.0` MUST NOT be deployed as a production security control**. Confirmed security defects from the post-publication audit are disclosed transparently below and addressed separately on an isolated engineering branch (`engineering/0.1.1-poc`, `0.1.1-poc.0`, also experimental).

## Implemented Controls in Frozen `0.1.0-poc.0`
1. **Local-First, Zero-Network Core:** Performs zero outbound network calls and zero telemetry during workspace inspection or analysis.
2. **No Execution of Untrusted Repository Code:** Parses target source files, `package.json`, `package-lock.json`, `tsconfig.json`, and `.d.ts` declarations strictly as data (`JSON.parse` / TypeScript static analysis) without running `import()`, `require()`, or package lifecycle scripts.
3. **Sandboxed Compiler Filesystem Host (`AMEND-005`):** Validates canonical `fs.realpathSync.native` containment against external symlinks, directory junctions, path traversal (`../`), NUL bytes, circular junctions (`ELOOP`), and oversized files (`> 5 MB` source, `> 50 MB` lockfile).
4. **Safe Git Subprocess Execution (`AMEND-004`):** Invokes `git` strictly via `execFileSync` (`shell: false`) with `-c core.fsmonitor=false`, `-c diff.external=`, `--no-ext-diff`, and `--no-textconv`.
5. **JSDoc Prompt-Injection Resistance (`AMEND-009`):** Never forwards raw `node_modules` JSDoc comments or READMEs into agent context (`<= 1200` chars).
6. **Non-Destructive Claude Code Settings Installer:** Writes to project-local **`.claude/settings.json`** (corrected from an earlier doc error that cited `.claude/settings.local.json`), backs up existing settings, refuses malformed JSON, preserves user hooks, and never modifies global `~/.claude/` or `~/.codex/` configs.

## Confirmed Security & Policy Limitations in Frozen `0.1.0-poc.0` (Post-Audit Disclosure)
The following confirmed defects remain **unmodified in frozen `0.1.0-poc.0`** solely to preserve historical SHA-256 benchmark parity (each is fixed and regression-tested in the separate `engineering/0.1.1-poc` branch; see [REMEDIATION_TRACKER.md](REMEDIATION_TRACKER.md)):

- **Untrusted Working-Tree Config Self-Approval & Snapshot Laundering (`VG-AUD-004`):** Frozen `0.1.0-poc.0` reads `versionguard.config.json` from the working tree rather than the Git baseline (allowing an untracked config to suppress policy rules) and auto-prefers `.versionguard/baseline.json` over Git `HEAD`.
- **Fail-Open Invalid `--baseline` Reference (`VG-AUD-005`):** Frozen `0.1.0-poc.0` silently degrades an unresolvable `--baseline <ref>` to `unborn-head`, skipping dependency and `tsconfig` checks under `--strict-policy`.
- **In-Project `.env` / `.git` Symlink Containment Gap (`VG-AUD-016`):** Frozen `SandboxedFs` checks `.env` / `.git` names before `realpath` rather than after, allowing an in-project symlink pointing to `.env` to be read inside `SandboxedFs` (even though its content is not emitted in diagnostics).
- **Untrusted `package.json` Strings in Agent Channel (`VG-AUD-009`):** Frozen `0.1.0-poc.0` interpolates raw `package.json` dependency keys into policy summaries and strips only whitespace from malformed package `version` strings rather than enforcing strict semver validation.
- **Inherited `tsconfig` & Bypass Coverage Gaps (`VG-AUD-008`, `OPTB-13`):** Frozen `0.1.0-poc.0` does not resolve parent `extends` files (e.g., `tsconfig.base.json`) at `baselineRef`, does not flag deleted `tsconfig.json`, omits `noImplicitThis`/`alwaysStrict`, and does not detect `@ts-expect-error`, double casts through `unknown`, or `: any` annotations.
- **Windows 8.3 Short-Path API Fail-Open (`VG-AUD-024` / `DEFECT-009`):** Direct API calls to `evaluateBaselinePolicies()` with an uncanonicalized Windows 8.3 short path fail open (CLI is unaffected because workspace discovery canonicalizes `projectRoot`).
- **Hooks Are Not an OS Sandbox:** PreToolUse/PostToolUse hooks are advisory lifecycle controls; an agent with unrestricted shell access can bypass editor hooks unless isolated at the OS/container layer.
- **Residual Theoretical Git Filter Note:** Local `.git/config` `filter.*.clean` entries are not transferred by `git clone` but are not stripped in frozen `0.1.0-poc.0`.

## Reporting Issues (`VG-AUD-019`)
GitHub Private Vulnerability Reporting is **enabled and verified** (`{"enabled": true}`) on `tahamohmadf19-dev/versionguard-agent-guardrails-study`. Because this repository holds an archived research artifact rather than a hosted service or npm package:
- For sensitive security or archive privacy concerns (e.g., accidental exposure of personal data or previously undisclosed defects), please submit a private report via the repository's **Security -> Advisories -> "Report a vulnerability"** flow rather than posting sensitive details publicly.
- For non-sensitive defects, documentation corrections, or reproducibility questions, please open a **GitHub Issue** or **GitHub Discussion** on `tahamohmadf19-dev/versionguard-agent-guardrails-study`.
