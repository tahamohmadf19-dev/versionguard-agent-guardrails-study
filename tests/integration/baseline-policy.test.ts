import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearSessionSnapshot,
  collectGitBaselineContext,
  evaluateBaselinePolicies,
  loadSessionSnapshot,
  saveSessionSnapshot
} from '../../src/policy/index.js';

const tempDirs: string[] = [];

function initTempGitRepo(): string {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'vg-git-policy-')));
  tempDirs.push(dir);
  const git = (args: string[]): void => {
    execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
      cwd: dir,
      stdio: 'pipe',
      shell: false
    });
  };
  git(['init', '-b', 'main']);
  git(['config', 'user.email', 'test@versionguard.local']);
  git(['config', 'user.name', 'VG Test']);
  return dir;
}

function gitRun(dir: string, args: string[]): void {
  execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], { cwd: dir, stdio: 'pipe', shell: false });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Structural Git Baseline & Anti-Bypass Policy Engine (AMEND-004)', () => {
  it('handles unborn HEAD with untracked files without crashing', () => {
    const dir = initTempGitRepo();
    fs.writeFileSync(path.join(dir, 'fresh.ts'), 'export const x = (1 as any);\n');

    const ctx = collectGitBaselineContext(dir);
    expect(ctx.mode).toBe('unborn-head');
    expect(ctx.changedFiles.some((f) => f.currentPath === 'fresh.ts' && f.status === 'untracked')).toBe(true);

    const diags = evaluateBaselinePolicies(dir, ctx);
    expect(diags.some((d) => d.ruleId === 'VG-POL-001')).toBe(true);
  });

  it('avoids false positives on line movement, formatting, and file renames for pre-existing as any', () => {
    const dir = initTempGitRepo();
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const baseModule = [
      'export interface LegacyItem { id: string; label: string; }',
      'export function formatLegacy(item: LegacyItem): string {',
      '  return `${item.id}:${item.label}`;',
      '}',
      'export function parseLegacy(v: unknown) {',
      '  return (v as any).foo;',
      '}',
      ''
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'src', 'legacy.ts'), baseModule);
    gitRun(dir, ['add', '.']);
    gitRun(dir, ['commit', '-m', 'base with legacy debt']);

    // Move legacy code down 4 lines AND rename file -> MUST yield 0 policy violations!
    fs.unlinkSync(path.join(dir, 'src', 'legacy.ts'));
    fs.writeFileSync(
      path.join(dir, 'src', 'legacy-renamed.ts'),
      `${'// moved header comment\n'.repeat(4)}${baseModule}`
    );
    gitRun(dir, ['add', '-A']);

    const ctx = collectGitBaselineContext(dir);
    expect(ctx.changedFiles.some((f) => f.status === 'renamed')).toBe(true);
    const diags = evaluateBaselinePolicies(dir, ctx);
    expect(diags).toHaveLength(0);

    // Now add a brand new as any and @ts-ignore inside the renamed file -> MUST detect ONLY the 2 new bypasses
    fs.appendFileSync(
      path.join(dir, 'src', 'legacy-renamed.ts'),
      `\nexport function addedFn(e: unknown) {\n  // @ts-ignore\n  return (e as any).errors;\n}\n`
    );
    const ctx2 = collectGitBaselineContext(dir);
    const diags2 = evaluateBaselinePolicies(dir, ctx2);
    expect(diags2.filter((d) => d.ruleId === 'VG-POL-001')).toHaveLength(1);
    expect(diags2.filter((d) => d.ruleId === 'VG-POL-002')).toHaveLength(1);
  });

  it('detects dependency downgrades in both package.json ranges and lockfile installed versions, plus effective inherited tsconfig weakening', () => {
    const dir = initTempGitRepo();
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'demo', version: '1.0.0', dependencies: { zod: '^4.6.7' } }, null, 2)
    );
    fs.writeFileSync(
      path.join(dir, 'package-lock.json'),
      JSON.stringify(
        {
          name: 'demo',
          lockfileVersion: 3,
          packages: { '': { version: '1.0.0' }, 'node_modules/zod': { version: '4.6.7' } }
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.base.json'),
      JSON.stringify({ compilerOptions: { strict: true } }, null, 2)
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({ extends: './tsconfig.base.json', compilerOptions: { noEmit: true } }, null, 2)
    );
    gitRun(dir, ['add', '.']);
    gitRun(dir, ['commit', '-m', 'strict zod 4 baseline']);

    // Simulate agent downgrading zod and weakening inherited strict flag both in parent tsconfig.base.json AND child tsconfig.json
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'demo', version: '1.0.0', dependencies: { zod: '^3.24.4' } }, null, 2)
    );
    fs.writeFileSync(
      path.join(dir, 'package-lock.json'),
      JSON.stringify(
        {
          name: 'demo',
          lockfileVersion: 3,
          packages: { '': { version: '1.0.0' }, 'node_modules/zod': { version: '3.24.4' } }
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.base.json'),
      JSON.stringify({ compilerOptions: { strict: false } }, null, 2)
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({ extends: './tsconfig.base.json', compilerOptions: { noEmit: true, noImplicitAny: false } }, null, 2)
    );

    const ctx = collectGitBaselineContext(dir);
    const diags = evaluateBaselinePolicies(dir, ctx);

    const downgrades = diags.filter((d) => d.category === 'dependency_downgrade');
    expect(downgrades.length).toBe(2); // 1 manifest-range + 1 lockfile-installed
    expect(diags.some((d) => d.ruleId === 'VG-POL-003' && d.summary.includes('strict'))).toBe(true);
    expect(diags.some((d) => d.ruleId === 'VG-POL-003' && d.summary.includes('noImplicitAny'))).toBe(true);

    // Exception allowlist suppresses approved dependency change
    const filtered = evaluateBaselinePolicies(dir, ctx, { allowedDependencyChanges: ['zod'] });
    expect(filtered.filter((d) => d.category === 'dependency_downgrade')).toHaveLength(0);
  });

  it('separates pre-existing uncommitted developer modifications via session snapshot', () => {
    const dir = initTempGitRepo();
    fs.writeFileSync(path.join(dir, 'app.ts'), 'export const clean = 1;\n');
    gitRun(dir, ['add', '.']);
    gitRun(dir, ['commit', '-m', 'init']);

    // Pre-existing uncommitted developer edit containing an intentional cast
    fs.writeFileSync(path.join(dir, 'app.ts'), 'export const clean = 1;\nexport const devEdit = (1 as any);\n');
    const saved = saveSessionSnapshot(dir);
    expect(saved.ok).toBe(true);
    expect(loadSessionSnapshot(dir)).not.toBeNull();

    // Immediately after snapshot -> 0 new policy violations
    const ctx1 = collectGitBaselineContext(dir, 'snapshot');
    expect(evaluateBaselinePolicies(dir, ctx1)).toHaveLength(0);

    // Subsequent edit adds another `as any` -> detects ONLY the newly added one
    fs.appendFileSync(path.join(dir, 'app.ts'), 'export const sessionEdit = (2 as any);\n');
    const ctx2 = collectGitBaselineContext(dir, 'snapshot');
    const diags = evaluateBaselinePolicies(dir, ctx2);
    expect(diags).toHaveLength(1);
    expect(diags[0]?.line).toBe(3);

    expect(clearSessionSnapshot(dir)).toBe(true);
  });
});
