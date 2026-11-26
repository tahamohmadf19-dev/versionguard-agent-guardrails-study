import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AnalysisReport } from '../../src/contracts/index.js';
import {
  formatBoundedAgentFeedback,
  formatHumanReport
} from '../../src/diagnostics/formatter.js';
import { runAnalysis } from '../../src/orchestrator/analyze.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DEPS_ROOT = path.join(ROOT, 'fixtures', '_deps');
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Determinism, Context Bounds, and Human Formatter (NFR-02, NFR-05, DX-02)', () => {
  it('produces identical deterministic diagnostic output across 5 consecutive runs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-det-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.cpSync(path.join(DEPS_ROOT, 'zod-4.6.7', 'node_modules', 'zod'), path.join(dir, 'node_modules', 'zod'), {
      recursive: true
    });
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'det-app', version: '1.0.0', type: 'module', dependencies: { zod: '4.6.7' } })
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true },
        include: ['src/**/*.ts']
      })
    );
    fs.writeFileSync(
      path.join(dir, 'src', 'a.ts'),
      `import { z } from 'zod';\nconst s = z.object({ e: z.string({ required_error: 'req' }).email() });\nconst r = s.safeParse({});\nif (!r.success) console.log(r.error.errors, r.error.flatten());\n`
    );

    const snapshots: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await runAnalysis({ projectRoot: dir });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const stable = {
        compatibilityDiagnostics: res.value.compatibilityDiagnostics,
        policyDiagnostics: res.value.policyDiagnostics,
        coverage: res.value.coverage
      };
      snapshots.push(JSON.stringify(stable));
    }

    for (let i = 1; i < snapshots.length; i++) {
      expect(snapshots[i]).toBe(snapshots[0]);
    }
  });

  it('bounds agent feedback strictly to <= 1200 characters and strips ANSI in non-color human output', () => {
    const fakeDiags = Array.from({ length: 12 }, (_, idx) => ({
      diagnosticId: `VG-ZOD-001@file${idx}.ts:${idx + 1}:1`,
      channel: 'compatibility' as const,
      ruleId: 'VG-ZOD-001',
      category: 'incompatible_api' as const,
      severity: 'error' as const,
      filePath: `/repo/src/very_long_module_name_${idx}.ts`,
      line: idx + 1,
      column: 1,
      symbolName: 'errors',
      receiverTypeName: 'ZodError',
      provenance: {
        status: 'resolved' as const,
        runtimePackage: 'zod',
        installedVersion: '4.6.7',
        declarationPackage: 'zod',
        declarationVersion: '4.6.7',
        resolvedEntryPoint: 'zod',
        apiGeneration: 'v4' as const
      },
      summary: 'ZodError.errors was removed in Zod v4.',
      recommendedReplacement: 'Use error.issues instead of error.errors.',
      officialEvidenceUrl: 'https://zod.dev/v4/changelog'
    }));

    const report: AnalysisReport = {
      schemaVersion: '1.0.0',
      toolVersion: '0.1.0-poc.0',
      providerId: 'test',
      projectRoot: '/repo',
      baselineMode: 'git-head',
      compatibilityDiagnostics: fakeDiags,
      policyDiagnostics: [],
      environmentNotices: [],
      coverage: {
        supportedRulePacks: ['zod'],
        filesAnalyzed: 12,
        filesSkipped: 0,
        resolvedSymbolsCount: 12,
        abstentionCount: 0,
        abstentionReasons: {}
      },
      metrics: { durationMs: 10, peakRssMb: 100 }
    };

    const feedback = formatBoundedAgentFeedback(report, 1200);
    expect(feedback.length).toBeLessThanOrEqual(1200);
    expect(feedback).toContain('+7 additional findings');

    const plainHuman = formatHumanReport(report, false);
    expect(plainHuman).not.toMatch(/\x1b\[/);
    expect(plainHuman).toContain('Compatibility Diagnostics (12):');
  });
});
