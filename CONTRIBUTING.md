# Contributing & Maintenance Policy

> **Status: Completed Research Artifact — Product Development Closed**

VersionGuard has concluded active product development following two transparent `NO-GO` evaluations ([ADR-011](docs/decisions/ADR-011-gate3-codex-falsification.md) and [ADR-012](docs/decisions/ADR-012-option-b-ci-pivot-nogo-and-archive.md)).

## Scope of This Repository

- **Not Accepted:** Feature pull requests, new library compatibility packs (e.g., React 19), productization of agent integrations, or changes that alter the frozen `0.1.0-poc.0` evaluation baseline (`src/`, `src/rules/`, `fixtures/held-out*`, `benchmarks/PROTOCOL*`, `benchmarks/acceptance*`, `benchmarks/results/codex-*`).
- **Welcome (via Forks or Research Reproduction):** Independent replication of the study on other models, post-cutoff libraries, or multi-file legacy codebases, as well as reuse of the MIT-licensed components catalogued in [docs/REUSABLE_COMPONENTS.md](docs/REUSABLE_COMPONENTS.md).

## Local Verification Setup

Requirements: Node.js `>= 22.0.0` (verified on Node 22, 24, and 26) and npm.

```bash
npm ci --ignore-scripts
node scripts/setup-fixtures.mjs
npm run build
npm run typecheck
npm run lint
npm test
```

See [docs/REPRODUCTION.md](docs/REPRODUCTION.md) for reproducing the 36-case deterministic CI evaluation and Docker Linux benchmark preflights.
