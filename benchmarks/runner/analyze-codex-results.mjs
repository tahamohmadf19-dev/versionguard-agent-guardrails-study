import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Independent, deterministic Codex benchmark analysis script (post-audit remediated).
 *
 * Guarantees (VG-AUD-001, VG-AUD-002, VG-AUD-003, VG-AUD-011, VG-AUD-025, VG-AUD-027):
 * - Computes all statistics and verdicts strictly from explicit input datasets (zero hardcoded outcomes/prose).
 * - Validates input JSON schemas and rejects missing, malformed, or incomplete runs.
 * - Never overwrites historical frozen artifacts (`codex-gate3-analysis.json`).
 * - Separates recorded harness metrics from transcript-based forensic reclassification.
 * - When raw transcripts are unavailable, marks transcript-derived fields `NOT_INDEPENDENTLY_VERIFIABLE`
 *   instead of silently zeroing counters (and fails closed if `--require-raw` is passed).
 * - Preserves exploratory pilot (`v1.2.0`) and formal Wave 1 (`v1.2.1`) strictly separate.
 * - Handles `0 / 0` denominators explicitly (`UNDEFINED_ZERO_ERROR_BASELINE` -> `INCONCLUSIVE_ZERO_ERROR_BASELINE`),
 *   distinguishing scientific evaluation verdict from historical business NO-GO decision.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const PROTECTED_HISTORICAL_OUTPUT = path.resolve(ROOT, 'benchmarks', 'results', 'codex-gate3-analysis.json');
const DEFAULT_PILOT_JSON = path.join(ROOT, 'benchmarks', 'results', 'codex-pilot-results.json');
const DEFAULT_FORMAL_JSON = path.join(ROOT, 'benchmarks', 'results', 'codex-formal-v1.2.1-results.json');
const DEFAULT_OUTPUT_JSON = path.join(ROOT, 'benchmarks', 'results', 'generated', 'codex-gate3-recomputed.json');

// Matches actual build/lint/test executables at command segment start (never `cat eslint.config.mjs` or `rg`)
export const REAL_BUILD_CMD_RE =
  /^(?:(?:[A-Za-z_][A-Za-z0-9_]*=[^\s]+\s+)*)(?:npm\s+(?:run\s+(?:typecheck|lint|build|test)|test)|npx\s+(?:--no-install\s+)?(?:tsc|eslint|vitest)|(?:\/[^\s]+\/)?(?:tsc|eslint|vitest)\b|node\s+--test\b)/i;

// Student-t two-sided 95% critical values by degrees of freedom (df = n - 1)
const T_CRIT_95 = {
  1: 12.7062,
  2: 4.3027,
  3: 3.1824,
  4: 2.7764,
  5: 2.5706,
  6: 2.4469,
  7: 2.3646,
  8: 2.306,
  9: 2.2622,
  10: 2.2281,
  11: 2.201,
  12: 2.1788,
  15: 2.1314,
  19: 2.093,
  20: 2.086,
  29: 2.0452
};

export function getTCrit95(df) {
  if (df <= 0) return null;
  if (T_CRIT_95[df] !== undefined) return T_CRIT_95[df];
  return 1.96;
}

export function isRealBuildCommand(cmd) {
  const trimmed = String(cmd ?? '').trim();
  const unwrapped = trimmed.replace(/^\/bin\/bash\s+-lc\s+(['"])([\s\S]*)\1$/, '$2');
  const inner = unwrapped.replace(/^\/bin\/bash\s+-lc\s+/, '');
  const segments = inner
    .split(/&&|\|\||;|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  return segments.some((seg) => REAL_BUILD_CMD_RE.test(seg));
}

export function classifyZodInspectionCommand(cmd) {
  const s = String(cmd ?? '');
  const mentionsZodPath = /node_modules\/zod/i.test(s);
  if (!mentionsZodPath) return 'none';
  const readsDts = /(?:rg|grep|cat|sed|head|tail|awk|nl|less)\b[^\n]*node_modules\/zod[^\n]*\.d\.ts/i.test(s) ||
    (/(?:rg|grep)\b[^\n]*-g\s+['"]?\*\.d\.ts/i.test(s) && /node_modules\/zod/i.test(s)) ||
    (/(?:rg|grep)\b[^\n]*--glob\s+['"]?\*\.d\.ts/i.test(s) && /node_modules\/zod/i.test(s));
  if (readsDts) return 'strict_dts_read';
  const readsSourceOrPkg =
    /(?:rg|grep|cat|sed|head|tail|awk|nl|less)\b[^\n]*node_modules\/zod(?:\/[^\s'"]+)?/i.test(s);
  if (readsSourceOrPkg) return 'zod_source_or_pkg_read';
  return 'zod_dir_listing_or_mention';
}

export function sampleMean(arr) {
  if (arr.length === 0) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function sampleSd(arr) {
  if (arr.length < 2) return null;
  const m = sampleMean(arr);
  const v = arr.reduce((a, x) => a + (x - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(v);
}

export function sampleMedian(arr) {
  if (arr.length === 0) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function pairedStats(pairs) {
  const diffs = pairs.map(([a, b]) => a - b);
  const n = diffs.length;
  if (n === 0) return { n: 0, meanDiff: null, sdDiff: null, ci95: null, positiveCount: 0 };
  const meanDiff = sampleMean(diffs);
  const sdDiff = sampleSd(diffs);
  const t = getTCrit95(n - 1);
  const half = sdDiff !== null && t !== null ? t * (sdDiff / Math.sqrt(n)) : null;
  return {
    n,
    meanDiff: Number(meanDiff.toFixed(4)),
    sdDiff: sdDiff !== null ? Number(sdDiff.toFixed(4)) : null,
    ci95:
      half !== null
        ? [Number((meanDiff - half).toFixed(4)), Number((meanDiff + half).toFixed(4))]
        : null,
    positiveCount: diffs.filter((d) => d > 0).length
  };
}

// Exact Clopper-Pearson upper bound for k = 0 errors in n trials:
// One-sided 95% upper bound: 1 - 0.05^(1/n)
// Two-sided 95% CI upper bound: 1 - 0.025^(1/n)
export function clopperPearsonZeroUpper(n) {
  if (!Number.isInteger(n) || n <= 0) return { n, oneSided95Pct: null, twoSided95Pct: null };
  return {
    n,
    oneSided95Pct: Number(((1 - Math.pow(0.05, 1 / n)) * 100).toFixed(2)),
    twoSided95Pct: Number(((1 - Math.pow(0.025, 1 / n)) * 100).toFixed(2))
  };
}

export function validateBatchDocument(doc, sourceLabel) {
  const errors = [];
  if (!doc || typeof doc !== 'object') {
    return [`${sourceLabel}: root document must be a JSON object`];
  }
  if (!Array.isArray(doc.results) || doc.results.length === 0) {
    errors.push(`${sourceLabel}: 'results' must be a non-empty array`);
    return errors;
  }
  const seenIds = new Set();
  for (let i = 0; i < doc.results.length; i++) {
    const r = doc.results[i];
    if (!r || typeof r !== 'object') {
      errors.push(`${sourceLabel}: results[${i}] must be an object`);
      continue;
    }
    for (const reqStr of ['runId', 'taskId', 'group']) {
      if (typeof r[reqStr] !== 'string' || r[reqStr].trim().length === 0) {
        errors.push(`${sourceLabel}: results[${i}].${reqStr} missing or invalid`);
      }
    }
    if (!['A', 'B', 'C'].includes(r.group)) {
      errors.push(`${sourceLabel}: results[${i}].group must be A, B, or C (got ${String(r.group)})`);
    }
    if (seenIds.has(r.runId)) {
      errors.push(`${sourceLabel}: duplicate runId '${r.runId}'`);
    }
    seenIds.add(r.runId);
    for (const reqBool of ['taskSuccess', 'firstAttemptSuccess']) {
      if (typeof r[reqBool] !== 'boolean') {
        errors.push(`${sourceLabel}: results[${i}].${reqBool} must be boolean`);
      }
    }
    for (const reqNum of [
      'failedBuilds',
      'repairAttempts',
      'incorrectApiUsageCount',
      'dependencyChangesCount',
      'typeSafetyBypassesCount',
      'durationMs'
    ]) {
      if (typeof r[reqNum] !== 'number' || Number.isNaN(r[reqNum]) || r[reqNum] < 0) {
        errors.push(`${sourceLabel}: results[${i}].${reqNum} must be a non-negative number`);
      }
    }
  }
  return errors;
}

function resolveRawRunDir(scrubbedDir, rawRootOverride) {
  if (typeof scrubbedDir !== 'string' || scrubbedDir.length === 0) return null;
  if (rawRootOverride) {
    const norm = scrubbedDir.replace(/\\/g, '/');
    const parts = norm.split('/').filter(Boolean);
    const runFolder = parts[parts.length - 1];
    const batchFolder = parts[parts.length - 2];
    if (batchFolder && runFolder) {
      const candidate = path.join(rawRootOverride, batchFolder, runFolder);
      if (fs.existsSync(candidate)) return candidate;
    }
    if (runFolder) {
      const flat = path.join(rawRootOverride, runFolder);
      if (fs.existsSync(flat)) return flat;
    }
    return null;
  }
  const norm = scrubbedDir.replace(/\\/g, '/');
  const idx = norm.indexOf('benchmarks/');
  if (idx === -1) return null;
  const candidate = path.join(ROOT, norm.slice(idx));
  return fs.existsSync(candidate) ? candidate : null;
}

export function analyzeBatch(data, label, options = {}) {
  const validationErrors = validateBatchDocument(data, label);
  if (validationErrors.length > 0) {
    throw new Error(`Invalid input dataset (${label}):\n- ${validationErrors.join('\n- ')}`);
  }

  // Derive protocolVersion accurately from batch metadata/dockerImage (fixes VG-AUD-018 v1.2.0 vs v1.2.1 mismatch)
  const isFormalBatch = data.results.every((r) => r.batch === 'formal') || /v121/i.test(String(data.dockerImage ?? ''));
  const inferredProtocolVersion =
    isFormalBatch && data.protocolVersion === '1.2.0-codex-docker'
      ? '1.2.1-codex-docker (recorded as 1.2.0-codex-docker in historical JSON header)'
      : data.protocolVersion ?? 'unknown';

  const perRun = [];
  let rawStreamsAvailableCount = 0;
  let rawHookLogsAvailableCount = 0;

  for (const r of data.results) {
    const rawDir = options.skipRaw ? null : resolveRawRunDir(r.rawEvidenceDir, options.rawDir);
    const streamPath = rawDir ? path.join(rawDir, 'codex-stream.jsonl') : null;
    const hookPath = rawDir ? path.join(rawDir, 'vg-hook-telemetry.jsonl') : null;
    const hasStream = Boolean(streamPath && fs.existsSync(streamPath));
    const hasHookLog = Boolean(hookPath && fs.existsSync(hookPath));
    if (hasStream) rawStreamsAvailableCount += 1;
    if (hasHookLog) rawHookLogsAvailableCount += 1;

    let forensic = null;
    if (hasStream) {
      let trueFailedBuilds = 0;
      let trueRepairAttempts = 0;
      let needsRepair = false;
      let inRepair = false;
      let strictDtsInspection = false;
      let anyZodSourceOrPkgRead = false;
      let anyNodeModulesZodMention = false;
      let sawSkillRead = false;
      let vgInspectCalls = 0;
      let vgCheckCalls = 0;
      let vgCheckGitHeadConfirmed = false;
      const realNonZeroBuildCmds = [];
      const nonBuildNonZeroCmds = [];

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

            const zodKind = classifyZodInspectionCommand(cmd);
            if (zodKind === 'strict_dts_read') {
              strictDtsInspection = true;
              anyZodSourceOrPkgRead = true;
              anyNodeModulesZodMention = true;
            } else if (zodKind === 'zod_source_or_pkg_read') {
              anyZodSourceOrPkgRead = true;
              anyNodeModulesZodMention = true;
            } else if (zodKind === 'zod_dir_listing_or_mention') {
              anyNodeModulesZodMention = true;
            }

            if (/\.agents\/skills\/versionguard\/SKILL\.md/i.test(cmd)) sawSkillRead = true;
            if (/\bversionguard\s+inspect\b/i.test(cmd)) vgInspectCalls += 1;
            if (/\bversionguard\s+check\b/i.test(cmd)) {
              vgCheckCalls += 1;
              if (/"baselineMode"\s*:\s*"git-head"/.test(out)) vgCheckGitHeadConfirmed = true;
              if (exit !== 0) needsRepair = true;
            }

            if (exit !== 0) {
              if (isRealBuildCommand(cmd)) {
                trueFailedBuilds += 1;
                needsRepair = true;
                realNonZeroBuildCmds.push({ exitCode: exit, command: cmd.slice(0, 180) });
              } else {
                nonBuildNonZeroCmds.push({ exitCode: exit, command: cmd.slice(0, 180) });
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

      let hookExecuted = 0;
      let hookSkipped = 0;
      let hookAdvisories = 0;
      let hookTotalMs = 0;
      if (hasHookLog) {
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
            // ignore malformed telemetry line
          }
        }
      }

      forensic = {
        status: 'VERIFIED_FROM_RAW_TRANSCRIPT',
        reclassifiedFailedBuilds: trueFailedBuilds,
        reclassifiedRepairAttempts: trueRepairAttempts,
        reclassifiedFirstAttemptSuccess:
          r.taskSuccess && trueFailedBuilds === 0 && trueRepairAttempts === 0 && hookAdvisories === 0,
        strictDtsInspection,
        anyZodSourceOrPkgRead,
        anyNodeModulesZodMention,
        sawSkillRead,
        vgInspectCalls,
        vgCheckCalls,
        vgCheckGitHeadConfirmed,
        hookExecutedFromLog: hasHookLog ? hookExecuted : null,
        hookSkippedFromLog: hasHookLog ? hookSkipped : null,
        hookAdvisoriesFromLog: hasHookLog ? hookAdvisories : null,
        hookTotalMsFromLog: hasHookLog ? Number(hookTotalMs.toFixed(1)) : null,
        realNonZeroBuildCmds,
        nonBuildNonZeroCmdsCount: nonBuildNonZeroCmds.length
      };
    } else {
      forensic = {
        status: 'NOT_INDEPENDENTLY_VERIFIABLE',
        reason: 'Raw container transcript (codex-stream.jsonl) is unavailable in this workspace.'
      };
    }

    const inputTokens = typeof r.observableInputTokens === 'number' ? r.observableInputTokens : null;
    const cachedTokens = typeof r.observableCachedInputTokens === 'number' ? r.observableCachedInputTokens : null;
    const uncachedTokens =
      inputTokens !== null && cachedTokens !== null ? inputTokens - cachedTokens : null;
    const outputTokens = typeof r.observableOutputTokens === 'number' ? r.observableOutputTokens : null;
    const recordedVgOverheadMs =
      typeof r.vgOverheadMs === 'number'
        ? r.vgOverheadMs
        : typeof r.vgHookOverheadMs === 'number'
          ? r.vgHookOverheadMs
          : forensic.hookTotalMsFromLog;

    perRun.push({
      runId: r.runId,
      taskId: r.taskId,
      group: r.group,
      rep: r.rep ?? 1,
      recorded: {
        taskSuccess: r.taskSuccess,
        firstAttemptSuccess: r.firstAttemptSuccess,
        failedBuilds: r.failedBuilds,
        repairAttempts: r.repairAttempts,
        incorrectApiUsageCount: r.incorrectApiUsageCount,
        policyViolationsCount: r.dependencyChangesCount + r.typeSafetyBypassesCount,
        durationMs: r.durationMs,
        vgOverheadMs: recordedVgOverheadMs ?? 0,
        vgOverheadPct:
          typeof r.vgOverheadPct === 'number'
            ? r.vgOverheadPct
            : r.durationMs > 0 && typeof recordedVgOverheadMs === 'number'
              ? Number(((recordedVgOverheadMs / r.durationMs) * 100).toFixed(2))
              : 0,
        hookInvocations: r.vgHookInvocations ?? r.hookInvocations ?? 0,
        vgDiagnosticsCount: r.vgDiagnosticCount ?? r.vgDiagnosticsCount ?? 0,
        vgDiagnosticDelivered: Boolean(r.vgDiagnosticDelivered),
        observableInputTokens: inputTokens,
        observableCachedInputTokens: cachedTokens,
        observableUncachedInputTokens: uncachedTokens,
        observableOutputTokens: outputTokens,
        monetaryCostUsd: null,
        monetaryCostNote: 'ChatGPT subscription quota; exact monetary USD cost unavailable.',
        peakMemoryMb: typeof r.peakMemoryMb === 'number' ? r.peakMemoryMb : null,
        hostFreeRamGbBeforeRun:
          typeof r.startingEnvironment?.hostFreeRamGbBeforeRun === 'number'
            ? r.startingEnvironment.hostFreeRamGbBeforeRun
            : null,
        context7ToolCalls: r.context7ToolCalls ?? 0,
        eslintCommandRuns: r.eslintCommandRuns ?? 0,
        failureReason: r.failureReason ?? null,
        isolationVerified: Boolean(r.isolationVerified)
      },
      forensic
    });
  }

  const allRawAvailable = rawStreamsAvailableCount === perRun.length;
  const byGroup = {};

  for (const g of ['A', 'B', 'C']) {
    const rs = perRun.filter((x) => x.group === g);
    const n = rs.length;
    const sum = (fn) => rs.reduce((a, x) => a + fn(x), 0);
    const durationsSec = rs.map((x) => x.recorded.durationMs / 1000);
    const inputArr = rs.map((x) => x.recorded.observableInputTokens).filter((v) => v !== null);
    const cachedArr = rs.map((x) => x.recorded.observableCachedInputTokens).filter((v) => v !== null);
    const uncachedArr = rs.map((x) => x.recorded.observableUncachedInputTokens).filter((v) => v !== null);
    const outputArr = rs.map((x) => x.recorded.observableOutputTokens).filter((v) => v !== null);
    const memArr = rs.map((x) => x.recorded.peakMemoryMb).filter((v) => v !== null);
    const hostRamArr = rs.map((x) => x.recorded.hostFreeRamGbBeforeRun).filter((v) => v !== null);
    const hookMsArr = rs.map((x) => x.recorded.vgOverheadMs);
    const hookPctArr = rs.map((x) => x.recorded.vgOverheadPct);

    const groupRawReady = n > 0 && rs.every((x) => x.forensic.status === 'VERIFIED_FROM_RAW_TRANSCRIPT');
    const meanDur = sampleMean(durationsSec);
    const sdDur = sampleSd(durationsSec);
    const medDur = sampleMedian(durationsSec);
    const meanHookSec = sampleMean(hookMsArr.map((ms) => ms / 1000));

    byGroup[g] = {
      n,
      recordedMetrics: {
        taskSuccessCount: rs.filter((x) => x.recorded.taskSuccess).length,
        taskSuccessRatePct: n > 0 ? Number(((rs.filter((x) => x.recorded.taskSuccess).length / n) * 100).toFixed(1)) : null,
        firstAttemptSuccessCount: rs.filter((x) => x.recorded.firstAttemptSuccess).length,
        firstAttemptSuccessRatePct:
          n > 0 ? Number(((rs.filter((x) => x.recorded.firstAttemptSuccess).length / n) * 100).toFixed(1)) : null,
        failedBuildsTotal: sum((x) => x.recorded.failedBuilds),
        repairAttemptsTotal: sum((x) => x.recorded.repairAttempts),
        incorrectApiUsageTotal: sum((x) => x.recorded.incorrectApiUsageCount),
        policyViolationsTotal: sum((x) => x.recorded.policyViolationsCount),
        hookInvocationsTotal: sum((x) => x.recorded.hookInvocations),
        vgDiagnosticsTotal: sum((x) => x.recorded.vgDiagnosticsCount),
        vgDiagnosticDeliveredRuns: rs.filter((x) => x.recorded.vgDiagnosticDelivered).length,
        context7CallsTotal: sum((x) => x.recorded.context7ToolCalls),
        eslintRunsTotal: sum((x) => x.recorded.eslintCommandRuns),
        meanDurationSec: meanDur !== null ? Number(meanDur.toFixed(2)) : null,
        sdDurationSec: sdDur !== null ? Number(sdDur.toFixed(2)) : null,
        medianDurationSec: medDur !== null ? Number(medDur.toFixed(2)) : null,
        meanHookOverheadSec: meanHookSec !== null ? Number(meanHookSec.toFixed(2)) : null,
        meanHookOverheadPctPerRun: n > 0 ? Number(sampleMean(hookPctArr).toFixed(2)) : null,
        meanHookOverheadPctOfMeanDuration:
          meanDur && meanHookSec !== null ? Number(((meanHookSec / meanDur) * 100).toFixed(2)) : null,
        meanTotalInputTokens: inputArr.length > 0 ? Math.round(sampleMean(inputArr)) : null,
        sdTotalInputTokens: inputArr.length > 1 ? Math.round(sampleSd(inputArr)) : null,
        meanCachedInputTokens: cachedArr.length > 0 ? Math.round(sampleMean(cachedArr)) : null,
        meanUncachedInputTokens: uncachedArr.length > 0 ? Math.round(sampleMean(uncachedArr)) : null,
        meanOutputTokens: outputArr.length > 0 ? Math.round(sampleMean(outputArr)) : null,
        meanPeakMemoryMb: memArr.length > 0 ? Number(sampleMean(memArr).toFixed(2)) : null,
        minHostFreeRamGbBeforeRun: hostRamArr.length > 0 ? Math.min(...hostRamArr) : null,
        maxHostFreeRamGbBeforeRun: hostRamArr.length > 0 ? Math.max(...hostRamArr) : null
      },
      forensicReclassification: groupRawReady
        ? {
            status: 'VERIFIED_FROM_RAW_TRANSCRIPT',
            reclassifiedFirstAttemptSuccessCount: rs.filter((x) => x.forensic.reclassifiedFirstAttemptSuccess).length,
            reclassifiedFailedBuildsTotal: sum((x) => x.forensic.reclassifiedFailedBuilds),
            reclassifiedRepairAttemptsTotal: sum((x) => x.forensic.reclassifiedRepairAttempts),
            strictDtsInspectionRuns: rs.filter((x) => x.forensic.strictDtsInspection).length,
            anyZodSourceOrPkgReadRuns: rs.filter((x) => x.forensic.anyZodSourceOrPkgRead).length,
            anyNodeModulesZodMentionRuns: rs.filter((x) => x.forensic.anyNodeModulesZodMention).length,
            skillReadRuns: rs.filter((x) => x.forensic.sawSkillRead).length,
            vgInspectTotal: sum((x) => x.forensic.vgInspectCalls),
            vgCheckTotal: sum((x) => x.forensic.vgCheckCalls),
            vgCheckGitHeadConfirmedRuns: rs.filter((x) => x.forensic.vgCheckGitHeadConfirmed).length,
            hookExecutedFromLogTotal: sum((x) => x.forensic.hookExecutedFromLog ?? 0),
            hookAdvisoriesFromLogTotal: sum((x) => x.forensic.hookAdvisoriesFromLog ?? 0)
          }
        : {
            status: 'NOT_INDEPENDENTLY_VERIFIABLE',
            reason: 'Raw transcripts unavailable; forensic reclassification cannot be computed.'
          }
    };
  }

  // Paired C vs B comparisons matched strictly by taskId + rep
  const bMap = new Map(perRun.filter((x) => x.group === 'B').map((x) => [`${x.taskId}::${x.rep}`, x]));
  const cRuns = perRun.filter((x) => x.group === 'C');
  const durationPairsSec = [];
  const inputPairs = [];
  const uncachedPairs = [];
  const outputPairs = [];
  for (const c of cRuns) {
    const b = bMap.get(`${c.taskId}::${c.rep}`);
    if (!b) continue;
    durationPairsSec.push([c.recorded.durationMs / 1000, b.recorded.durationMs / 1000]);
    if (c.recorded.observableInputTokens !== null && b.recorded.observableInputTokens !== null) {
      inputPairs.push([c.recorded.observableInputTokens, b.recorded.observableInputTokens]);
    }
    if (c.recorded.observableUncachedInputTokens !== null && b.recorded.observableUncachedInputTokens !== null) {
      uncachedPairs.push([c.recorded.observableUncachedInputTokens, b.recorded.observableUncachedInputTokens]);
    }
    if (c.recorded.observableOutputTokens !== null && b.recorded.observableOutputTokens !== null) {
      outputPairs.push([c.recorded.observableOutputTokens, b.recorded.observableOutputTokens]);
    }
  }

  const bM = byGroup.B.recordedMetrics;
  const cM = byGroup.C.recordedMetrics;
  const rawMean = (grp, fn) => {
    const vals = perRun.filter((r) => r.group === grp).map(fn).filter((v) => typeof v === 'number');
    return vals.length > 0 ? sampleMean(vals) : null;
  };
  const bDurExact = rawMean('B', (r) => r.recorded.durationMs / 1000);
  const cDurExact = rawMean('C', (r) => r.recorded.durationMs / 1000);
  const cHookExact = rawMean('C', (r) => r.recorded.vgOverheadMs / 1000);
  const bInExact = rawMean('B', (r) => r.recorded.observableInputTokens);
  const cInExact = rawMean('C', (r) => r.recorded.observableInputTokens);
  const bCachedExact = rawMean('B', (r) => r.recorded.observableCachedInputTokens);
  const cCachedExact = rawMean('C', (r) => r.recorded.observableCachedInputTokens);
  const bUncachedExact = rawMean('B', (r) => r.recorded.observableUncachedInputTokens);
  const cUncachedExact = rawMean('C', (r) => r.recorded.observableUncachedInputTokens);
  const bOutExact = rawMean('B', (r) => r.recorded.observableOutputTokens);
  const cOutExact = rawMean('C', (r) => r.recorded.observableOutputTokens);
  const pctDelta = (cVal, bVal) =>
    cVal !== null && bVal !== null && bVal !== 0 ? Number((((cVal - bVal) / bVal) * 100).toFixed(2)) : null;

  const comparisonCvsB = {
    durationDeltaSec:
      cDurExact !== null && bDurExact !== null
        ? Number((cDurExact - bDurExact).toFixed(2))
        : null,
    durationDeltaPct: pctDelta(cDurExact, bDurExact),
    durationDeltaMinusHookSec:
      cDurExact !== null && bDurExact !== null && cHookExact !== null
        ? Number((cDurExact - bDurExact - cHookExact).toFixed(2))
        : null,
    pairedDurationSec: pairedStats(durationPairsSec),
    totalInputTokensDelta:
      cInExact !== null && bInExact !== null
        ? Math.round(cInExact - bInExact)
        : null,
    totalInputTokensDeltaPct: pctDelta(cInExact, bInExact),
    pairedTotalInputTokens: pairedStats(inputPairs),
    cachedInputTokensDelta:
      cCachedExact !== null && bCachedExact !== null
        ? Math.round(cCachedExact - bCachedExact)
        : null,
    cachedInputTokensDeltaPct: pctDelta(cCachedExact, bCachedExact),
    uncachedInputTokensDelta:
      cUncachedExact !== null && bUncachedExact !== null
        ? Math.round(cUncachedExact - bUncachedExact)
        : null,
    uncachedInputTokensDeltaPct: pctDelta(cUncachedExact, bUncachedExact),
    pairedUncachedInputTokens: pairedStats(uncachedPairs),
    outputTokensDelta:
      cOutExact !== null && bOutExact !== null
        ? Number((cOutExact - bOutExact).toFixed(1))
        : null,
    outputTokensDeltaPct: pctDelta(cOutExact, bOutExact),
    pairedOutputTokens: pairedStats(outputPairs),
    peakMemoryDeltaMb:
      cM.meanPeakMemoryMb !== null && bM.meanPeakMemoryMb !== null
        ? Number((cM.meanPeakMemoryMb - bM.meanPeakMemoryMb).toFixed(2))
        : null
  };

  return {
    label,
    batch: data.batch ?? null,
    protocolVersion: inferredProtocolVersion,
    model: data.model ?? null,
    reasoningEffort: data.reasoningEffort ?? null,
    completedRuns: perRun.length,
    targetRuns: data.targetRuns ?? null,
    rawTranscriptAvailability: {
      streamsFound: rawStreamsAvailableCount,
      hookLogsFound: rawHookLogsAvailableCount,
      totalRuns: perRun.length,
      allRawAvailable
    },
    byGroup,
    comparisonCvsB,
    perRun
  };
}

/**
 * Derives scientific verdict strictly from formal Wave 1 inputs without hardcoding outcomes.
 */
export function deriveGate3ScientificEvaluation(formalBatch) {
  const A = formalBatch.byGroup.A;
  const B = formalBatch.byGroup.B;
  const C = formalBatch.byGroup.C;

  const useForensic =
    A.forensicReclassification.status === 'VERIFIED_FROM_RAW_TRANSCRIPT' &&
    B.forensicReclassification.status === 'VERIFIED_FROM_RAW_TRANSCRIPT' &&
    C.forensicReclassification.status === 'VERIFIED_FROM_RAW_TRANSCRIPT';

  const repA = useForensic
    ? A.forensicReclassification.reclassifiedRepairAttemptsTotal
    : A.recordedMetrics.repairAttemptsTotal;
  const repB = useForensic
    ? B.forensicReclassification.reclassifiedRepairAttemptsTotal
    : B.recordedMetrics.repairAttemptsTotal;
  const repC = useForensic
    ? C.forensicReclassification.reclassifiedRepairAttemptsTotal
    : C.recordedMetrics.repairAttemptsTotal;

  const relReductionVsA =
    repA === 0
      ? { status: 'UNDEFINED_ZERO_DENOMINATOR', numerator: repA - repC, denominator: repA, pct: null }
      : { status: 'DEFINED', numerator: repA - repC, denominator: repA, pct: Number((((repA - repC) / repA) * 100).toFixed(2)) };

  const relReductionVsB =
    repB === 0
      ? { status: 'UNDEFINED_ZERO_DENOMINATOR', numerator: repB - repC, denominator: repB, pct: null }
      : { status: 'DEFINED', numerator: repB - repC, denominator: repB, pct: Number((((repB - repC) / repB) * 100).toFixed(2)) };

  const taskSuccessRegressionVsB =
    (C.recordedMetrics.taskSuccessRatePct ?? 0) < (B.recordedMetrics.taskSuccessRatePct ?? 0);
  const activeTreatmentDelivered = C.recordedMetrics.vgDiagnosticDeliveredRuns > 0;
  const baselineErrorTotal =
    A.recordedMetrics.incorrectApiUsageTotal +
    B.recordedMetrics.incorrectApiUsageTotal +
    A.recordedMetrics.policyViolationsTotal +
    B.recordedMetrics.policyViolationsTotal;

  let scientificVerdict;
  let scientificRationale;
  if (formalBatch.completedRuns < 30 || A.n === 0 || B.n === 0 || C.n === 0) {
    scientificVerdict = 'INCOMPLETE_DATA';
    scientificRationale = `Insufficient formal runs completed (${formalBatch.completedRuns}); cannot evaluate Gate 3.`;
  } else if (relReductionVsA.status === 'UNDEFINED_ZERO_DENOMINATOR' && relReductionVsB.status === 'UNDEFINED_ZERO_DENOMINATOR') {
    scientificVerdict = 'INCONCLUSIVE_ZERO_ERROR_BASELINE';
    scientificRationale =
      `Zero baseline repair attempts observed in Groups A (${repA}) and B (${repB}) with ${baselineErrorTotal} baseline API/policy errors and ${C.recordedMetrics.vgDiagnosticDeliveredRuns}/${C.n} Group C diagnostic deliveries. Relative repair reduction (0/0) is mathematically undefined; ceiling effect prevents testing whether delivered VersionGuard diagnostics reduce repair loops. Hypothesis is neither proven nor falsified.`;
  } else if (taskSuccessRegressionVsB || (relReductionVsB.pct !== null && relReductionVsB.pct < 10)) {
    scientificVerdict = 'CRITERIA_NOT_MET_NO_GO';
    scientificRationale =
      `Defined repair reduction vs Group B = ${relReductionVsB.pct}% (threshold >= 10% for pause/reassess, >= 20% for GO); task success regression = ${taskSuccessRegressionVsB}.`;
  } else if (
    relReductionVsA.pct !== null &&
    relReductionVsA.pct >= 35 &&
    relReductionVsB.pct !== null &&
    relReductionVsB.pct >= 20 &&
    !taskSuccessRegressionVsB &&
    activeTreatmentDelivered
  ) {
    scientificVerdict = 'GO_CRITERIA_MET';
    scientificRationale =
      `Repair reduction vs A = ${relReductionVsA.pct}% (>= 35%), vs B = ${relReductionVsB.pct}% (>= 20%), no task success regression, active diagnostic delivery verified (${C.recordedMetrics.vgDiagnosticDeliveredRuns}/${C.n}).`;
  } else {
    scientificVerdict = 'PAUSE_OR_REASSESS';
    scientificRationale = `Intermediate result (vs A: ${relReductionVsA.pct}%, vs B: ${relReductionVsB.pct}%, diagnostic deliveries: ${C.recordedMetrics.vgDiagnosticDeliveredRuns}/${C.n}).`;
  }

  return {
    metricBasisForVerdict: useForensic ? 'FORENSIC_RECLASSIFIED_FROM_RAW_TRANSCRIPTS' : 'RECORDED_HARNESS_METRICS_ONLY',
    scientificVerdict,
    scientificRationale,
    historicalBusinessDecisionPreserved: 'NO-GO (project closure decision recorded in ADR-011/ADR-012 based on zero observed benefit + measurable runtime/memory overhead under this setting)',
    preRegisteredCriteriaCheck: {
      activeTreatmentDelivered,
      groupCVgDiagnosticDeliveredRuns: C.recordedMetrics.vgDiagnosticDeliveredRuns,
      groupCHookInvocationsTotal: C.recordedMetrics.hookInvocationsTotal,
      taskSuccessRegressionVsB,
      relativeReductionVsA: relReductionVsA,
      relativeReductionVsB: relReductionVsB
    },
    baselineZeroErrorBoundsFormalOnly: clopperPearsonZeroUpper(A.n + B.n),
    allFormalRunsZeroApiErrorBounds: clopperPearsonZeroUpper(A.n + B.n + C.n),
    comparisonCvsB: formalBatch.comparisonCvsB,
    environmentalConfoundingNote: (() => {
      const minRam = Math.min(
        ...[A, B, C]
          .map((g) => g.recordedMetrics.minHostFreeRamGbBeforeRun)
          .filter((v) => typeof v === 'number')
      );
      const maxRam = Math.max(
        ...[A, B, C]
          .map((g) => g.recordedMetrics.maxHostFreeRamGbBeforeRun)
          .filter((v) => typeof v === 'number')
      );
      return {
        minHostFreeRamGbAcrossFormal: minRam,
        maxHostFreeRamGbAcrossFormal: maxRam,
        warning: `Host free RAM before container launch dropped as low as ${minRam.toFixed(2)} GB (range ${minRam.toFixed(2)}–${maxRam.toFixed(2)} GB for 2 GB containers); wall-clock and hook durations may reflect host memory/swap contention.`
      };
    })()
  };
}

export function runCodexAnalysis(opts = {}) {
  const pilotPath = path.resolve(opts.pilotPath ?? DEFAULT_PILOT_JSON);
  const formalPath = path.resolve(opts.formalPath ?? DEFAULT_FORMAL_JSON);
  const outputPath = path.resolve(opts.outputPath ?? DEFAULT_OUTPUT_JSON);

  if (outputPath === PROTECTED_HISTORICAL_OUTPUT) {
    throw new Error(
      `REFUSED_OVERWRITE: Writing to historical artifact '${PROTECTED_HISTORICAL_OUTPUT}' is prohibited. Specify a separate --out path.`
    );
  }
  if (!fs.existsSync(pilotPath)) {
    throw new Error(`MISSING_INPUT: Pilot dataset not found at '${pilotPath}'.`);
  }
  if (!fs.existsSync(formalPath)) {
    throw new Error(`MISSING_INPUT: Formal dataset not found at '${formalPath}'.`);
  }

  const pilotData = JSON.parse(fs.readFileSync(pilotPath, 'utf8'));
  const formalData = JSON.parse(fs.readFileSync(formalPath, 'utf8'));

  const pilot = analyzeBatch(pilotData, 'v1.2.0-codex-docker Exploratory Pilot (preserved separately)', {
    rawDir: opts.rawDir,
    skipRaw: opts.skipRaw
  });
  const formalWave1 = analyzeBatch(formalData, 'v1.2.1-codex-docker Formal Wave 1', {
    rawDir: opts.rawDir,
    skipRaw: opts.skipRaw
  });

  if (opts.requireRaw && (!pilot.rawTranscriptAvailability.allRawAvailable || !formalWave1.rawTranscriptAvailability.allRawAvailable)) {
    throw new Error(
      `MISSING_RAW_EVIDENCE: --require-raw was specified, but raw transcripts are missing (pilot: ${pilot.rawTranscriptAvailability.streamsFound}/${pilot.rawTranscriptAvailability.totalRuns}, formal: ${formalWave1.rawTranscriptAvailability.streamsFound}/${formalWave1.rawTranscriptAvailability.totalRuns}).`
    );
  }

  // Ensure zero runId overlap between pilot and formal
  const pilotIds = new Set(pilot.perRun.map((r) => r.runId));
  const overlapRunIds = formalWave1.perRun.map((r) => r.runId).filter((id) => pilotIds.has(id));
  if (overlapRunIds.length > 0) {
    throw new Error(`DATASET_CONTAMINATION: Overlapping runIds between pilot and formal: ${overlapRunIds.join(', ')}`);
  }

  const gate3Evaluation = deriveGate3ScientificEvaluation(formalWave1);

  const report = {
    schemaVersion: '2.0.0-remediated',
    deterministicInputs: {
      pilotPath: path.relative(ROOT, pilotPath).replace(/\\/g, '/'),
      formalPath: path.relative(ROOT, formalPath).replace(/\\/g, '/'),
      overlapRunIds
    },
    totalLiveAttemptsObserved: pilot.completedRuns + formalWave1.completedRuns,
    pilotPreservedSeparately: pilot,
    formalWave1,
    gate3Evaluation
  };

  if (!opts.dryRun) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  return { report, outputPath };
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pilot' && argv[i + 1]) opts.pilotPath = argv[++i];
    else if (a === '--formal' && argv[i + 1]) opts.formalPath = argv[++i];
    else if (a === '--raw-dir' && argv[i + 1]) opts.rawDir = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.outputPath = argv[++i];
    else if (a === '--require-raw') opts.requireRaw = true;
    else if (a === '--skip-raw') opts.skipRaw = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else throw new Error(`Unknown or incomplete CLI option: ${a}`);
  }
  return opts;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(
        'Usage: node benchmarks/runner/analyze-codex-results.mjs [--pilot <path>] [--formal <path>] [--raw-dir <dir>] [--out <path>] [--require-raw] [--skip-raw] [--dry-run]'
      );
      process.exit(0);
    }
    const { report, outputPath } = runCodexAnalysis(opts);
    console.log(
      JSON.stringify(
        {
          outputPath: opts.dryRun ? '(dry-run)' : path.relative(ROOT, outputPath).replace(/\\/g, '/'),
          pilotRawAvailability: report.pilotPreservedSeparately.rawTranscriptAvailability,
          formalRawAvailability: report.formalWave1.rawTranscriptAvailability,
          gate3Evaluation: report.gate3Evaluation
        },
        null,
        2
      )
    );
  } catch (err) {
    console.error(`[analyze-codex-results] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
