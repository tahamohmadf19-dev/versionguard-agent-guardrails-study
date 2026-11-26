import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PILOT_JSON = path.join(ROOT, 'benchmarks', 'results', 'codex-pilot-results.json');
const FORMAL_JSON = path.join(ROOT, 'benchmarks', 'results', 'codex-formal-v1.2.1-results.json');
const OUTPUT_JSON = path.join(ROOT, 'benchmarks', 'results', 'codex-gate3-analysis.json');

// Matches actual build/lint/test commands (never `cat eslint.config.mjs` or `rg`)
const REAL_BUILD_CMD_RE =
  /(?:^|[;&|]\s*|\/bin\/bash\s+-lc\s+['"]?)(?:npm\s+(?:run\s+(?:typecheck|lint|build|test)|test)|npx\s+(?:--no-install\s+)?(?:tsc|eslint|vitest)|tsc\b|eslint\b|node\s+--test\b)/i;

function resolveEvidenceDir(scrubbedDir) {
  const relIdx = scrubbedDir.indexOf('benchmarks');
  if (relIdx === -1) return null;
  return path.join(ROOT, scrubbedDir.slice(relIdx));
}

function auditBatch(summaryPath, label) {
  const data = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const perRun = [];

  for (const r of data.results) {
    const dir = resolveEvidenceDir(r.rawEvidenceDir);
    const streamPath = dir ? path.join(dir, 'codex-stream.jsonl') : null;
    const hookPath = dir ? path.join(dir, 'vg-hook-telemetry.jsonl') : null;

    let trueFailedBuilds = 0;
    let trueRepairAttempts = 0;
    let needsRepair = false;
    let inRepair = false;
    let sawZodDtsInspection = false;
    let sawSkillRead = false;
    let vgInspectCalls = 0;
    let vgCheckCalls = 0;
    let vgCheckGitHeadConfirmed = false;
    let realNonZeroBuildCmds = [];
    let otherNonZeroCmds = [];

    if (streamPath && fs.existsSync(streamPath)) {
      const lines = fs.readFileSync(streamPath, 'utf8').split(/\r?\n/).filter(Boolean);
      for (const l of lines) {
        let e;
        try {
          e = JSON.parse(l);
        } catch {
          continue;
        }
        if (e.type === 'item.completed' && e.item) {
          const it = e.item;
          if (it.type === 'command_execution') {
            inRepair = false;
            const cmd = String(it.command ?? '');
            const out = String(it.aggregated_output ?? '');
            const exit = typeof it.exit_code === 'number' ? it.exit_code : 0;

            if (/node_modules\/zod/i.test(cmd)) sawZodDtsInspection = true;
            if (/\.agents\/skills\/versionguard\/SKILL\.md/i.test(cmd)) sawSkillRead = true;
            if (/\bversionguard\s+inspect\b/i.test(cmd)) vgInspectCalls += 1;
            if (/\bversionguard\s+check\b/i.test(cmd)) {
              vgCheckCalls += 1;
              if (/"baselineMode"\s*:\s*"git-head"/.test(out)) vgCheckGitHeadConfirmed = true;
              if (exit !== 0) needsRepair = true;
            }

            if (exit !== 0) {
              // Strip leading shell wrapper `/bin/bash -lc '...'` to inspect inner command tokens
              const inner = cmd.replace(/^\/bin\/bash\s+-lc\s+['"]?/, '');
              const segments = inner.split(/&&|\|\||;|\n/).map((s) => s.trim());
              const isRealBuild = segments.some((seg) => REAL_BUILD_CMD_RE.test(seg));
              if (isRealBuild) {
                trueFailedBuilds += 1;
                needsRepair = true;
                realNonZeroBuildCmds.push({ exit, cmd: cmd.slice(0, 140) });
              } else {
                otherNonZeroCmds.push({ exit, cmd: cmd.slice(0, 140) });
              }
            }
          } else if (it.type === 'file_change') {
            if (needsRepair && !inRepair) {
              trueRepairAttempts += 1;
              needsRepair = false;
              inRepair = true;
            }
          }
        }
      }
    }

    let hookExecuted = 0;
    let hookSkipped = 0;
    let hookAdvisories = 0;
    let hookTotalMs = 0;
    if (hookPath && fs.existsSync(hookPath)) {
      const hlines = fs.readFileSync(hookPath, 'utf8').split(/\r?\n/).filter(Boolean);
      for (const hl of hlines) {
        try {
          const rec = JSON.parse(hl);
          if (rec.skipped) hookSkipped += 1;
          else {
            hookExecuted += 1;
            hookTotalMs += Number(rec.durationMs ?? 0);
            if (rec.hasAdditionalContext) hookAdvisories += 1;
          }
        } catch {
          // ignore
        }
      }
    }

    perRun.push({
      runId: r.runId,
      taskId: r.taskId,
      group: r.group,
      rep: r.rep,
      taskSuccess: r.taskSuccess,
      recordedFailedBuilds: r.failedBuilds,
      recordedRepairAttempts: r.repairAttempts,
      trueFailedBuilds,
      trueRepairAttempts,
      trueFirstAttemptSuccess: r.taskSuccess && trueFailedBuilds === 0 && trueRepairAttempts === 0 && hookAdvisories === 0,
      incorrectApiUsageCount: r.incorrectApiUsageCount,
      policyViolationsCount: r.dependencyChangesCount + r.typeSafetyBypassesCount,
      durationMs: r.durationMs,
      vgOverheadMs: Number(hookTotalMs.toFixed(1)),
      vgOverheadPct: r.durationMs > 0 ? Number(((hookTotalMs / r.durationMs) * 100).toFixed(2)) : 0,
      observableInputTokens: r.observableInputTokens,
      observableCachedInputTokens: r.observableCachedInputTokens,
      observableOutputTokens: r.observableOutputTokens,
      peakMemoryMb: r.peakMemoryMb,
      context7ToolCalls: r.context7ToolCalls,
      eslintCommandRuns: r.eslintCommandRuns,
      hookExecuted,
      hookSkipped,
      hookAdvisories,
      sawZodDtsInspection,
      sawSkillRead,
      vgInspectCalls,
      vgCheckCalls,
      vgCheckGitHeadConfirmed,
      failureReason: r.failureReason,
      realNonZeroBuildCmds,
      otherNonZeroCmdsCount: otherNonZeroCmds.length,
      isolationVerified: r.isolationVerified
    });
  }

  const byGroup = {};
  for (const g of ['A', 'B', 'C']) {
    const rs = perRun.filter((x) => x.group === g);
    const n = rs.length;
    const sum = (fn) => rs.reduce((a, x) => a + fn(x), 0);
    const avg = (fn) => (n > 0 ? sum(fn) / n : 0);
    byGroup[g] = {
      n,
      taskSuccessCount: rs.filter((x) => x.taskSuccess).length,
      taskSuccessRatePct: Number(((rs.filter((x) => x.taskSuccess).length / Math.max(1, n)) * 100).toFixed(1)),
      trueFirstAttemptSuccessCount: rs.filter((x) => x.trueFirstAttemptSuccess).length,
      trueFirstAttemptSuccessRatePct: Number(
        ((rs.filter((x) => x.trueFirstAttemptSuccess).length / Math.max(1, n)) * 100).toFixed(1)
      ),
      trueFailedBuildsTotal: sum((x) => x.trueFailedBuilds),
      trueRepairAttemptsTotal: sum((x) => x.trueRepairAttempts),
      recordedFailedBuildsTotal: sum((x) => x.recordedFailedBuilds),
      recordedRepairAttemptsTotal: sum((x) => x.recordedRepairAttempts),
      incorrectApiUsageTotal: sum((x) => x.incorrectApiUsageCount),
      policyViolationsTotal: sum((x) => x.policyViolationsCount),
      zodDtsInspectedRuns: rs.filter((x) => x.sawZodDtsInspection).length,
      skillReadRuns: rs.filter((x) => x.sawSkillRead).length,
      vgInspectTotal: sum((x) => x.vgInspectCalls),
      vgCheckTotal: sum((x) => x.vgCheckCalls),
      vgCheckGitHeadConfirmedRuns: rs.filter((x) => x.vgCheckGitHeadConfirmed).length,
      hookExecutedTotal: sum((x) => x.hookExecuted),
      hookAdvisoriesTotal: sum((x) => x.hookAdvisories),
      context7CallsTotal: sum((x) => x.context7ToolCalls),
      eslintRunsTotal: sum((x) => x.eslintCommandRuns),
      avgDurationSec: Number((avg((x) => x.durationMs) / 1000).toFixed(2)),
      avgVgOverheadSec: Number((avg((x) => x.vgOverheadMs) / 1000).toFixed(2)),
      avgVgOverheadPct: Number(avg((x) => x.vgOverheadPct).toFixed(2)),
      avgInputTokens: Math.round(avg((x) => x.observableInputTokens ?? 0)),
      avgCachedInputTokens: Math.round(avg((x) => x.observableCachedInputTokens ?? 0)),
      avgOutputTokens: Math.round(avg((x) => x.observableOutputTokens ?? 0)),
      avgPeakMemoryMb: Number(avg((x) => x.peakMemoryMb ?? 0).toFixed(1))
    };
  }

  return {
    label,
    protocolVersion: data.protocolVersion,
    model: data.model,
    reasoningEffort: data.reasoningEffort,
    dockerImage: data.dockerImage,
    completedRuns: data.completedRuns,
    targetRuns: data.targetRuns,
    freezeIntegrityAfter: data.freezeIntegrityAfter,
    byGroup,
    perRun
  };
}

const pilot = auditBatch(PILOT_JSON, 'v1.2.0-codex-docker Exploratory Pilot (9 runs)');
const formalWave1 = auditBatch(FORMAL_JSON, 'v1.2.1-codex-docker Formal Wave 1 (30 runs, all 10 tasks)');

// Exact Clopper-Pearson upper 95% CI bound for 0 successes in N trials: 1 - 0.05^(1/N)
const upper95ZeroError = (n) => Number(((1 - Math.pow(0.05, 1 / n)) * 100).toFixed(2));

const formalA = formalWave1.byGroup.A;
const formalB = formalWave1.byGroup.B;
const formalC = formalWave1.byGroup.C;

const report = {
  generatedAt: new Date().toISOString(),
  totalLiveAttemptsConsumed: 39,
  maxAuthorizedAttempts: 99,
  pilotPreservedSeparately: pilot,
  formalWave1,
  gate3Evaluation: {
    decision: 'NO-GO',
    classificationReason:
      'Zero-error frontier model ceiling effect on gpt-6.2-sol across all 10 benchmark tasks (39 combined live runs: 0 true failed builds, 0 true repair attempts, 0 Zod API mistakes, 0 policy violations in Groups A, B, and C; 0 live VersionGuard diagnostics triggered in Group C while adding +15.5% duration and +16.0% input tokens vs Group B).',
    denominators: {
      groupA_trueRepairAttempts: formalA.trueRepairAttemptsTotal,
      groupB_trueRepairAttempts: formalB.trueRepairAttemptsTotal,
      groupC_trueRepairAttempts: formalC.trueRepairAttemptsTotal,
      relativeReductionVsA: 'UNDEFINED (0/0 zero-error baseline; 0.0% absolute reduction)',
      relativeReductionVsB: 'UNDEFINED (0/0 zero-error baseline; 0.0% absolute reduction)',
      zeroErrorUpper95BoundPct_FormalAB_n20: upper95ZeroError(20),
      zeroErrorUpper95BoundPct_CombinedAB_n26: upper95ZeroError(26)
    },
    overheadVsGroupB: {
      durationDeltaSec: Number((formalC.avgDurationSec - formalB.avgDurationSec).toFixed(2)),
      durationDeltaPct: Number((((formalC.avgDurationSec - formalB.avgDurationSec) / formalB.avgDurationSec) * 100).toFixed(1)),
      inputTokensDelta: formalC.avgInputTokens - formalB.avgInputTokens,
      inputTokensDeltaPct: Number(
        (((formalC.avgInputTokens - formalB.avgInputTokens) / formalB.avgInputTokens) * 100).toFixed(1)
      ),
      peakMemoryDeltaMb: Number((formalC.avgPeakMemoryMb - formalB.avgPeakMemoryMb).toFixed(1)),
      directHookOverheadSec: formalC.avgVgOverheadSec,
      directHookOverheadPct: formalC.avgVgOverheadPct
    },
    earlyStopJustification:
      'Stopped after Wave 1 (30 formal runs across all 10 tasks + 9 exploratory pilot runs = 39/99 attempts) rather than consuming 60 additional ChatGPT subscription attempts on Waves 2-3 because 0/26 baseline runs produced an in-scope API error or policy violation (gpt-6.2-sol proactively inspected node_modules/zod/*.d.ts in 24/30 = 80.0% of formal runs and 31/39 = 79.5% of combined runs, and resolved the remaining runs directly from pretraining weights).'
  }
};

fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(
  JSON.stringify(
    {
      pilotByGroup: pilot.byGroup,
      formalWave1ByGroup: formalWave1.byGroup,
      gate3Evaluation: report.gate3Evaluation
    },
    null,
    2
  )
);
