import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const ANALYZER_SCRIPT = path.join(REPO_ROOT, 'benchmarks', 'runner', 'analyze-codex-results.mjs');
const HISTORICAL_GATE3 = path.join(REPO_ROOT, 'benchmarks', 'results', 'codex-gate3-analysis.json');
const tempDirs: string[] = [];

function mkTmp(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(d);
  return d;
}

function makeSyntheticBatch(
  batchName: 'pilot' | 'formal',
  overrides: Partial<Record<'A' | 'B' | 'C', { repairs: number; success: number; delivered?: number }>> = {}
) {
  const results = [];
  let idx = 1;
  const tasks = batchName === 'pilot' ? ['T01', 'T02', 'T05'] : ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10'];
  for (const g of ['A', 'B', 'C'] as const) {
    const cfg = overrides[g] ?? { repairs: 0, success: tasks.length, delivered: 0 };
    for (let i = 0; i < tasks.length; i++) {
      const ok = i < cfg.success;
      const rep = i === 0 ? cfg.repairs : 0;
      results.push({
        runId: `${batchName === 'pilot' ? 'P' : 'F'}${String(idx++).padStart(2, '0')}-${tasks[i]}-${g}`,
        taskId: tasks[i],
        group: g,
        rep: 1,
        batch: batchName,
        taskSuccess: ok,
        firstAttemptSuccess: ok && rep === 0,
        failedBuilds: rep,
        repairAttempts: rep,
        incorrectApiUsageCount: rep,
        dependencyChangesCount: 0,
        typeSafetyBypassesCount: 0,
        durationMs: 60000 + (g === 'C' ? 5000 : 0),
        observableInputTokens: 100000,
        observableCachedInputTokens: 90000,
        observableOutputTokens: 1000,
        peakMemoryMb: 500,
        vgHookInvocations: g === 'C' ? 1 : 0,
        vgDiagnosticCount: g === 'C' && i < (cfg.delivered ?? 0) ? 1 : 0,
        vgDiagnosticDelivered: g === 'C' && i < (cfg.delivered ?? 0),
        vgOverheadMs: g === 'C' ? 1000 : 0,
        context7ToolCalls: 0,
        eslintCommandRuns: 0,
        isolationVerified: true,
        startingEnvironment: { hostFreeRamGbBeforeRun: 2.0 },
        rawEvidenceDir: ''
      });
    }
  }
  return { protocolVersion: '1.2.1-codex-docker', model: 'synthetic', completedRuns: results.length, targetRuns: results.length, results };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Post-Audit Benchmark Analysis & Reproducibility Regressions (VG-AUD-001, 002, 003, 011, 013, 025)', () => {
  it('VG-AUD-002: refuses overwriting historical codex-gate3-analysis.json', () => {
    const before = fs.readFileSync(HISTORICAL_GATE3, 'utf8');
    const res = spawnSync(process.execPath, [ANALYZER_SCRIPT, '--out', HISTORICAL_GATE3], { encoding: 'utf8' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('REFUSED_OVERWRITE');
    expect(fs.readFileSync(HISTORICAL_GATE3, 'utf8')).toBe(before);
  });

  it('VG-AUD-002: rejects missing inputs, invalid schemas, and missing raw evidence under --require-raw', () => {
    const tmp = mkTmp('vg-ana-invalid-');
    const missRes = spawnSync(
      process.execPath,
      [ANALYZER_SCRIPT, '--pilot', path.join(tmp, 'nope.json'), '--out', path.join(tmp, 'out.json')],
      { encoding: 'utf8' }
    );
    expect(missRes.status).toBe(1);
    expect(missRes.stderr).toContain('MISSING_INPUT');

    const badPath = path.join(tmp, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify({ results: [{ runId: 'X1', group: 'Z' }] }));
    const badRes = spawnSync(
      process.execPath,
      [ANALYZER_SCRIPT, '--pilot', badPath, '--formal', badPath, '--out', path.join(tmp, 'out.json')],
      { encoding: 'utf8' }
    );
    expect(badRes.status).toBe(1);
    expect(badRes.stderr).toContain('Invalid input dataset');

    // Missing raw transcripts with --require-raw fails closed (never silently zeros!)
    const pFile = path.join(tmp, 'pilot.json');
    const fFile = path.join(tmp, 'formal.json');
    fs.writeFileSync(pFile, JSON.stringify(makeSyntheticBatch('pilot')));
    fs.writeFileSync(fFile, JSON.stringify(makeSyntheticBatch('formal')));
    const reqRaw = spawnSync(
      process.execPath,
      [ANALYZER_SCRIPT, '--pilot', pFile, '--formal', fFile, '--require-raw', '--out', path.join(tmp, 'out.json')],
      { encoding: 'utf8' }
    );
    expect(reqRaw.status).toBe(1);
    expect(reqRaw.stderr).toContain('MISSING_RAW_EVIDENCE');
  });

  it('VG-AUD-001 & VG-AUD-002: dynamically derives verdicts (INCONCLUSIVE on 0/0, GO_CRITERIA_MET on positive effect, INCOMPLETE_DATA on partial runs)', () => {
    const tmp = mkTmp('vg-ana-verdicts-');
    const pFile = path.join(tmp, 'pilot.json');
    fs.writeFileSync(pFile, JSON.stringify(makeSyntheticBatch('pilot')));

    // 1. Zero-error baseline -> INCONCLUSIVE_ZERO_ERROR_BASELINE (never hardcoded NO-GO!)
    const fZero = path.join(tmp, 'formal-zero.json');
    const oZero = path.join(tmp, 'out-zero.json');
    fs.writeFileSync(fZero, JSON.stringify(makeSyntheticBatch('formal')));
    const rZero = spawnSync(process.execPath, [ANALYZER_SCRIPT, '--pilot', pFile, '--formal', fZero, '--skip-raw', '--out', oZero], { encoding: 'utf8' });
    expect(rZero.status).toBe(0);
    const jZero = JSON.parse(fs.readFileSync(oZero, 'utf8')) as {
      gate3Evaluation: { scientificVerdict: string; preRegisteredCriteriaCheck: { relativeReductionVsB: { status: string } } };
      formalWave1: { byGroup: { A: { forensicReclassification: { status: string } } } };
    };
    expect(jZero.gate3Evaluation.scientificVerdict).toBe('INCONCLUSIVE_ZERO_ERROR_BASELINE');
    expect(jZero.gate3Evaluation.preRegisteredCriteriaCheck.relativeReductionVsB.status).toBe('UNDEFINED_ZERO_DENOMINATOR');
    expect(jZero.formalWave1.byGroup.A.forensicReclassification.status).toBe('NOT_INDEPENDENTLY_VERIFIABLE');

    // 2. Positive reduction (A=10, B=10, C=2, delivered=8) -> GO_CRITERIA_MET
    const fGo = path.join(tmp, 'formal-go.json');
    const oGo = path.join(tmp, 'out-go.json');
    fs.writeFileSync(
      fGo,
      JSON.stringify(
        makeSyntheticBatch('formal', {
          A: { repairs: 10, success: 10 },
          B: { repairs: 10, success: 10 },
          C: { repairs: 2, success: 10, delivered: 8 }
        })
      )
    );
    const rGo = spawnSync(process.execPath, [ANALYZER_SCRIPT, '--pilot', pFile, '--formal', fGo, '--skip-raw', '--out', oGo], { encoding: 'utf8' });
    expect(rGo.status).toBe(0);
    const jGo = JSON.parse(fs.readFileSync(oGo, 'utf8')) as { gate3Evaluation: { scientificVerdict: string } };
    expect(jGo.gate3Evaluation.scientificVerdict).toBe('GO_CRITERIA_MET');

    // 3. Defined repair reduction < 10% (or task regression) -> CRITERIA_NOT_MET_NO_GO
    const fNoGo = path.join(tmp, 'formal-nogo.json');
    const oNoGo = path.join(tmp, 'out-nogo.json');
    const noGoData = makeSyntheticBatch('formal', {
      A: { repairs: 5, success: 10 },
      B: { repairs: 5, success: 10 },
      C: { repairs: 5, success: 10, delivered: 5 }
    });
    fs.writeFileSync(fNoGo, JSON.stringify(noGoData));
    const rNoGo = spawnSync(process.execPath, [ANALYZER_SCRIPT, '--pilot', pFile, '--formal', fNoGo, '--skip-raw', '--out', oNoGo], { encoding: 'utf8' });
    expect(rNoGo.status).toBe(0);
    const jNoGo = JSON.parse(fs.readFileSync(oNoGo, 'utf8')) as { gate3Evaluation: { scientificVerdict: string } };
    expect(jNoGo.gate3Evaluation.scientificVerdict).toBe('CRITERIA_NOT_MET_NO_GO');

    // 4. Incomplete formal dataset (<30 runs) -> INCOMPLETE_DATA
    const fInc = path.join(tmp, 'formal-inc.json');
    const oInc = path.join(tmp, 'out-inc.json');
    const partial = makeSyntheticBatch('formal');
    partial.results = partial.results.slice(0, 6);
    fs.writeFileSync(fInc, JSON.stringify(partial));
    const rInc = spawnSync(process.execPath, [ANALYZER_SCRIPT, '--pilot', pFile, '--formal', fInc, '--skip-raw', '--out', oInc], { encoding: 'utf8' });
    expect(rInc.status).toBe(0);
    const jInc = JSON.parse(fs.readFileSync(oInc, 'utf8')) as { gate3Evaluation: { scientificVerdict: string } };
    expect(jInc.gate3Evaluation.scientificVerdict).toBe('INCOMPLETE_DATA');
  });

  it('VG-AUD-003, 011, 025, 027: verifies REAL_BUILD_CMD_RE, 3-tier Zod inspection classifier, RAM warning, and exact historical recomputation', async () => {
    const analyzerUrl = pathToFileURL(ANALYZER_SCRIPT).href;
    const mod = (await import(analyzerUrl)) as {
      isRealBuildCommand: (cmd: string) => boolean;
      classifyZodInspectionCommand: (cmd: string) => string;
      runCodexAnalysis: (opts: { skipRaw?: boolean; dryRun?: boolean }) => {
        report: {
          gate3Evaluation: {
            baselineZeroErrorBoundsFormalOnly: { oneSided95Pct: number; twoSided95Pct: number };
            environmentalConfoundingNote: {
              minHostFreeRamGbAcrossFormal: number;
              maxHostFreeRamGbAcrossFormal: number;
              warning: string;
            };
            comparisonCvsB: {
              durationDeltaSec: number;
              durationDeltaPct: number;
              durationDeltaMinusHookSec: number;
              uncachedInputTokensDeltaPct: number;
              outputTokensDelta: number;
              outputTokensDeltaPct: number;
              pairedDurationSec: { ci95: [number, number] };
              pairedTotalInputTokens: { ci95: [number, number] };
            };
          };
          formalWave1: {
            byGroup: {
              B: { recordedMetrics: { failedBuildsTotal: number; meanUncachedInputTokens: number } };
              C: { recordedMetrics: { failedBuildsTotal: number; meanUncachedInputTokens: number } };
            };
          };
        };
      };
    };

    // VG-AUD-003 regex regression: cat eslint.config.mjs && rg must NOT count as build failure
    expect(mod.isRealBuildCommand(`/bin/bash -lc 'cat eslint.config.mjs && rg --files src -g AGENTS.md'`)).toBe(false);
    expect(mod.isRealBuildCommand(`/bin/bash -lc "cat eslint.config.mjs tsconfig.json && rg -n 'x' missing.ts"`)).toBe(false);
    expect(mod.isRealBuildCommand('/bin/bash -lc "npm run typecheck"')).toBe(true);
    expect(mod.isRealBuildCommand('/bin/bash -lc "npx eslint src/"')).toBe(true);
    expect(mod.isRealBuildCommand('/bin/bash -lc "tsc --noEmit"')).toBe(true);

    // VG-AUD-027: 3-tier Zod inspection classifier distinguishes *.d.ts reads, package reads, and ls-only mentions
    expect(mod.classifyZodInspectionCommand("rg -n 'email' node_modules/zod -g '*.d.ts'")).toBe('strict_dts_read');
    expect(mod.classifyZodInspectionCommand('cat node_modules/zod/package.json')).toBe('zod_source_or_pkg_read');
    expect(mod.classifyZodInspectionCommand('ls -la node_modules/zod')).toBe('zod_dir_listing_or_mention');
    expect(mod.classifyZodInspectionCommand('cat src/index.ts')).toBe('none');

    // Historical dataset recomputation without raw logs preserves recorded metrics, exact unrounded deltas & dynamic RAM warning
    const { report } = mod.runCodexAnalysis({ skipRaw: true, dryRun: true });
    expect(report.formalWave1.byGroup.B.recordedMetrics.failedBuildsTotal).toBe(1);
    expect(report.formalWave1.byGroup.C.recordedMetrics.failedBuildsTotal).toBe(2);
    expect(report.gate3Evaluation.comparisonCvsB.durationDeltaSec).toBe(10.17);
    expect(report.gate3Evaluation.comparisonCvsB.durationDeltaPct).toBe(15.48);
    expect(report.gate3Evaluation.comparisonCvsB.durationDeltaMinusHookSec).toBe(0.16);
    expect(report.gate3Evaluation.comparisonCvsB.outputTokensDelta).toBe(27.8);
    expect(report.gate3Evaluation.comparisonCvsB.outputTokensDeltaPct).toBe(2.33);
    expect(report.gate3Evaluation.environmentalConfoundingNote.minHostFreeRamGbAcrossFormal).toBe(0.23);
    expect(report.gate3Evaluation.environmentalConfoundingNote.maxHostFreeRamGbAcrossFormal).toBe(2.05);
    expect(report.gate3Evaluation.environmentalConfoundingNote.warning).toContain('0.23–2.05 GB');
    expect(report.formalWave1.byGroup.B.recordedMetrics.meanUncachedInputTokens).toBe(13065);
    expect(report.formalWave1.byGroup.C.recordedMetrics.meanUncachedInputTokens).toBe(10595);
    expect(report.gate3Evaluation.comparisonCvsB.uncachedInputTokensDeltaPct).toBe(-18.91);
    expect(report.gate3Evaluation.baselineZeroErrorBoundsFormalOnly.oneSided95Pct).toBe(13.91);
    expect(report.gate3Evaluation.baselineZeroErrorBoundsFormalOnly.twoSided95Pct).toBe(16.84);
    expect(report.gate3Evaluation.comparisonCvsB.pairedDurationSec.ci95[0]).toBeGreaterThan(4.0);
    expect(report.gate3Evaluation.comparisonCvsB.pairedTotalInputTokens.ci95[0]).toBeLessThan(0);
  });
});
