# VersionGuard — Lessons Learned

> **Outcome Summary:** VersionGuard was built cleanly through `0.1.0-poc.0` (passing Engineering Spike Gate 1 and Held-Out Accuracy Gate 2 at `95%/95%`), then **stopped honestly** after **Gate 3 (`NO-GO`, 39 live agent runs)** and **Strategic Pivot Option B (`NO-GO`, 36 deterministic CI cases)**. This retrospective captures what failed, what succeeded, and how to validate the next project much faster and cheaper.

---

## 1. Why the Original Hypothesis Failed to Demonstrate Value

1. **Frontier Model Ceiling Effect (`gpt-6.2-sol`, late 2026):** The core premise assumed coding agents frequently hallucinate Zod v3 APIs in Zod v4 projects. In reality, across **39 live isolated runs** (`9` pilot + `30` formal covering all `10` tasks including `zod/v3`, `zod/mini`, `zod@3.25.76` bridge, and pre-existing `as any`), `gpt-6.2-sol` produced **`0` Zod API errors, `0` build failures, `0` repair attempts, and `0` policy violations** across Groups A, B, and C (`0/26` baseline error rate; exact Clopper-Pearson 95% upper bound `10.88%`).
2. **Modern Agents Ground Themselves Directly on `node_modules/*.d.ts`:** Even in Group A (bare `tsc` + starter tests, no MCP, no ESLint, no VersionGuard), the agent proactively ran `rg` / `sed` on `node_modules/zod/**/*.d.ts` in **`80.0%` (`24/30`)** of formal runs before editing, and solved the remaining `20%` directly from pretraining weights.
3. **Negative Net ROI from Always-On Hooks & Skills at Ceiling:** Group C achieved `100%` skill adoption and `0` false positives, yet delivered **`0` repair savings** while imposing **`+15.5%` wall-clock latency (`+10.18 s`, including `10.01 s` hook overhead)**, **`+16.0%` input tokens (`+21,940/run`)**, and **`+204.2 MB` peak RAM** relative to Group B.

---

## 2. Why the CI/PR Pivot (Option B) Did Not Establish Sufficient Differentiation

1. **Incumbent CI Tools Already Cover `97.56%` F1 (`100%` Recall):** In our frozen 36-case offline Git PR evaluation, combining standard existing tools (`tsc --noEmit` + `tsc --showConfig` ~15 LOC + diff-scoped `typescript-eslint` [`eslint-plugin-diff`/`reviewdog`] + `npm ci` + ~40 LOC semver manifest/lockfile diff) achieved **`95.24%` Precision, `100.00%` Recall, and `97.56%` F1** (`20 TP, 1 FP, 0 FN, 15 TN`).
2. **Zero Additional True Positives & Worse Precision When Layered:** Adding frozen VersionGuard CLI (`--strict-policy`) on top of Baseline B added **`0` new detections**, added **`+1` false positive** (blocking legitimate upgrade `OPTB-01` via `VG-DEP-004` info), and increased CI runtime by **`+49.5%` (`+2.05 s`)**.
3. **Marginal Edge-Case Value Doesn't Justify a Standalone Tool:** Even with hypothetical severity-aware filtering (`97.44%` F1), VersionGuard beat `Baseline B+` on **only 1 case (`OPTB-27` Prettier wrap of pre-existing `as any`)** while losing on **1 security-relevant case (`OPTB-13` parent `tsconfig.base.json` weakening)** — while requiring ongoing manual curation of per-library compatibility rule packs.

---

## 3. What Was Successfully Implemented

- A clean, zero-network, read-only, 2-dependency (`typescript@6.0.3`, `semver@7.8.6`) TypeScript 6 semantic engine (`0.1.0-poc.0`) verified across **Windows 11 (`Node 24`)** and **Linux (`Node 22`, `24`, `26`)** with `23/23` passing tests and `0` runtime vulnerabilities.
- Strict gate discipline: archived failed `held-out-v1` transparently (`AMEND-007`), evaluated untouched `held-out-v2` (`95%/95%`), preserved all 39 live runs without cherry-picking, stopped at `39/99` attempts to conserve quota (`60` saved), and rejected both hypotheses rather than lowering thresholds.
- Kernel-isolated Docker Linux + `bubblewrap` benchmark infrastructure passing `12/12` non-inference isolation & credential-denial preflights with zero bypass flags and zero global host config mutations.

---

## 4. Reusable Engineering Assets

See [docs/REUSABLE_COMPONENTS.md](docs/REUSABLE_COMPONENTS.md) for the complete inventory of 9 reusable modules, notably:
- `SandboxedFs` (zero-dependency canonical-path boundary guard),
- `ProvenanceResolver` (5-tuple `node_modules` / `@types/*` resolver),
- `Ts6SemanticProvider` + `runNodeScriptWithHardTimeout`,
- Safe `execSafeGit` + AST structural bypass fingerprinting (`diffStructuralBypasses`),
- Prompt-injection-safe bounded agent formatter (`formatBoundedAgentFeedback`),
- The Docker Linux + `bwrap` + `/etc/codex` controlled agent benchmark harness.

---

## 5. Research & Validation Mistakes to Avoid in Future Projects

1. **Building Before Measuring Baseline Failure Rates:** We spent Phases 0–10 building a complete semantic compiler wrapper, 12 rules, CLI, and adapters *before* running a single 10-run Group A probe to verify whether the target frontier model (`gpt-6.2-sol`) actually still makes Zod v4 mistakes. A 10-minute Group A probe would have revealed the `0/10` ceiling effect on Day 1!
2. **Choosing a Pre-Cutoff Public Library as the Primary Testbed:** Zod v4 shipped in 2025; by late 2026 it was deeply embedded in frontier model weights *and* shipped rich `.d.ts` files. Testing agent version-drift tools on public libraries older than the model's cutoff systematically overestimates the problem.
3. **Underestimating How Fast Incumbent Tools + 50 LOC of Glue Close Gaps:** `eslint-plugin-diff`/`reviewdog` + `tsc --showConfig` + `npm ci` + a small semver script already solve 95%+ of the CI/PR dependency-integrity problem without a custom compiler wrapper.
4. **Harness Blind Spots Caught Late:** Always assert non-zero/crash exits on *every* baseline tool (we nearly missed a Windows ESM `file:///` failure in `eslint` and an empty-dir failure in `tsc --showConfig` during Option B evaluation; catching them flipped the verdict from a false win to an honest `NO-GO`!), and never match documentation strings (`[VersionGuard Advisory]` in `SKILL.md`) or filename substrings (`cat eslint.config.mjs`) with loose regexes in metric parsers.
5. **Single-Author Held-Out Sets:** Authoring `held-out-v2` in the same session as the rules introduces unintentional alignment bias (`DEFECT-004`).

---

## 6. How to Validate the Next Project *Before* Substantial Implementation

Follow this **4-Step Pre-Code Falsification Gate** before writing > 200 lines of product code:

1. **Step 1 — Measure Real Baseline Failure Rate First (`Day 1`, Zero Product Code):** Run `10` realistic, real-world tasks through the **actual current frontier agent / workflow (Group A only)**. If the target failure mode occurs in `< 25%` of tasks, **stop immediately** — you are solving a problem frontier tools have already outgrown.
2. **Step 2 — Build the Strongest Possible 50-LOC Incumbent Baseline (`Day 2`):** Configure existing open-source tools (`tsc --showConfig`, `eslint`, `Semgrep`, `reviewdog`, official GitHub Actions) at full strength and verify with crash assertions that every incumbent actually fires. Measure the *residual* gap.
3. **Step 3 — Test a Wizard-of-Oz / Minimal Prototype on the Residual Gap (`Day 3`):** Only proceed if the residual gap is `>= 20 percentage points` AND cannot be closed by a simple config/script in existing tools AND the latency/token cost is strictly net-positive.
4. **Step 4 — Pre-Register Hard `NO-GO` Criteria & Kill Quickly:** Freeze exact metrics and stop rules *before* building an engine, and treat an honest `NO-GO` on Day 3 as a **high-ROI win** that saves weeks of sunk engineering effort.
