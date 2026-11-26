import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');

describe('Local npm Tarball Content Verification (AMEND-010 / DIST-02)', () => {
  it('includes runtime dist, bin, skills/SKILL.md, LICENSE, notices and excludes fixtures/benchmarks/tests', () => {
    const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const raw = execFileSync(process.execPath, [npmCli, 'pack', '--dry-run', '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    });
    const parsed = JSON.parse(raw) as Array<{ files: Array<{ path: string }> }>;
    const filePaths = (parsed[0]?.files ?? []).map((f) => f.path.replace(/\\/g, '/'));

    expect(filePaths).toContain('bin/versionguard.js');
    expect(filePaths).toContain('dist/index.js');
    expect(filePaths).toContain('dist/cli/main.js');
    expect(filePaths).toContain('skills/versionguard/SKILL.md');
    expect(filePaths).toContain('LICENSE');
    expect(filePaths).toContain('THIRD_PARTY_NOTICES.md');
    expect(filePaths).toContain('README.md');

    expect(filePaths.some((p) => p.startsWith('fixtures/'))).toBe(false);
    expect(filePaths.some((p) => p.startsWith('benchmarks/'))).toBe(false);
    expect(filePaths.some((p) => p.startsWith('tests/'))).toBe(false);
    expect(filePaths.some((p) => p.startsWith('spike/'))).toBe(false);
  });
});
