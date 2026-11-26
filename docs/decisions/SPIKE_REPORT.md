# Phase 1 Engineering Spike Report (Gate 1 — PASS)

- **Observed At:** `2026-11-26T14:09:21Z`
- **Host:** Windows 11 Pro (`win32 10.0.26300`), Node `v24.14.0`, TypeScript `6.0.3`, Free RAM before spike: `2.32 GB`
- **Synthetic Benchmark Repo:** 200 interdependent TypeScript modules (`strict: true`, `moduleResolution: NodeNext`)

## 1. Compiler Strategy Comparison (Measured Results)

| Strategy | Cold Latency | Warm P50 | Warm P95 | Peak RSS | Suggestion Diags (`TS6385`/`TS6387`) | Notes |
|---|---:|---:|---:|---:|---|---|
| `ts.createProgram` (stateless) | `554.7 ms` | `347.4 ms` | `435.6 ms` | `418.2 MB` | Not exposed directly on `Program` | Fast lazy checking of target file |
| `ts.createIncrementalProgram` (`.tsbuildinfo`) | `1131.6 ms` | `1130.9 ms` | `1460.5 ms` | `468.9 MB` | Not exposed directly | Slower because buildInfo emit evaluates whole graph; cache invalidation verified `true` |
| `ts.createLanguageService` (stateless single-shot / in-process) | **`371.9 ms`** | **`174.1 ms`** | **`209.3 ms`** | `491.4 MB` | **Yes (`6385` + `6387` verified)** | Fastest cold & warm latency, zero disk cache poisoning risk, zero background daemon |

## 2. Real Zod Provenance Probe Results (`zod@3.24.4`, `zod@3.25.76`, `zod@4.6.7`)
1. `zod@3.24.4` root `import { z } from 'zod'`: resolved `zod/lib/ZodError.d.ts` -> `v3`, 0 TS errors on `error.errors`.
2. `zod@3.25.76` root `import { z } from 'zod'`: resolved `zod/v3/ZodError.d.cts` -> `v3`, 0 TS errors on `error.errors`.
3. `zod@3.25.76` subpath `import { z } from 'zod/v4'`: resolved `zod/v4/classic/errors.d.cts` -> `v4`, `TS2339` on `error.errors`.
4. `zod@4.6.7` root `import { z } from 'zod'`: resolved `zod/v4/classic/errors.d.cts` -> `v4`, `TS2339` on `error.errors`.
5. `zod@4.6.7` subpath `import { z } from 'zod/v3'`: resolved `zod/v3/ZodError.d.cts` -> `v3`, 0 TS errors on `error.errors`.
6. `zod@4.6.7` `error.flatten()`: resolved `zod/v4/classic/errors.d.cts` -> `v4`, **critical finding:** TypeScript emitted suggestion code **`TS6387`** (deprecated call signature) in addition to `TS6385` (deprecated symbol). Both `6385` and `6387` MUST be captured.
7. `zod@4.6.7` unnarrowed `catch (e) { e.errors }`: `TS18046`, receiver `unknown` -> abstained cleanly as `insufficient_evidence`.
8. `zod@4.6.7` `import * as z from 'zod/mini'`: resolved `zod/v4/core/errors.d.cts`, **critical finding:** receiver type name is **`$ZodError`** (not `ZodError`). Rules must recognize both `ZodError` and `$ZodError`.

## 3. Git Baseline Safety Probe
- Verified `unbornDetected: true`, `git ls-files --others --exclude-standard -z` capturing untracked files before and after commit, and `git diff --no-ext-diff --no-textconv --name-status -M -z HEAD` succeeding cleanly on Windows (`Git 2.51.1`).

## 4. Gate 1 Decision: **GO**
- **Selected Implementation (`ADR-002` finalized):** Stateless single-shot `ts.createLanguageService` wrapped with `SandboxedFs` (`AMEND-005`) inside `Ts6SemanticProvider`. Cold latency (`371.9 ms`) is well under the `2000 ms` advisory target, peak RSS (`< 512 MB`) fits host constraints, and both `TS6385` and `TS6387` suggestion diagnostics are natively available with zero persistent daemon and zero `.tsbuildinfo` cache-poisoning surface.
