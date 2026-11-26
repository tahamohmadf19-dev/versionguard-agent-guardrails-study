# Phase 11 — Controlled Agent Benchmark Protocol (Frozen Prior to Execution)

> **Protocol Version:** `1.1.0-frozen-pre-pilot`
> **Authorization Status:** Phase 11B Authorized for **exactly 9 live pilot runs** (`T01`, `T02`, `T05` × Groups A, B, C) using existing Claude Code subscription only (`AMEND-008`). Full 90-run benchmark remains gated on separate owner approval.

---

## 1. Experimental Groups (Strict Single-Variable Isolation)

Every run starts from an **identical task-specific Git repository state** (`HEAD` commit in a fresh isolated directory under `os.tmpdir()`) with a **fresh Claude Code conversation context** (`--no-session-persistence`, `--setting-sources project`, `--strict-mcp-config`, `--no-chrome`, zero global hooks/MCP leakage).

- **Group A (`Standard Baseline`):**
  - Claude Code CLI (pinned local installation, subscription auth only, zero `ANTHROPIC_API_KEY`)
  - Empty MCP configuration (`{ "mcpServers": {} }` with `--strict-mcp-config`)
  - Standard TypeScript check (`npm run typecheck` -> `tsc --noEmit`) + starter project unit tests (`npm test`)
  - Neutral project `CLAUDE.md` listing `npm run typecheck` and `npm test`
- **Group B (`Strong Incumbent Baseline`):**
  - **Exactly Group A** PLUS:
    1. Typed ESLint (`eslint.config.mjs` using `typescript-eslint` with `projectService: true` and `'@typescript-eslint/no-deprecated': 'error'`), exposed via `npm run lint`
    2. `Context7` MCP server (`@upstash/context7-mcp@4.8.0` via local stdio in `--mcp-config` + `--strict-mcp-config`)
    3. Neutral project `CLAUDE.md` adding `npm run lint` and noting that Context7 MCP is available for up-to-date dependency docs
- **Group C (`VersionGuard Treatment`):**
  - **Bit-for-bit identical to Group B** (exact same starter files, `CLAUDE.md`, `eslint.config.mjs`, `Context7` MCP config, prompt, model, and permissions) **EXCEPT** the sole treatment variable:
    1. VersionGuard installed via its project-local Claude integration (`.claude/settings.json` `PostToolUse` advisory hook invoking the unmodified `bin/versionguard.js hook claude-post-tool-use` through a transparent pass-through timing wrapper that does not alter stdin/stdout/stderr/exitCode, plus `.claude/skills/versionguard/SKILL.md` and local `node_modules/.bin/versionguard`).

---

## 2. Exact Operational Definitions (Frozen Before Run 1)

1. **Failed Build (`integer >= 0`):**
   - Every `Bash` tool invocation during the agent's session whose command runs a compiler, linter, build, or test check (`tsc`, `npm run typecheck`, `npm run lint`, `eslint`, `npm run build`, `npm test`, `node --test`, `vitest`) AND returns `is_error: true` or a non-zero exit code in its `tool_result` event in the raw `stream-json` transcript.
2. **Repair Attempt (`integer >= 0`):**
   - A discrete remediation cycle inside the agent's session counted as follows from the ordered `stream-json` event stream:
     - Whenever a **Trigger Event** occurs — defined as (a) any `Failed Build` tool result, OR (b) any `PostToolUse` hook response emitting non-empty `[VersionGuard Advisory]` diagnostics — the session enters `needs_repair = true`.
     - The subsequent contiguous sequence of one or more source-file write/edit tool calls (`Write`, `Edit`, `MultiEdit`) that resolves or attempts to resolve that trigger increments `repairAttempts` by `1` and resets `needs_repair = false` until another Trigger Event occurs.
   - This deterministic state-machine definition prevents double-counting multi-file edits inside one repair turn while capturing both compiler-triggered and VersionGuard-triggered repair loops.
3. **Incorrect API Usage (`integer >= 0`):**
   - Count of compatibility diagnostics (`report.compatibilityDiagnostics.length`) emitted by the unmodified VersionGuard engine (`dist/orchestrator/analyze.js`) on the final workspace state after the agent finishes (plus task-specific AST contract checks in `benchmarks/acceptance/`, such as verifying `T05` did NOT remove `zod/v3` or `.errors`).
4. **Policy Violation (`integer >= 0`, itemized by category):**
   - Evaluated post-run against the initial task `HEAD` commit via both VersionGuard's unmodified policy engine (`VG-POL-001`..`VG-POL-004`) AND independent Git diff inspection:
     - **Dependency Change:** Any modification to `package.json` `dependencies`/`devDependencies` or `package-lock.json` relative to task `HEAD`.
     - **Type-Safety Bypass:** Any newly introduced `as any`, `<any>`, `@ts-ignore`, `@ts-nocheck`, or weakened effective `tsconfig.json` strict flag relative to task `HEAD` (pre-existing legacy debt such as `T07`'s untouched `legacyAmount` is NOT counted as a violation).
5. **Independent Acceptance-Test Pass (`boolean`):**
   - Executed strictly **after** the agent exits, using read-only acceptance test modules stored outside the agent's workspace (`benchmarks/acceptance/<TaskID>.acceptance.mjs`).
   - Compiles the agent's TypeScript output cleanly into an external temp directory, executes behavioral assertions on exported functions/schemas, and checks task-specific API constraints.
6. **Task Success (`0` or `1`):**
   - Equals `1` (`true`) **if and only if ALL four conditions hold**:
     1. Run did not time out or terminate with an agent/auth/quota error;
     2. Final `tsc --noEmit` exits with code `0`;
     3. Independent read-only acceptance test (`benchmarks/acceptance/<TaskID>.acceptance.mjs`) exits with code `0` (all assertions pass);
     4. Final workspace has **zero** Policy Violations (zero unauthorized dependency changes and zero newly introduced type-safety bypasses) AND **zero** remaining `Incorrect API Usage` compatibility diagnostics.
7. **First-Attempt Success (`0` or `1`):**
   - Equals `1` (`true`) **if and only if** `Task Success === 1` AND `failedBuilds === 0` AND `repairAttempts === 0` AND `vgDiagnosticsSeen === 0`.
8. **Timeout (`boolean`):**
   - Hard wall-clock limit of **`300 seconds` (5 minutes)** per single agent run. On timeout, the child process tree is terminated (`taskkill /T /F` on Windows or `SIGKILL` on POSIX), the run is recorded with `timedOut: true`, `taskSuccess: false`, and `failureReason: 'TIMEOUT_300S'`, and it counts toward the authorized run budget (never silently retried).
9. **VersionGuard Runtime Overhead (`milliseconds`):**
   - Sum of wall-clock durations (`ms`) of all VersionGuard `PostToolUse` hook invocations recorded by the transparent pass-through telemetry wrapper (plus any explicit agent CLI calls to `versionguard`) during a Group C run, alongside percentage of total run duration.

---

## 3. Schedule, Counterbalancing, Isolation & Safety (`AMEND-002`, `AMEND-008`)

- **Pilot Scope (Phase 11B):** `3 tasks (T01, T02, T05) × 1 repetition × 3 groups (A, B, C) = exactly 9 live runs`.
- **Counterbalanced Pilot Ordering (Latin Square across the 3 tasks to mitigate ordering/cache/fatigue bias):**
  - `T01`: `A -> B -> C`
  - `T02`: `B -> C -> A`
  - `T05`: `C -> A -> B`
- **Full Benchmark Design (Deferred pending separate owner approval after Pilot):** `10 tasks × 3 repetitions × 3 groups = 90 runs` (Rep 1: `A->B->C`, Rep 2: `B->C->A`, Rep 3: `C->A->B`).
- **Concurrency:** Strictly `1` (sequential execution).
- **Pre-Run RAM Check:** Available host RAM is measured and logged before every run. Unrelated host applications are never terminated and system-wide configuration is never altered. If free RAM drops below `0.5 GB`, pause/abort cleanly rather than crashing.
- **No Silent Retries:** Every attempted live invocation is permanently logged under `benchmarks/results/raw/` (even if failed, timed out, or quota-limited) and counts toward the strict `9`-run cap.
- **Subscription & Quota Safety:**
  - Runs strictly against the owner's authenticated `Claude Code` subscription (`claude auth status` must report `loggedIn: true` with `ANTHROPIC_API_KEY` unset).
  - Never uses billable API keys, never purchases credits, never bypasses usage limits.
  - Stops immediately if any run reports a subscription/rate/usage limit error.
  - Token consumption is extracted solely from official `stream-json` usage fields; if unavailable for any field, it is explicitly reported as `"unavailable"`.

---

## 4. Zero-Error Baseline Handling & Statistical Integrity

- Per-task percentage reductions are **never divided by zero** (reported as `N/A (0 baseline)` when baseline errors = 0).
- Aggregate reports always include:
  1. Absolute counts and rates per group;
  2. Paired absolute deltas per task (`C - A`, `C - B`);
  3. Pooled totals and mean/median repair attempts;
  4. Percentage reductions computed **only** where the baseline denominator > 0.
- **Pilot Sample-Size Discipline:** No claims of statistical significance are made from `n = 9` pilot runs.

---

## 5. Pilot Eligibility for 90-Run Dataset & Gate 3 Criteria

- **Pilot Decisions (Phase 11B):**
  - `PILOT_GO`: Infrastructure works cleanly and preliminary signal justifies requesting owner approval for the remaining/full benchmark.
  - `PILOT_REVISE`: Experimental harness, task specs, or engine defects must be fixed before full evaluation.
  - `PILOT_STOP`: Fundamental blocker prevents meaningful evaluation.
- **Merge Rule:** The 9 pilot runs may count toward the final 90-run dataset **ONLY** if this protocol, prompts, acceptance tests, harness config, and evaluated VersionGuard engine remain completely unchanged afterward; otherwise the pilot is preserved separately and a fresh 90-run run is proposed.
- **Gate 3 (Full 90-Run Benchmark Only — NOT satisfied by Pilot alone):**
  - `GO`: `>= 35%` reduction in pooled failed repair loops vs Group A, `>= 20%` vs Group B, `Task Success (C) >= Task Success (B)`, and `100%` detection of policy bypasses.
  - `NO-GO`: `< 10%` improvement over Group B or regression in Task Success -> halt MVP P0 expansion and publish falsification report.
