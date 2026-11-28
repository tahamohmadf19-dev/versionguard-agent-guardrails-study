# VersionGuard — Engineering Remediation Branch (`engineering/0.1.1-poc`, `versionguard@0.1.1-poc.0`)

> **Experimental Engineering Status:** This branch contains the post-audit engineering, security, compatibility, platform, and CLI fixes for **`versionguard@0.1.1-poc.0`**. It is an **experimental research prototype** — **NOT** a proven production security control, **NOT** published to npm, and **STRICTLY SEPARATED** from the frozen `versionguard@0.1.0-poc.0` implementation preserved on `main` (`v0.1.0-research` / `v0.1.1-research`).
>
> **Non-Attribution Guarantee:** **NO historical benchmark result** (Gate 2 `held-out-v2`, 39 live Docker Codex runs, or 36 Option B CI/PR cases) was produced by `0.1.1-poc.0`, and none is claimed for this branch. Post-remediation `held-out-v2` runs (`20/20`, `0 FP`, `0 FN`) serve strictly as regression checks for `DEFECT-001` and `DEFECT-002`, not as independent generalization evidence.

---

## Summary of Fixes Relative to Frozen `0.1.0-poc.0` (`06c2398`)

| Audit / Defect ID | Fix Summary | Primary Files |
|---|---|---|
| `VG-AUD-004` | Trusted baseline policy authority in Git (`baselineRef`), `session-snapshot` (captured `versionguardConfigContent`), and `unborn-head` modes; non-suppressible `VG-POL-004` on working-tree config tamper; explicit `--baseline snapshot` required over Git `HEAD`; hardened Claude `PreToolUse` & `PostToolUse` hooks. | `src/orchestrator/analyze.ts`, `src/policy/git-baseline.ts`, `src/adapters/claude/adapter.ts` |
| `VG-AUD-005` | Strict Git ref validation (`isSafeGitRefSyntax`), `--end-of-options`/`--`, fail-closed `INVALID_ARGS` (`exit 2`) on mistyped/missing/empty/flag-like `--baseline` refs, and `VG-POL-005` on direct API calls. | `src/policy/git-baseline.ts`, `src/policy/policy-engine.ts` |
| `VG-AUD-006` | Safe handling of non-semver dependency specs (`latest`, `file:`, `github:`, `npm:`, `workspace:`) as `VG-DEP-004:warning`; top-level `try/catch` in `bin/versionguard.js` exiting `2`. | `src/policy/policy-engine.ts`, `bin/versionguard.js` |
| `VG-AUD-007` | `--strict-policy` (and trusted `enforcePolicy: true`) blocks on actionable policy violations (`error` or `warning`: `VG-DEP-001/002/003`, non-semver `VG-DEP-004`, `VG-POL-001..005`) while permitting informational upgrades (`VG-DEP-004:info`). | `src/cli/main.ts` |
| `VG-AUD-008` | Resolves full `tsconfig` `extends` chain at `baselineRef` (and passes `gitRoot` `extraRoots` for monorepo subpackages extending `../../tsconfig.base.json`), detects deleted `tsconfig.json`, adds `noImplicitThis`/`alwaysStrict`, scans `@ts-expect-error`, `as unknown as T`, and `: any`. | `src/policy/policy-engine.ts`, `src/semantic/ts6-provider.ts` |
| `VG-AUD-009` | Strict sanitization of `runtimePackage`, `installedVersion`, `resolvedEntryPoint`, and dependency specs before `formatBoundedAgentFeedback()`; trusted-template-only agent channel. | `src/contracts/validators.ts`, `src/diagnostics/formatter.ts`, `src/policy/policy-engine.ts`, `src/rules/engine.ts` |
| `VG-AUD-010` | Unstaged Git rename pairing (`pairUnstagedRenames`) and session-snapshot structural rename matching to prevent false positives on pre-existing technical debt. | `src/policy/git-baseline.ts`, `src/policy/policy-engine.ts` |
| `VG-AUD-016` | Post-`fs.realpathSync.native()` `.env` and `.git` checks inside `SandboxedFs`. | `src/workspace/sandbox-fs.ts` |
| `VG-AUD-017` | Canonical absolute `--cwd` forwarded to isolated `--timeout-ms` worker subprocess. | `src/cli/main.ts` |
| `VG-AUD-021` | Wired trusted baseline `ignorePaths` and `enforcePolicy` into semantic/policy analysis and CLI exit enforcement. | `src/orchestrator/analyze.ts`, `src/policy/policy-engine.ts`, `src/semantic/ts6-provider.ts`, `src/cli/main.ts` |
| `VG-AUD-023` + `DEFECT-001/002` | Bracket element-access (`r.error['errors']`, chained `arr[0].error['errors']` via span-matching on `TS7053`), destructuring (`const { errors } = r.error`), multi-property object literal inspection (`DEFECT-002`), and same-site `VG-COMPAT-DEP` suppression (`DEFECT-001`). | `src/semantic/ts6-provider.ts`, `src/diagnostics/formatter.ts` |
| `VG-AUD-024` (`DEFECT-009`) | Canonical `fs.realpathSync.native` inside `git-baseline.ts` & `policy-engine.ts` for Windows DOS 8.3 short paths via direct API. | `src/policy/git-baseline.ts`, `src/policy/policy-engine.ts` |
| `VG-AUD-028` | Strict workspace membership validation (`isWorkspaceMember`) in `findWorkspaceRoot()`. | `src/workspace/discovery.ts` |
| `VG-AUD-029` | Removes empty `.claude/skills/` and avoids creating a new `.bak` during `uninstallClaudeIntegration()`. | `src/adapters/claude/adapter.ts` |
| `VG-AUD-030` | Portable relative POSIX `diagnosticId` values; signal termination maps `null` exit code to `2` (`mapSubprocessExitCode`). | `src/rules/engine.ts`, `src/policy/policy-engine.ts`, `src/semantic/subprocess-runner.ts` |

## Verification Commands

```bash
npm ci --ignore-scripts
node scripts/setup-fixtures.mjs
npm run build && npm run typecheck && npm run lint && npm test
npm audit --omit=dev
```
