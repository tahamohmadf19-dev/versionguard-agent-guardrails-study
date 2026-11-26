---
name: versionguard
description: Verifies TypeScript code against actual installed dependency versions and API generations, and detects newly introduced dependency downgrades or type-safety bypasses. Use when editing TypeScript code that imports third-party packages like Zod, diagnosing version-related type errors, or reviewing changes before finishing a task.
license: MIT
compatibility: Requires Node.js >= 22 and npm with installed project dependencies.
metadata:
  version: "0.1.0-poc.0"
---

# VersionGuard

Use VersionGuard to verify that generated or modified TypeScript code matches the exact dependency versions and entry points installed in the current project.

## When to Run

1. After receiving a `[VersionGuard Advisory]` diagnostic in a PostToolUse hook, follow the verified replacement and official evidence URL instead of adding `as any`, `@ts-ignore`, or downgrading dependencies.
2. Before declaring a TypeScript coding task complete when working with libraries that have breaking major-version API changes (such as `zod` v3 vs v4 or `zod/v3` compatibility subpaths).
3. When encountering confusing property-missing or signature errors on third-party library types.

## Commands

- Inspect actual installed versions and lockfile consistency:
  ```bash
  npx --no-install versionguard inspect
  ```
- Run full compatibility and baseline policy check:
  ```bash
  npx --no-install versionguard check --json
  ```
- View verified migration guidance and examples for a rule ID:
  ```bash
  npx --no-install versionguard explain VG-ZOD-001
  ```

## Rules for Agents

- Never silence a compatibility error by adding `as any`, `@ts-ignore`, or `@ts-nocheck`.
- Never downgrade a package in `package.json` to make legacy syntax compile unless explicitly requested by the user.
- Respect compatibility entry points (for example, `zod/v3` inside a `zod@4.x` package remains on the v3 API generation).
