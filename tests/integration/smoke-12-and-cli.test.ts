import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AnalysisReport } from '../../src/contracts/index.js';
import { runAnalysis } from '../../src/orchestrator/analyze.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN_PATH = path.join(ROOT, 'bin', 'versionguard.js');
const DEPS_ROOT = path.join(ROOT, 'fixtures', '_deps');
const tempDirs: string[] = [];

function mkTempProject(zodVersion: '3.24.4' | '3.25.76' | '4.6.7' | 'none'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-smoke-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true },
      include: ['src/**/*.ts']
    })
  );
  if (zodVersion !== 'none') {
    fs.cpSync(path.join(DEPS_ROOT, `zod-${zodVersion}`, 'node_modules', 'zod'), path.join(dir, 'node_modules', 'zod'), {
      recursive: true
    });
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'smoke', version: '1.0.0', type: 'module', dependencies: { zod: zodVersion } })
    );
  } else {
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'smoke-no-nm', version: '1.0.0', type: 'module', dependencies: { zod: '4.6.7' } })
    );
  }
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 9 — 12 Smoke Fixtures & CLI E2E Contracts', () => {
  it('Smoke 1..8 & 11..12: validates core Zod v3/v4, subpaths, aliases, multi-version, missing deps, and abstention', async () => {
    // 1. Valid Zod v4
    const p1 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p1, 'src', 'a.ts'), `import { z } from 'zod';\nconst r = z.email().safeParse('a@b.com');\nif (!r.success) console.log(r.error.issues);\n`);
    const r1 = await runAnalysis({ projectRoot: p1 });
    expect(r1.ok && r1.value.compatibilityDiagnostics.length === 0).toBe(true);

    // 2. Removed API (ZodError.errors)
    const p2 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p2, 'src', 'a.ts'), `import { z } from 'zod';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    const r2 = await runAnalysis({ projectRoot: p2 });
    expect(r2.ok && r2.value.compatibilityDiagnostics.some((d) => d.ruleId === 'VG-ZOD-001' && d.category === 'incompatible_api')).toBe(true);

    // 3. Deprecated supported (error.flatten)
    const p3 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p3, 'src', 'a.ts'), `import { z } from 'zod';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.flatten());\n`);
    const r3 = await runAnalysis({ projectRoot: p3 });
    expect(r3.ok && r3.value.compatibilityDiagnostics.some((d) => d.ruleId === 'VG-ZOD-004' && d.category === 'deprecated_supported')).toBe(true);

    // 4. Modernization advisory (z.string().email())
    const p4 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p4, 'src', 'a.ts'), `import { z } from 'zod';\nexport const E = z.string().email();\n`);
    const r4 = await runAnalysis({ projectRoot: p4 });
    expect(r4.ok && r4.value.compatibilityDiagnostics.some((d) => d.ruleId === 'VG-ZOD-006' && d.category === 'modernization_advisory')).toBe(true);

    // 5. Valid Zod v3.24.4
    const p5 = mkTempProject('3.24.4');
    fs.writeFileSync(path.join(p5, 'src', 'a.ts'), `import { z } from 'zod';\nconst r = z.string({ required_error: 'req' }).safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    const r5 = await runAnalysis({ projectRoot: p5 });
    expect(r5.ok && r5.value.compatibilityDiagnostics.length === 0).toBe(true);

    // 6. Multiple installed versions in nested monorepo layout
    const p6 = mkTempProject('4.6.7');
    const nestedPkg = path.join(p6, 'packages', 'legacy');
    fs.mkdirSync(path.join(nestedPkg, 'src'), { recursive: true });
    fs.cpSync(path.join(DEPS_ROOT, 'zod-3.24.4', 'node_modules', 'zod'), path.join(nestedPkg, 'node_modules', 'zod'), {
      recursive: true
    });
    fs.writeFileSync(path.join(p6, 'src', 'modern.ts'), `import { z } from 'zod';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    fs.writeFileSync(path.join(nestedPkg, 'src', 'old.ts'), `import { z } from 'zod';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    fs.writeFileSync(
      path.join(p6, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true },
        include: ['src/**/*.ts', 'packages/**/*.ts']
      })
    );
    const r6 = await runAnalysis({ projectRoot: p6 });
    expect(r6.ok).toBe(true);
    if (r6.ok) {
      expect(r6.value.compatibilityDiagnostics).toHaveLength(1);
      expect(r6.value.compatibilityDiagnostics[0]?.filePath.replace(/\\/g, '/')).toContain('src/modern.ts');
    }

    // 7. Aliased import & re-export
    const p7 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p7, 'src', 're.ts'), `export { z as schemaLib } from 'zod';\n`);
    fs.writeFileSync(path.join(p7, 'src', 'a.ts'), `import { schemaLib } from './re.js';\nconst r = schemaLib.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    const r7 = await runAnalysis({ projectRoot: p7 });
    expect(r7.ok && r7.value.compatibilityDiagnostics.some((d) => d.ruleId === 'VG-ZOD-001')).toBe(true);

    // 8. Compatibility subpath zod/v3 inside zod@4.6.7 -> 0 diagnostics
    const p8 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p8, 'src', 'a.ts'), `import { z } from 'zod/v3';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    const r8 = await runAnalysis({ projectRoot: p8 });
    expect(r8.ok && r8.value.compatibilityDiagnostics.length === 0).toBe(true);

    // 11. Missing node_modules -> degraded notice VG-ENV-001, no fabricated diagnostics
    const p11 = mkTempProject('none');
    fs.writeFileSync(path.join(p11, 'src', 'a.ts'), `import { z } from 'zod';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`);
    const r11 = await runAnalysis({ projectRoot: p11 });
    expect(r11.ok).toBe(true);
    if (r11.ok) {
      expect(r11.value.environmentNotices.some((n) => n.code === 'VG-ENV-001')).toBe(true);
      expect(r11.value.compatibilityDiagnostics).toHaveLength(0);
    }

    // 12. Unknown / any receiver -> abstain cleanly
    const p12 = mkTempProject('4.6.7');
    fs.writeFileSync(path.join(p12, 'src', 'a.ts'), `import { z } from 'zod';\ntry { z.string().parse(1); } catch (e) { console.log(e.errors); }\n`);
    const r12 = await runAnalysis({ projectRoot: p12 });
    expect(r12.ok).toBe(true);
    if (r12.ok) {
      expect(r12.value.compatibilityDiagnostics).toHaveLength(0);
      expect(r12.value.coverage.abstentionCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('executes built CLI binary end-to-end (check --json, explain, inspect, --timeout-ms, exit codes)', () => {
    const p = mkTempProject('4.6.7');
    fs.writeFileSync(
      path.join(p, 'src', 'broken.ts'),
      `import { z } from 'zod';\nconst r = z.string().safeParse(1);\nif (!r.success) console.log(r.error.errors);\n`
    );

    // `check --json` should exit 1 on incompatible API error and output valid JSON
    let exitCode = 0;
    let stdout = '';
    try {
      stdout = execFileSync(process.execPath, [BIN_PATH, 'check', '--cwd', p, '--json', '--timeout-ms', '15000'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (e) {
      const errObj = e as { status?: number; stdout?: string };
      exitCode = errObj.status ?? 2;
      stdout = errObj.stdout ?? '';
    }
    expect(exitCode).toBe(1);
    const parsed = JSON.parse(stdout) as AnalysisReport;
    expect(parsed.compatibilityDiagnostics[0]?.ruleId).toBe('VG-ZOD-001');
    expect(parsed.compatibilityDiagnostics[0]?.provenance.installedVersion).toBe('4.6.7');

    // `explain VG-ZOD-001` should exit 0
    const explainOut = execFileSync(process.execPath, [BIN_PATH, 'explain', 'VG-ZOD-001'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    expect(explainOut).toContain('ZodError.errors');
    expect(explainOut).toContain('https://zod.dev/v4/changelog');

    // `inspect --json` should exit 0 and report zod@4.6.7
    const inspectOut = execFileSync(process.execPath, [BIN_PATH, 'inspect', 'zod', '--cwd', p, '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    expect(inspectOut).toContain('"installedVersion": "4.6.7"');
  });
});
