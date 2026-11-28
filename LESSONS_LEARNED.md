# VersionGuard — Lessons Learned

> **Outcome Summary (`v0.1.1-research` Post-Audit Edition):** VersionGuard was built cleanly through `0.1.0-poc.0` (passing Engineering Spike Gate 1 and Held-Out Accuracy Gate 2 at `95.00% / 95.00%`), then **stopped honestly** after **Gate 3 (`NO-GO` business decision under an `INCONCLUSIVE_ZERO_ERROR_BASELINE` ceiling across 39 live agent runs)** and **Strategic Pivot Option B (`NO-GO`, 36 deterministic CI cases)**. This retrospective captures what did and did not work, what an independent 30-finding audit uncovered, and how to validate future developer tools faster and more rigorously.

---

## 1. Why the Live Agent Study Produced a `NO-GO` Business Decision (and Inconclusive Scientific Result)

1. **Zero-Error Frontier Ceiling Effect (`gpt-6.2-sol`, late 2026):** The core premise assumed coding agents frequently hallucinate Zod v3 APIs in Zod v4 projects. Across **20 formal baseline runs (`Groups A + B`, `v1.2.1`)** — plus `6` separate exploratory pilot baseline runs (`v1.2.0`, never pooled into formal bounds) — `gpt-6.2-sol` produced **`0` Zod API errors, `0` true build failures, `0` repair loops, and `0` policy violations** (exact formal `n = 20` Clopper-Pearson 95% upper bound: **`13.91%` one-sided / `16.84%` two-sided**). Because relative repair reduction is `0 / 0` (undefined) and `0 / 10` Group C runs delivered a corrective advisory, the original hypothesis is **inconclusive / untested under this ceiling effect** rather than universally falsified ([docs/RESEARCH_CORRECTIONS.md](docs/RESEARCH_CORRECTIONS.md)).
2. **Organic `node_modules/zod` Grounding Already Happens Without Hooks:** Even in Group A (bare `tsc` + starter tests, no MCP, no ESLint, no VersionGuard), the agent inspected `node_modules/zod` before editing. Across the `30` formal runs, **`21/30 (70.0%: A 7, B 9, C 5)`** explicitly read `*.d.ts` files inside `node_modules/zod`, **`23/30 (76.7%)`** read any file under `node_modules/zod`, and **`24/30 (80.0%)`** referenced `node_modules/zod` in a shell command (`F25-T09-R1-C` ran `ls` only).
3. **Measurable Latency & Memory Overhead Alongside Zero Observed Benefit:** Group C achieved `100%` skill adoption, `11` hook invocations, and `0` false positives, yet delivered **`0` corrective advisories and `0` repair savings** while imposing **`+10.17 s (+15.48%, paired 95% CI [+4.34, +16.01] s)` wall-clock latency** (mostly `10.01 s` hook execution under constrained host RAM `0.23–2.05 GB`, mean `0.83 GB`) and **`+204.25 MB` peak container RAM** relative to Group B. Total input tokens rose `+15.96%` (`+21,940`, paired 95% CI `[−1,128, +45,007]`, **not statistically significant**), entirely via cached prefix tokens (`+24,409`), while **uncached input tokens trended lower (`−2,470` / `−18.91%`, 95% CI `[−8,932, +3,992]`, n.s.)**. Exact monetary cost (USD) is unavailable (ChatGPT subscription quota).

---

## 2. Why the CI/PR Pivot (Option B) Did Not Establish Sufficient Differentiation

1. **Incumbent CI Tools Already Cover `97.56%` F1 (`100%` Recall):** In our frozen 36-case offline Git PR evaluation (`0` LLM calls), combining standard existing tools (`tsc --noEmit` + `tsc --showConfig` ~15 LOC + diff-scoped `typescript-eslint` [`eslint-plugin-diff`/`reviewdog`] + `npm ci` + ~40 LOC semver manifest/lockfile diff) achieved **`95.24%` Precision, `100.00%` Recall, and `97.56%` F1** (`20 TP, 1 FP, 0 FN, 15 TN`; Baseline B exact unrounded F1 = **`93.02%`**).
2. **Zero Additional True Positives & Worse Precision When Layered:** Adding frozen `VersionGuard CLI --strict-policy` (`0.1.0-poc.0`) on top of either `Baseline B` (`Treatment C`, `90.91%` F1) or `Baseline B+` (`Treatment C+`, `95.24%` F1) added **`0` new True Positives**, added **`+1` False Positive** (`OPTB-01` legitimate upgrade blocked by `VG-DEP-004:info`), and increased CI runtime (host-dependent: `+49.5%` on the original host, `+30.2%` on an independent clean-room rerun). Note: exact two-sided McNemar comparing `Baseline B+` vs frozen `VG CLI` is `p = 0.21875` (`5` vs `1`, non-significant at `n = 36`), so the `NO-GO` stands on deterministic incumbent parity rather than statistical superiority.
3. **Marginal Edge-Case Value Doesn't Justify a Standalone Tool:** Even with hypothetical severity-aware filtering (`97.44%` F1), frozen VersionGuard beat `Baseline B+` on **only 1 case (`OPTB-27` Prettier wrap of pre-existing `as any`)** while losing on **1 security-relevant case (`OPTB-13` parent `tsconfig.base.json` weakening)** — while requiring ongoing manual curation of per-library compatibility rule packs.

---

## 3. What Was Successfully Implemented & Hardened Post-Audit

- A clean, zero-network, read-only, 2-dependency (`typescript@6.0.3`, `semver@7.8.6`) TypeScript 6 semantic engine (`0.1.0-poc.0` frozen in this research archive, `36/36` tests passing on Track 1, `0` runtime vulnerabilities, verified on Windows Node 24 and Docker Linux Node 22/24/26 plus `6/6` GitHub Actions CI on `v0.1.0-research`).
- Strict gate discipline and post-audit transparency: archived failed `held-out-v1` transparently (`AMEND-007`), evaluated untouched `held-out-v2` (`95.00% / 95.00%`), preserved all `39` live runs without cherry-picking, stopped at `39/99` attempts (`60` conserved), and addressed all `30` independent audit findings across `v0.1.1-research` (research/stats/reproducibility corrections) and the separate `engineering/0.1.1-poc` branch (`0.1.1-poc.0` security/policy/compatibility fixes without altering frozen `0.1.0-poc.0`).
- Kernel-isolated Docker Linux + `bubblewrap` benchmark infrastructure with zero bypass flags and zero global host config mutations.

---

## 4. Reusable Engineering Assets

See [docs/REUSABLE_COMPONENTS.md](docs/REUSABLE_COMPONENTS.md) for the complete inventory of 9 MIT-licensed modules (along with frozen `0.1.0-poc.0` caveats and `engineering/0.1.1-poc` fixes), notably:
- `SandboxedFs` (zero-dependency canonical-path boundary guard),
- `ProvenanceResolver` (5-tuple `node_modules` / `@types/*` resolver),
- `Ts6SemanticProvider` + `runNodeScriptWithHardTimeout`,
- Safe `execSafeGit` + AST structural bypass fingerprinting (`diffStructuralBypasses`),
- Prompt-injection-safe bounded agent formatter (`formatBoundedAgentFeedback`),
- The Docker Linux + `bwrap` + `/etc/codex` controlled agent benchmark harness.

---

## 5. Research & Validation Mistakes to Avoid in Future Projects

1. **Building Before Measuring Baseline Failure Rates:** We spent Phases 0–10 building a complete semantic compiler wrapper, 12 rules, CLI, and adapters *before* running a 10-run Group A probe to verify whether `gpt-6.2-sol` actually still makes Zod v4 mistakes. A 10-minute Group A probe would have revealed the `0/10` ceiling effect on Day 1.
2. **Prompt-Induced Ceilings & Pre-Cutoff Public Libraries (`VG-AUD-012`):** Zod v4 shipped in 2025 (well before late-2026 weights), tasks were compact 1–3 file modules, and shared `AGENTS.md` instructions explicitly forbade `package.json` edits and `as any`/`@ts-ignore` across all arms with zero seeded live violations.
3. **Conflating "Inconclusive Ceiling" with "Falsified" (`VG-AUD-001`) & Hardcoding Analysis Verdicts (`VG-AUD-002`):** Always compute verdicts programmatically from raw inputs, never overwrite published artifacts in place, and disclose post-hoc reclassifications side-by-side with raw harness counters (`VG-AUD-003`).
4. **Treating Working-Tree Policy Config as Trusted (`VG-AUD-004`) or Missing Baseline Refs as Fail-Open (`VG-AUD-005`):** Any baseline-relative policy gate must read its policy authority from the trusted baseline (Git ref or signed snapshot) and fail closed on invalid refs.
5. **Single-Author Held-Out Sets (`DEFECT-004`):** Authoring evaluation suites in the same context as the rules introduces alignment optimism; post-remediation improvements on `held-out-v2` (`0.1.1-poc.0`) are regression checks only, not independent generalization proof.

---

## 6. How to Validate the Next Project *Before* Substantial Implementation

Follow this **4-Step Pre-Code Validation Gate** before writing > 200 lines of product code:

1. **Step 1 — Measure Real Baseline Failure Rate First (`Day 1`, Zero Product Code):** Run `10` realistic tasks through the **actual target agent / workflow (Group A only)** with neutral prompts. If the target failure mode occurs in `< 25%` of tasks, **stop immediately**.
2. **Step 2 — Build the Strongest Possible 50-LOC Incumbent Baseline (`Day 2`):** Configure existing open-source tools (`tsc --showConfig`, `eslint`, `Semgrep`, `reviewdog`, official GitHub Actions) at full strength and verify with crash assertions that every incumbent actually fires. Measure the *residual* gap.
3. **Step 3 — Test a Minimal Prototype on the Residual Gap (`Day 3`):** Only proceed if the residual gap is `>= 20 percentage points`, cannot be closed by existing tools, and shows net-positive latency/resource ROI under controlled host conditions (`>= 4 GB` free RAM).
4. **Step 4 — Pre-Register Quantitative Stop Rules & Audit Scripts Before Publishing:** Freeze both dataset labels *and* fixture generator scripts, pin CI actions by SHA, normalize archive line endings (`LF`), and run an adversarial review before publication.
