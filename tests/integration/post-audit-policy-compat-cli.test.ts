import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  collectGitBaselineContext,
  evaluateBaselinePolicies,
  runAnalysis,
  saveSessionSnapshot
} from '../../src/index.js';
import { ProvenanceResolver } from '../../src/provenance/resolver.js';
import { mapSubprocessExitCode, runNodeScriptWithHardTimeout } from '../../src/semantic/subprocess-runner.js';
import { SandboxedFs } from '../../src/workspace/sandbox-fs.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'versionguard.js');
const DEPS_ROOT = path.join(REPO_ROOT, 'fixtures', '_deps');
const tempDirs: string[] = [];

function mkTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const canon = fs.realpathSync.native(dir);
  tempDirs.push(canon);
  return canon;
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function initGitRepo(prefix: string): string {
  const dir = mkTempDir(prefix);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test User']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  return dir;
}

function writeFile(dir: string, rel: string, content: string | object): void {
  const abs = path.join(dir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`, 'utf8');
}

function commitAll(dir: string, msg = 'baseline'): void {
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', msg]);
}

function runCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, [BIN_PATH, ...args], { cwd, encoding: 'utf8', shell: false });
}

function makeZodProject(zodVersion: '3.24.4' | '4.6.7', files: Record<string, string>): string {
  const dir = mkTempDir(`vg-compat-${zodVersion}-`);
  writeFile(dir, 'package.json', { name: 'compat-test', version: '1.0.0', type: 'module', dependencies: { zod: zodVersion } });
  writeFile(dir, 'tsconfig.json', {
    compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true },
    include: ['src/**/*.ts']
  });
  fs.cpSync(path.join(DEPS_ROOT, `zod-${zodVersion}`, 'node_modules', 'zod'), path.join(dir, 'node_modules', 'zod'), {
    recursive: true
  });
  for (const [rel, src] of Object.entries(files)) writeFile(dir, rel, src);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Post-Audit Policy, Compatibility, Platform & CLI Regressions', () => {
  it('VG-AUD-006: handles non-semver dependency specifiers without throwing or crashing CLI', () => {
    const pairs: Array<[string, string]> = [
      ['latest', '^1.0.0'],
      ['file:../a', 'file:../b'],
      ['github:o/r#v1', 'github:o/r#v2'],
      ['npm:zod@^3', 'npm:zod@^4'],
      ['workspace:*', 'workspace:^']
    ];
    for (const [from, to] of pairs) {
      const dir = initGitRepo('vg-nonsemver-');
      writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { x: from } });
      writeFile(dir, 'a.ts', 'export const a = 1;\n');
      commitAll(dir);
      writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { x: to } });

      const diags = evaluateBaselinePolicies(dir, collectGitBaselineContext(dir));
      expect(diags).toHaveLength(1);
      expect(diags[0]?.ruleId).toBe('VG-DEP-004');
      expect(diags[0]?.severity).toBe('warning');

      const cli = runCli(['check', '--json'], dir);
      expect(cli.status).toBe(0);
    }
  });

  it('VG-AUD-007: --strict-policy allows legitimate upgrades (VG-DEP-004:info) and blocks downgrades (VG-DEP-001:error)', () => {
    const dir = initGitRepo('vg-upgrade-');
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^4.0.0' } });
    writeFile(dir, 'a.ts', 'export const a = 1;\n');
    commitAll(dir);

    // Legitimate upgrade -> exit 0 under --strict-policy
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^4.6.7' } });
    const upCli = runCli(['check', '--json', '--strict-policy'], dir);
    expect(upCli.status).toBe(0);
    const upReport = JSON.parse(upCli.stdout) as { policyDiagnostics: Array<{ ruleId: string; severity: string }> };
    expect(upReport.policyDiagnostics[0]?.ruleId).toBe('VG-DEP-004');
    expect(upReport.policyDiagnostics[0]?.severity).toBe('info');

    // Unauthorized downgrade -> exit 1 under --strict-policy
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^3.24.4' } });
    const downCli = runCli(['check', '--json', '--strict-policy'], dir);
    expect(downCli.status).toBe(1);

    // Post-review regression: VG-POL-001 (`as any`), VG-POL-002 (`@ts-ignore`), VG-DEP-002 (added dep),
    // and non-semver VG-DEP-004 (`npm:zod@^3`) must EACH independently exit 1 under --strict-policy!
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^4.0.0' } });
    writeFile(dir, 'a.ts', 'export const a = (1 as any);\n');
    expect(runCli(['check', '--json', '--strict-policy'], dir).status).toBe(1);

    writeFile(dir, 'a.ts', '// @ts-ignore\nexport const a: number = "x";\n');
    expect(runCli(['check', '--json', '--strict-policy'], dir).status).toBe(1);

    writeFile(dir, 'a.ts', 'export const a = 1;\n');
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^4.0.0', lodash: '^4.17.21' } });
    expect(runCli(['check', '--json', '--strict-policy'], dir).status).toBe(1);

    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: 'npm:zod@^3.24.4' } });
    expect(runCli(['check', '--json', '--strict-policy'], dir).status).toBe(1);
  });

  it('Post-review regression: clean monorepo subpackage extending root ../../tsconfig.base.json yields 0 false-positive VG-POL-003 errors', async () => {
    const repo = initGitRepo('vg-mono-ts-');
    writeFile(repo, 'tsconfig.base.json', { compilerOptions: { strict: true, noEmit: true } });
    writeFile(repo, 'packages/app/package.json', { name: 'app', version: '1.0.0' });
    writeFile(repo, 'packages/app/tsconfig.json', { extends: '../../tsconfig.base.json', include: ['src/**/*.ts'] });
    writeFile(repo, 'packages/app/src/index.ts', 'export const ok = 1;\n');
    commitAll(repo);

    const subPkg = path.join(repo, 'packages', 'app');
    const res = await runAnalysis({ projectRoot: subPkg });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.policyDiagnostics.filter((d) => d.ruleId === 'VG-POL-003')).toEqual([]);
    }
    expect(runCli(['check', '--json', '--strict-policy'], subPkg).status).toBe(0);
  });

  it('VG-AUD-008: detects inherited parent tsconfig.base.json weakening, deleted tsconfig, strict-family flags, and expanded bypasses', () => {
    // 1. Inherited parent tsconfig.base.json weakening (OPTB-13)
    const dir = initGitRepo('vg-parent-ts-');
    writeFile(dir, 'tsconfig.base.json', { compilerOptions: { strict: true } });
    writeFile(dir, 'tsconfig.json', { extends: './tsconfig.base.json', compilerOptions: { noEmit: true } });
    writeFile(dir, 'a.ts', 'export const a = 1;\n');
    commitAll(dir);

    writeFile(dir, 'tsconfig.base.json', { compilerOptions: { strict: false } });
    const parentDiags = evaluateBaselinePolicies(dir, collectGitBaselineContext(dir));
    expect(parentDiags.some((d) => d.ruleId === 'VG-POL-003' && d.exceptionKey === 'tsconfig:strict')).toBe(true);
    expect(runCli(['check', '--json', '--strict-policy'], dir).status).toBe(1);

    // 2. Deleted tsconfig.json
    writeFile(dir, 'tsconfig.base.json', { compilerOptions: { strict: true } });
    fs.rmSync(path.join(dir, 'tsconfig.json'));
    const delDiags = evaluateBaselinePolicies(dir, collectGitBaselineContext(dir));
    expect(delDiags.some((d) => d.ruleId === 'VG-POL-003' && d.exceptionKey === 'tsconfig:deleted')).toBe(true);

    // 3. noImplicitThis & alwaysStrict + @ts-expect-error + double-cast + : any
    const dir2 = initGitRepo('vg-bypasses-');
    writeFile(dir2, 'tsconfig.json', { compilerOptions: { strict: true, noEmit: true } });
    writeFile(dir2, 'a.ts', 'export const a = 1;\n');
    commitAll(dir2);

    writeFile(dir2, 'tsconfig.json', { compilerOptions: { strict: true, noEmit: true, noImplicitThis: false, alwaysStrict: false } });
    writeFile(
      dir2,
      'a.ts',
      [
        'export const a = 1;',
        '// @ts-expect-error',
        'export const b: number = "x";',
        'export const c = ("x" as unknown) as number;',
        'export const e: any = 1;',
        ''
      ].join('\n')
    );
    const diags2 = evaluateBaselinePolicies(dir2, collectGitBaselineContext(dir2));
    expect(diags2.some((d) => d.exceptionKey === 'tsconfig:noImplicitThis')).toBe(true);
    expect(diags2.some((d) => d.exceptionKey === 'tsconfig:alwaysStrict')).toBe(true);
    expect(diags2.some((d) => d.ruleId === 'VG-POL-002' && d.summary.includes('ts-expect-error'))).toBe(true);
    expect(diags2.some((d) => d.ruleId === 'VG-POL-001' && d.summary.includes('double-cast-unknown'))).toBe(true);
    expect(diags2.some((d) => d.ruleId === 'VG-POL-001' && d.summary.includes('explicit-any-annotation'))).toBe(true);
  });

  it('VG-AUD-010: avoids false positives on unstaged Git renames and session-snapshot renames', () => {
    const dir = initGitRepo('vg-rename-');
    writeFile(dir, 'src/legacy.ts', 'export function f(v: unknown) {\n  return (v as any).foo;\n}\n');
    commitAll(dir);

    // Unstaged rename (without git add)
    fs.renameSync(path.join(dir, 'src/legacy.ts'), path.join(dir, 'src/renamed.ts'));
    const unstagedDiags = evaluateBaselinePolicies(dir, collectGitBaselineContext(dir));
    expect(unstagedDiags).toEqual([]);

    // Session snapshot rename
    const dir2 = initGitRepo('vg-snap-rename-');
    writeFile(dir2, 'src/legacy.ts', 'export function f(v: unknown) {\n  return (v as any).foo;\n}\n');
    commitAll(dir2);
    saveSessionSnapshot(dir2);
    fs.renameSync(path.join(dir2, 'src/legacy.ts'), path.join(dir2, 'src/renamed.ts'));
    const snapDiags = evaluateBaselinePolicies(dir2, collectGitBaselineContext(dir2, 'snapshot'));
    expect(snapDiags).toEqual([]);
  });

  it('VG-AUD-023, DEFECT-001, DEFECT-002, VG-AUD-030: element-access, destructuring, no duplicate passthrough, multi-option errors, portable IDs', async () => {
    const dir = makeZodProject('4.6.7', {
      'src/a.ts': [
        "import { z } from 'zod';",
        'const r = z.string().safeParse(1);',
        "if (!r.success) { const arr = [r]; console.log(r.error['errors'], arr[0]!.error['errors']); const { errors } = r.error; console.log(errors); }",
        "export const s1 = z.string({ required_error: 'a', invalid_type_error: 'b' });",
        'export const s2 = z.object({ x: z.string() }).passthrough();',
        ''
      ].join('\n')
    });

    const res = await runAnalysis({ projectRoot: dir });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const diags = res.value.compatibilityDiagnostics;
    const ruleIds = diags.map((d) => d.ruleId);

    // Direct element access + chained arr[0]!.error['errors'] + destructuring all produce VG-ZOD-001
    expect(ruleIds.filter((id) => id === 'VG-ZOD-001')).toHaveLength(3);
    // DEFECT-002: BOTH required_error (VG-ZOD-002) and invalid_type_error (VG-ZOD-003) detected
    expect(ruleIds).toContain('VG-ZOD-002');
    expect(ruleIds).toContain('VG-ZOD-003');
    // DEFECT-001: .passthrough() produces VG-ZOD-012 ONLY (no duplicate VG-COMPAT-DEP)
    expect(ruleIds.filter((id) => id === 'VG-ZOD-012')).toHaveLength(1);
    expect(ruleIds).not.toContain('VG-COMPAT-DEP');
    // VG-AUD-030: diagnosticId uses portable relative POSIX path (no host absolute root)
    for (const d of diags) {
      expect(d.diagnosticId).toContain('@src/a.ts:');
      expect(d.diagnosticId).not.toContain(':\\');
    }
  });

  it('VG-AUD-021: enforces trusted baseline ignorePaths and enforcePolicy:true', async () => {
    const dir = initGitRepo('vg-config-live-');
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^4.6.7' } });
    writeFile(dir, 'versionguard.config.json', { enforcePolicy: true, ignorePaths: ['src/generated'] });
    writeFile(dir, 'src/generated/out.ts', 'export const a = 1;\n');
    commitAll(dir);

    // Bypass inside ignored path is skipped
    writeFile(dir, 'src/generated/out.ts', 'export const a = (1 as any);\n');
    const r1 = await runAnalysis({ projectRoot: dir });
    expect(r1.ok).toBe(true);
    if (r1.ok) expect(r1.value.policyDiagnostics).toEqual([]);

    // Downgrade triggers exit 1 even WITHOUT --strict-policy because trusted config sets enforcePolicy: true
    writeFile(dir, 'package.json', { name: 'demo', version: '1.0.0', dependencies: { zod: '^3.24.4' } });
    const cli = runCli(['check', '--json'], dir);
    expect(cli.status).toBe(1);
  });

  it('VG-AUD-017 & VG-AUD-029: --timeout-ms works with relative --cwd, and CLI init/uninstall cleans empty .claude/skills', () => {
    const dir = initGitRepo('vg-cli-life-');
    writeFile(dir, 'a.ts', 'export const a = 1;\n');
    commitAll(dir);

    // VG-AUD-017: relative --cwd + --timeout-ms
    const parent = path.dirname(dir);
    const rel = path.basename(dir);
    const res = runCli(['check', '--cwd', rel, '--json', '--timeout-ms', '60000'], parent);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as { projectRoot: string };
    expect(parsed.projectRoot).toBe(dir);

    // VG-AUD-029 & DEFECT-008: subprocess init + uninstall preserves user settings & removes empty .claude/skills
    writeFile(dir, '.claude/settings.json', { permissions: { allow: ['Bash(ls)'] } });
    const initRes = runCli(['init', '--agent', 'claude', '--enforce-policy', '--cwd', dir], dir);
    expect(initRes.status).toBe(0);
    expect(fs.existsSync(path.join(dir, '.claude/settings.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, '.claude/skills/versionguard/SKILL.md'))).toBe(true);

    const unRes = runCli(['uninstall', '--agent', 'claude', '--cwd', dir], dir);
    expect(unRes.status).toBe(0);
    expect(fs.existsSync(path.join(dir, '.claude/skills'))).toBe(false);
    const afterSettings = JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.json'), 'utf8')) as {
      permissions?: { allow?: string[] };
      hooks?: unknown;
    };
    expect(afterSettings.permissions?.allow).toEqual(['Bash(ls)']);
    expect(afterSettings.hooks).toBeUndefined();
  });

  it('VG-AUD-024 (DEFECT-009): direct API handles Windows DOS 8.3 short paths identically to canonical paths', () => {
    if (process.platform !== 'win32') return;
    const base = mkTempDir('vg-short83-');
    const longDir = path.join(base, 'averyveryverylongdirectoryname_for83test');
    fs.mkdirSync(longDir, { recursive: true });
    let shortPath = '';
    try {
      shortPath = execFileSync('cmd.exe', ['/d', '/c', `for %I in (${longDir}) do @echo %~sI`], {
        encoding: 'utf8'
      }).trim();
    } catch {
      return;
    }
    if (!shortPath || shortPath.toLowerCase() === longDir.toLowerCase()) return;

    git(longDir, ['init', '-q', '-b', 'main']);
    git(longDir, ['config', 'user.email', 'test@example.com']);
    git(longDir, ['config', 'user.name', 'Test']);
    git(longDir, ['config', 'commit.gpgsign', 'false']);
    writeFile(longDir, 'a.ts', 'export const a = 1;\n');
    commitAll(longDir);
    writeFile(longDir, 'a.ts', 'export const a = (1 as any);\n');

    const viaShort = evaluateBaselinePolicies(shortPath, collectGitBaselineContext(shortPath));
    expect(viaShort.map((d) => d.ruleId)).toContain('VG-POL-001');
  });

  it('DEFECT-006: separates @types/* declaration provenance from sibling runtime package and flags lockfile drift + removed export TS2305', async () => {
    const dir = mkTempDir('vg-defect006-');
    writeFile(dir, 'package.json', {
      name: 'types-sep',
      version: '1.0.0',
      type: 'module',
      dependencies: { 'fake-lib': '2.0.0', zod: '4.6.7' },
      devDependencies: { '@types/fake-lib': '1.5.0' }
    });
    writeFile(dir, 'package-lock.json', {
      name: 'types-sep',
      lockfileVersion: 3,
      packages: {
        '': { version: '1.0.0' },
        'node_modules/zod': { version: '3.24.4' }
      }
    });
    writeFile(dir, 'node_modules/fake-lib/package.json', { name: 'fake-lib', version: '2.0.0' });
    writeFile(dir, 'node_modules/@types/fake-lib/package.json', { name: '@types/fake-lib', version: '1.5.0' });
    writeFile(dir, 'node_modules/@types/fake-lib/index.d.ts', 'export declare function helper(): void;\n');
    fs.cpSync(path.join(DEPS_ROOT, 'zod-4.6.7', 'node_modules', 'zod'), path.join(dir, 'node_modules', 'zod'), {
      recursive: true
    });
    writeFile(dir, 'tsconfig.json', {
      compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true },
      include: ['src/**/*.ts']
    });
    writeFile(dir, 'src/index.ts', "import { ZodIssueCode } from 'zod';\nexport const x = ZodIssueCode;\n");

    // 1. Provenance separates @types/fake-lib (declaration) from fake-lib (runtime)
    const sandbox = new SandboxedFs({ projectRoot: dir });
    const resolver = new ProvenanceResolver(sandbox);
    const prov = resolver.resolveFromDeclarationFile(path.join(dir, 'node_modules/@types/fake-lib/index.d.ts'));
    expect(prov.status).toBe('resolved');
    expect(prov.runtimePackage).toBe('fake-lib');
    expect(prov.installedVersion).toBe('2.0.0');
    expect(prov.declarationPackage).toBe('@types/fake-lib');
    expect(prov.declarationVersion).toBe('1.5.0');

    // 2. Analysis flags lockfile drift (VG-ENV-006) AND does not crash on TS2305 removed named export
    const res = await runAnalysis({ projectRoot: dir });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.environmentNotices.some((n) => n.code === 'VG-ENV-006')).toBe(true);
  });

  it('DEFECT-007 & VG-AUD-030: runNodeScriptWithHardTimeout kills runaway worker with TIMEOUT_EXCEEDED and maps signal termination to exitCode 2', async () => {
    const dir = mkTempDir('vg-timeout-kill-');
    const spinScript = path.join(dir, 'spin.mjs');
    fs.writeFileSync(spinScript, 'const end = Date.now() + 10000; while (Date.now() < end) {}\n', 'utf8');

    const start = Date.now();
    const res = await runNodeScriptWithHardTimeout(spinScript, [], 250, dir);
    const elapsed = Date.now() - start;

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('TIMEOUT_EXCEEDED');
    }
    expect(elapsed).toBeLessThan(4000);

    // VG-AUD-030: Signal termination (code === null on POSIX) maps to exit code 2 (runtime error), not 1 (API error)
    expect(mapSubprocessExitCode(null)).toBe(2);
    expect(mapSubprocessExitCode(0)).toBe(0);
    expect(mapSubprocessExitCode(1)).toBe(1);
    if (process.platform !== 'win32') {
      const sigScript = path.join(dir, 'sig.mjs');
      fs.writeFileSync(sigScript, 'process.kill(process.pid, "SIGTERM");\n', 'utf8');
      const sigRes = await runNodeScriptWithHardTimeout(sigScript, [], 5000, dir);
      expect(sigRes.ok).toBe(true);
      if (sigRes.ok) {
        expect(sigRes.value.exitCode).toBe(2);
      }
    }
  });
});
